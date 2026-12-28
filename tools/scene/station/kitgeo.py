"""Gateway modules in the ship's own frames. Ship frame: nose +Y, arrays along +-X, metres."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))

import numpy as np
from raw import load

# The model stands tilted in its file: these are its own axes.
W = np.array(
    [
        [0.9848078057, 0.0733869229, 0.1573783581],
        [-1.4e-7, 0.9063077725, -0.4226182747],
        [-0.1736478786, 0.4161977668, 0.8925389887],
    ]
)
L = load("gwmesh")
TILES = [
    "PPE_main",
    "PPE_aux",
    "HALO_main",
    "HALO_aux",
    "iHab_main",
    "iHab_aux",
    "ERMXL_main",
    "ERMXL_aux",
    "NDS_ports",
    "DSXR",
    "ALM_main",
    "ALM_aux",
]
COLS = 4
ROWS = 3


def stack(q, y0):
    return np.stack([q[:, 1], q[:, 2] - y0, q[:, 0]], 1)  # (y', z', x'): in line


def take(names, frame):
    P = []
    N = []
    U = []
    T = []
    off = 0
    for m in L:
        if m["name"] not in names or m["material"] == "Default" and m["tris"] < 1:
            continue
        k = m["material"].split(".")[0]
        k = "HALO_main" if k == "Default" else k
        t = TILES.index(k)
        u = m["U"].astype(np.float64)
        base = np.floor(np.median(u.reshape(-1, 3 if 0 else 2), 0) + 1e-6)
        u = np.clip(u - base, 0, 1)
        if m["material"] == "Default":
            u = np.full_like(u, 0.5)
            u[:] = [0.04, 0.60]
        uv = np.stack([(t % COLS + u[:, 0]) / COLS, (t // COLS + u[:, 1]) / ROWS], 1)
        p = m["P"].astype(np.float64) @ W
        n = m["N"].astype(np.float64) @ W
        P.append(frame(p))
        N.append(frame(n) - frame(n * 0))
        U.append(uv)
        T.append(m["I"].astype(np.int64) + off)
        off += len(p)
    return dict(P=np.concatenate(P), N=np.concatenate(N), U=np.concatenate(U), T=np.concatenate(T))


A = "NDS port active"
H = "NDS port active hatch"
Q = "NDS port passive"
Y0 = dict(bus=-5.69, halo=0.0, ihab=7.93)
ZC = 4.455  # where the radial ports of HALO sit
erm = lambda q: np.stack([q[:, 1], q[:, 0] - 2.27, -(q[:, 2] - ZC)], 1)
PARTS = {
    "bus": (["Maxar_PPE.001"], lambda q: stack(q, Y0["bus"])),
    "halo": (
        ["NG_HALO.001", A, H, A + ".002", H + ".002", A + ".001"],
        lambda q: stack(q, Y0["halo"]),
    ),
    "ihab": (
        ["I-Hab", Q + ".001", A + ".003", A + ".004", A + ".005", H + ".004", H + ".005"],
        lambda q: stack(q, Y0["ihab"]),
    ),
    "fins": (["I-Hab Radiator"], lambda q: stack(q, Y0["ihab"])),
    "erm": (["ERMXL_LoRes", Q, A + ".007", H + ".007"], erm),
    "arm": ([f"Big Arm_{i}" for i in range(1, 9)], lambda q: stack(q, Y0["halo"])),
    "port": ([A + ".001", H + ".001"], lambda q: stack(q, 7.03)),
    "lock": (
        ["Airlock", A + ".006", H + ".006"],
        lambda q: np.stack([q[:, 0] - 2.31, q[:, 1], q[:, 2] - 11.95], 1),
    ),
}


def parts():
    out = {k: take(n, f) for k, (n, f) in PARTS.items()}
    w = take(
        ["Maxar_PPE Array"], lambda q: np.stack([q[:, 1], q[:, 0], q[:, 2] + 2.725], 1)
    )  # x: boom, y: width, z: normal (left handed: fixed below)
    out["wing"] = w
    return out
