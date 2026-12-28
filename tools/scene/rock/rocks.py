"""Stones grown from joint planes, flakes, layers, pits and wind grooves (rock.c does the work)."""

import ctypes, numpy as np, os, sys, time, cv2
from concurrent.futures import ThreadPoolExecutor

D = os.path.dirname(os.path.abspath(__file__))
L = ctypes.CDLL(D + "/librock.so")
fp = ctypes.POINTER(ctypes.c_float)
ip = ctypes.POINTER(ctypes.c_int)
f = lambda a: a.ctypes.data_as(fp)
c = ctypes.c_float


class R(ctypes.Structure):
    _fields_ = [
        ("planes", ctypes.c_int),
        ("pl", c * 4 * 32),
        ("balls", ctypes.c_int),
        ("ball", c * 4 * 24),
        ("k", c),
        ("warp", c),
        ("strata", c),
        ("sfreq", c),
        ("pit", c),
        ("pfreq", c),
        ("pdens", c),
        ("flute", c),
        ("rough", c),
        ("fine", c),
        ("bed", c * 3),
        ("wind", c * 3),
        ("sx", c),
        ("sy", c),
        ("sz", c),
        ("seed", ctypes.c_uint32),
    ]


def unit(a):
    a = np.asarray(a, float)
    return a / np.linalg.norm(a)


def rot(rng):
    q = unit(rng.normal(size=4))
    w, x, y, z = q
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
    )


def rock(seed, kind, **o):
    """kind: block (jointed basalt), facet (wind-cut), slab (flat, layered), round (worn), pitted (lava with holes)."""
    g = np.random.default_rng(seed)
    r = R()
    r.seed = seed * 7919 + 11
    pl = []
    spec = dict(
        block=dict(
            k=0.045,
            warp=0.075,
            strata=0.006,
            pit=0.30,
            pdens=0.16,
            flute=0.012,
            rough=0.045,
            fine=0.006,
            scale=(1, 0.84, 0.78),
            jit=0.16,
            cuts=6,
            balls=7,
            ballr=(0.35, 0.9),
            bite=(0.02, 0.075),
        ),
        facet=dict(
            k=0.05,
            warp=0.045,
            strata=0.004,
            pit=0.55,
            pdens=0.24,
            flute=0.028,
            rough=0.034,
            fine=0.005,
            scale=(1, 0.78, 0.62),
            jit=0.30,
            cuts=5,
            balls=5,
            ballr=(0.6, 1.6),
            bite=(0.02, 0.06),
        ),
        slab=dict(
            k=0.03,
            warp=0.05,
            strata=0.026,
            pit=0.25,
            pdens=0.12,
            flute=0.012,
            rough=0.030,
            fine=0.006,
            scale=(1, 0.86, 0.34),
            jit=0.12,
            cuts=7,
            balls=8,
            ballr=(0.25, 0.7),
            bite=(0.02, 0.09),
        ),
        round=dict(
            k=0.16,
            warp=0.07,
            strata=0.004,
            pit=0.35,
            pdens=0.18,
            flute=0.014,
            rough=0.050,
            fine=0.007,
            scale=(1, 0.86, 0.72),
            jit=0.5,
            cuts=9,
            balls=3,
            ballr=(0.4, 1.0),
            bite=(0.01, 0.04),
        ),
        pitted=dict(
            k=0.09,
            warp=0.06,
            strata=0.003,
            pit=1.0,
            pdens=0.50,
            flute=0.014,
            rough=0.046,
            fine=0.007,
            scale=(1, 0.88, 0.74),
            jit=0.35,
            cuts=7,
            balls=5,
            ballr=(0.35, 1.0),
            bite=(0.02, 0.07),
        ),
    )[kind]
    spec.update(o)
    Q = rot(g) if kind != "slab" else np.eye(3)
    s = spec["scale"]
    for a in range(3):  # three pairs of joint planes, none quite square
        for sg in (-1, 1):
            n = unit(Q[a] * sg + g.normal(size=3) * spec["jit"])
            pl.append((*n, s[a] * 0.44 * (1 + g.uniform(-0.14, 0.14))))
    for _ in range(spec["cuts"]):
        n = unit(g.normal(size=3) * [1, 1, 0.45 if kind == "slab" else 1])
        e = np.sqrt(sum((n[i] * s[i]) ** 2 for i in range(3)))
        pl.append((*n, e * 0.47 * g.uniform(0.86, 1.06)))
    r.planes = len(pl)
    for i, p in enumerate(pl):
        r.pl[i][:] = p
    r.balls = spec["balls"]
    for i in range(r.balls):  # flakes broken off near an edge leave shallow bowls
        n = unit(g.normal(size=3) * [1, 1, 0.5 if kind == "slab" else 1])
        e = np.sqrt(sum((n[j] * s[j]) ** 2 for j in range(3))) * 0.50
        rr = g.uniform(*spec["ballr"])
        ce = n * (e + rr - g.uniform(*spec["bite"]))
        r.ball[i][:] = (*ce, rr)
    for k in ("k", "warp", "strata", "pit", "pdens", "flute", "rough", "fine"):
        setattr(r, k, spec[k])
    r.sfreq = spec.get("sfreq", 13 if kind == "slab" else 7)
    r.pfreq = spec.get("pfreq", 11.0)
    b = unit(g.normal(size=3) * 0.18 + [0, 0, 1])
    r.bed[:] = b
    w = unit([g.normal(), g.normal(), 0.12 * g.normal()])
    r.wind[:] = w
    r.sx = r.sy = r.sz = 1.0
    return r


def grid(r, n, corner=False, threads=2):
    out = np.empty((n, n, 3), np.float32)
    cut = np.linspace(0, n, threads * 8 + 1).astype(int)
    with ThreadPoolExecutor(threads) as ex:
        list(
            ex.map(
                lambda k: L.rock_grid(
                    ctypes.byref(r), n, int(corner), int(cut[k]), int(cut[k + 1]), f(out)
                ),
                range(len(cut) - 1),
            )
        )
    return out


def tris(n):
    i = np.arange(n * n).reshape(n, n)
    a, b, c_, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel()
    h = n // 2
    y, x = np.mgrid[0 : n - 1, 0 : n - 1]
    diag = ((x < h) == (y < h)).ravel()  # diagonals follow the folds of the octahedron
    return np.concatenate(
        [
            np.stack([a, b, d], 1)[~diag],
            np.stack([a, d, c_], 1)[~diag],
            np.stack([a, b, c_], 1)[diag],
            np.stack([b, d, c_], 1)[diag],
        ]
    ).astype(np.int32)


def normals(P, T):
    n = np.zeros_like(P)
    q = P[T]
    fn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    for i in range(3):
        np.add.at(n, T[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def look(P, T, Q, size=420, zoom=0.80):
    """Quick picture of a rock from the side: height field seen along the view, sunlit."""
    p = (P @ Q.T).astype(np.float32)
    s = size * zoom
    q = np.ascontiguousarray(p * [s, s, 1], np.float32)
    t = T.copy()
    a = q[t]
    ar = (a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (
        a[:, 1, 1] - a[:, 0, 1]
    )
    t = t[ar > 0]
    H = np.full((size, size), -9.0, np.float32)
    I = np.full((size, size), -1, np.int32)
    L.drop(
        size,
        f(H),
        I.ctypes.data_as(ip),
        None,
        f(q),
        np.ascontiguousarray(t, np.int32).ctypes.data_as(ip),
        len(t),
        c(size / 2),
        c(size / 2),
        c(0),
        1,
    )
    m = I >= 0
    h = np.where(m, H, np.nan)
    gy, gx = np.gradient(h * s)
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    l = unit([-0.55, -0.62, 0.45])
    d = np.clip(n @ l, 0, 1)
    sh = 0.10 + 0.95 * np.nan_to_num(d)
    im = np.where(
        m[..., None],
        np.clip(sh[..., None] * np.array([0.16, 0.21, 0.27]), 0, 1) ** (1 / 2.2) * 255,
        38,
    )
    return im.astype(np.uint8)
