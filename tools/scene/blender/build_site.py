"""Models what stands at the base and in the assembly hall -> site.blend."""

from sitekit import *
from mats import make

reset()
M = site_mats(lander_mats(extra_mats(make())))
objs = []
for n, fn in PARTS.items():
    OBJ.clear()
    fn(M)
    objs.append(join(n))
for i, o in enumerate(objs):
    o.location = (i * 40, 0, 0)
bpy.context.view_layer.update()
unwrap(
    objs,
    dict(
        lock=1.35,
        plant=0.85,
        mast=0.95,
        array=0.75,
        crates=0.95,
        saddle=0.5,
        tower=0.42,
        casters=0.8,
        platform=0.5,
    ),
)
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
        o.name,
        "texels per metre at 3072:",
        round(3072 * math.sqrt(a2 / a3)),
        "share",
        round(a2, 3),
        "triangles",
        len(T),
    )
print("fill", round(A, 3))
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath("site.blend"))
