from engines import *


def capsule(M):
    """Crew capsule docked nose first: docking ring at z = 0, service section away from the ship (+Z)."""
    ring((0, 0, 0.02), (0, 0, 1), 0.70, 0.05, M["alu"], 48, 8)
    lathe(
        [(0.60, 0), (0.78, 0), (0.80, 0.05), (0.80, 0.16), (0.74, 0.20), (0.72, 0.42)],
        M["alu"],
        48,
        "dock",
    )
    lathe([(0.60, 0), (0.58, 0.30), (0.0, 0.34)], M["gold"], 40, "hatch in")
    for k in range(12):
        a = 2 * math.pi * k / 12
        box(
            (math.cos(a) * 0.79, math.sin(a) * 0.79, 0.10),
            (0.05, 0.09, 0.14),
            M["steel"],
            rot=(0, 0, a),
            bevel=0.008,
        )
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        box(
            (math.cos(a) * 0.62, math.sin(a) * 0.62, -0.10),
            (0.03, 0.26, 0.22),
            M["alu"],
            rot=(0, -0.35, a),
            bevel=0.01,
        )
    # the cone, tiled and silver coated, 32 degrees half angle, flown but not yet scorched
    cone = (
        [(0.72, 0.40), (0.98, 0.46), (1.05, 0.52)]
        + [(1.05 + (2.42 - 1.05) * u, 0.52 + 2.25 * u) for u in np.linspace(0.08, 1, 9)]
        + [(2.50, 2.86), (2.51, 2.95), (2.46, 3.02)]
    )
    lathe(cone, M["tiles"], 96, "cone")
    lathe([(2.46, 3.02), (2.44, 3.06), (2.30, 3.10), (2.30, 3.14)], M["grey"], 96, "edge")
    at = lambda a, u, o=0.0: Vector(
        (
            math.cos(a) * (1.05 + 1.37 * u + o * 0.85),
            math.sin(a) * (1.05 + 1.37 * u + o * 0.85),
            0.52 + 2.25 * u - o * 0.52,
        )
    )
    fr = lambda a, u: (
        Matrix.Translation(at(a, u))
        @ (
            Vector((0, 0, 1)).rotation_difference(
                Vector((math.cos(a) * 0.85, math.sin(a) * 0.85, -0.52))
            )
        )
        .to_matrix()
        .to_4x4()
    )
    for a, u, s in ((-0.32, 0.42, 1.0), (0.32, 0.42, 1.0), (-0.95, 0.40, 0.8), (0.95, 0.40, 0.8)):
        m = fr(a, u)
        prof = [
            (0.17 * s, 0.055),
            (0.20 * s, 0.06),
            (0.25 * s, 0.05),
            (0.27 * s, 0.015),
            (0.27 * s, -0.02),
        ]
        lathe(prof, M["dark"], 28, "window frame", matrix=m)
        lathe(
            [(0, 0.030), (0.172 * s, 0.030), (0.172 * s, 0.055)], M["glass"], 28, "pane", matrix=m
        )
        for k in range(14):
            b = 2 * math.pi * k / 14
            p = m @ Vector((math.cos(b) * 0.225 * s, math.sin(b) * 0.225 * s, 0.055))
            q = m @ Vector((math.cos(b) * 0.225 * s, math.sin(b) * 0.225 * s, 0.066))
            cyl(p, q, 0.009, M["bolt"], n=6)
    m = fr(3.14, 0.46)
    lathe(
        [(0, 0.028), (0.40, 0.03), (0.43, 0.022), (0.45, -0.02)],
        M["tiles"],
        40,
        "side hatch",
        matrix=m,
    )
    ring(m @ Vector((0, 0, 0.02)), m.to_3x3() @ Vector((0, 0, 1)), 0.455, 0.010, M["dark"], 40, 5)
    lathe(
        [(0, 0.045), (0.10, 0.045), (0.13, 0.05), (0.15, 0.03)],
        M["dark"],
        24,
        "hatch window",
        matrix=m,
    )
    box(
        (0, 0, 0),
        (0.05, 0.30, 0.05),
        M["red"],
        matrix=m @ Matrix.Translation((0.28, 0, 0.05)),
        bevel=0.012,
    )
    # thruster ports, grab rails, lights
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.52
        m = fr(a, 0.86)
        lathe(
            [(0.05, -0.02), (0.085, 0.012), (0.11, 0.018), (0.13, 0.004)],
            M["bell"],
            20,
            "port",
            matrix=m,
        )
        lathe([(0.0, -0.05), (0.05, -0.04), (0.05, -0.02)], M["dark"], 16, "port in", matrix=m)
        m2 = m @ Matrix.Translation((0.0, 0.30, 0))
        lathe(
            [(0.05, -0.02), (0.085, 0.012), (0.11, 0.018), (0.13, 0.004)],
            M["bell"],
            20,
            "port",
            matrix=m2,
        )
        lathe([(0.0, -0.05), (0.05, -0.04), (0.05, -0.02)], M["dark"], 16, "port in", matrix=m2)
    for a in (-0.62, 0.62, 2.6, 3.7):
        p = [at(a, u, 0.07) for u in (0.16, 0.3, 0.5, 0.64)]
        pipe(p, 0.013, M["gold2"], 8, smooth=2)
        cyl(at(a, 0.16), at(a, 0.16, 0.07), 0.012, M["gold2"], n=8)
        cyl(at(a, 0.64), at(a, 0.64, 0.07), 0.012, M["gold2"], n=8)
    # service section: radiators round it, tanks and one engine at the far end
    lathe(
        [
            (2.30, 3.10),
            (2.34, 3.14),
            (2.34, 3.24),
            (2.26, 3.27),
            (2.26, 5.30),
            (2.34, 5.33),
            (2.34, 5.44),
            (2.24, 5.47),
            (2.10, 5.47),
        ],
        M["paint"],
        96,
        "trunk",
    )
    for k in range(12):
        a = 2 * math.pi * (k + 0.5) / 12
        rad = k % 6 != 2
        box(
            (math.cos(a) * 2.285, math.sin(a) * 2.285, 4.28),
            (0.05, 1.06, 1.86),
            M["radiator" if rad else "black"],
            rot=(0, 0, a),
            bevel=0.01,
        )
        for z in (3.42, 5.14):
            cyl(
                (math.cos(a + 0.26) * 2.27, math.sin(a + 0.26) * 2.27, z),
                (math.cos(a + 0.26) * 2.33, math.sin(a + 0.26) * 2.33, z),
                0.03,
                M["steel"],
                n=8,
            )
    lathe(
        [(2.10, 5.47), (2.06, 5.40), (1.95, 5.10), (0.55, 5.02), (0.45, 5.06), (0.0, 5.06)],
        M["silver"],
        72,
        "aft blanket",
    )
    for k in range(4):
        a = 2 * math.pi * k / 4 + 0.4
        sphere(
            (math.cos(a) * 1.32, math.sin(a) * 1.32, 5.12),
            0.52,
            M["gold" if k % 2 else "black"],
            28,
            16,
        )
        ring(
            (math.cos(a) * 1.32, math.sin(a) * 1.32, 5.12), (0, 0, 1), 0.525, 0.018, M["alu"], 32, 6
        )
    lathe(
        [(0.09, 5.20), (0.13, 5.15), (0.17, 5.30), (0.17, 5.42), (0.11, 5.52)],
        M["steel"],
        28,
        "main chamber",
    )
    pr = bell_profile(0.09, 0.40, 0.95, 14)
    lathe(
        [(r, 5.52 + (-z)) for r, z in pr] + [(r + 0.012, 5.52 + (-z)) for r, z in pr[::-1]],
        M["bell"],
        40,
        "main bell",
        closed=True,
    )
    lathe([(0.36, 5.03), (0.42, 5.10), (0.19, 5.40)], M["cast"], 28, "mount")
    for k in range(8):
        a = 2 * math.pi * k / 8 + 0.39
        d = Vector((math.cos(a), math.sin(a), 0))
        p = d * 2.36 + Vector((0, 0, 5.36))
        box(p, (0.16, 0.22, 0.18), M["white"], rot=(0, 0, a), bevel=0.02)
        lathe(
            [(0.02, 0), (0.03, 0.02), (0.055, 0.10), (0.060, 0.10), (0.035, 0.02)],
            M["bell"],
            14,
            "thruster",
            matrix=Matrix.Translation(p + Vector((0, 0, 0.09))),
        )
        q = Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()
        lathe(
            [(0.02, 0), (0.03, 0.02), (0.055, 0.10), (0.060, 0.10), (0.035, 0.02)],
            M["bell"],
            14,
            "thruster",
            matrix=Matrix.Translation(p + d * 0.08) @ q,
        )


def pod(M):
    """Four small thrusters on a blanket-covered box; outward is +X, up +Z."""
    box((0.02, 0, 0), (0.42, 0.52, 0.74), M["white"], bevel=0.05, seg=3)
    box((-0.22, 0, 0), (0.08, 0.62, 0.84), M["alu"], bevel=0.012)
    box((0.235, 0, 0), (0.03, 0.26, 0.34), M["black"], bevel=0.01)
    for d, o in (
        ((0, 1, 0), (0.05, 0.24, 0.16)),
        ((0, -1, 0), (0.05, -0.24, 0.16)),
        ((0, 0, 1), (0.05, 0, 0.35)),
        ((0, 0, -1), (0.05, 0, -0.35)),
    ):
        dv = Vector(d)
        p = Vector(o)
        q = Vector((0, 0, 1)).rotation_difference(dv).to_matrix().to_4x4()
        m = Matrix.Translation(p) @ q
        lathe(
            [(0.075, -0.01), (0.075, 0.05), (0.05, 0.07), (0.03, 0.08)],
            M["steel"],
            20,
            "collar",
            matrix=m,
        )
        pr = bell_profile(0.020, 0.115, 0.24, 9)
        lathe(
            [(r, 0.07 - z) for r, z in pr] + [(r + 0.006, 0.07 - z) for r, z in pr[::-1]],
            M["bell"],
            26,
            "nozzle",
            closed=True,
            matrix=m,
        )
    for y in (-0.2, 0.2):
        cyl((-0.20, y, 0.40), (-0.20, y, 0.47), 0.02, M["steel"], n=8)
        pipe(
            [(-0.22, y, -0.42), (-0.25, y * 1.3, -0.62), (-0.30, y * 1.2, -0.9)],
            0.014,
            M["pipe"],
            8,
            smooth=3,
        )


def extra_mats(M):
    def tiles(s):
        h = s.h
        sp = h["N"]("ShaderNodeSeparateXYZ")
        h["K"](h["co"], sp.inputs[0])
        a = h["math"]("ARCTAN2", sp.outputs[1], sp.outputs[0])
        row = h["math"]("MULTIPLY", sp.outputs[2], 5.2)
        col = h["math"]("MULTIPLY", a, 48 / 6.28319)
        k = h["math"]("FLOOR", row)
        col = h["math"]("ADD", col, h["math"]("MULTIPLY", h["math"]("MODULO", k, 2.0), 0.5))
        fx = h["math"]("PINGPONG", col, 0.5)
        fy = h["math"]("PINGPONG", row, 0.5)
        e = h["math"]("MINIMUM", fx, fy)
        g = h["step"](0.012, 0.045, e)
        w = h["N"]("ShaderNodeTexWhiteNoise")
        w.noise_dimensions = "2D"
        cb = h["N"]("ShaderNodeCombineXYZ")
        h["K"](h["math"]("FLOOR", col), cb.inputs[0])
        h["K"](k, cb.inputs[1])
        h["K"](cb.outputs[0], w.inputs[0])
        v = h["math"]("ADD", 0.90, h["math"]("MULTIPLY", w.outputs[0], 0.16))
        sc = h["N"]("ShaderNodeVectorMath")
        sc.operation = "SCALE"
        h["K"](s.c, sc.inputs[0])
        h["K"](v, sc.inputs["Scale"])
        s.c = h["mix"](g, (0.06, 0.058, 0.055), sc.outputs[0])
        s.r = h["math"](
            "ADD",
            s.r,
            h["math"]("MULTIPLY", h["math"]("SUBTRACT", w.outputs[0], 0.5), 0.14),
            clamp=True,
        )
        s.me = h["math"]("MULTIPLY", s.me, g)
        s.bump = h["math"]("ADD", g, h["math"]("MULTIPLY", w.outputs[0], 0.25))

    M["tiles"] = Mat(
        "tiles",
        (0.63, 0.625, 0.61),
        0.34,
        0.75,
        var=0.07,
        extra=tiles,
        height=0.006,
        dirt=0.35,
        bevel=0,
    )
    M["radiator"] = Mat(
        "radiator",
        (0.70, 0.71, 0.71),
        0.34,
        0.0,
        var=0.05,
        dirt=0.3,
        extra=bands(0.093, 0.012, (0.36, 0.37, 0.38)),
        wear=0.2,
    )
    M["glass"] = Mat(
        "glass", (0.006, 0.008, 0.011), 0.05, 0.0, var=0.0, dirt=0, bevel=0, roughvar=0.02
    )
    M["gold2"] = Mat("rail", (0.50, 0.36, 0.10), 0.36, 1.0, var=0.1, dirt=0.4, bevel=0)
    return M
