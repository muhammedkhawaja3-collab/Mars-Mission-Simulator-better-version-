"""Writes the meshes for the packer: dump.py parts|site -> parts_mesh.npz."""

from lib import *
import sys

SET = sys.argv[1] if len(sys.argv) > 1 else "parts"
NAMES = dict(
    parts=("rl10", "ntr", "methv", "meths", "capsule", "pod", "descent", "leg", "eng8"),
    site=("lock", "plant", "mast", "array", "crates", "saddle", "tower", "casters", "platform"),
)[SET]
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(f"{SET}.blend"))
out = {}
for i, n in enumerate(NAMES):
    o = bpy.data.objects[n]
    a = arrays(o)
    m = np.empty(len(o.data.polygons), np.int32)
    o.data.polygons.foreach_get("material_index", m)
    lt = np.empty(len(o.data.loop_triangles), np.int32)
    o.data.loop_triangles.foreach_get("polygon_index", lt)
    g = [k for k, x in enumerate(o.data.materials) if x and x.name.startswith("glass")]
    b = [k for k, x in enumerate(o.data.materials) if x and x.name.startswith("bolt")]
    for k, v in a.items():
        out[f"{n}_{k}"] = v
    out[f"{n}_glass"] = np.isin(m[lt], g)
    out[f"{n}_bolt"] = np.isin(m[lt], b)
    out[f"{n}_at"] = np.array(o.matrix_world.translation)
    print(
        n,
        o.matrix_world.translation[:],
        len(a["T"]),
        out[f"{n}_glass"].sum(),
        a["P"].min(0).round(2),
        a["P"].max(0).round(2),
    )
np.savez_compressed(f"{SET}_mesh.npz", **out)
