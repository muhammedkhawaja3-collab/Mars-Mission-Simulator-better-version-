"""NASA Z-2 suit -> Mars suit: clean logos, red dust instead of soot, fabric folds, contact shading."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))
import numpy as np, cv2, glob, time
from raw import load
from ao import bake
from tex import *
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

m = load("z2mesh")[0]
V = m["P"].copy()
N = m["N"].copy()
U = m["U"].copy()
T = m["I"].astype(np.int32)
key = np.round(V * 1e5).astype(np.int64)
u, inv = np.unique(key, axis=0, return_inverse=True)
inv = inv.reshape(-1)
t = inv[T]
n = len(u)
_, lab = connected_components(
    coo_matrix(
        (np.ones(len(t) * 3), (np.r_[t[:, 0], t[:, 1], t[:, 2]], np.r_[t[:, 1], t[:, 2], t[:, 0]])),
        shape=(n, n),
    ),
    directed=False,
)
comp = lab[inv]
np.save("z2comp.npy", comp)
DROP = [23, 3, 42]  # NASA badge on the pack, shoulder patches
S = 2048
e1 = V[T[:, 1]] - V[T[:, 0]]
e2 = V[T[:, 2]] - V[T[:, 0]]
d1 = U[T[:, 1]] - U[T[:, 0]]
d2 = U[T[:, 2]] - U[T[:, 0]]
det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
det = np.where(abs(det) < 1e-12, 1e-12, det)
su = np.linalg.norm((e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None], axis=1)
sv = np.linalg.norm((e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None], axis=1)
keep = ~np.isin(comp[T[:, 0]], DROP)
T = T[keep]
su = su[keep]
sv = sv[keep]
att = np.concatenate([V, N], 1)
A, mask, tri = raster(U, att, T, S, S)
print("coverage", mask.mean())
p = A[..., :3]
nr = A[..., 3:6]
nr /= np.maximum(1e-6, np.linalg.norm(nr, axis=2, keepdims=True))
c = np.where(tri >= 0, comp[T[np.maximum(tri, 0), 0]], -1)
SU = np.clip(np.where(tri >= 0, su[np.maximum(tri, 0)], 1), 0.2, 20)
SV = np.clip(np.where(tri >= 0, sv[np.maximum(tri, 0)], 1), 0.2, 20)
col = (
    cv2.resize(
        cv2.imread("z2/z2_Color_s.jpeg"),
        (S, S),
        interpolation=cv2.INTER_AREA,
    )[..., ::-1].astype(np.float32)
    / 255
)
bump = (
    cv2.resize(cv2.imread("z2/z2_Bump_s.jpeg", 0), (S, S), interpolation=cv2.INTER_AREA).astype(
        np.float32
    )
    / 255
)
isin = lambda l: np.isin(c, l)
TORSO, PACK, ARM, SLEEVE, LEG, SHORT, BRIEF, BOOT = (
    [2],
    [9],
    [1, 40],
    [0, 41],
    [6, 31],
    [4, 28],
    [10],
    [7, 38],
)
hand = isin(ARM) & (p[..., 2] > 0.475)
soft = isin(TORSO + PACK + SLEEVE + LEG + SHORT + BRIEF) | (isin(ARM) & ~hand)
# -- height [m]: folds across the limbs, strongest at the joints, then weave and seams
arm = isin(ARM + SLEEVE)
ax = np.where(arm, (-(p[..., 1] - 1.28) * 0.62 + (p[..., 2] - 0.33) * 0.78), p[..., 1])
joint = np.where(
    arm, np.exp(-(((ax + 0.01) / 0.055) ** 2)) + 0.5 * np.exp(-(((ax - 0.17) / 0.05) ** 2)), 0
)
joint = np.where(
    isin(LEG),
    np.exp(-(((p[..., 1] - 0.52) / 0.10) ** 2))
    + 0.75 * np.exp(-(((p[..., 1] - 0.31) / 0.06) ** 2)),
    joint,
)
joint = np.where(isin(SHORT), 0.7 * np.exp(-(((p[..., 1] - 0.93) / 0.08) ** 2)) + 0.3, joint)
joint = np.where(
    isin(TORSO),
    0.8 * np.exp(-(((p[..., 1] - 1.1) / 0.09) ** 2))
    + 0.55 * np.exp(-(((abs(p[..., 0]) - 0.27) / 0.05) ** 2)),
    joint,
)
joint = np.where(isin(BRIEF), 0.6, joint)
joint = np.where(isin(PACK), 0.05, joint)
q = np.stack([p[..., 0] * 7, ax * 19, np.where(arm, p[..., 1] * 7, p[..., 2] * 7)], -1)
w = fbm3(np.stack([p[..., 0] * 9, p[..., 1] * 9, p[..., 2] * 9], -1), 3, 3) - 0.5
q[..., 1] += w * 2.6
r1 = 1 - abs(2 * noise3(q, 11) - 1)
r2 = 1 - abs(2 * noise3(q * 2.1 + 5, 23) - 1)
broad = fbm3(p * 8, 4, 41) - 0.5
h = (r1**2 * 0.0042 + r2**2 * 0.0017) * (0.22 + 0.95 * np.clip(joint, 0, 1.2)) + broad * 0.0034
lum = col.mean(2)
fine = cv2.GaussianBlur(lum, (0, 0), 1.2) - cv2.GaussianBlur(lum, (0, 0), 9)
seam = ss(0.012, 0.06, -fine) * (lum > 0.42)
h = h - seam * 0.0016
h = (
    np.where(soft, h, 0)
    + np.where(soft | hand, (bump - cv2.GaussianBlur(bump, (0, 0), 6)) * 0.0011, 0)
    + np.where(hand, (r2**2) * 0.0009, 0)
)
h = spill(h, mask)
SUf = spill(SU, mask)
SVf = spill(SV, mask)
gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2 * S / SUf
gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2 * S / SVf
nm = np.stack([-gx, gy, np.ones_like(gx)], -1)
nm /= np.linalg.norm(nm, axis=2, keepdims=True)
# -- contact shading
t0 = time.time()
half = slice(0, None, 2)
pp = p[half, half]
nn = nr[half, half]
mk = mask[half, half]
ao = np.ones(mk.shape, np.float32)
ao[mk] = bake(V, T, pp[mk], nn[mk], 56, 0.22, 0.004)
ao = spill(ao, mk)
ao = cv2.GaussianBlur(ao, (0, 0), 1.1)
AO = cv2.resize(ao, (S, S), interpolation=cv2.INTER_LINEAR)
print("ao", round(time.time() - t0), "s")
crease = np.clip(1 - (cv2.GaussianBlur(h, (0, 0), 5) - h) * 420, 0, 1)
# -- colour: soot becomes Mars dust, boots and gloves get dusty from below, logos go
sat = col.max(2) - col.min(2)
chest = isin([19])
logo = chest & (cv2.dilate((chest & (sat > 0.10)).astype(np.uint8), np.ones((25, 25))) > 0)
col = np.where(
    logo[..., None],
    np.array([0.80, 0.79, 0.76]) * (0.94 + 0.1 * fbm3(p * 40, 3, 3))[..., None],
    col,
).astype(np.float32)
lum = np.where(logo, 0.79, lum)
seam = np.where(logo, 0, seam)
L = lin(col)
y = L.mean(2)
clean = np.array([0.70, 0.685, 0.64])
dust = np.array([0.40, 0.225, 0.125])
deep = np.array([0.255, 0.135, 0.075])
white = isin(TORSO + PACK + ARM + SLEEVE + LEG + SHORT + BRIEF + [12]) & (
    col.max(2) - col.min(2) < 0.20
)
dirt = np.clip(1 - y / 0.60, 0, 1) * white
base = np.where(
    white[..., None],
    clean * (0.86 + 0.2 * fbm3(p * 26, 3, 5))[..., None] * (1 - 0.20 * seam[..., None]),
    L,
)
tone = dust * (0.75 + 0.5 * fbm3(p * 13, 4, 9))[..., None]
tone = tone * (1 - dirt[..., None] * 0.45) + deep * dirt[..., None] * 0.45
k = ss(0.05, 0.75, dirt) * 0.86
# dust that has settled or splashed up, by height and by which way the cloth faces
up = ss(0.1, 0.9, nr[..., 1])
low = ss(0.85, 0.05, p[..., 1])
speck = fbm3(p * np.array([60, 60, 60]), 3, 77)
k2 = np.clip(
    low * 1.05 * (0.45 + 0.75 * fbm3(p * 11, 4, 31))
    + up * 0.30 * (0.5 + fbm3(p * 9, 3, 8))
    + (1 - crease) * 0.35
    + np.where(hand, 0.42, 0)
    + np.where(isin(BOOT), 0.30, 0)
    + ss(0.62, 0.8, speck) * 0.35 * ss(1.1, 0.2, p[..., 1]),
    0,
    0.93,
)
glass = isin([13, 14])
k2 = np.where(glass, 0.05 * speck, k2)
out = base.copy()  # the clean suit; dust goes on in the shader
hard = isin([11, 39, 18, 17, 19, 20, 24, 33, 36, 27, 21, 25, 29, 34, 22, 26, 30, 35])
out = np.where(hard[..., None], np.minimum(L, 0.55), out)
cover = np.where(hard, 0.32 * k2, 1 - (1 - np.clip(k, 0, 1)) * (1 - 0.88 * k2))
cover = np.clip(cover * (0.82 + 0.36 * fbm3(p * 17, 3, 19)), 0, 0.95)
out *= (0.35 + 0.65 * crease)[..., None]
# chest pack logo
out = spill(out, mask)
cover = spill(cover.astype(np.float32), mask)
rough = np.where(soft, 0.93, 0.62)
rough = np.where(isin(BOOT) | hand, 0.78, rough)
rough = np.where(glass, 0.06, rough)
rough = np.clip(rough, 0, 1)
metal = np.where(isin([5, 37, 8, 32, 16, 15]), 0.0, 0)
rough = spill(rough, mask)
webp("out_suit_color.webp", srgb(np.clip(out, 0, 1))[..., ::-1] * 255, 86)
nm1 = cv2.resize(nm, (S // 2, S // 2), interpolation=cv2.INTER_AREA)
nm1 /= np.linalg.norm(nm1, axis=2, keepdims=True)
webp("out_suit_normal.webp", (nm1 * 0.5 + 0.5)[..., ::-1] * 255, 90)
o1 = np.stack([AO, rough, cover], -1)
o1 = cv2.resize(o1.astype(np.float32), (S // 2, S // 2), interpolation=cv2.INTER_AREA)
webp("out_suit_orm.webp", o1[..., ::-1] * 255, 86)
np.savez("suit_mesh.npz", V=V, N=N, U=U, T=T, comp=comp)
cv2.imwrite(
    "/tmp/suit_c.jpg",
    np.hstack(
        [
            cv2.resize(
                srgb(np.clip(out, 0, 1))[..., ::-1] * 255,
                (1000, 1000),
                interpolation=cv2.INTER_AREA,
            ),
            cv2.resize(
                (nm * 0.5 + 0.5)[..., ::-1] * 255, (1000, 1000), interpolation=cv2.INTER_AREA
            ),
        ]
    ),
)
