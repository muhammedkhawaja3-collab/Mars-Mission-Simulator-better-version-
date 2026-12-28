"""One set of textures for all Gateway hardware: colour (alpha = cut-outs), normal, and occlusion/roughness/metal."""

import numpy as np, cv2, glob, time
from kitgeo import *
from tex import raster, spill, fbm3, noise3, ss, srgb, lin, webp
import ao

SRC = dict(
    PPE_main="PPE_main",
    PPE_aux="PPE_array",
    HALO_main="HALO_main",
    HALO_aux="HALO_aux",
    iHab_main="iHAB_main",
    iHab_aux="iHAB_aux",
    ERMXL_main="ERMXL_main",
    ERMXL_aux="ERMXL_aux",
    NDS_ports="NDS_ports",
    DSXR="DSXR",
    ALM_main="ALM_main",
    ALM_aux="ALM_aux",
)


def get(t, k):
    q = cv2.imread(glob.glob(f"gw/{SRC[t]}_{k}*")[0], -1)
    return (
        (q / 257.0).round().astype(np.uint8) if q.dtype == np.uint16 else q
    )  # some maps come with 16 bits


col = np.zeros((3072, 4096, 3), np.uint8)
alpha = np.full((3072, 4096), 255, np.uint8)
nor = np.zeros_like(col)
mr = np.zeros_like(col)
for i, t in enumerate(TILES):
    y, x = (i // COLS) * 1024, (i % COLS) * 1024
    s = np.s_[y : y + 1024, x : x + 1024]
    c = get(t, "BaseColor")
    if t == "DSXR":  # paint out the wordmark on the arm
        red = ((c[..., 2].astype(int) - c[..., 1]) > 40).astype(np.uint8)
        red[:, 120:] = 0
        red = cv2.dilate(red, np.ones((7, 7)))
        c[..., :3] = cv2.inpaint(c[..., :3].copy(), red, 5, cv2.INPAINT_TELEA)
    if t == "HALO_main":
        c[720:748, 586:636, :3] = c[752, 600, :3]  # and a small maker's mark
    col[s] = c[..., :3][..., ::-1]
    nor[s] = get(t, "Normal")[..., :3][..., ::-1]
    mr[s] = get(t, "Metallic")[..., :3][..., ::-1]
    if c.shape[2] == 4:
        alpha[s] = c[..., 3]

z = np.load("kit_ao.npz")
a = z["a"].astype(np.float32) / 255
p = z["p"].astype(np.float32)
mask = z["mask"]
p = np.nan_to_num(p)
up = lambda q: cv2.resize(q, (4096, 3072), interpolation=cv2.INTER_LINEAR)
A = up(a)
c = lin(col / 255.0).astype(np.float32)
y = c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
sat = (c.max(-1) - c.min(-1)) / np.maximum(c.max(-1), 1e-4)
# whites: painted metal and glass cloth reflect about 70 %, not 95 %
c *= (0.80 - 0.06 * ss(0.5, 0.95, y))[..., None]
# the red edging of the solar blankets is Kapton film: amber, half see-through
yy, xx = np.mgrid[0:3072, 0:4096]
arr = (yy < 1024) & (xx >= 1024) & (xx < 2048)
red = arr & (c[..., 0] > 0.35) & (c[..., 2] < 0.12)
c[red] = c[red] * np.array([0.42, 0.95, 1.0]) + np.array([0, 0.012, 0.010])
# the back of a roll-out array is a golden glass-and-polyimide blanket, not orange paint
w = (arr * ss(1.6, 3.2, c[..., 0] / np.maximum(c[..., 2], 1e-3)) * ss(0.03, 0.09, c[..., 0]))[
    ..., None
].astype(np.float32)
c = c * (1 - w) + c * np.array([1.12, 2.5, 3.9], np.float32) * w
# age and handling: each spot a little different, streaks, a faint yellowing where the Sun bakes the cloth
q = cv2.resize(spill(p, mask), (2048, 1536))
big = fbm3(q * 1.7, 4, 5)
fine = fbm3(q * 13, 3, 9)
t = up((big - 0.5) * 0.16 + (fine - 0.5) * 0.09)
c *= (1 + t)[..., None]
warm = up(ss(0.52, 0.75, fbm3(q * 0.9, 3, 21))) * ss(0.35, 0.7, y) * (sat < 0.12)
c *= 1 - warm[..., None] * np.array([0.02, 0.045, 0.10])
c *= (0.62 + 0.38 * A)[..., None]  # grime and lost light in the corners
rough = mr[..., 1] / 255.0
metal = mr[..., 2] / 255.0
rough = np.clip(rough * (1 + t * 0.8), 0.05, 1)
out = np.concatenate([srgb(np.clip(c, 0, 1)) * 255, alpha[..., None].astype(np.float32)], -1)
cv2.imwrite(
    "kit_color.webp",
    np.clip(np.round(out[..., [2, 1, 0, 3]]), 0, 255).astype(np.uint8),
    [cv2.IMWRITE_WEBP_QUALITY, 86],
)
import os

print("colour", os.path.getsize("kit_color.webp") // 1024, "KB")
n = nor[..., ::-1].copy()
# mirror tiles: real ones sit within a degree of flat
for x0, y0, x1, y1 in (
    (2870, 1035, 3066, 1212),
    (2652, 1310, 2850, 1490),
    (2050, 1870, 2190, 2046),
    (2772, 1870, 3000, 2046),
    (3322, 1445, 3480, 1650),
):
    r = n[y0:y1, x0:x1].astype(np.float32)
    n[y0:y1, x0:x1] = np.array([255, 128, 128]) + (r - [255, 128, 128]) * 0.10
# boxes on the airlock whose faces were stored with one odd tilt each
r = n[2280:2990, 3060:3930].astype(np.float32)
m = cv2.blur(r, (9, 9))
sd = np.sqrt(np.maximum(cv2.blur(r * r, (9, 9)) - m * m, 0)).max(-1)
tilt = np.abs(m - [255, 128, 128]).max(-1)
odd = cv2.dilate(((sd < 3) & (tilt > 45)).astype(np.uint8), np.ones((13, 13))) > 0
r[odd] = [255, 128, 128]
n[2280:2990, 3060:3930] = r.astype(np.uint8)
b = cv2.bilateralFilter(n, 5, 7, 1.6)
b[np.abs(b.astype(np.int16) - [255, 128, 128]).max(-1) <= 3] = [255, 128, 128]
webp("kit_normal.webp", b, 84)
o = np.stack([A, rough, metal], -1)
o = cv2.resize(o, (2048, 1536), interpolation=cv2.INTER_AREA)
webp("kit_orm.webp", (o * 255)[..., ::-1], 84)
cv2.imwrite(
    "preview_kitcol.jpg",
    cv2.resize(out[..., [2, 1, 0]].astype(np.uint8), (2048, 1536), interpolation=cv2.INTER_AREA),
)
cv2.imwrite("preview_kitorm.jpg", (o * 255)[..., ::-1])
