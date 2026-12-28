"""Colour, normal and occlusion/roughness/metal pictures for the Blender parts. Usage: pack_textures.py bake.npz outdir [aosize]"""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))
import numpy as np, cv2, sys, time, os
from tex import raster, spill, fbm3, ss, srgb, webp
import ao

src, out = sys.argv[1:3]
S = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
SET = sys.argv[4] if len(sys.argv) > 4 else "parts"
Z = np.load(f"{SET}_mesh.npz")
NAMES = dict(
    parts=("rl10", "ntr", "methv", "meths", "capsule", "pod", "descent", "leg", "eng8"),
    site=("lock", "plant", "mast", "array", "crates", "saddle", "tower", "casters", "platform"),
)[SET]
G = {n: {k: Z[f"{n}_{k}"] for k in "PNUT"} for n in NAMES}


def ry(p, a):
    c, s = np.cos(a), np.sin(a)
    return np.stack([p[:, 0] * c + p[:, 2] * s, p[:, 1], -p[:, 0] * s + p[:, 2] * c], 1)


cache = f"{SET}_ao{S}.npz"
if not os.path.exists(cache):
    a = np.ones((S, S), np.float32)
    done = np.zeros((S, S), bool)
    t = time.time()
    ang = [(i // 2) / 4 * 2 * np.pi + np.pi / 4 + (0.2 if i % 2 else -0.2) for i in range(8)]
    for n in NAMES:
        g = G[n]
        U = np.stack([g["U"][:, 0], 1 - g["U"][:, 1]], 1)
        att, mask, _ = raster(U, np.concatenate([g["P"], g["N"]], 1), g["T"], S, S)
        mask &= ~done
        V = [g["P"]]
        T = [g["T"]]
        if n in (
            "descent",
            "leg",
        ):  # the landing stage stands on its legs, with its engines in place
            for k in range(4):
                V.append(ry(G["leg"]["P"], k * np.pi / 2))
                T.append(G["leg"]["T"])
            for q in ang:
                V.append(G["eng8"]["P"] + [np.cos(q) * 3.1, 1.86, -np.sin(q) * 3.1])
                T.append(G["eng8"]["T"])
            if n == "leg":
                V.append(G["descent"]["P"])
                T.append(G["descent"]["T"])
        if n in ("lock", "plant", "mast", "array", "crates"):
            V.append(
                np.array(
                    [[-30, -0.01, -30], [30, -0.01, -30], [30, -0.01, 30], [-30, -0.01, 30]],
                    np.float32,
                )
            )
            T.append(np.array([[0, 2, 1], [0, 3, 2]]))  # the ground they stand on
        off = np.cumsum([0] + [len(v) for v in V[:-1]])
        V = np.concatenate(V)
        T = np.concatenate([x + o for x, o in zip(T, off)])
        p, q = att[..., :3][mask], att[..., 3:][mask]
        q = q / np.maximum(np.linalg.norm(q, axis=1, keepdims=True), 1e-6)
        r = dict(pod=0.35, eng8=0.4, meths=0.6).get(n, 0.9)
        a[mask] = ao.bake(V, T, p, q, 56, r, 0.004)
        done |= mask
        print(
            n,
            mask.sum(),
            "texels",
            a[mask].mean().round(3),
            round(time.time() - t),
            "s",
            flush=True,
        )
    a = spill(a, done)
    a = cv2.GaussianBlur(a, (0, 0), 0.7)
    np.savez_compressed(cache, a=(a * 255).astype(np.uint8), done=done)
z = np.load(cache)
a = z["a"].astype(np.float32) / 255
b = (
    np.load(src)
    if src.endswith(".npz")
    else {k: np.load(f"{src}_{k}.npy") for k in ("color", "rm", "normal")}
)
col = b["color"].astype(np.float32)
W = col.shape[0]
A = cv2.resize(a, (W, W), interpolation=cv2.INTER_LINEAR if W >= S else cv2.INTER_AREA)
c = np.clip(col * (0.68 + 0.32 * A)[..., None], 0, 1)
webp(f"{out}/{SET}_color.webp", srgb(c)[..., ::-1] * 255, 86)
rm = b["rm"].astype(np.float32)
o = np.stack([A, np.clip(rm[..., 1], 0.05, 1), np.clip(rm[..., 2], 0, 1)], -1)
h = min(W, 2048)
o = cv2.resize(o, (h, h), interpolation=cv2.INTER_AREA)
webp(f"{out}/{SET}_orm.webp", o[..., ::-1] * 255, 84)
n = np.clip(b["normal"].astype(np.float32) * 255, 0, 255).round().astype(np.uint8)[..., ::-1]
f = cv2.bilateralFilter(n, 5, 9, 1.6)
f[np.abs(f.astype(np.int16) - [255, 128, 128]).max(-1) <= 2] = [255, 128, 128]
webp(f"{out}/{SET}_normal.webp", f, 86)
cv2.imwrite(
    "preview_parts_sheet.jpg",
    cv2.resize(srgb(c)[..., ::-1] * 255, (1600, 1600), interpolation=cv2.INTER_AREA),
)
cv2.imwrite("preview_parts_nor.jpg", cv2.resize(f, (1600, 1600), interpolation=cv2.INTER_AREA))
