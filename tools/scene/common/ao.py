import ctypes, numpy as np, os

L = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), "libao.so"))
f = ctypes.POINTER(ctypes.c_float)
i = ctypes.POINTER(ctypes.c_int)


def bake(V, T, P, N, rays=64, reach=1.0, bias=0.002):
    V = np.ascontiguousarray(V, np.float32)
    T = np.ascontiguousarray(T, np.int32)
    P = np.ascontiguousarray(P, np.float32)
    N = np.ascontiguousarray(N, np.float32)
    o = np.empty(len(P), np.float32)
    L.bake(
        V.ctypes.data_as(f),
        len(V),
        T.ctypes.data_as(i),
        len(T),
        P.ctypes.data_as(f),
        N.ctypes.data_as(f),
        len(P),
        rays,
        ctypes.c_float(reach),
        ctypes.c_float(bias),
        o.ctypes.data_as(f),
    )
    return o
