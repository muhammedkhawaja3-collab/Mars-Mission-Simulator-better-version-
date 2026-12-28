import json, numpy as np


def load(base):
    L = json.load(open(base + ".json"))
    B = open(base + ".bin", "rb").read()
    out = []
    for m in L:
        g = lambda k, t, n: (
            np.frombuffer(B, t, m[k][1], m[k][0]).reshape(-1, n)
            if n > 1
            else np.frombuffer(B, t, m[k][1], m[k][0])
        )
        out.append(
            {
                **m,
                "P": g("pos", np.float32, 3),
                "N": g("nor", np.float32, 3),
                "U": g("uv", np.float32, 2),
                "I": g("idx", np.uint32, 3),
            }
        )
    return out
