"""Packs the parts modelled in Blender: full and light detail -> parts.bin / parts.json (same format as kit)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))
import numpy as np, json, sys

SET = sys.argv[1] if len(sys.argv) > 1 else "parts"
from simp import simplify, weld, compact

Z = np.load(f"{SET}_mesh.npz")
NAMES = dict(
    parts=("rl10", "ntr", "methv", "meths", "capsule", "pod", "descent", "leg", "eng8"),
    site=("lock", "plant", "mast", "array", "crates", "saddle", "tower", "casters", "platform"),
)[SET]
G = {
    n: dict(P=Z[n + "_P"], N=Z[n + "_N"], U=Z[n + "_U"], T=Z[n + "_T"], glass=Z[n + "_glass"])
    for n in NAMES
}


def panes(g):
    """Window glass as panes of their own: texture position = metres from the middle of the pane, plus 0.5."""
    T = g["T"][g["glass"]]
    if not len(T):
        return None
    key = np.round(g["P"][T].reshape(-1, 3) * 500).astype(int)
    _, ids = np.unique(key, axis=0, return_inverse=True)
    ids = ids.reshape(-1, 3)
    par = np.arange(ids.max() + 1)

    def f(i):
        while par[i] != i:
            par[i] = par[par[i]]
            i = par[i]
        return i

    for a, b, c in ids:
        par[f(a)] = f(b)
        par[f(b)] = f(c)
    root = np.array([f(i) for i in ids[:, 0]])
    keep = []
    P, N, U, TT = [], [], [], []
    off = 0
    for r in np.unique(root):
        t = T[root == r]
        v = g["P"][t]
        n = np.cross(v[:, 1] - v[:, 0], v[:, 2] - v[:, 0])
        nn = g["N"][t].mean((0, 1))
        area = np.linalg.norm(n, axis=1)
        c0 = v.reshape(-1, 3)
        c0 = (c0.min(0) + c0.max(0)) / 2
        out = c0 * [1, 0, 1]
        u = n / np.maximum(area, 1e-12)[:, None]
        big = np.argsort(-area)[:40]
        m = np.array(
            [[(area * ((u @ x) > 0.98)).sum(), (area * ((u @ -x) > 0.98)).sum()] for x in u[big]]
        )
        i = np.argmax(m.max(1))
        if m[i].max() / 2 < 0.05:
            keep.append(t)
            continue  # a lens or a screen, not a window: stays dark glass
        nn = u[big[i]] * (1 if u[big[i]] @ out > 0 else -1)
        s = 1 if (area * ((u @ nn) > 0.98)).sum() > 0.9 * (area * ((u @ -nn) > 0.98)).sum() else -1
        sel = (u @ nn) * s > 0.98
        t = t[sel][:, ::s]
        v = g["P"][t]  # the outer face only (turned round where it was modelled facing in)
        nn /= np.linalg.norm(nn)
        v = v.reshape(-1, 3)
        c = (v.min(0) + v.max(0)) / 2
        tx = np.cross([0, 1, 0], nn)
        tx /= np.linalg.norm(tx)
        ty = np.cross(nn, tx)
        d = v - c
        P.append(v)
        N.append(np.repeat(nn[None], len(v), 0))
        U.append(np.stack([0.5 + d @ tx, 0.5 + d @ ty], 1))
        TT.append(np.arange(len(v)).reshape(-1, 3) + off)
        off += len(v)
        print(
            "   pane",
            len(t),
            "tris at",
            c.round(2),
            "n",
            nn.round(2),
            "half",
            abs(d @ tx).max().round(2),
            abs(d @ ty).max().round(2),
        )
    return dict(
        P=np.concatenate(P),
        N=np.concatenate(N),
        U=np.concatenate(U),
        T=np.concatenate(TT),
        raw=True,
    ), keep


for n in dict(parts=("capsule", "descent"), site=("lock",))[SET]:
    print(n)
    q, keep = panes(G[n])
    G[n]["T"] = np.concatenate([G[n]["T"][~G[n]["glass"]]] + keep)
    G[n + "Glass"] = q
FULL = dict(
    lock=16000,
    plant=12000,
    mast=4500,
    array=1250,
    crates=3600,
    saddle=2600,
    tower=1496,
    casters=1800,
    platform=6000,
    rl10=9000,
    ntr=11000,
    methv=8000,
    meths=6000,
    capsule=11000,
    pod=2400,
    descent=24000,
    leg=4000,
    eng8=2200,
)
LIGHT = dict(
    lock=4500,
    plant=3200,
    mast=1500,
    array=420,
    crates=1100,
    saddle=800,
    tower=620,
    casters=560,
    platform=2200,
    rl10=2000,
    ntr=2600,
    methv=1900,
    meths=1400,
    capsule=3000,
    pod=600,
    descent=6000,
    leg=1200,
    eng8=600,
)


def flip(P, N, T):
    c = P[T]
    f = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    bad = (f * N[T].mean(1)).sum(1) < 0
    T = T.copy()
    T[bad] = T[bad][:, ::-1]
    return T, bad.mean()


buf = b""
meta = dict(parts={})
tot = [0, 0]


def put(a):
    global buf
    buf += b"\0" * ((-len(buf)) % 4)
    o = len(buf)
    buf += np.ascontiguousarray(a).tobytes()
    return [o, a.size]


for k, g in G.items():
    P, N, U, T, _ = weld(g["P"], g["N"], g["U"], g["T"])
    T, bad = flip(P, N, T)
    raw = "raw" in g
    lods = (
        [T]
        if raw
        else simplify(
            [
                dict(
                    P=P,
                    N=N,
                    U=U,
                    T=T,
                    targets=[min(len(T), FULL[k]), min(len(T), LIGHT[k])],
                    error=0.05,
                    wn=0.06,
                    wu=0.2,
                )
            ]
        )[0][0]
    )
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
        f"{k:12s} {len(T):6d} -> {[o['tris'] for o in out]} verts {[o['verts'] for o in out]} flipped {bad:.2f}"
    )
open(SET + ".bin", "wb").write(buf)
json.dump(meta, open(SET + ".json", "w"))
print("total", tot, SET + ".bin", len(buf) // 1024, "KB")
