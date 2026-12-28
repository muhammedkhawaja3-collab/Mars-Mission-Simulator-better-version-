"""How open the sky is at every texel of the assembled ship -> kit_ao.npz."""

import time

import cv2
import numpy as np
from kitgeo import *
from tex import raster, spill
import ao

# ---- where every texel sits on the assembled ship, and how open the sky is there ----
G = parts()
Y = dict(bus=0, halo=5.69, ihab=13.62, fins=13.62, arm=5.69, erm=21.30)


def moved(g, y):
    return dict(P=g["P"] + [0, y, 0], N=g["N"], U=g["U"], T=g["T"])


stackP = [moved(G[k], Y[k]) for k in Y]
lockP = [dict(G["lock"], P=G["lock"]["P"] + [200, 0, 0])]
wingP = [dict(G["wing"], P=G["wing"]["P"] + [400, 0, 0])]


def cat(L_):
    off = 0
    T = []
    for g in L_:
        T.append(g["T"] + off)
        off += len(g["P"])
    return (
        np.concatenate([g["P"] for g in L_]),
        np.concatenate([g["N"] for g in L_]),
        np.concatenate([g["U"] for g in L_]),
        np.concatenate(T),
    )


OV, _, _, OT = cat(stackP + lockP + wingP)
solo = [
    take([n], PARTS[k][1])
    for k, n in (
        ("bus", "Maxar_PPE.001"),
        ("halo", "NG_HALO.001"),
        ("ihab", "I-Hab"),
        ("erm", "ERMXL_LoRes"),
    )
]
for g, k in zip(solo, ("bus", "halo", "ihab", "erm")):
    g["P"] = g["P"] + [0, Y[k], 0]
nds = take([A + ".002", H + ".002"], PARTS["halo"][1])
nds["P"] += [0, Y["halo"], 0]
pas = take([Q + ".001"], PARTS["ihab"][1])
pas["P"] += [0, Y["ihab"], 0]
al = take(["Airlock"], PARTS["lock"][1])
al["P"] += [200, 0, 0]
P_, N_, U_, T_ = cat(
    solo + [moved(G["fins"], Y["fins"]), moved(G["arm"], Y["arm"]), nds, pas, al] + wingP
)
w, h = 2048, 1536
att, mask, tri = raster(U_, np.concatenate([P_, N_], 1), T_, w, h)
print("covered", mask.mean().round(3))
p, n = att[..., :3], att[..., 3:]
n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
t = time.time()
a = np.ones((h, w), np.float32)
near = ao.bake(OV, OT, p[mask], n[mask], 56, 1.1, 0.006)
a[mask] = near
print("sky baked", round(time.time() - t), "s mean", near.mean().round(3))
a = spill(a, mask)
a = cv2.GaussianBlur(a, (0, 0), 0.7)
np.savez_compressed("kit_ao.npz", a=(a * 255).astype(np.uint8), p=p.astype(np.float16), mask=mask)
