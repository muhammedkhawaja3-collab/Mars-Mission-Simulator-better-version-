"""Twelve rocks: textures in one sheet (octahedral, object-space normals) and meshes at four levels -> rocks.bin/json."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))
import json
from rocks import *
from scipy.spatial import ConvexHull
from scipy.ndimage import gaussian_filter
import ao
from tex import srgb, ss, webp
from simp import simplify, compact

ORDER = [
    ("block", 40),
    ("facet", 45),
    ("pitted", 42),
    ("slab", 48),
    ("facet", 49),
    ("round", 46),
    ("pitted", 47),
    ("block", 51),
    ("slab", 43),
    ("round", 50),
    ("facet", 41),
    ("block", 44),
]
if len(sys.argv) > 1:
    ORDER = [(k, s + int(sys.argv[1])) for k, s in ORDER]
B = 4
W, H = 4096, 1536
col = np.zeros((H, W, 3), np.float32)
nor = np.zeros((H, W, 3), np.float32)
meta = []
buf = b""
tot = 0
prev = []


def rest(P, T):
    """Turn the rock so that it lies on its steadiest face."""
    h = ConvexHull(P[::7])
    c0 = P[::7][h.vertices].mean(0)
    eq = h.equations
    best = None
    cen = np.zeros(3)
    vol = 0
    for s in h.simplices:
        a, b, c_ = P[::7][s]
        v = abs(np.dot(a - c0, np.cross(b - c0, c_ - c0))) / 6
        cen += v * (a + b + c_ + c0) / 4
        vol += v
    cen /= vol
    for e in np.unique(eq.round(2), axis=0):
        n = e[:3] / np.linalg.norm(e[:3])
        near = np.abs(P[::7] @ n + e[3]) < 0.02
        foot = P[::7][near]
        if len(foot) < 3:
            continue
        height = -(cen @ n + e[3])
        q = cen - n * (cen @ n)
        fp_ = foot - (foot @ n)[:, None] * n
        spread = np.linalg.norm(fp_ - q, axis=1).max() if len(fp_) else 0
        ang = fp_ - q
        u = np.cross(n, [0, 0, 1] if abs(n[2]) < 0.9 else [1, 0, 0])
        u /= np.linalg.norm(u)
        w = np.cross(n, u)
        th = np.sort(np.arctan2(ang @ w, ang @ u))
        gap = np.max(np.diff(np.concatenate([th, [th[0] + 2 * np.pi]])))
        if gap > np.pi:
            continue  # would tip over
        if best is None or height < best[0]:
            best = (height, n)
    n = best[1]
    z = -n
    x = np.cross([0, 1, 0] if abs(z[1]) < 0.9 else [1, 0, 0], z)
    x /= np.linalg.norm(x)
    return np.stack([x, np.cross(z, x), z])


def put(a):
    global buf
    buf += b"\0" * ((-len(buf)) % 4)
    o = len(buf)
    buf += np.ascontiguousarray(a).tobytes()
    return [o, a.size]


for i, (kind, seed) in enumerate(ORDER):
    t = time.time()
    big = i < 4
    N = 1024 if big else 512
    X, Y = (i * 1024, 0) if big else ((i - 4) * 512, 1024)
    r = rock(seed, kind)
    n = N - 2 * B
    P = grid(r, n)
    m = 257
    G = grid(r, m, True).reshape(-1, 3)
    T = tris(m)
    Q = rest(G, T) if kind != "slab" else np.eye(3)
    G = G @ Q.T
    lo, hi = G.min(0), G.max(0)
    c0 = np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])
    size = max(hi[0] - lo[0], hi[1] - lo[1])
    G = ((G - c0) / size).astype(np.float32)
    P = ((P.reshape(-1, 3) @ Q.T - c0) / size).reshape(n, n, 3).astype(np.float32)
    a = np.pad(
        P, ((B, B), (B, B), (0, 0))
    )  # the border continues across the fold, so mip levels do not bleed
    a[:B, B:-B] = P[:B][::-1, ::-1]
    a[-B:, B:-B] = P[-B:][::-1, ::-1]
    a[B:-B, :B] = P[:, :B][::-1, ::-1]
    a[B:-B, -B:] = P[:, -B:][::-1, ::-1]
    a[:B, :B] = P[-1, -1]
    a[:B, -B:] = P[-1, 0]
    a[-B:, :B] = P[0, -1]
    a[-B:, -B:] = P[0, 0]
    du = np.roll(a, -1, 1) - np.roll(a, 1, 1)
    dv = np.roll(a, -1, 0) - np.roll(a, 1, 0)
    q = np.cross(du, dv)
    q[0] = q[1]
    q[-1] = q[-2]
    q[:, 0] = q[:, 1]
    q[:, -1] = q[:, -2]
    q /= np.maximum(np.linalg.norm(q, axis=-1, keepdims=True), 1e-12)
    ce = np.array([0, 0, (G[:, 2].max()) * 0.45])
    q *= np.sign((q * (a - ce)).sum(-1).mean())
    U = np.stack(np.meshgrid(np.linspace(0, 1, m), np.linspace(0, 1, m)), -1).reshape(-1, 2)
    fl = G[T]
    fn = np.cross(fl[:, 1] - fl[:, 0], fl[:, 2] - fl[:, 0])
    if (fn * (fl.mean(1) - ce)).sum() < 0:
        T = T[:, ::-1].copy()
    s = 2
    pa = a[::s, ::s].reshape(-1, 3)
    na = q[::s, ::s].reshape(-1, 3)
    ground = np.array([[-3, -3, 0], [3, -3, 0], [3, 3, 0], [-3, 3, 0]], np.float32)
    A = ao.bake(
        np.concatenate([G, ground]),
        np.concatenate([T, np.array([[0, 1, 2], [0, 2, 3]]) + len(G)]),
        pa,
        na,
        40,
        0.8,
        0.004,
    ).reshape(a.shape[0] // s, -1)
    A = cv2.GaussianBlur(cv2.resize(A, (N, N), interpolation=cv2.INTER_LINEAR), (0, 0), 1.0)
    sm = np.stack([gaussian_filter(a[..., k], 5 if big else 3) for k in range(3)], -1)
    cu = ((a - sm) * q).sum(-1)
    cu /= np.abs(cu).mean() * 2.5 + 1e-9
    sm2 = np.stack([gaussian_filter(a[..., k], 1.6) for k in range(3)], -1)
    cf = ((a - sm2) * q).sum(-1)
    cf /= np.abs(cf).mean() * 3 + 1e-9

    def nz(f_, o, g_, sd):
        e = np.empty(N * N, np.float32)
        p = np.ascontiguousarray(a.reshape(-1, 3))
        L.fbm3(f(p), N * N, o, c(g_), seed * 31 + sd, c(f_), f(e))
        return e.reshape(N, N)

    g = np.random.default_rng(seed)
    base = dict(
        block=(0.118, 0.098, 0.086),
        facet=(0.105, 0.090, 0.082),
        pitted=(0.092, 0.078, 0.072),
        slab=(0.185, 0.140, 0.108),
        round=(0.135, 0.104, 0.085),
    )[kind]
    base = np.array(base) * g.uniform(0.85, 1.18)
    v1, v2, v3 = nz(2.3, 4, 0.5, 1), nz(19, 4, 0.6, 2), nz(95, 2, 0.6, 3)
    C = base * (1 + 0.55 * v1 + 0.42 * v2 + 0.55 * v3)[..., None]
    C *= np.where(v3 > 0.33, 1.45, 1.0)[..., None]  # mineral grains
    if kind == "slab":
        band = nz(1.0, 2, 0.5, 7)
        z = a[..., 2] * 26 + band * 5
        C *= (1 + 0.16 * np.sin(z * 2.2))[..., None]
    C *= (1 + 0.30 * np.clip(cu, -0.6, 1.4) + 0.12 * np.clip(cf, -1, 1.5))[
        ..., None
    ]  # edges are fresher and lighter
    dust = np.clip(ss(0.05, -1.0, cu) * 0.75 + ss(0.75, 0.30, A) * 0.55, 0, 1) * ss(
        -0.35, 0.35, v1 + 0.4 * v2 + 0.25
    )
    C = C * (1 - 0.72 * dust[..., None]) + np.array([0.285, 0.165, 0.093]) * 0.72 * dust[..., None]
    C *= (0.42 + 0.58 * A)[..., None]
    col[Y : Y + N, X : X + N] = np.clip(C, 0.004, 1)
    nor[Y : Y + N, X : X + N] = q
    # meshes: UV points into the sheet (v up in the app)
    uv = np.stack([(X + B + U[:, 0] * n) / W, 1 - (Y + B + U[:, 1] * n) / H], 1).astype(np.float32)
    Nn = np.zeros_like(G)
    w = 1 / m
    jx = np.clip((B + U[:, 0] * n).astype(int), 0, N - 1)
    jy = np.clip((B + U[:, 1] * n).astype(int), 0, N - 1)
    Nn = q[jy, jx].astype(np.float32)
    tg = [7000, 1800, 420, 110] if big else [1500, 420, 130, 44]
    lods = simplify(
        [dict(P=G, N=Nn, U=uv, T=T.astype(np.int64), targets=tg, error=0.25, wn=0.02, wu=0.0)]
    )[0][0]
    out = []
    for l in lods:
        t2, (p2, n2, u2) = compact(l, G, Nn, uv)
        l0 = p2.min(0)
        st = (p2.max(0) - l0) / 65535
        qq = np.concatenate(
            [np.round((p2 - l0) / st).astype(np.uint16), np.zeros((len(p2), 1), np.uint16)], 1
        )
        nb = np.concatenate([np.round(n2 * 127), np.zeros((len(p2), 1))], 1).astype(np.int8)
        out.append(
            dict(
                verts=len(p2),
                tris=len(t2),
                lo=l0.round(5).tolist(),
                step=st.tolist(),
                pos=put(qq),
                nor=put(nb),
                uv=put(np.round(np.clip(u2, 0, 1) * 65535).astype(np.uint16)),
                index=put(t2.astype(np.uint16)),
            )
        )
    meta.append(dict(kind=kind, height=round(float(G[:, 2].max()), 3), lods=out))
    np.savez_compressed(f"rock{i}.npz", P=G, N=Nn, T=T, U=U, kind=kind, lod=lods[2])
    vw = np.array([[1, 0, 0], [0, -np.sin(0.3), -np.cos(0.3)], [0, -np.cos(0.3), np.sin(0.3)]])
    prev.append(look(G - ce, T, vw))
    print(
        i,
        kind,
        "tris",
        [o["tris"] for o in out],
        "height",
        meta[-1]["height"],
        round(time.time() - t, 1),
        "s",
        flush=True,
    )
open("rocks.bin", "wb").write(buf)
json.dump(dict(rocks=meta), open("rocks.json", "w"))
print("rocks.bin", len(buf) // 1024, "KB")
np.savez("rock_tex.npz", col=col.astype(np.float16), nor=nor.astype(np.float16))
cv2.imwrite(
    "preview_rocks.jpg",
    np.vstack([np.hstack(prev[i : i + 4]) for i in range(0, 12, 4)]),
    [cv2.IMWRITE_JPEG_QUALITY, 90],
)
webp("rock_color.webp", srgb(col)[..., ::-1] * 255, 84)
webp("rock_normal.webp", (nor * 0.5 + 0.5)[..., ::-1] * 255, 88)
for nme, a in (("color", srgb(col) * 255), ("normal", (nor * 0.5 + 0.5) * 255)):
    webp(
        f"rock_{nme}_2k.webp",
        cv2.resize(a.astype(np.float32), (2048, 768), interpolation=cv2.INTER_AREA)[..., ::-1],
        84 if nme == "color" else 88,
    )
cv2.imwrite(
    "preview_rockcol.jpg",
    cv2.resize(srgb(col)[..., ::-1] * 255, (2048, 768), interpolation=cv2.INTER_AREA),
)
