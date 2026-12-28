"""A sheet a little too big for its frame, pushed until it buckles into real folds (cloth.c does the work)."""

import ctypes, os, time

import cv2
import numpy as np

L = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), "libcloth.so"))
F = ctypes.POINTER(ctypes.c_float)


def relax(p, pin, ex, its, push, bend, floorz, seed):
    n = len(pin)
    p = np.ascontiguousarray(p, np.float32)
    pin = np.ascontiguousarray(pin, np.uint8)
    ex = np.ascontiguousarray(ex, np.float32)
    L.relax(
        p.ctypes.data_as(F),
        pin.ctypes.data_as(ctypes.POINTER(ctypes.c_ubyte)),
        ex.ctypes.data_as(F),
        n,
        its,
        ctypes.c_float(push),
        ctypes.c_float(bend),
        ctypes.c_float(floorz),
        seed,
    )
    return p


def pnoise(n, cells, seed):
    r = np.random.default_rng(seed).random((cells, cells), np.float32)
    k = np.pad(r, 3, mode="wrap")
    s = n // cells
    b = cv2.resize(k, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC)
    return b[3 * s : 3 * s + n, 3 * s : 3 * s + n]


def sheet(
    pinf, exf, n0=64, n1=512, its=(900, 900, 700, 500), push=0.002, bend=0.12, floorz=-0.2, seed=1
):
    n = n0
    p = np.zeros((n, n, 3), np.float32)
    p[..., 2] = np.random.default_rng(seed).random((n, n)) * 0.2
    k = 0
    while True:
        t = time.time()
        p = relax(p, pinf(n), exf(n), its[min(k, len(its) - 1)], push, bend, floorz, seed + k)
        print(
            n,
            "max height",
            p[..., 2].max().round(2),
            "mean",
            p[..., 2].mean().round(2),
            round(time.time() - t, 1),
            "s",
            flush=True,
        )
        if n == n1:
            return p
        q = np.pad(p, ((1, 1), (1, 1), (0, 0)), mode="wrap")
        q = cv2.resize(q, None, fx=2, fy=2, interpolation=cv2.INTER_LINEAR)[2:-2, 2:-2] * 2
        p = q
        n *= 2
        k += 1


def height(p):
    """Height above the flat frame at even steps (the sheet also slides sideways)."""
    from scipy.interpolate import griddata

    n = len(p)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    X = xx + p[..., 0]
    Y = yy + p[..., 1]
    pad = 8
    f = lambda a: np.pad(a, pad, mode="wrap")
    Xp = f(X)
    Yp = f(Y)
    gy, gx = np.mgrid[-pad : n + pad, -pad : n + pad]
    Xp += gx - np.pad(xx, pad, mode="wrap")
    Yp += gy - np.pad(yy, pad, mode="wrap")
    return griddata(
        (Xp.ravel(), Yp.ravel()), f(p[..., 2]).ravel(), (xx, yy), method="linear"
    ).astype(np.float32)


def normal(h, k):
    r = lambda a, b: np.roll(h, (a, b), (0, 1))
    dx = (r(0, -1) - r(0, 1)) * 0.5 + 0.25 * (r(1, -1) - r(1, 1) + r(-1, -1) - r(-1, 1))
    dy = (r(1, 0) - r(-1, 0)) * 0.5 + 0.25 * (r(1, 1) - r(-1, 1) + r(1, -1) - r(-1, -1))
    n = np.stack([-dx * k / 2, -dy * k / 2, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def shade(n, l=(0.5, 0.6, 0.62)):
    l = np.array(l) / np.linalg.norm(l)
    return np.clip(n @ l, 0, 1)
