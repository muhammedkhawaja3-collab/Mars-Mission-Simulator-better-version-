"""Both sheets as one picture for the shader: tilt and shade -> cloth.webp."""

from cloth import *
from scipy.ndimage import gaussian_filter


def occl(h, r=(2, 5, 11, 22)):  # how much lower a spot lies than its surroundings
    o = 0
    for s in r:
        o = o + np.clip((gaussian_filter(h, s, mode="wrap") - h) / s, 0, None)
    return np.clip(1 - 0.55 * o, 0, 1)


P = np.load("pins0.npy")
F = np.load("foil.npy")
out = []
for h, k in ((P, 1.0), (F, 0.8)):
    n = normal(h, k)
    a = occl(h)
    print(
        "ao",
        a.min().round(2),
        a.mean().round(2),
        "slope",
        np.degrees(np.arccos(n[..., 2])).mean().round(1),
    )
    out.append(np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, a], -1))
im = np.hstack(out)
cv2.imwrite(
    "cloth.webp", np.round(im[..., ::-1] * 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90]
)
import os

print(im.shape, os.path.getsize("cloth.webp") // 1024, "KB")
