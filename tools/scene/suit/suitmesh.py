"""Bones and lighter versions of the suit; writes crew.bin / crew.json."""

import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))
from simp import *

z = np.load("suit_mesh.npz")
V, N, U, T, comp = z["V"], z["N"], z["U"], z["T"], z["comp"]
U = U.copy()
U[:, 1] = 1 - U[:, 1]
B = [
    "root",
    "torso",
    "thighL",
    "thighR",
    "shinL",
    "shinR",
    "footL",
    "footR",
    "armL",
    "armR",
    "foreL",
    "foreR",
    "handL",
    "handR",
]
rest = {
    "root": [0, 0.93, 0.0],
    "torso": [0, 1.02, 0],
    "thighL": [0.14, 0.90, 0.02],
    "shinL": [0.185, 0.52, 0.035],
    "footL": [0.21, 0.15, 0.02],
    "armL": [0.275, 1.47, 0.10],
    "foreL": [0.325, 1.285, 0.33],
    "handL": [0.305, 1.13, 0.50],
}
for k in list(rest):
    if k.endswith("L"):
        rest[k[:-1] + "R"] = [-rest[k][0], *rest[k][1:]]
parent = {
    "root": None,
    "torso": "root",
    "thighL": "root",
    "thighR": "root",
    "shinL": "thighL",
    "shinR": "thighR",
    "footL": "shinL",
    "footR": "shinR",
    "armL": "torso",
    "armR": "torso",
    "foreL": "armL",
    "foreR": "armR",
    "handL": "foreL",
    "handR": "foreR",
}
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
n = len(V)
W = np.zeros((n, len(B)), np.float32)
ix = {b: i for i, b in enumerate(B)}
x, y, zc = V.T
side = np.where(x > 0, "L", "R")


def add(mask, name, w):
    W[mask, ix[name]] += w[mask] if hasattr(w, "__len__") else w


one = np.ones(n)
for s in "LR":
    on = side == s
    g = 1 if s == "L" else -1
    k = ss(0.60, 0.44, y)  # knee
    leg = np.isin(comp, [6, 31]) & on
    add(leg, "thigh" + s, 1 - k)
    add(leg, "shin" + s, k)
    short = np.isin(comp, [4, 28, 8, 32]) & on
    h = ss(1.02, 0.88, y)
    add(short, "thigh" + s, h)
    add(short, "root", 1 - h)
    add(np.isin(comp, [5, 37]) & on, "shin" + s, one)
    boot = np.isin(comp, [7, 38]) & on
    a = ss(0.20, 0.10, y)
    add(boot, "foot" + s, a)
    add(boot, "shin" + s, 1 - a)
    e = np.array(rest["fore" + s])
    d = np.array(rest["hand" + s]) - e
    d /= np.linalg.norm(d)
    t = (V - e) @ d
    sl = np.isin(comp, [0, 41]) & on
    add(sl, "arm" + s, one)
    fo = np.isin(comp, [1, 40]) & on
    b = ss(-0.07, 0.05, t)
    c = ss(0.17, 0.225, t)
    add(fo, "arm" + s, 1 - b)
    add(fo, "fore" + s, b * (1 - c))
    add(fo, "hand" + s, b * c)
    to = (comp == 2) & on
    q = ss(0.235, 0.345, abs(x)) * ss(1.22, 1.36, y) * 0.85
    add(to, "arm" + s, q)
    W[to, ix["torso"]] += (1 - q)[to]
w = ss(1.0, 1.14, y)
br = comp == 10
W[br, ix["root"]] += (1 - w * 0.6)[br]
W[br, ix["torso"]] += (w * 0.6)[br]
rest_ = W.sum(1) < 1e-6
W[rest_, ix["torso"]] = 1
to = comp == 2
k = ss(1.16, 0.99, y) * 0.55
W[to, ix["root"]] += k[to] * W[to, ix["torso"]]
W[to, ix["torso"]] *= 1 - k[to]
W /= W.sum(1, keepdims=True)
P2, N2, U2, T2, (W2,) = weld(V, N, U, T, (W,))
(l0, l1), meta = (
    simplify([dict(P=P2, N=N2, U=U2, T=T2, targets=[13000, 3200], error=0.02, wn=0.15, wu=0.6)])[0][
        0
    ],
    None,
)
print("tris", len(T2), len(l0), len(l1))


def pack(P, N, U, W, T):
    T, (P, N, U, W) = compact(T, P, N, U, W)
    o = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, o, 1)
    w = w / w.sum(1, keepdims=True)
    wb = np.round(w * 255).astype(int)
    wb[:, 0] += 255 - wb.sum(1)
    return dict(P=P, N=N, U=U, J=o.astype(np.uint8), W=wb.astype(np.uint8), T=T)


def ball(c, r, nu, nv, wt):
    # a closed joint under the cloth, so no daylight shows between the parts when a leg swings
    a = np.linspace(0, 2 * np.pi, nu, endpoint=False)
    b = np.linspace(0, np.pi, nv + 1)
    n = np.array([[np.sin(v) * np.cos(u), np.cos(v), np.sin(v) * np.sin(u)] for v in b for u in a])
    t = []
    for i in range(nv):
        for k in range(nu):
            q = [i * nu + k, i * nu + (k + 1) % nu, (i + 1) * nu + (k + 1) % nu, (i + 1) * nu + k]
            if i:
                t.append([q[0], q[1], q[2]])
            if i < nv - 1:
                t.append([q[0], q[2], q[3]])
    p = n * r + c
    near = np.argmin(((V[comp == 10] - np.array(c)) ** 2).sum(1))
    uv = np.repeat(U[comp == 10][near][None], len(p), 0)
    w = np.zeros((len(p), len(B)), np.float32)
    for k, x in wt.items():
        w[:, ix[k]] = x
    m = n / np.array(r)
    return (
        p.astype(np.float32),
        (m / np.linalg.norm(m, axis=1, keepdims=True)).astype(np.float32),
        uv.astype(np.float32),
        w,
        np.array(t, np.int64),
    )


def joints(l, nu, nv):
    P, N, Uu, Ww, Tt = [P2], [N2], [U2], [W2], [l]
    off = len(P2)
    for s, g in (("L", 1), ("R", -1)):
        for c, r, wt in (
            ([0.128 * g, 0.895, 0.012], [0.118, 0.135, 0.128], {"root": 0.5, "thigh" + s: 0.5}),
            ([0.262 * g, 1.455, 0.115], [0.075, 0.085, 0.085], {"arm" + s: 1.0}),
        ):
            p, n, u, w, t = ball(np.array(c), np.array(r), nu, nv, wt)
            P.append(p)
            N.append(n)
            Uu.append(u)
            Ww.append(w)
            Tt.append(t + off)
            off += len(p)
    return [np.concatenate(q) for q in (P, N, Uu, Ww, Tt)]


buf = b""
meta = dict(
    bones=[dict(name=b, parent=ix[parent[b]] if parent[b] else -1, at=rest[b]) for b in B], lods=[]
)


def put(a):
    global buf
    buf += b"\0" * ((-len(buf)) % 4)
    o = len(buf)
    buf += a.tobytes()
    return [o, a.size]


for l, (nu, nv) in ((l0, (20, 12)), (l1, (10, 6))):
    m = pack(*joints(l, nu, nv))
    lo = m["P"].min(0)
    hi = m["P"].max(0)
    s = (hi - lo) / 65535
    q = np.round((m["P"] - lo) / s).astype(np.uint16)
    q = np.concatenate([q, np.zeros((len(q), 1), np.uint16)], 1)
    nb = np.round(np.concatenate([m["N"], np.zeros((len(q), 1))], 1) * 127).astype(np.int8)
    uu = np.round(np.clip(m["U"], 0, 1) * 65535).astype(np.uint16)
    meta["lods"].append(
        dict(
            verts=len(q),
            tris=len(m["T"]),
            lo=lo.tolist(),
            step=s.tolist(),
            pos=put(q),
            nor=put(nb),
            uv=put(uu),
            joint=put(m["J"]),
            weight=put(m["W"]),
            index=put(m["T"].astype(np.uint16)),
        )
    )
open("crew.bin", "wb").write(buf)
json.dump(meta, open("crew.json", "w"))
print("crew.bin", len(buf) // 1024, "KB")
