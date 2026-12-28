"""Models engines, capsule, lander and legs, lays out their textures -> parts.blend."""

from lander import *

reset()
M = lander_mats(extra_mats(make()))
objs = []
GL = M["glass"].m


def make_part(name, fn):
    OBJ.clear()
    fn()
    o = join(name)
    objs.append(o)
    return o


make_part("rl10", lambda: rl10(M))
make_part("ntr", lambda: ntr(M))
make_part("methv", lambda: meth(M, 1.18, 2.9, True))
make_part("meths", lambda: meth(M, 0.62, 1.6, False))
make_part("capsule", lambda: capsule(M))
make_part("pod", lambda: pod(M))
make_part("descent", lambda: descent(M))
make_part("leg", lambda: leg(M))
make_part("eng8", lambda: small_engine(M, (0, 0, 0)))
for i, o in enumerate(objs):
    o.location = (i * 40, 0, 0)
bpy.context.view_layer.update()
dens = dict(
    rl10=1.15,
    ntr=0.95,
    methv=0.95,
    meths=1.15,
    capsule=0.80,
    pod=1.5,
    descent=0.62,
    leg=0.95,
    eng8=1.2,
)
unwrap(objs, dens)
A = 0
for o in objs:
    a = arrays(o)
    T = a["T"]
    u = a["U"][T]
    p = a["P"][T]
    a2 = area2(u)
    a3 = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1).sum() / 2
    A += a2
    print(
        o.name, "texels per metre at 4096:", round(4096 * math.sqrt(a2 / a3)), "share", round(a2, 3)
    )
print("fill", round(A, 3))
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath("parts.blend"))
