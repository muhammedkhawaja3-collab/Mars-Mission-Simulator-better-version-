"""Ground tiles, 3 m across, wrap-around: pebbly soil, wind-rippled sand, half-buried flat rock. Colour (light lost in gaps included) + tilt/height."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))
from rocks import *
from tex import srgb, ss, webp
from scipy.ndimage import gaussian_filter, zoom

N = 2048
SIZE = 3.0
PX = SIZE / N
rng = np.random.default_rng(20210218)


def tf(cells, octv=5, gain=0.5, seed=1):
    o = np.empty((N, N), np.float32)
    L.tile_fbm(N, cells, octv, c(gain), seed, f(o))
    return o


def blur(a, s):
    return gaussian_filter(a, s, mode="wrap")


def grain(seed, s=0.0):
    a = np.random.default_rng(seed).normal(size=(N, N)).astype(np.float32)
    return blur(a, s) if s else a


def sky(H, reach=0.16, dirs=14, steps=11):
    o = np.empty((N, N), np.float32)
    H = np.ascontiguousarray(H, np.float32)
    cut = np.linspace(0, N, 17).astype(int)
    with ThreadPoolExecutor(2) as ex:
        list(
            ex.map(
                lambda k: L.sky(
                    N, f(H), c(PX), dirs, steps, c(reach), f(o), int(cut[k]), int(cut[k + 1])
                ),
                range(16),
            )
        )
    return o


SHAPES = [np.load(f"rock{i}.npz") for i in range(12)]
SHAPES = [(z["P"], z["lod"].astype(np.int32), str(z["kind"])) for z in SHAPES]


def scatter(
    H,
    I,
    base,
    count,
    lo,
    hi,
    power=2.0,
    sink=(0.25, 0.6),
    where=None,
    start=1,
    flat=(0.6, 1.0),
    tilt=0.3,
):
    """Stones of diameter lo…hi [m], more of the small ones, dropped into the soil `base`."""
    k = start
    D = []
    while len(D) < count:
        u = rng.random(count)
        D += list((lo**-power + u * (hi**-power - lo**-power)) ** (-1 / power))
    for d in sorted(D[:count], reverse=True):
        for _ in range(12):
            x, y = rng.random(2) * N
            if where is None or rng.random() < where[int(y), int(x)]:
                break
        P, T, kind = SHAPES[rng.integers(12)]
        a = rng.random() * 6.283
        ca, sa = np.cos(a), np.sin(a)
        t = rng.normal(size=2) * tilt
        s = np.array([1, rng.uniform(0.75, 1.05), rng.uniform(*flat)])
        p = P * s
        p = p - [0, 0, p[:, 2].max() * 0.5]
        Rz = np.array([[ca, -sa, 0], [sa, ca, 0], [0, 0, 1]])
        Rx = np.array(
            [[1, 0, 0], [0, np.cos(t[0]), -np.sin(t[0])], [0, np.sin(t[0]), np.cos(t[0])]]
        )
        Ry = np.array(
            [[np.cos(t[1]), 0, np.sin(t[1])], [0, 1, 0], [-np.sin(t[1]), 0, np.cos(t[1])]]
        )
        q = (p @ (Rz @ Rx @ Ry).T) * d
        hgt = q[:, 2].max() - q[:, 2].min()
        lev = L.level(N, f(base), c(x), c(y), c(d / PX * 0.5))
        z0 = lev - q[:, 2].min() - hgt * rng.uniform(*sink)
        u = np.ascontiguousarray(q / [PX, PX, 1], np.float32)
        tt = T
        L.drop(
            N,
            f(H),
            I.ctypes.data_as(ip),
            None,
            f(u),
            tt.ctypes.data_as(ip),
            len(tt),
            c(x),
            c(y),
            c(z0),
            k,
        )
        k += 1
    return k


L.level.restype = c


def finish(name, H, C, reach=0.16, tone=1.0):
    A = sky(H, reach)
    A = 0.5 * A + 0.5 * blur(A, 0.8)
    gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * PX)
    gy = -(np.roll(H, -1, 0) - np.roll(H, 1, 0)) / (2 * PX)
    z = 1 / np.sqrt(1 + gx * gx + gy * gy)
    n = np.stack([gx * z, gy * z], -1)
    lo, hi = np.percentile(H, [1, 99.7])
    b = np.clip((H - lo) / (hi - lo), 0, 1)
    col = np.clip(
        C * (0.30 + 0.70 * np.clip(A * 1.06, 0, 1) ** 1.25)[..., None] * tone, 0.003, 1
    ).astype(np.float32)
    nor = np.concatenate([n * 0.5 + 0.5, b[..., None]], -1).astype(np.float32)
    print(
        name,
        "height",
        round(lo * 1000, 1),
        round(hi * 1000, 1),
        "mm; mean colour",
        col.reshape(-1, 3).mean(0).round(3),
        "open sky",
        A.mean().round(3),
    )
    np.savez(
        f"g_{name}.npz", col=col.astype(np.float16), nor=nor.astype(np.float16), range=[lo, hi]
    )
    for sfx, s, qc, qn in (("", 2048, 80, 82), ("_1k", 1024, 80, 82)):
        a, m = (
            (col, nor)
            if s == N
            else (
                cv2.resize(col, (s, s), interpolation=cv2.INTER_AREA),
                cv2.resize(nor, (s, s), interpolation=cv2.INTER_AREA),
            )
        )
        webp(f"ground_{name}{sfx}.webp", srgb(a)[..., ::-1] * 255, qc)
        webp(f"ground_{name}_n{sfx}.webp", m[..., ::-1] * 255, qn)
    l = unit([-0.75, 0.45, 0.42])
    N3 = np.stack([-gx * z, -gy * z, z], -1)
    d = np.clip(N3 @ l, 0, 1)
    return np.clip(
        srgb(np.clip(col * (1.9 * d + 0.32)[..., None], 0, 1))[..., ::-1] * 255, 0, 255
    ).astype(np.uint8)


DUST = np.array([0.285, 0.168, 0.094])
DARK = np.array([0.112, 0.080, 0.062])
SOIL = np.array([0.172, 0.110, 0.074])


def soil_colour(H, seed, dusty=0.5):
    n1, n2, n3 = tf(4, 5, 0.55, seed), tf(17, 4, 0.55, seed + 1), grain(seed + 2, 0.7)
    n3 /= n3.std()
    hollow = ss(0.0004, -0.0010, H - blur(H, 9))
    d = np.clip(ss(-0.30, 0.42, n1 * 1.1 + 0.5 * n2 + (dusty - 0.5)) * 0.7 + 0.3 * hollow, 0, 1)[
        ..., None
    ]
    C = (DARK * 0.35 + SOIL * 0.65) * (1 - d) + DUST * d
    return C * (1 + 0.085 * n3 + 0.16 * n2)[..., None]


def stone_colour(I, seed, H):
    g = np.random.default_rng(seed)
    m = int(I.max()) + 2
    pal = np.array(
        [
            [0.098, 0.082, 0.073],
            [0.125, 0.098, 0.082],
            [0.150, 0.097, 0.067],
            [0.215, 0.158, 0.115],
            [0.060, 0.054, 0.051],
            [0.176, 0.128, 0.098],
        ]
    )
    w = [0.30, 0.24, 0.18, 0.10, 0.08, 0.10]
    k = g.choice(len(pal), m, p=w)
    base = pal[k] * g.uniform(0.78, 1.28, (m, 1))
    dust = g.beta(1.6, 2.6, m) * 0.85
    mott = grain(seed + 5, 1.1)
    mott /= mott.std()
    spots = grain(seed + 6, 0.6)
    spots /= spots.std()
    C = base[I] * (1 + 0.13 * mott + 0.10 * spots)[..., None]
    gx = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * PX)
    gy = (np.roll(H, -1, 0) - np.roll(H, 1, 0)) / (2 * PX)
    up = 1 / np.sqrt(1 + gx * gx + gy * gy)
    d = (dust[I] * ss(0.55, 0.97, up + 0.05 * mott))[..., None]
    return C * (1 - d) + DUST * 0.97 * d


def skirts(H, I, base, cap, s, k):
    """Wind and creep pile fine soil against every stone."""
    lift = blur(np.minimum(np.maximum(H - base, 0), cap), s) * k
    S = base + lift
    hid = H <= S + 1e-5
    H = np.maximum(H, S)
    I[hid] = 0
    return H.astype(np.float32)


def gravel():
    base = tf(3, 4, 0.5, 11) * 0.030 + tf(11, 5, 0.5, 12) * 0.012 + tf(60, 4, 0.6, 13) * 0.0040
    l = grain(14, 2.2)
    l /= l.std()
    base += np.maximum(l - 0.6, 0) * 0.0007
    g = grain(15, 0.55)
    g /= g.std()
    base = (base + g * 0.00042).astype(np.float32)
    H = base.copy()
    I = np.zeros((N, N), np.int32)
    dens = ss(-0.55, 0.5, tf(4, 4, 0.55, 16)) * 0.85 + 0.15
    k = scatter(H, I, base, 64, 0.045, 0.13, 1.6, (0.30, 0.62), None, 1)
    k = scatter(H, I, base, 1500, 0.014, 0.045, 2.0, (0.22, 0.55), dens, k)
    k = scatter(H, I, base, 26000, 0.0045, 0.014, 2.1, (0.15, 0.5), dens, k, tilt=0.5)
    H = skirts(H, I, base, 0.010, 7, 0.62)
    C = soil_colour(H, 21, 0.42)
    S = stone_colour(I, 22, H)
    m = I > 0
    C[m] = S[m]
    print("stones cover", m.mean().round(3))
    return finish("gravel", H, C)


def sand():
    n = 512
    h = (np.random.default_rng(5).random((n, n)) * 0.2).astype(np.float32)
    t = time.time()
    L.ripples(n, f(h), 900, c(0.10), c(16.0), c(6.0), c(0.80), 77)
    h = h - h.mean()
    F = np.abs(np.fft.fft2(h))
    F[0, 0] = 0
    ky, kx = np.unravel_index(np.argmax(F), F.shape)
    lam = n / np.hypot(min(kx, n - kx), min(ky, n - ky))
    print(
        "ripples",
        round(time.time() - t, 1),
        "s wavelength",
        round(lam * SIZE / n * 100, 1),
        "cm rms",
        h.std(),
    )
    pad = 8
    q = np.pad(h, pad, mode="wrap")
    q = cv2.resize(q, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC)[
        pad * 4 : -pad * 4, pad * 4 : -pad * 4
    ]
    amp = ss(-0.75, 0.25, tf(3, 3, 0.5, 31))
    base = (
        blur(q, 2.2) / h.std() * 0.0046 * (0.16 + 0.84 * amp)
        + tf(3, 4, 0.5, 32) * 0.022
        + tf(23, 4, 0.5, 33) * 0.0022
    )
    g = grain(34, 0.55)
    g /= g.std()
    crest = ss(0.3, 1.6, q / h.std())
    co = grain(35, 1.0)
    co /= co.std()
    base = (base + g * 0.00030 + np.maximum(co - 0.9, 0) * 0.0009 * (0.35 + crest)).astype(
        np.float32
    )
    H = base.copy()
    I = np.zeros((N, N), np.int32)
    k = scatter(H, I, base, 9, 0.03, 0.07, 1.6, (0.35, 0.7))
    k = scatter(H, I, base, 170, 0.009, 0.03, 2.0, (0.25, 0.6), None, k)
    k = scatter(H, I, base, 2300, 0.004, 0.009, 2.0, (0.15, 0.5), None, k, tilt=0.5)
    H = skirts(H, I, base, 0.008, 7, 0.7)
    n1 = tf(5, 4, 0.5, 36)
    hollow = ss(0.4, -1.4, q / h.std())
    d = np.clip(0.25 + 0.45 * hollow + 0.5 * n1, 0, 1)[..., None]
    C = (np.array([0.142, 0.092, 0.064])) * (1 - d) + DUST * 0.88 * d
    C = C * (1 + 0.10 * g + 0.10 * np.maximum(co - 0.9, 0) * -crest)[..., None]
    C *= (1 - 0.13 * crest * (co > 0.7))[..., None]
    S = stone_colour(I, 37, H)
    m = I > 0
    C[m] = S[m]
    return finish("sand", H, C)


def slab():
    # flat stones: cells of a jittered grid, worn back from their joints, some missing, sand and pebbles between
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    wx = (tf(5, 5, 0.55, 41) * 0.30 + tf(29, 4, 0.55, 43) * 0.045) * N / SIZE * 0.5
    wy = (tf(5, 5, 0.55, 42) * 0.30 + tf(29, 4, 0.55, 44) * 0.045) * N / SIZE * 0.5
    X, Y = x + wx, y + wy
    G = 6
    g = np.random.default_rng(8)
    jit = g.random((G, G, 2)) * 0.86 + 0.07
    cell = N / G
    i0 = np.floor(X / cell).astype(int)
    j0 = np.floor(Y / cell).astype(int)
    d1 = np.full((N, N), 1e9, np.float32)
    d2 = d1.copy()
    id1 = np.zeros((N, N), int)
    cx = np.zeros((N, N), np.float32)
    cy = cx.copy()
    px, py = cx.copy(), cx.copy()
    qx, qy = cx.copy(), cx.copy()
    for a in range(-2, 3):
        for b in range(-2, 3):
            i, j = i0 + a, j0 + b
            w = jit[j % G, i % G]
            sx, sy = (i + w[..., 0]) * cell, (j + w[..., 1]) * cell
            d = np.hypot(X - sx, Y - sy)
            n1 = d < d1
            n2 = (~n1) & (d < d2)
            qx = np.where(n1, px, np.where(n2, sx, qx))
            qy = np.where(n1, py, np.where(n2, sy, qy))
            d2 = np.where(n1, d1, np.where(n2, d, d2))
            px = np.where(n1, sx, px)
            py = np.where(n1, sy, py)
            id1 = np.where(n1, (j % G) * G + i % G, id1)
            d1 = np.where(n1, d, d1)
    edge = (
        ((qx - px) * ((px + qx) / 2 - X) + (qy - py) * ((py + qy) / 2 - Y))
        / np.maximum(np.hypot(qx - px, qy - py), 1)
        * PX
    )
    m = G * G
    rim = g.uniform(0.022, 0.075, m)[id1]
    top = np.where(g.random(m) < 0.24, -0.03, g.uniform(0.010, 0.044, m))[id1]
    ta, tb = g.normal(size=m) * 0.030, g.normal(size=m) * 0.030
    tilt = ((X - px) * ta[id1] + (Y - py) * tb[id1]) * PX
    r1 = g.uniform(0.20, 0.31, m)[id1] * (1 + 0.25 * tf(7, 3, 0.5, 53)) - d1 * PX
    a_, b_ = edge - rim, r1
    k_ = 0.07
    h_ = np.maximum(k_ - np.abs(a_ - b_), 0) / k_
    e = np.minimum(a_, b_) - h_ * h_ * k_ * 0.25 + tf(34, 4, 0.6, 45) * 0.020
    n5, n6, n7 = tf(9, 6, 0.55, 46), tf(40, 5, 0.55, 47), tf(3, 3, 0.5, 48)
    step = ss(0, 0.016, e) * 0.62 + ss(0.018, 0.050, e + 0.02 * n5) * 0.38
    pit = (
        np.maximum(tf(70, 2, 0.5, 49) - 0.42, 0) * 0.016
        + np.maximum(tf(130, 2, 0.5, 50) - 0.45, 0) * 0.008
    )
    H0 = top * step + tilt * step + (n5 * 0.0085 + n6 * 0.0032) * step - pit * step
    H0 = np.where(step > 0, H0, -0.05) - (1 - step) * 0.03
    sand = n7 * 0.012 + tf(12, 4, 0.5, 51) * 0.0050 + 0.0040
    gr = grain(52, 0.55)
    gr /= gr.std()
    sand = sand + gr * 0.00034
    fill = blur(np.maximum(H0 - sand, 0).clip(0, 0.014), 10) * 0.55
    sand = (sand + fill).astype(np.float32)
    bare = H0 > sand
    H = np.maximum(H0 + gr * 0.00010, sand).astype(np.float32)
    base = H.copy()
    I = np.zeros((N, N), np.int32)
    w = np.where(bare, 0.05, 1.0)
    k = scatter(H, I, base, 40, 0.03, 0.09, 1.6, (0.3, 0.6), w)
    k = scatter(H, I, base, 900, 0.010, 0.03, 2.0, (0.2, 0.55), w, k)
    k = scatter(H, I, base, 13000, 0.0045, 0.010, 2.0, (0.15, 0.5), w, k, tilt=0.5)
    H = skirts(H, I, base, 0.009, 6, 0.6)
    C = soil_colour(H, 61, 0.5)
    tone = g.uniform(0.82, 1.2, m)[id1]
    hue = g.random(m)[id1][..., None]
    R0 = np.array([0.205, 0.150, 0.112]) * (1 - hue) + np.array([0.178, 0.118, 0.082]) * hue
    film = ss(-0.35, 0.45, n5 * 0.9 + tf(4, 4, 0.5, 62)) * 0.62
    fine = grain(63, 0.9)
    fine /= fine.std()
    rc = R0 * (tone * (1 + 0.10 * fine + 0.22 * n6))[..., None]
    rc = rc * (1 - film[..., None]) + DUST * 0.95 * film[..., None]
    rc *= (1 - 0.30 * ss(0.022, 0, e) * ss(0.0, 0.01, H0 - sand))[..., None]
    rc *= (1 - 2.2 * np.minimum(pit * 30, 0.22))[..., None]
    C[bare & (I == 0)] = rc[bare & (I == 0)]
    S = stone_colour(I, 64, H)
    mm = I > 0
    C[mm] = S[mm]
    print("bare rock", bare.mean().round(3))
    return finish("slab", H, C, 0.2)


if __name__ == "__main__":
    for k in sys.argv[1:] or ["gravel", "sand", "slab"]:
        t = time.time()
        im = globals()[k]()
        cv2.imwrite(f"preview_ground_{k}.jpg", im, [cv2.IMWRITE_JPEG_QUALITY, 90])
        print(k, round(time.time() - t, 1), "s", flush=True)
