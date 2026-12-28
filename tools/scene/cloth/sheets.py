"""Two sheets: crumpled foil (foil.npy) and a blanket pinned at even spots (pins0.npy).

The simulation in cloth.c gives the big folds, `crumple` the sharp creases between them.
"""

import ctypes
import os

import cv2
import numpy as np
from cloth import height, pnoise, sheet
from scipy.ndimage import gaussian_filter, map_coordinates

HERE = os.path.dirname(os.path.abspath(__file__))
ROCK = ctypes.CDLL(os.path.join(HERE, "..", "rock", "librock.so"))
N = 512


def tile_noise(cells, seed):
    """Noise that repeats without a seam, `cells` across the sheet."""
    out = np.empty((N, N), np.float32)
    pointer = out.ctypes.data_as(ctypes.POINTER(ctypes.c_float))
    ROCK.tile_fbm(N, cells, 1, ctypes.c_float(0.5), seed, pointer)
    return out


def warp(a, wx, wy):
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    return map_coordinates(a, [y + wy, x + wx], order=1, mode="grid-wrap")


def crumple(seed, cells, octaves, gain, bend):
    """Folds in all directions: sharp creases between flat facets, big ones first."""
    h = 0
    a = 1.0
    for o in range(octaves):
        k = cells * 2**o
        amp = N / k
        q = tile_noise(k, seed + o * 17)
        q2 = tile_noise(max(2, k // 2), seed + o * 17 + 5)
        q = warp(
            q,
            tile_noise(k, seed + 90 + o) * amp * bend,
            tile_noise(k, seed + 190 + o) * amp * bend,
        )
        ridge = 1 - np.abs(q) * 2.2 - np.abs(q2) * 0.6
        h = h + a * ridge * amp * 0.5
        a *= gain
    return gaussian_filter(h.astype(np.float32), 1.0, mode="wrap")


def loose_pins(n):
    """Foil: held at 46 random spots."""
    m = np.zeros((n, n), np.uint8)
    for x, y in np.random.default_rng(5).random((46, 2)):
        m[int(y * n) % n, int(x * n) % n] = 1
        m[(int(y * n) + 1) % n, int(x * n) % n] = 1
    return m


def even_pins(n, count=4, radius=0.035):
    """Blanket: held by round fasteners, four by four."""
    m = np.zeros((n, n), np.uint8)
    s = n / count
    yy, xx = np.mgrid[0:n, 0:n]
    for a in range(count):
        for b in range(count):
            dx = (xx - (a + 0.5) * s + n / 2) % n - n / 2
            dy = (yy - (b + 0.5) * s + n / 2) % n - n / 2
            m[dx * dx + dy * dy < max(radius * s, 1.01) ** 2] = 1
    return m


def main():
    folds = sheet(
        loose_pins,
        lambda n: 0.045 + 0.05 * pnoise(n, 8, 7),
        push=0.0,
        bend=0.05,
        floorz=-9,
        seed=9,
    )
    foil = crumple(7, 7, 4, 0.62, 0.6) * 0.17 + height(folds) * 0.25
    np.save("foil.npy", foil.astype(np.float32))
    quilt = sheet(
        even_pins,
        lambda n: 0.006 + 0.014 * pnoise(n, 8, 3),
        push=0.0004,
        bend=0.08,
        floorz=0,
        seed=3,
        its=(900, 900, 600, 350),
    )
    creases = crumple(11, 9, 3, 0.6, 0.5)
    blanket = height(quilt) + creases * 0.57 / creases.std()
    np.save("pins0.npy", blanket.astype(np.float32))
    both = np.hstack([(h - h.min()) / np.ptp(h) * 255 for h in (foil, blanket)])
    cv2.imwrite("preview_cloth.jpg", both.astype(np.uint8))


if __name__ == "__main__":
    main()
