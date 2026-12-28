"""Small modelling and baking kit on top of Blender. Up is +Z here; exported as +Y (x, z, -y). Metres."""

import bpy, bmesh, math, numpy as np, sys, os, time
from mathutils import Vector, Matrix


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.render.threads_mode = "AUTO"
    s.view_settings.view_transform = "Standard"
    return s


OBJ = []


def face_uv(m):
    """Every face laid flat on its own plane, in metres (boxes and plates)."""
    l = m.uv_layers.new(name="UVMap").data
    for p in m.polygons:
        n = p.normal
        a = max(range(3), key=lambda k: abs(n[k]))
        t = Vector((0, 0, 1)) if a != 2 else Vector((1, 0, 0))
        t = (t - n * t.dot(n)).normalized()
        b = n.cross(t)
        for k in p.loop_indices:
            v = m.vertices[m.loops[k].vertex_index].co
            l[k].uv = (v.dot(t) + a * 50 * (1 if n[a] > 0 else -1), v.dot(b))


def obj(name, verts, faces, mat, smooth=True, matrix=None, uvs=None):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    m.update()
    if uvs is None:
        face_uv(m)
    else:
        l = m.uv_layers.new(name="UVMap").data
        l.foreach_set("uv", np.array([c for f in uvs for c in f], np.float32).ravel())
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    m.materials.append(getattr(mat, "m", mat))
    if smooth:
        m.shade_smooth()
    if matrix is not None:
        o.matrix_world = matrix
    OBJ.append(o)
    return o


def lathe(
    profile, mat, n=48, name="lathe", arc=1.0, start=0.0, closed=False, matrix=None, smooth=True
):
    """profile: [(r,z)...]. Texture positions in metres: walls unroll to strips, flat parts lie as discs."""
    v = []
    f = []
    uv = []
    full = arc >= 1
    cols = n if full else n + 1
    P = [(max(r, 0), z) for r, z in profile]
    k = len(P)
    for i in range(cols):
        a = start + 2 * math.pi * arc * i / n
        for r, z in P:
            v.append((r * math.cos(a), r * math.sin(a), z))
    S = k - 1 + (1 if closed else 0)
    seg = []  # group the profile into strips and discs
    for q in range(S):
        r0, z0 = P[q]
        r1, z1 = P[(q + 1) % k]
        dr, dz = r1 - r0, z1 - z0
        L = math.hypot(dr, dz)
        flat = abs(dr) > 1.35 * abs(dz) and min(r0, r1) < 0.72 * max(r0, r1)
        up = dr < 0
        if (
            seg
            and seg[-1]["flat"] == flat
            and (
                flat
                and seg[-1]["up"] == up
                or not flat
                and max(seg[-1]["hi"], r0, r1) < 2.0 * max(1e-6, min(seg[-1]["lo"], r0, r1))
            )
        ):
            g = seg[-1]
        else:
            g = dict(flat=flat, up=up, lo=9e9, hi=0, q=[], len=[0])
            seg.append(g)
        g["lo"] = min(g["lo"], r0, r1)
        g["hi"] = max(g["hi"], r0, r1)
        g["q"].append(q)
        g["len"].append(g["len"][-1] + L)
    where = {}
    for gi, g in enumerate(seg):
        for j, q in enumerate(g["q"]):
            where[q] = (gi, g, g["len"][j], g["len"][j + 1])
    for i in range(n):
        j = (i + 1) % cols
        for q in range(S):
            q2 = (q + 1) % k
            A, B, C, D = i * k + q, j * k + q, j * k + q2, i * k + q2
            gi, g, l0, l1 = where[q]
            off = gi * 60.0
            if g["flat"]:
                c = lambda ii, qq: (
                    P[qq][0] * math.cos(start + 2 * math.pi * arc * ii / n) + off,
                    P[qq][0] * math.sin(start + 2 * math.pi * arc * ii / n),
                )
                ua, ub, uc, ud = c(i, q), c(i + 1, q), c(i + 1, q2), c(i, q2)
            else:
                w = 2 * math.pi * arc * (g["lo"] + g["hi"]) / 2
                ua, ub, uc, ud = (
                    (w * i / n + off, l0),
                    (w * (i + 1) / n + off, l0),
                    (w * (i + 1) / n + off, l1),
                    (w * i / n + off, l1),
                )
            if P[q][0] < 1e-6:
                f.append((A, C, D))
                uv.append((ua, uc, ud))
            elif P[q2][0] < 1e-6:
                f.append((A, B, C))
                uv.append((ua, ub, uc))
            else:
                f.append((A, B, C, D))
                uv.append((ua, ub, uc, ud))
    o = obj(name, v, f, mat, smooth, matrix, uv)
    clean(o)
    return o


def clean(o, d=1e-5):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=d)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()


def cyl(a, b, r, mat, r2=None, n=16, caps=True, name="cyl", bevel=0.0):
    a = Vector(a)
    b = Vector(b)
    L = (b - a).length
    r2 = r if r2 is None else r2
    e = min(bevel, L * 0.3, r * 0.5)
    prof = (
        ([(0, 0)] if caps else [])
        + ([(r - e, 0), (r, e)] if e else [(r, 0)])
        + ([(r2, L - e), (r2 - e, L)] if e else [(r2, L)])
        + ([(0, L)] if caps else [])
    )
    q = Vector((0, 0, 1)).rotation_difference((b - a).normalized())
    return lathe(prof, mat, n, name, matrix=Matrix.Translation(a) @ q.to_matrix().to_4x4())


def ring(c, axis, R, r, mat, n=40, m=8, name="ring", arc=1.0, start=0.0):
    prof = [
        (R + r * math.cos(2 * math.pi * i / m), r * math.sin(2 * math.pi * i / m)) for i in range(m)
    ]
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    return lathe(
        prof,
        mat,
        n,
        name,
        arc=arc,
        start=start,
        closed=True,
        matrix=Matrix.Translation(Vector(c)) @ q.to_matrix().to_4x4(),
    )


def pipe(points, r, mat, m=10, name="pipe", smooth=4, rs=None):
    """A bent tube through points (Catmull-Rom)."""
    P = [Vector(p) for p in points]
    C = []
    for i in range(len(P) - 1):
        p0 = P[max(i - 1, 0)]
        p1 = P[i]
        p2 = P[i + 1]
        p3 = P[min(i + 2, len(P) - 1)]
        for k in range(smooth):
            t = k / smooth
            C.append(
                0.5
                * (
                    (2 * p1)
                    + (p2 - p0) * t
                    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                    + (3 * p1 - p0 - 3 * p2 + p3) * t**3
                )
            )
    C.append(P[-1])
    v = []
    f = []
    up = None
    for i, c in enumerate(C):
        d = (C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]).normalized()
        up = (d.orthogonal() if up is None else (up - d * up.dot(d))).normalized()
        s = d.cross(up)
        q = (
            r
            if rs is None
            else r * float(np.interp(i / (len(C) - 1), np.linspace(0, 1, len(rs)), rs))
        )
        for k in range(m):
            a = 2 * math.pi * k / m
            v.append(c + (up * math.cos(a) + s * math.sin(a)) * q)
    uv = []
    run = [0]
    w = 2 * math.pi * r
    for i in range(1, len(C)):
        run.append(run[-1] + (C[i] - C[i - 1]).length)
    for i in range(len(C) - 1):
        for k in range(m):
            f.append((i * m + k, i * m + (k + 1) % m, (i + 1) * m + (k + 1) % m, (i + 1) * m + k))
            uv.append(
                (
                    (w * k / m, run[i]),
                    (w * (k + 1) / m, run[i]),
                    (w * (k + 1) / m, run[i + 1]),
                    (w * k / m, run[i + 1]),
                )
            )
    v += [C[0], C[-1]]
    n = len(v)
    e = lambda k, o: (r * math.cos(2 * math.pi * k / m) + o, r * math.sin(2 * math.pi * k / m) - 20)
    for k in range(m):
        f.append((n - 2, (k + 1) % m, k))
        uv.append(((0, -20), e(k + 1, 0), e(k, 0)))
        f.append((n - 1, (len(C) - 1) * m + k, (len(C) - 1) * m + (k + 1) % m))
        uv.append(((9, -20), e(k, 9), e(k + 1, 9)))
    o = obj(name, v, f, mat, uvs=uv)
    clean(o)
    return o


def box(c, size, mat, rot=(0, 0, 0), bevel=0.012, seg=1, name="box", matrix=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(
            bm,
            geom=bm.edges[:],
            offset=min(bevel, min(size) * 0.24),
            segments=seg,
            affect="EDGES",
            profile=0.7,
        )
    m = bpy.data.meshes.new(name)
    bm.to_mesh(m)
    bm.free()
    m.update()
    face_uv(m)
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    m.materials.append(getattr(mat, "m", mat))
    from mathutils import Euler

    o.matrix_world = (
        matrix
        if matrix is not None
        else Matrix.Translation(Vector(c)) @ Euler(rot).to_matrix().to_4x4()
    )
    OBJ.append(o)
    return o


def sphere(c, r, mat, n=20, m=12, scale=(1, 1, 1), name="ball"):
    prof = [(r * math.sin(math.pi * i / m), -r * math.cos(math.pi * i / m)) for i in range(m + 1)]
    return lathe(
        prof, mat, n, name, matrix=Matrix.Translation(Vector(c)) @ Matrix.Diagonal((*scale, 1))
    )


def bellows(a, b, r, mat, k=6, n=20):
    a = Vector(a)
    b = Vector(b)
    L = (b - a).length
    prof = [(r, 0)]
    for i in range(k):
        z = L * (i + 0.5) / k
        prof += [
            (r, L * (i + 0.12) / k),
            (r * 1.16, z - L * 0.18 / k),
            (r * 1.16, z + L * 0.18 / k),
            (r, L * (i + 0.88) / k),
        ]
    prof.append((r, L))
    q = Vector((0, 0, 1)).rotation_difference((b - a).normalized())
    return lathe(prof, mat, n, "bellows", matrix=Matrix.Translation(a) @ q.to_matrix().to_4x4())


# ---------------------------------------------------------------- materials: colour, roughness, metal, relief
CLOTH = None


def cloth():
    global CLOTH
    if CLOTH is None:
        h = []
        for k in (0, 1):
            i = bpy.data.images.new(f"cloth{k}", 512, 512, float_buffer=True)
            i.colorspace_settings.name = "Non-Color"
            q = np.load(("pins0.npy", "foil.npy")[k])
            q = (q - q.min()) / (q.max() - q.min())
            p = np.ones((512, 512, 4), np.float32)
            p[..., :3] = q[::-1, :, None]
            i.pixels.foreach_set(p.ravel())
            i.update()
            i.pack()
            h.append(i)
        CLOTH = h
    return CLOTH


class Mat:
    """A procedural surface; `use` rewires it for each bake."""

    ALL = []

    def __init__(
        s,
        name,
        color,
        rough=0.5,
        metal=0.0,
        var=0.12,
        wear=0.0,
        wearcol=(0.62, 0.62, 0.63),
        dirt=0.35,
        dirtcol=(0.05, 0.045, 0.04),
        bevel=0.006,
        cloth=None,
        scale=1.0,
        height=0.03,
        grain=0.0,
        tint=None,
        extra=None,
        roughvar=0.25,
    ):
        m = s.m = bpy.data.materials.new(name)
        m.use_nodes = True
        t = s.t = m.node_tree
        t.nodes.clear()
        s.name = name
        Mat.ALL.append(s)
        N = t.nodes.new
        K = t.links.new
        s.out = N("ShaderNodeOutputMaterial")
        co = N("ShaderNodeTexCoord").outputs["Object"]
        geo = N("ShaderNodeNewGeometry")

        def noise(sc, det=4, rough_=0.55):
            n = N("ShaderNodeTexNoise")
            n.inputs["Scale"].default_value = sc
            n.inputs["Detail"].default_value = det
            n.inputs["Roughness"].default_value = rough_
            K(co, n.inputs["Vector"])
            return n.outputs[0]

        def math_(op, a, b=None, c=None, clamp=False):
            n = N("ShaderNodeMath")
            n.operation = op
            n.use_clamp = clamp
            for i, x in enumerate((a, b, c)):
                if x is None:
                    continue
                if isinstance(x, (int, float)):
                    n.inputs[i].default_value = x
                else:
                    K(x, n.inputs[i])
            return n.outputs[0]

        def mix(f, a, b):
            n = N("ShaderNodeMix")
            n.data_type = "RGBA"
            n.clamp_factor = True
            for sock, x in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], b)):
                if isinstance(x, (int, float)):
                    sock.default_value = x
                elif isinstance(x, tuple):
                    sock.default_value = (*x, 1)
                else:
                    K(x, sock)
            return n.outputs[2]

        def step(a, b, x):
            n = N("ShaderNodeMapRange")
            n.interpolation_type = "SMOOTHSTEP"
            K(x, n.inputs[0])
            n.inputs[1].default_value = a
            n.inputs[2].default_value = b
            return n.outputs[0]

        s.h = dict(noise=noise, math=math_, mix=mix, step=step, co=co, N=N, K=K)
        big = noise(1.6 / scale)
        fine = noise(9 / scale, 6)
        v = math_(
            "ADD",
            math_("MULTIPLY", math_("SUBTRACT", big, 0.5), var * 1.4),
            math_("MULTIPLY", math_("SUBTRACT", fine, 0.5), var),
        )
        mul = math_("ADD", v, 1.0)
        base = mix(0.0, color, color)
        g = N("ShaderNodeVectorMath")
        g.operation = "SCALE"
        K(base, g.inputs[0])
        K(mul, g.inputs["Scale"])
        c = g.outputs[0]
        ro = math_(
            "ADD", rough, math_("MULTIPLY", math_("SUBTRACT", fine, 0.5), roughvar), clamp=True
        )
        me = math_("ADD", metal, 0.0)
        bump = None
        if cloth is not None:
            im = N("ShaderNodeTexImage")
            im.image = globals()["cloth"]()[cloth]
            im.projection = "BOX"
            im.projection_blend = 0.25
            mp = N("ShaderNodeMapping")
            K(co, mp.inputs[0])
            mp.inputs["Scale"].default_value = (1 / scale,) * 3
            K(mp.outputs[0], im.inputs[0])
            bump = im.outputs[0]
            low = step(0.55, 0.1, bump)
            c = mix(
                math_("MULTIPLY", low, 0.35), c, (color[0] * 0.35, color[1] * 0.33, color[2] * 0.32)
            )
        if grain:
            gr = noise(grain, 3, 0.7)
            bump = gr if bump is None else math_("ADD", bump, math_("MULTIPLY", gr, 0.05))
        ao = N("ShaderNodeAmbientOcclusion")
        ao.samples = 8
        ao.inputs["Distance"].default_value = 0.10
        occ = step(0.95, 0.35, ao.outputs["AO"])
        dn = math_("MULTIPLY", occ, step(0.25, 0.7, noise(6)))
        s.occ = occ
        if dirt:
            c = mix(math_("MULTIPLY", dn, dirt), c, dirtcol)
            ro = math_("ADD", ro, math_("MULTIPLY", dn, 0.25 * dirt), clamp=True)
        if wear:
            bv = N("ShaderNodeBevel")
            bv.samples = 6
            bv.inputs["Radius"].default_value = 0.014
            d = N("ShaderNodeVectorMath")
            d.operation = "DOT_PRODUCT"
            K(bv.outputs[0], d.inputs[0])
            K(geo.outputs["Normal"], d.inputs[1])
            ed = math_(
                "MULTIPLY",
                step(0.999, 0.93, d.outputs["Value"]),
                step(0.42, 0.62, noise(22, 5, 0.7)),
            )
            ed = math_("MULTIPLY", ed, wear)
            c = mix(ed, c, wearcol)
            me = math_("MAXIMUM", me, ed)
            ro = math_("SUBTRACT", ro, math_("MULTIPLY", ed, 0.15), clamp=True)
        s.c, s.r, s.me, s.bump = c, ro, me, bump
        if extra:
            extra(s)
        nb = None
        if bevel:
            b2 = N("ShaderNodeBevel")
            b2.samples = 8
            b2.inputs["Radius"].default_value = bevel
            nb = b2.outputs[0]
        if s.bump is not None:
            bp = N("ShaderNodeBump")
            bp.inputs["Distance"].default_value = height
            bp.inputs["Strength"].default_value = 1.0
            K(s.bump, bp.inputs["Height"])
            if nb:
                K(nb, bp.inputs["Normal"])
            nb = bp.outputs[0]
        s.pb = N("ShaderNodeBsdfPrincipled")
        K(s.c, s.pb.inputs["Base Color"])
        K(s.r, s.pb.inputs["Roughness"])
        K(s.me, s.pb.inputs["Metallic"])
        if nb:
            K(nb, s.pb.inputs["Normal"])
        s.em = N("ShaderNodeEmission")
        cb = N("ShaderNodeCombineColor")
        cb.inputs[0].default_value = 0
        K(s.r, cb.inputs[1])
        K(s.me, cb.inputs[2])
        s.rm = cb.outputs[0]
        K(s.pb.outputs[0], s.out.inputs[0])
        s.img = N("ShaderNodeTexImage")
        t.nodes.active = s.img
        s.img.select = True

    def use(s, what, image=None):
        K = s.t.links.new
        if what in ("color", "rm"):
            K(s.c if what == "color" else s.rm, s.em.inputs[0])
            K(s.em.outputs[0], s.out.inputs[0])
        else:
            K(s.pb.outputs[0], s.out.inputs[0])
        if image:
            s.img.image = image
            s.t.nodes.active = s.img


# ---------------------------------------------------------------- join, unwrap, bake
def join(name, objs=None):
    objs = objs or OBJ[:]
    dg = bpy.context.evaluated_depsgraph_get()
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name
    OBJ[:] = [x for x in OBJ if x not in objs]
    return o


def area2(a):
    u = a[:, 1] - a[:, 0]
    v = a[:, 2] - a[:, 0]
    return np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]).sum() / 2


PLAIN = dict(
    carbon=0.42,
    blackb=0.55,
    deck=0.85,
    goldb=0.8,
    silverb=0.7,
    whiteb=0.72,
    radiator=0.8,
    paint=0.8,
    bell=0.85,
    silver=0.9,
)  # surfaces with little on them need fewer texels


def unwrap(objs, density, margin=0.0007, spot="bolt"):
    """All parts share one sheet. Texture positions are already in metres; bolts all sit on one small spot."""
    for o in objs:
        me = o.data
        uv = np.empty(len(me.loops) * 2, np.float32)
        l = me.uv_layers.active
        l.data.foreach_get("uv", uv)
        f = np.ones(len(me.loops), np.float32)
        for p in me.polygons:
            f[p.loop_start : p.loop_start + p.loop_total] = PLAIN.get(
                me.materials[p.material_index].name.split(".")[0], 1.0
            )
        uv *= density[o.name]
        uv *= np.repeat(f, 2)
        l.data.foreach_set("uv", uv)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.context.scene.tool_settings.use_uv_select_sync = False
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    for o in objs:  # leave the bolts out of the packing
        bm = bmesh.from_edit_mesh(o.data)
        idx = [i for i, m in enumerate(o.data.materials) if m and m.name.startswith(spot)]
        for f in bm.faces:
            f.select_set(f.material_index not in idx)
        bm.select_flush_mode()
        bmesh.update_edit_mesh(o.data)
    bpy.ops.uv.select_all(action="SELECT")
    t = time.time()
    bpy.ops.uv.pack_islands(
        udim_source="CLOSEST_UDIM",
        rotate=True,
        rotate_method="CARDINAL",
        scale=True,
        margin_method="FRACTION",
        margin=margin,
        shape_method="CONCAVE",
    )
    bpy.ops.object.mode_set(mode="OBJECT")
    print("packed", round(time.time() - t), "s", flush=True)
    for o in objs:
        me = o.data
        idx = [i for i, m in enumerate(me.materials) if m and m.name.startswith(spot)]
        l = me.uv_layers.active.data
        for p in me.polygons:
            if p.material_index in idx:
                for n, k in enumerate(p.loop_indices):
                    l[k].uv = (0.0004 + 0.0016 * (n % 2), 0.9980 + 0.0014 * ((n // 2) % 2))


def bake(objs, w, h, path, samples=dict(color=12, rm=12, normal=12, ao=64), margin=10):
    s = bpy.context.scene
    s.render.bake.margin = margin
    s.render.bake.margin_type = "EXTEND"
    s.render.bake.use_clear = True
    out = {}
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    for k in ("color", "rm", "normal", "ao"):
        t = time.time()
        im = bpy.data.images.new("bake_" + k, w, h, float_buffer=True)
        im.colorspace_settings.name = "Non-Color"
        s.cycles.samples = samples[k]
        s.cycles.use_denoising = False
        if k == "ao":
            s.world = s.world or bpy.data.worlds.new("w")
            s.world.light_settings.distance = 1.2
        for m in Mat.ALL:
            m.use(k, im)
        bpy.ops.object.bake(
            type={"color": "EMIT", "rm": "EMIT", "normal": "NORMAL", "ao": "AO"}[k],
            use_clear=True,
            margin=margin,
        )
        a = np.empty(w * h * 4, np.float32)
        im.pixels.foreach_get(a)
        out[k] = a.reshape(h, w, 4)[::-1, :, :3].copy()
        print("baked", k, round(time.time() - t), "s", flush=True)
        bpy.data.images.remove(im)
    np.savez_compressed(path, **{k: v.astype(np.float16) for k, v in out.items()})
    return out


def arrays(o):
    """Corner data in the app's frame (+Y up)."""
    me = o.data
    me.calc_loop_triangles()
    L = len(me.loops)
    v = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    li = np.empty(L, np.int32)
    me.loops.foreach_get("vertex_index", li)
    n = np.empty(L * 3, np.float32)
    me.corner_normals.foreach_get("vector", n)
    n = n.reshape(-1, 3)
    uv = np.empty(L * 2, np.float32)
    me.uv_layers.active.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    T = np.empty(len(me.loop_triangles) * 3, np.int32)
    me.loop_triangles.foreach_get("loops", T)
    y = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
    return dict(P=y(v[li]), N=y(n), U=uv, T=T.reshape(-1, 3))


def shot(
    path,
    w=900,
    h=700,
    cam=(4, -6, 3),
    look=(0, 0, 0),
    lens=60,
    sun=4.0,
    env=0.25,
    samples=48,
    sundir=(-0.5, -0.6, 0.7),
    color=(0.02, 0.025, 0.03),
):
    s = bpy.context.scene
    s.render.resolution_x = w
    s.render.resolution_y = h
    s.cycles.samples = samples
    s.cycles.use_denoising = False
    c = bpy.data.objects.get("cam")
    if not c:
        c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        s.collection.objects.link(c)
    c.location = cam
    c.rotation_euler = (Vector(look) - Vector(cam)).to_track_quat("-Z", "Y").to_euler()
    c.data.lens = lens
    c.data.clip_end = 500
    s.camera = c
    l = bpy.data.objects.get("sun")
    if not l:
        l = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        s.collection.objects.link(l)
    l.data.energy = sun
    l.data.angle = 0.009
    l.rotation_euler = Vector(sundir).to_track_quat("Z", "Y").to_euler()
    if not s.world:
        s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes.get("Background") or s.world.node_tree.nodes.new(
        "ShaderNodeBackground"
    )
    bg.inputs[0].default_value = (0.75, 0.85, 1, 1)
    bg.inputs[1].default_value = env
    for m in Mat.ALL:
        m.use("look")
    s.render.film_transparent = False
    s.render.image_settings.file_format = "JPEG"
    s.render.image_settings.quality = 92
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
