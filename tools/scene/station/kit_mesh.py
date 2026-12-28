"""Packs the Gateway hardware: every module at full and light detail -> kit.bin / kit.json."""

import json

import numpy as np
from kitgeo import *
from simp import simplify, weld, compact

G = parts()
# the windows of the viewing corridor become panes of their own, with a room behind the glass
import cv2, glob

e = G["erm"]
tex = {
    TILES.index(k): cv2.imread(glob.glob(f"gw/{k}_BaseColor*")[0])[..., 2::-1]
    for k in ("ERMXL_main", "ERMXL_aux")
}
mid = e["U"][e["T"]].mean(1)
t = (np.floor(mid[:, 1] * ROWS) * COLS + np.floor(mid[:, 0] * COLS)).astype(int)
q = np.array(
    [
        tex[k][int((m[1] * ROWS % 1) * 1023), int((m[0] * COLS % 1) * 1023)]
        if k in tex
        else [0, 0, 0]
        for m, k in zip(mid, t)
    ]
).astype(int)
glass = q[:, 2] - q[:, 0] > 50
pt = e["T"][glass]
e["T"] = e["T"][~glass]
# group the glass triangles by window and store the place on the pane (metres) as its texture position
p = e["P"][pt]
ang = np.arctan2(p[..., 2].mean(1), p[..., 0].mean(1))
order = np.argsort(ang)
groups = [[order[0]]]
for a, b in zip(order, order[1:]):
    if ang[b] - ang[a] > 0.18:
        groups.append([])
    groups[-1].append(b)
if len(groups) > 1 and ang[order[0]] + 2 * np.pi - ang[order[-1]] < 0.18:
    groups[0] = groups.pop() + groups[0]
PP, PN, PU, PT = [], [], [], []
off = 0
for g in groups:
    v = p[g].reshape(-1, 3)
    a = np.arctan2(np.sin(ang[g]).mean(), np.cos(ang[g]).mean())
    n = np.array([np.cos(a), 0, np.sin(a)])
    tx = np.cross([0, 1, 0], n)
    c = np.array([0, (v[:, 1].min() + v[:, 1].max()) / 2, 0]) + n * (v @ n).mean()
    u = (v - c) @ tx
    w = v[:, 1] - c[1]
    print(
        "window at",
        round(np.degrees(a)),
        "tris",
        len(g),
        "half size",
        abs(u).max().round(2),
        abs(w).max().round(2),
    )
    PP.append(v)
    PN.append(np.repeat(n[None], len(v), 0))
    PU.append(np.stack([0.5 + u, 0.5 + w], 1))
    PT.append(np.arange(len(v)).reshape(-1, 3) + off)
    off += len(v)
G["ermGlass"] = dict(
    P=np.concatenate(PP), N=np.concatenate(PN), U=np.concatenate(PU), T=np.concatenate(PT), raw=True
)
# one wing: the boom along +x, cells facing +z
w = G["wing"]
w["P"] = w["P"] * [1, 1, -1]
w["N"] = w["N"] * [1, 1, -1]
right = w["P"][w["T"]][..., 0].mean(1) > 0
w["T"] = w["T"][right]
# the lander's cabin is the airlock without the small lock underneath
c = G.pop("lock")
low = c["P"][c["T"]][..., 1].min(1) < -1.56
c["T"] = c["T"][~low]
G["cabin"] = c
LIGHT = dict(
    bus=3400,
    halo=6200,
    ihab=5200,
    fins=300,
    erm=2300,
    arm=700,
    port=500,
    cabin=4600,
    wing=420,
    ermGlass=10**6,
)
FULL = dict(halo=19000, cabin=15000, ihab=16500)


def flip(P, N, T):  # winding must agree with the normals
    c = P[T]
    f = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    bad = (f * N[T].mean(1)).sum(1) < 0
    T = T.copy()
    T[bad] = T[bad][:, ::-1]
    return T, bad.mean()


buf = b""
meta = dict(parts={})


def put(a):
    global buf
    buf += b"\0" * ((-len(buf)) % 4)
    o = len(buf)
    buf += np.ascontiguousarray(a).tobytes()
    return [o, a.size]


tot = [0, 0]
for k, g in G.items():
    U = g["U"].copy()
    if "raw" not in g:
        U[:, 1] = 1 - U[:, 1]
    P, N, U, T, _ = weld(g["P"], g["N"], U, g["T"])
    T, bad = flip(P, N, T)
    full = min(len(T), FULL.get(k, 10**7))
    light = min(len(T), LIGHT[k])
    lods = (
        [T]
        if k == "ermGlass"
        else simplify(
            [dict(P=P, N=N, U=U, T=T, targets=[full, light], error=0.03, wn=0.08, wu=0.25)]
        )[0][0]
    )
    if k != "ermGlass" and full == len(T):
        lods[0] = T
    out = []
    for i, l in enumerate(lods):
        t2, (p2, n2, u2) = compact(l, P, N, U)
        lo = p2.min(0)
        st = (p2.max(0) - lo) / 65535
        q = np.round((p2 - lo) / np.maximum(st, 1e-9)).astype(np.uint16)
        q = np.concatenate([q, np.zeros((len(q), 1), np.uint16)], 1)
        nb = np.round(
            np.concatenate(
                [
                    n2 / np.maximum(np.linalg.norm(n2, axis=1, keepdims=True), 1e-6),
                    np.zeros((len(q), 1)),
                ],
                1,
            )
            * 127
        ).astype(np.int8)
        assert len(p2) < 65536, k
        out.append(
            dict(
                verts=len(p2),
                tris=len(t2),
                lo=lo.round(5).tolist(),
                step=st.tolist(),
                pos=put(q),
                nor=put(nb),
                uv=put(np.round(np.clip(u2, 0, 1) * 65535).astype(np.uint16)),
                index=put(t2.astype(np.uint16)),
            )
        )
        tot[i] += len(t2)
    meta["parts"][k] = out
    print(
        f"{k:6s} {len(T):6d} -> {[o['tris'] for o in out]} verts {[o['verts'] for o in out]} flipped {bad:.2f} lo {np.round(P.min(0), 2)} hi {np.round(P.max(0), 2)}"
    )
open("kit.bin", "wb").write(buf)
json.dump(meta, open("kit.json", "w"))
print("total", tot, "kit.bin", len(buf) // 1024, "KB")
