import ctypes, numpy as np, os, cv2
from scipy.ndimage import distance_transform_edt

L = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), "libraster.so"))
P = lambda a, t: a.ctypes.data_as(ctypes.POINTER(t))


def raster(uv, att, T, w, h):
    uv = np.ascontiguousarray(uv, np.float32)
    att = np.ascontiguousarray(att, np.float32)
    T = np.ascontiguousarray(T, np.int32)
    k = att.shape[1]
    o = np.zeros((h, w, k), np.float32)
    m = np.zeros((h, w), np.uint8)
    tri = np.full((h, w), -1, np.int32)
    L.raster(
        P(uv, ctypes.c_float),
        P(att, ctypes.c_float),
        k,
        P(T, ctypes.c_int),
        len(T),
        w,
        h,
        P(o, ctypes.c_float),
        P(m, ctypes.c_ubyte),
        P(tri, ctypes.c_int),
    )
    return o, m.astype(bool), tri


def spill(a, mask, reach=None):
    """Fills the gaps between islands with the nearest drawn value."""
    d, i = distance_transform_edt(~mask, return_indices=True)
    return a[i[0], i[1]]


def hash3(i, seed):
    i = i.astype(np.int64)
    n = (
        i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 2147483647 + seed * 1274126177
    ) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def noise3(p, seed=0):
    i = np.floor(p)
    f = p - i
    i = i.astype(np.int64)
    f = f * f * (3 - 2 * f)
    r = 0
    for x in (0, 1):
        for y in (0, 1):
            for z in (0, 1):
                r = r + hash3(i + np.array([x, y, z]), seed) * np.where(
                    x, f[..., 0], 1 - f[..., 0]
                ) * np.where(y, f[..., 1], 1 - f[..., 1]) * np.where(z, f[..., 2], 1 - f[..., 2])
    return r.astype(np.float32)


def fbm3(p, n, seed=0, gain=0.5, lac=2.03):
    a = 0.5
    s = 0
    t = 0
    for k in range(n):
        s = s + a * noise3(p * (lac**k) + k * 17.3, seed + k)
        t += a
        a *= gain
    return s / t


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def srgb(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)


def lin(c):
    c = np.asarray(c, np.float32)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def webp(path, a, q=88):
    cv2.imwrite(path, np.clip(np.round(a), 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])
    print(path, a.shape, os.path.getsize(path) // 1024, "KB")
