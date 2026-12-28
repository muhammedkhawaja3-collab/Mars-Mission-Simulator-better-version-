"""Bakes colour, roughness/metal and relief. Usage: bake.py size out "dict(color=16,rm=8,normal=24)" parts|site"""

import sys
from lib import *
import time

w = int(sys.argv[1])
out = sys.argv[2]
sp = eval(sys.argv[3])
SET = sys.argv[4] if len(sys.argv) > 4 else "parts"
NAMES = dict(
    parts=("rl10", "ntr", "methv", "meths", "capsule", "pod", "descent", "leg", "eng8"),
    site=("lock", "plant", "mast", "array", "crates", "saddle", "tower", "casters", "platform"),
)[SET]
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(f"{SET}.blend"))
s = bpy.context.scene
s.render.engine = "CYCLES"
s.cycles.device = "CPU"
objs = [bpy.data.objects[n] for n in NAMES]


class W:  # wires of a saved material
    def __init__(q, m):
        q.m = m
        q.t = m.node_tree
        n = q.t.nodes
        q.out = next(x for x in n if x.type == "OUTPUT_MATERIAL")
        q.pb = next(x for x in n if x.type == "BSDF_PRINCIPLED")
        q.em = next(x for x in n if x.type == "EMISSION")
        q.img = [x for x in n if x.type == "TEX_IMAGE" and x.projection == "FLAT"][-1]
        L = lambda sock: sock.links[0].from_socket
        q.c = L(q.pb.inputs["Base Color"])
        q.rm = next(x for x in n if x.type == "COMBINE_COLOR").outputs[0]

    use = Mat.use


Mat.ALL[:] = [
    W(m)
    for m in bpy.data.materials
    if m.use_nodes
    and m.node_tree.nodes.get("Principled BSDF")
    and any(x.type == "COMBINE_COLOR" for x in m.node_tree.nodes)
]
s.render.bake.margin = max(3, w // 450)
s.render.bake.margin_type = "EXTEND"
s.render.bake.use_clear = True
bpy.ops.object.select_all(action="DESELECT")
for o in objs:
    o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
for k, n in sp.items():
    t = time.time()
    im = bpy.data.images.new("bake_" + k, w, w, float_buffer=True)
    im.colorspace_settings.name = "Non-Color"
    s.cycles.samples = n
    s.cycles.use_denoising = False
    for m in Mat.ALL:
        m.use(k, im)
    bpy.ops.object.bake(
        type={"color": "EMIT", "rm": "EMIT", "normal": "NORMAL"}[k],
        use_clear=True,
        margin=s.render.bake.margin,
    )
    a = np.empty(w * w * 4, np.float32)
    im.pixels.foreach_get(a)
    np.save(f"{out}_{k}.npy", a.reshape(w, w, 4)[::-1, :, :3].astype(np.float16))
    print("baked", k, round(time.time() - t), "s", flush=True)
    bpy.data.images.remove(im)
