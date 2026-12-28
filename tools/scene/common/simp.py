import json, os, subprocess, tempfile, numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))


def simplify(meshes):
    """meshes: [{P,N,U,T,targets,...}] -> list of lists of index arrays"""
    chunks = []
    off = 0
    L = []

    def put(a):
        nonlocal off
        b = np.ascontiguousarray(a).tobytes()
        o = off
        chunks.append(b)
        off += len(b)
        return [o, a.size]

    for m in meshes:
        L.append(
            {
                **{k: v for k, v in m.items() if k not in "PNUT"},
                "pos": put(m["P"].astype(np.float32)),
                "nor": put(m["N"].astype(np.float32)),
                "uv": put(m["U"].astype(np.float32)),
                "idx": put(m["T"].astype(np.uint32)),
            }
        )
    D_ = tempfile.mkdtemp()
    open(D_ + "/s.json", "w").write(json.dumps(L))
    open(D_ + "/s.bin", "wb").write(b"".join(chunks))
    r = subprocess.run(
        ["node", HERE + "/simplify.mjs", D_ + "/s.json", D_ + "/s.bin", D_ + "/s.out"],
        capture_output=True,
        text=True,
    )
    if r.returncode:
        raise SystemExit(r.stderr[-2000:])
    meta = json.loads(r.stdout)
    D = np.fromfile(D_ + "/s.out", np.uint32)
    out = []
    o = 0
    for res in meta:
        l = []
        for n, e in res:
            l.append(D[o : o + n].reshape(-1, 3))
            o += n
        out.append(l)
    return out, meta


def weld(P, N, U, T, extra=(), pq=1e5, nq=60, uq=8192):
    k = np.concatenate([np.round(P * pq), np.round(N * nq), np.round(U * uq)], 1).astype(np.int64)
    u, i, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    T = inv[T]
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    return P[i], N[i], U[i], T, [e[i] for e in extra]


def compact(T, *arrs):
    u, inv = np.unique(T, return_inverse=True)
    return inv.reshape(T.shape), [a[u] for a in arrs]
