from lander import *


def dusty(amount=0.6, foot=0.9, up=0.35):
    """Mars dust: a film on whatever faces up, thicker near the ground, blown clean in places."""

    def f(s):
        h = s.h
        m = h["math"]
        g = h["N"]("ShaderNodeNewGeometry")
        n = h["N"]("ShaderNodeSeparateXYZ")
        h["K"](g.outputs["Normal"], n.inputs[0])
        p = h["N"]("ShaderNodeSeparateXYZ")
        h["K"](h["co"], p.inputs[0])
        a = h["step"](
            up,
            0.95,
            m("ADD", n.outputs[2], m("MULTIPLY", m("SUBTRACT", h["noise"](3.1, 5), 0.5), 0.9)),
        )
        b = h["step"](
            foot,
            -0.1,
            m("ADD", p.outputs[2], m("MULTIPLY", m("SUBTRACT", h["noise"](4.3, 5), 0.5), 1.3)),
        )
        w = m("MULTIPLY", m("MAXIMUM", m("MULTIPLY", a, 0.85), m("MULTIPLY", b, 0.75)), amount)
        s.c = h["mix"](w, s.c, (0.30, 0.178, 0.101))
        s.r = m("ADD", s.r, m("MULTIPLY", w, 0.35), clamp=True)
        s.me = m("MULTIPLY", s.me, m("SUBTRACT", 1.0, w))

    return f


def cells(s):
    h = s.h
    m = h["math"]
    p = h["N"]("ShaderNodeSeparateXYZ")
    h["K"](h["co"], p.inputs[0])
    q = lambda a, f: m("PINGPONG", m("MULTIPLY", a, f), 0.5)
    g = m(
        "MINIMUM",
        h["step"](0.012, 0.022, q(p.outputs[0], 3.1)),
        h["step"](0.012, 0.022, q(p.outputs[1], 3.4)),
    )
    bus = h["step"](0.018, 0.010, m("ABSOLUTE", m("SUBTRACT", q(p.outputs[0], 3.1), 0.26)))
    s.c = h["mix"](
        g,
        (0.34, 0.33, 0.30),
        h["mix"](m("MULTIPLY", bus, 0.8), (0.013, 0.020, 0.058), (0.45, 0.45, 0.45)),
    )


def site_mats(M):
    M["yellow"] = Mat(
        "yellow",
        (0.62, 0.36, 0.035),
        0.45,
        0.0,
        var=0.10,
        wear=0.9,
        wearcol=(0.30, 0.29, 0.28),
        dirt=0.5,
        grain=40,
        height=0.0005,
    )
    M["floor"] = Mat(
        "floor",
        (0.20, 0.205, 0.21),
        0.55,
        0.3,
        var=0.12,
        wear=0.8,
        dirt=0.6,
        grain=24,
        height=0.0010,
    )
    M["rubber"] = Mat(
        "rubber",
        (0.028, 0.028, 0.030),
        0.75,
        0.0,
        var=0.15,
        dirt=0.35,
        dirtcol=(0.14, 0.13, 0.12),
        bevel=0.004,
    )
    M["ground"] = Mat(
        "ground",
        (0.33, 0.335, 0.33),
        0.46,
        0.9,
        var=0.10,
        wear=0.5,
        dirt=0.5,
        grain=60,
        height=0.0005,
    )
    M["m_white"] = Mat(
        "m_white",
        (0.62, 0.61, 0.585),
        0.60,
        0.0,
        var=0.09,
        cloth=0,
        scale=1.7,
        height=0.055,
        dirt=0.45,
        bevel=0,
        extra=dusty(0.72, 0.9),
    )
    M["m_paint"] = Mat(
        "m_paint",
        (0.60, 0.60, 0.585),
        0.48,
        0.0,
        var=0.07,
        wear=0.7,
        dirt=0.55,
        grain=40,
        height=0.0005,
        extra=dusty(0.60, 0.7),
    )
    M["m_grey"] = Mat(
        "m_grey",
        (0.20, 0.205, 0.215),
        0.5,
        0.0,
        var=0.1,
        wear=0.8,
        dirt=0.5,
        grain=40,
        height=0.0006,
        extra=dusty(0.60, 0.6),
    )
    M["m_alu"] = Mat(
        "m_alu",
        (0.62, 0.62, 0.63),
        0.40,
        1.0,
        var=0.08,
        dirt=0.45,
        grain=70,
        height=0.0005,
        extra=dusty(0.55, 0.6),
    )
    M["m_dark"] = Mat(
        "m_dark",
        (0.035, 0.036, 0.040),
        0.45,
        0.2,
        var=0.15,
        wear=0.6,
        wearcol=(0.35, 0.35, 0.36),
        dirt=0.3,
        dirtcol=(0.09, 0.08, 0.07),
        extra=dusty(0.55, 0.6),
    )
    M["m_gold"] = Mat(
        "m_gold",
        (0.70, 0.43, 0.15),
        0.30,
        1.0,
        var=0.10,
        cloth=1,
        scale=1.1,
        height=0.045,
        dirt=0.3,
        bevel=0,
        extra=dusty(0.55, 0.8),
    )
    M["m_grate"] = Mat(
        "m_grate",
        (0.34, 0.34, 0.345),
        0.46,
        0.9,
        var=0.10,
        wear=0.5,
        dirt=0.7,
        grain=60,
        height=0.0005,
        extra=dusty(0.8, 0.5, 0.1),
    )
    M["m_cells"] = Mat(
        "m_cells",
        (0.013, 0.020, 0.058),
        0.22,
        0.1,
        var=0.05,
        dirt=0,
        bevel=0,
        extra=both(cells, dusty(0.42, -1.0, 0.2)),
    )
    M["m_yellow"] = Mat(
        "m_yellow",
        (0.62, 0.36, 0.035),
        0.45,
        0.0,
        var=0.10,
        wear=0.9,
        wearcol=(0.30, 0.29, 0.28),
        dirt=0.5,
        grain=40,
        height=0.0005,
        extra=dusty(0.5, 0.6),
    )
    return M


def rrect(w, h, r, n=7):
    P = []
    for cx, cy, a0 in (
        (w / 2 - r, h / 2 - r, 0),
        (-w / 2 + r, h / 2 - r, 90),
        (-w / 2 + r, -h / 2 + r, 180),
        (w / 2 - r, -h / 2 + r, 270),
    ):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            P.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return P


def plate(P, t, mat, matrix, edge=0.012, name="plate"):
    """A flat piece with this outline, t thick (local z), with softened edges."""
    n = len(P)
    c = Vector((sum(p[0] for p in P) / n, sum(p[1] for p in P) / n))
    In = [tuple(c + (Vector(p) - c) * (1 - edge / max(0.05, (Vector(p) - c).length))) for p in P]
    v = [(*p, 0) for p in P] + [(*p, t - edge) for p in P] + [(*p, t) for p in In]
    f = [tuple(range(n - 1, -1, -1)), tuple(range(2 * n, 3 * n))]
    for a in (0, n):
        for k in range(n):
            f.append((a + k, a + (k + 1) % n, a + n + (k + 1) % n, a + n + k))
    return obj(name, v, f, mat, smooth=False, matrix=matrix)


FACE = lambda x, y, z: (
    Matrix.Translation((x, y, z)) @ Matrix(((0, 0, 1, 0), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
)  # local x -> y, y -> z, z -> x (looks along +x)


def rail(pts, M, mat, r=0.022, posts=()):
    pipe(pts, r, M[mat], 10, smooth=3)
    for a, b in posts:
        cyl(a, b, r * 0.9, M[mat], n=10)


def grate(x0, x1, y0, y1, z, M, mat="m_grate", step=0.075):
    beam((x0, y0, z), (x1, y0, z), 0.04, 0.07, M, mat)
    beam((x0, y1, z), (x1, y1, z), 0.04, 0.07, M, mat)
    beam((x0, y0, z), (x0, y1, z), 0.04, 0.07, M, mat)
    beam((x1, y0, z), (x1, y1, z), 0.04, 0.07, M, mat)
    n = int((x1 - x0) / step)
    for k in range(1, n):
        box(
            (x0 + (x1 - x0) * k / n, (y0 + y1) / 2, z + 0.012),
            (0.010, abs(y1 - y0), 0.034),
            M[mat],
            bevel=0,
        )
    for k in range(1, 5):
        box(
            ((x0 + x1) / 2, y0 + (y1 - y0) * k / 5, z + 0.012),
            (x1 - x0, 0.012, 0.030),
            M[mat],
            bevel=0,
        )


def lock(M):
    """Entrance of the ice house: tunnel, bulkhead, pressure door, porch. House at the origin, door towards +x."""
    C = 1.42
    X0, X1 = 5.9, 10.5
    ax = lambda x: Matrix.Translation((x, 0, C)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
    lathe(
        [(1.46, 0), (1.50, 0.03)]
        + [
            (1.50 + 0.018 * math.sin(math.pi * ((k % 6) / 6)), 0.03 + (X1 - X0 - 0.06) * k / 30)
            for k in range(31)
        ]
        + [(1.50, X1 - X0 - 0.03), (1.46, X1 - X0)],
        M["m_white"],
        64,
        "tunnel",
        matrix=ax(X0),
    )
    for x in (6.95, 7.75, 8.65, 9.55, 10.40):
        lathe(
            [(1.50, -0.045), (1.56, -0.04), (1.565, 0.0), (1.56, 0.04), (1.50, 0.045)],
            M["m_alu"],
            64,
            "band",
            matrix=ax(x),
        )
    lathe(
        [(1.50, -0.10), (1.80, -0.10), (1.84, -0.06), (1.84, 0.06), (1.80, 0.10), (1.50, 0.10)],
        M["m_dark"],
        64,
        "flange",
        matrix=ax(6.75),
    )
    bolts((6.85, 0, C), (1, 0, 0), 1.68, 28, M, 0.018, 0.03)
    lathe(
        [
            (0, 0),
            (1.50, 0),
            (1.60, 0.02),
            (1.64, 0.06),
            (1.64, 0.14),
            (1.60, 0.17),
            (1.46, 0.17),
            (1.42, 0.13),
            (0, 0.13),
        ],
        M["m_paint"],
        72,
        "bulkhead",
        matrix=ax(X1 - 0.02),
    )
    bolts((X1 + 0.15, 0, C), (1, 0, 0), 1.53, 36, M, 0.016, 0.026)
    XF = X1 + 0.11
    for a in (0.62, 2.52):
        t = Vector((0, math.cos(a), math.sin(a)))
        beam(
            Vector((XF + 0.02, 0, C)) + t * 0.98,
            Vector((XF + 0.02, 0, C)) + t * 1.40,
            0.05,
            0.07,
            M,
            "m_paint",
        )
    dz = 1.36
    q = FACE(XF, 0, dz)
    plate(rrect(1.36, 2.26, 0.30), 0.07, M["m_grey"], q, 0.02)
    plate(
        rrect(1.06, 1.96, 0.20),
        0.085,
        M["m_paint"],
        q @ Matrix.Translation((0, 0, 0.05)),
        0.025,
        "door",
    )
    o = [(XF + 0.125, x, dz + y) for x, y in rrect(1.12, 2.02, 0.23)]
    pipe(o + [o[0], o[1]], 0.030, M["rubber"], 10, smooth=2)
    for z in (-0.62, -0.20, 0.62):
        beam(
            (XF + 0.150, -0.40, dz + z), (XF + 0.150, 0.40, dz + z), 0.05, 0.030, M, "m_paint"
        )  # stiffeners pressed into the door
    w = FACE(XF + 0.135, 0, dz + 0.36)
    lathe(
        [(0.165, 0.0), (0.165, 0.045), (0.185, 0.060), (0.225, 0.055), (0.245, 0.03), (0.25, 0)],
        M["m_dark"],
        48,
        "wframe",
        matrix=w,
    )
    lathe([(0, 0.012), (0.17, 0.012)], M["glass"], 48, "pane", matrix=w)
    bolts((XF + 0.19, 0, dz + 0.36), (1, 0, 0), 0.207, 14, M, 0.007, 0.012)
    c = Vector((XF + 0.26, 0.20, dz - 0.06))
    ring(c, (1, 0, 0), 0.150, 0.013, M["steel"], 36, 10)
    cyl(c - Vector((0.13, 0, 0)), c + Vector((0.015, 0, 0)), 0.030, M["steel"], n=18)
    for k in range(3):
        a = 2.094 * k + 0.4
        cyl(c, c + Vector((0, math.cos(a) * 0.15, math.sin(a) * 0.15)), 0.010, M["steel"], n=8)
    for s in (-1, 1):
        for z in (-0.78, -0.26, 0.26, 0.78):
            p = Vector((XF + 0.12, s * 0.61, dz + z))
            box(p, (0.09, 0.13, 0.085), M["m_grey"], bevel=0.012)
            cyl(
                p + Vector((0.045, -s * 0.05, -0.03)),
                p + Vector((0.045, -s * 0.05, 0.03)),
                0.017,
                M["steel"],
                n=10,
            )
            box(p + Vector((0.035, -s * 0.085, 0)), (0.03, 0.09, 0.04), M["steel"], bevel=0.006)
    for z in (-0.72, 0, 0.72):
        cyl(
            (XF + 0.12, -0.735, dz + z - 0.12),
            (XF + 0.12, -0.735, dz + z + 0.12),
            0.036,
            M["steel"],
            n=16,
        )
        box((XF + 0.10, -0.68, dz + z), (0.05, 0.14, 0.16), M["m_paint"], bevel=0.01)
    for s in (-1, 1):
        rail(
            [
                (XF + 0.03, s * 0.86, dz - 0.55),
                (XF + 0.17, s * 0.86, dz - 0.52),
                (XF + 0.17, s * 0.86, dz + 0.52),
                (XF + 0.03, s * 0.86, dz + 0.55),
            ],
            M,
            "m_yellow",
            0.018,
        )
    # control box, lamp housings, camera, valve
    box((XF + 0.09, 1.14, dz + 0.10), (0.13, 0.34, 0.50), M["m_grey"], bevel=0.02)
    box((XF + 0.160, 1.14, dz + 0.20), (0.012, 0.25, 0.17), M["glass"], bevel=0.004)
    for k in range(6):
        cyl(
            (XF + 0.155, 1.06 + 0.08 * (k % 3), dz + 0.02 - 0.07 * (k // 3)),
            (XF + 0.172, 1.06 + 0.08 * (k % 3), dz + 0.02 - 0.07 * (k // 3)),
            0.016,
            M[("red", "steel", "m_yellow")[k % 3]],
            n=12,
        )
    pipe(
        [
            (XF + 0.10, 1.14, dz - 0.15),
            (XF + 0.10, 1.16, dz - 0.5),
            (XF + 0.06, 1.10, dz - 0.85),
            (X1 - 0.3, 1.30, dz - 1.0),
        ],
        0.020,
        M["cable"],
        8,
        smooth=5,
    )
    for s in (-1, 1):
        beam((XF + 0.02, s * 0.80, 2.60), (XF + 0.30, s * 0.80, 2.66), 0.05, 0.05, M, "m_alu")
        lathe(
            [
                (0.045, -0.10),
                (0.10, -0.09),
                (0.125, 0.05),
                (0.135, 0.06),
                (0.115, 0.06),
                (0.10, 0.0),
                (0, -0.01),
            ],
            M["m_dark"],
            28,
            "lamp",
            matrix=Matrix.Translation((XF + 0.36, s * 0.80, 2.64))
            @ Matrix.Rotation(math.radians(125), 4, "Y"),
        )
    box((XF + 0.13, 0, 2.78), (0.20, 0.10, 0.10), M["m_paint"], bevel=0.015)
    cyl((XF + 0.23, 0, 2.78), (XF + 0.27, 0, 2.78), 0.035, M["glass"], n=18)
    lathe(
        [(0.075, 0), (0.075, 0.05), (0.095, 0.06), (0.095, 0.10), (0.06, 0.13), (0, 0.13)],
        M["m_alu"],
        28,
        "valve",
        matrix=FACE(XF + 0.02, -1.12, dz + 0.62),
    )
    lathe(
        [(0.05, 0), (0.05, 0.04), (0.07, 0.05), (0.07, 0.08), (0, 0.10)],
        M["m_alu"],
        24,
        "valve2",
        matrix=FACE(XF + 0.02, -1.10, dz + 0.30),
    )
    # porch and two steps, rails
    P0, P1 = X1 + 0.12, X1 + 1.72
    grate(P0, P1, -1.0, 1.0, 0.345, M)
    for x in (P0 + 0.12, P1 - 0.12):
        for y in (-0.9, 0.9):
            cyl((x, y, 0), (x, y, 0.33), 0.03, M["m_alu"], n=12)
            cyl((x, y, 0), (x, y, 0.02), 0.09, M["m_alu"], n=20)
    grate(P1 + 0.03, P1 + 0.36, -0.85, 0.85, 0.185, M, step=0.06)
    for y in (-0.86, 0.86):
        beam((P1, y, 0.33), (P1 + 0.50, y, 0.03), 0.03, 0.09, M, "m_alu")
    for y in (-1.0, 1.0):
        rail(
            [
                (P0 + 0.05, y, 1.35),
                (P1 - 0.05, y, 1.35),
                (P1 + 0.10, y, 1.28),
                (P1 + 0.62, y, 0.98),
                (P1 + 0.66, y, 0.86),
            ],
            M,
            "m_yellow",
            0.021,
            [
                ((P0 + 0.05, y, 0.34), (P0 + 0.05, y, 1.35)),
                ((P1 - 0.05, y, 0.34), (P1 - 0.05, y, 1.35)),
                ((P1 + 0.62, y, 0.0), (P1 + 0.62, y, 0.98)),
            ],
        )
        rail(
            [(P0 + 0.05, y, 0.86), (P1 - 0.05, y, 0.86), (P1 + 0.62, y, 0.52)], M, "m_yellow", 0.014
        )
    # gas bottles strapped to the tunnel, handrails, lines into the ground
    for k in range(3):
        z = 0.62 + 0.36 * k
        y = -math.sqrt(max(0.01, 1.70**2 - (z - C) ** 2))
        lathe(
            [
                (0, 0),
                (0.09, 0.012),
                (0.145, 0.07),
                (0.15, 0.14),
                (0.15, 1.06),
                (0.145, 1.13),
                (0.09, 1.19),
                (0.03, 1.21),
                (0.03, 1.27),
                (0, 1.27),
            ],
            M["m_gold"] if k == 1 else M["m_paint"],
            28,
            "bottle",
            matrix=Matrix.Translation((7.95, y, z)) @ Matrix.Rotation(math.pi / 2, 4, "Y"),
        )
        for x in (8.2, 8.95):
            ring((x, y, z), (1, 0, 0), 0.158, 0.010, M["m_alu"], 28, 6)
        pipe(
            [(9.2, y, z), (9.33, y, z), (9.38, y + 0.03, z + 0.12), (9.38, y + 0.10, 1.75)],
            0.010,
            M["pipe"],
            8,
            smooth=4,
        )
    for a in (0.55, 2.59):
        p = lambda x, r: Vector((x, math.cos(a) * r, C + math.sin(a) * r))
        rail([p(7.1, 1.56), p(7.12, 1.66), p(9.9, 1.66), p(9.92, 1.56)], M, "m_yellow", 0.016)
    for y, r in ((1.35, 0.035), (1.55, 0.025), (1.72, 0.045)):
        pipe(
            [
                (9.1, y - 0.25, 0.55),
                (9.12, y + 0.08, 0.35),
                (9.2, y + 0.32, 0.05),
                (9.0, y + 0.9, 0.03),
                (8.2, y + 1.6, 0.04),
                (6.4, y + 2.2, 0.03),
            ],
            r,
            M["cable"],
            10,
            smooth=6,
        )
    for x in (7.3, 8.7, 10.0):
        for s in (-1, 1):
            beam((x, s * 0.55, 0.03), (x, s * 1.02, 0.42), 0.09, 0.10, M, "m_alu")
            box((x, s * 0.8, 0.03), (0.22, 0.62, 0.06), M["m_alu"], bevel=0.01)


def plant(M):
    """Water plant: three insulated tanks on skids, pipework, pump house. Tanks lie along y."""
    for i in range(3):
        x = i * 1.62
        mt = M["m_gold"] if i == 1 else M["m_white"]
        T = Matrix.Translation((x, -1.5, 0.98)) @ Matrix.Rotation(-math.pi / 2, 4, "X")
        pr = [
            (0.66 * math.sin(math.pi / 2 * k / 9), 0.34 - 0.34 * math.cos(math.pi / 2 * k / 9))
            for k in range(10)
        ]
        pr += [(0.66, 0.6), (0.66, 1.2), (0.66, 1.8), (0.66, 2.4)] + [
            (0.66 * math.cos(math.pi / 2 * k / 9), 2.66 + 0.34 * math.sin(math.pi / 2 * k / 9))
            for k in range(10)
        ]
        lathe(pr, mt, 48, "tank", matrix=T)
        for y in (-0.95, 0, 0.95):
            ring((x, y, 0.98), (0, 1, 0), 0.672, 0.014, M["m_alu"], 44, 6)
        for y in (-0.85, 0.85):
            for s in (-1, 1):
                beam((x + s * 0.58, y, 0.10), (x + s * 0.40, y, 0.50), 0.10, 0.08, M, "m_alu")
            beam((x - 0.72, y, 0.08), (x + 0.72, y, 0.08), 0.12, 0.10, M, "m_alu")
        for s in (-1, 1):
            beam((x + s * 0.62, -1.35, 0.05), (x + s * 0.62, 1.35, 0.05), 0.10, 0.09, M, "m_grey")
        lathe(
            [(0.17, 0), (0.17, 0.05), (0.21, 0.055), (0.21, 0.09), (0, 0.10)],
            M["m_paint"],
            28,
            "cap",
            matrix=Matrix.Translation((x, 0.2, 1.62)),
        )
        bolts((x, 0.2, 1.715), (0, 0, 1), 0.185, 12, M, 0.010, 0.016)
        pipe(
            [(x, -1.45, 0.98), (x, -1.72, 0.98), (x, -1.80, 0.90), (x, -1.80, 0.42)],
            0.045,
            M["m_alu"],
            14,
            smooth=5,
        )
        c = Vector((x, -1.80, 0.70))
        lathe(
            [(0.075, -0.06), (0.095, -0.05), (0.095, 0.05), (0.075, 0.06)],
            M["m_grey"],
            24,
            "valve",
            matrix=Matrix.Translation(c),
        )
        cyl(c, c + Vector((0, -0.20, 0)), 0.018, M["steel"], n=10)
        ring(c + Vector((0, -0.20, 0)), (0, 1, 0), 0.085, 0.011, M["red"], 28, 8)
        for a in (0, 1.571):
            cyl(
                c + Vector((math.cos(a) * 0.085, -0.20, math.sin(a) * 0.085)),
                c - Vector((math.cos(a) * 0.085, 0.20, math.sin(a) * 0.085)),
                0.007,
                M["red"],
                n=6,
            )
    pipe(
        [
            (-1.5, -1.80, 0.42),
            (0, -1.80, 0.42),
            (1.7, -1.80, 0.42),
            (3.35, -1.80, 0.42),
            (3.5, -1.80, 0.40),
            (3.62, -1.95, 0.30),
            (3.62, -2.6, 0.12),
            (3.62, -3.9, 0.10),
        ],
        0.055,
        M["m_white"],
        14,
        smooth=4,
    )
    for x in (-0.8, 0.8, 2.4):
        beam((x, -1.80, 0.0), (x, -1.80, 0.36), 0.08, 0.08, M, "m_grey")
    B = Vector((-2.35, -0.35, 0.95))
    box(B, (1.55, 2.1, 1.62), M["m_paint"], bevel=0.05, seg=2)
    box(B - Vector((0, 0, 0.86)), (1.75, 2.3, 0.12), M["m_grey"], bevel=0.02)
    box(B + Vector((0, 0, 0.86)), (1.66, 2.2, 0.10), M["m_grey"], bevel=0.02)
    for k in range(9):
        box(
            B + Vector((-0.80, -0.45, -0.42 + 0.10 * k)),
            (0.05, 0.86, 0.028),
            M["m_alu"],
            rot=(0, 0.6, 0),
            bevel=0.004,
        )
    q = FACE(B.x + 0.775, B.y + 0.35, B.z - 0.05)
    plate(rrect(0.86, 1.24, 0.08), 0.03, M["m_paint"], q, 0.01)
    cyl(
        (B.x + 0.84, B.y + 0.02, B.z), (B.x + 0.84, B.y + 0.02, B.z + 0.16), 0.014, M["steel"], n=10
    )
    bolts(q @ Vector((0, 0, 0.03)), (1, 0, 0), 0.36, 8, M, 0.012, 0.018)
    cyl(B + Vector((-0.3, 0.5, 0.9)), B + Vector((-0.3, 0.5, 1.75)), 0.09, M["m_alu"], n=24)
    lathe(
        [(0.09, 0), (0.17, 0.03), (0.17, 0.05), (0, 0.16)],
        M["m_alu"],
        28,
        "cowl",
        matrix=Matrix.Translation(B + Vector((-0.3, 0.5, 1.80))),
    )
    box(B + Vector((0.35, 0.55, 1.02)), (0.5, 0.6, 0.24), M["m_dark"], bevel=0.02)
    pipe(
        [(-2.0, -1.42, 0.55), (-2.0, -1.62, 0.52), (-1.9, -1.78, 0.46), (-1.5, -1.80, 0.42)],
        0.045,
        M["m_alu"],
        14,
        smooth=5,
    )
    pipe(
        [
            (-2.9, -1.42, 0.30),
            (-2.95, -1.9, 0.08),
            (-2.4, -2.6, 0.05),
            (-1.2, -3.3, 0.05),
            (0.2, -3.9, 0.06),
        ],
        0.03,
        M["cable"],
        10,
        smooth=6,
    )


def mast(M):
    V = lambda k, z, r: Vector((math.cos(2.094 * k) * r, math.sin(2.094 * k) * r, z))
    H = 7.6
    n = 9
    R = lambda z: 0.30 - 0.16 * z / H
    for k in range(3):
        cyl(V(k, 0, R(0)), V(k, H, R(H)), 0.020, M["m_alu"], n=10)
        lathe(
            [(0, 0), (0.13, 0), (0.13, 0.02), (0.03, 0.04)],
            M["m_grey"],
            20,
            "foot",
            matrix=Matrix.Translation(V(k, 0, R(0))),
        )
        for i in range(n):
            z0, z1 = H * i / n, H * (i + 1) / n
            cyl(V(k, z0, R(z0)), V(k + 1, z1, R(z1)), 0.010, M["m_alu"], n=7)
            cyl(V(k, z1, R(z1)), V(k + 1, z1, R(z1)), 0.010, M["m_alu"], n=7)
        cyl(V(k, 5.6, 0.2), V(k, 0.02, 3.4) * 1.0, 0.006, M["steel"], n=6)
        lathe(
            [(0, 0), (0.11, 0), (0.09, 0.10), (0, 0.12)],
            M["m_grey"],
            14,
            "anchor",
            matrix=Matrix.Translation(V(k, 0, 3.4)),
        )
    box((0.42, 0, 0.95), (0.30, 0.42, 0.62), M["m_paint"], bevel=0.02)
    box((0.58, 0, 0.98), (0.02, 0.30, 0.40), M["m_grey"], bevel=0.006)
    pipe(
        [(0.42, 0, 0.64), (0.42, 0.05, 0.3), (0.5, 0.4, 0.04), (1.4, 1.0, 0.03), (2.6, 1.2, 0.03)],
        0.022,
        M["cable"],
        8,
        smooth=5,
    )
    pipe(
        [(0.30, 0.05, 1.3), (0.22, 0.08, 2.2), (0.18, 0.05, 4.5), (0.16, 0.05, 6.3)],
        0.016,
        M["cable"],
        8,
        smooth=3,
    )
    q = Matrix.Translation((0.30, 0, 6.55)) @ Matrix.Rotation(math.radians(52), 4, "Y")
    lathe(
        [
            (0.05, 0.02),
            (0.30, 0.05),
            (0.56, 0.17),
            (0.78, 0.36),
            (0.80, 0.37),
            (0.78, 0.34),
            (0.55, 0.14),
            (0.05, 0),
        ],
        M["m_paint"],
        48,
        "dish",
        closed=True,
        matrix=q,
    )
    beam((0.12, 0, 6.45), (0.30, 0, 6.55), 0.09, 0.09, M, "m_grey")
    for k in range(3):
        a = 2.094 * k
        cyl(
            q @ Vector((math.cos(a) * 0.66, math.sin(a) * 0.66, 0.26)),
            q @ Vector((0, 0, 0.80)),
            0.010,
            M["m_alu"],
            n=6,
        )
    cyl(q @ Vector((0, 0, 0.72)), q @ Vector((0, 0, 0.86)), 0.05, M["m_dark"], n=16)
    beam((-0.55, 0, 7.3), (0.55, 0, 7.3), 0.035, 0.035, M, "m_alu")
    for x in (-0.55, 0.55):
        cyl((x, 0, 7.3), (x, 0, 7.52), 0.012, M["m_alu"], n=8)
        sphere((x, 0, 7.55), 0.045, M["m_paint"], 16, 10)
    cyl((0, 0, 7.6), (0, 0, 7.78), 0.03, M["m_dark"], n=12)
    lathe(
        [(0, 0), (0.05, 0), (0.05, 0.10), (0, 0.13)],
        M["red"],
        16,
        "beacon",
        matrix=Matrix.Translation((0, 0, 7.78)),
    )


def array(M):
    """One solar panel on the ground, 3.4 by 1.7 m, tilted 27°, facing -y."""
    t = math.radians(27)
    q = Matrix.Translation((0, 0, 0.95)) @ Matrix.Rotation(t, 4, "X")
    box(
        (0, 0, 0),
        (3.36, 1.66, 0.022),
        M["m_cells"],
        matrix=q @ Matrix.Translation((0, 0, 0.012)),
        bevel=0,
    )
    for y in (-0.84, 0.84):
        o = box(
            (0, 0, 0),
            (3.44, 0.045, 0.06),
            M["m_alu"],
            matrix=q @ Matrix.Translation((0, y, 0)),
            bevel=0.006,
        )
    for x in (-1.70, 0, 1.70):
        o = box(
            (0, 0, 0),
            (0.045, 1.66, 0.055),
            M["m_alu"],
            matrix=q @ Matrix.Translation((x, 0, -0.004)),
            bevel=0.006,
        )
    for x in (-1.25, 1.25):
        a = q @ Vector((x, 0.62, -0.03))
        b = q @ Vector((x, -0.62, -0.03))
        cyl(a, (x, a.y + 0.10, 0.02), 0.024, M["m_alu"], n=12)
        cyl(b, (x, b.y - 0.02, 0.02), 0.024, M["m_alu"], n=12)
        cyl((x, a.y + 0.09, 0.18), (x, b.y - 0.02, 0.18), 0.014, M["m_alu"], n=8)
        cyl(a, (x, b.y, 0.2), 0.012, M["m_alu"], n=8)
        for p in ((x, a.y + 0.10, 0), (x, b.y - 0.02, 0)):
            lathe(
                [(0, 0), (0.12, 0), (0.12, 0.015), (0.03, 0.035)],
                M["m_grey"],
                20,
                "pad",
                matrix=Matrix.Translation(p),
            )
    box((0, 0.45, 0.86), (0.34, 0.22, 0.10), M["m_dark"], bevel=0.012)
    pipe(
        [(0.17, 0.45, 0.86), (0.6, 0.62, 0.5), (1.1, 0.9, 0.05), (1.72, 0.95, 0.03)],
        0.012,
        M["cable"],
        8,
        smooth=5,
    )


def case(M, c, s, mat, lid=0.24):
    x, y, z = s
    c = Vector(c)
    box(
        c + Vector((0, 0, z * (1 - lid) / 2)),
        (x, y, z * (1 - lid) - 0.01),
        M[mat],
        bevel=0.03,
        seg=2,
    )
    box(
        c + Vector((0, 0, z * (1 - lid / 2))),
        (x * 1.012, y * 1.012, z * lid - 0.01),
        M[mat],
        bevel=0.035,
        seg=2,
    )
    for a in (-1, 1):
        for b in (-1, 1):
            box(
                c + Vector((a * x * 0.475, b * y * 0.47, z * 0.5)),
                (x * 0.075, y * 0.09, z * 1.02),
                M["m_dark"],
                bevel=0.012,
            )
        cyl(
            c + Vector((a * x * 0.51, -y * 0.18, z * 0.62)),
            c + Vector((a * x * 0.51, y * 0.18, z * 0.62)),
            0.014,
            M["steel"],
            n=10,
        )
        box(
            c + Vector((a * x * 0.26, -y * 0.515, z * (1 - lid))),
            (0.07, 0.025, 0.12),
            M["steel"],
            bevel=0.006,
        )
        box(
            c + Vector((a * x * 0.26, 0, z * 0.5)),
            (0.045, y * 1.03, z * 1.025),
            M["m_dark"],
            bevel=0.004,
        )
    box(
        c + Vector((0, -y * 0.508, z * 0.42)), (x * 0.26, 0.012, z * 0.24), M["m_grey"], bevel=0.004
    )


def crates(M):
    case(M, (0, 0, 0), (1.35, 0.85, 0.72), "m_paint")
    case(M, (0.1, 0.05, 0.73), (1.0, 0.72, 0.46), "m_grey")
    case(M, (1.65, 0.25, 0), (1.05, 1.0, 0.95), "m_white")
    case(M, (0.35, 1.35, 0), (2.2, 0.62, 0.52), "m_grey")
    for x, y in ((-1.15, 0.1), (-1.35, 0.85)):
        lathe(
            [
                (0, 0),
                (0.27, 0),
                (0.29, 0.02),
                (0.29, 0.28),
                (0.305, 0.30),
                (0.29, 0.32),
                (0.29, 0.60),
                (0.305, 0.62),
                (0.29, 0.64),
                (0.29, 0.88),
                (0.27, 0.90),
                (0, 0.89),
            ],
            M["m_paint"] if y < 0.5 else M["m_gold"],
            36,
            "drum",
            matrix=Matrix.Translation((x, y, 0)),
        )


def saddle(M, R=4.4):
    """Holds a hull of radius R whose axis runs along x, centre at the origin; its feet end 1.3 m below the hull."""
    B = -(R + 1.3)
    for s in (-1, 1):
        a0 = math.radians(-90 + s * 37)
        arc = []
        for k in range(13):
            a = a0 + math.radians(24) * (k / 12 - 0.5)
            arc.append(a)
        for x in (-0.38, 0.38):
            pipe(
                [(x, math.cos(a) * (R + 0.30), math.sin(a) * (R + 0.30)) for a in arc[::3]],
                0.085,
                M["yellow"],
                12,
                smooth=4,
            )
        v = []
        f = []
        for i, a in enumerate(arc):
            for r in (R + 0.02, R + 0.17):
                for x in (-0.55, 0.55):
                    v.append((x, math.cos(a) * r, math.sin(a) * r))
        for i in range(12):
            b = i * 4
            f += [
                (b, b + 1, b + 5, b + 4),
                (b + 3, b + 2, b + 6, b + 7),
                (b, b + 4, b + 6, b + 2),
                (b + 1, b + 3, b + 7, b + 5),
            ]
        f += [(0, 2, 3, 1), (48, 49, 51, 50)]
        obj("pad", v, f, M["rubber"], smooth=False)
        for x in (-0.38, 0.38):
            for k in (1, 6, 11):
                a = arc[k]
                p = Vector((x, math.cos(a) * (R + 0.30), math.sin(a) * (R + 0.30)))
                e = Vector((x, s * (2.0 + 0.55 * (k / 11 if s > 0 else 1 - k / 11)), B + 0.12))
                beam(p, e, 0.12, 0.14, M, "yellow")
        beam((-0.38, s * 2.0, B + 0.5), (0.38, s * 2.6, B + 0.5), 0.08, 0.08, M, "yellow")
        cyl(
            (0, s * 3.0, B + 0.1),
            (0, math.cos(a0) * (R + 0.35), math.sin(a0) * (R + 0.35)),
            0.11,
            M["steel"],
            n=20,
        )
        cyl(
            (0, s * 3.0, B + 0.1),
            (
                0,
                s * 3.0 * 0.85 + math.cos(a0) * (R + 0.35) * 0.15,
                (B + 0.1) * 0.62 + math.sin(a0) * (R + 0.35) * 0.38,
            ),
            0.16,
            M["ground"],
            n=24,
        )
    for x in (-0.70, 0.70):
        beam((x, -3.3, B + 0.10), (x, 3.3, B + 0.10), 0.22, 0.24, M, "yellow")
    for y in (-3.2, -1.1, 1.1, 3.2):
        beam((-0.70, y, B + 0.10), (0.70, y, B + 0.10), 0.18, 0.20, M, "yellow")
    for y in (-2.1, 2.1):
        beam((-0.6, y - 0.9, B + 0.1), (0.6, y + 0.9, B + 0.1), 0.09, 0.10, M, "yellow")


def tower(M):
    """Two metres of support tower, 1.6 by 6.8 m on plan."""
    for x in (-0.7, 0.7):
        for y in (-3.2, -1.1, 1.1, 3.2):
            beam((x, y, 0), (x, y, 2.0), 0.16, 0.16, M, "yellow")
        for z in (0.08, 1.92):
            beam((x, -3.2, z), (x, 3.2, z), 0.13, 0.14, M, "yellow")
        for y in (-3.2, 1.1):
            beam((x, y, 0.1), (x, y + 2.1, 1.9), 0.09, 0.09, M, "yellow")
            beam((x, y + 2.1, 0.1), (x, y, 1.9), 0.09, 0.09, M, "yellow")
        beam((x, -1.1, 0.1), (x, 1.1, 1.9), 0.09, 0.09, M, "yellow")
    for y in (-3.2, -1.1, 1.1, 3.2):
        for z in (0.08, 1.92):
            beam((-0.7, y, z), (0.7, y, z), 0.12, 0.13, M, "yellow")
        beam((-0.7, y, 0.1), (0.7, y, 1.9), 0.08, 0.08, M, "yellow")


def casters(M):
    for x in (-0.7, 0.7):
        for y in (-3.2, 3.2):
            cyl(
                (x - 0.09, y - 0.13, 0.24),
                (x + 0.09, y - 0.13, 0.24),
                0.24,
                M["rubber"],
                n=36,
                bevel=0.02,
            )
            cyl((x - 0.10, y - 0.13, 0.24), (x + 0.10, y - 0.13, 0.24), 0.12, M["steel"], n=24)
            box((x, y - 0.06, 0.44), (0.30, 0.34, 0.05), M["ground"], bevel=0.01)
            for s in (-1, 1):
                box((x + s * 0.13, y - 0.09, 0.34), (0.02, 0.22, 0.24), M["ground"], bevel=0.006)
            cyl((x, y, 0.46), (x, y, 0.56), 0.09, M["steel"], n=18)


def platform(M):
    """Work platform on wheels: deck 5.2 m up, stairs along its side."""
    H = 5.2
    W, D = 3.6, 1.7
    for x in (-W / 2, 0, W / 2):
        for y in (-D / 2, D / 2):
            beam((x, y, 0.30), (x, y, H), 0.08, 0.08, M, "ground")
    for z in (0.36, 1.95, 3.6, H - 0.06):
        for y in (-D / 2, D / 2):
            beam((-W / 2, y, z), (W / 2, y, z), 0.06, 0.08, M, "ground")
        for x in (-W / 2, 0, W / 2):
            beam((x, -D / 2, z), (x, D / 2, z), 0.06, 0.08, M, "ground")
    for y in (-D / 2, D / 2):
        for z0, z1 in ((0.4, 1.9), (2.0, 3.55), (3.65, H - 0.1)):
            for x in (-W / 2, 0):
                cyl((x, y, z0), (x + W / 2, y, z1), 0.018, M["ground"], n=8)
                cyl((x + W / 2, y, z0), (x, y, z1), 0.018, M["ground"], n=8)
    box((0, 0, H + 0.01), (W + 0.1, D + 0.1, 0.05), M["floor"], bevel=0.006)
    for y in (-D / 2, D / 2):
        rail(
            [(-W / 2, y, H + 1.1), (W / 2, y, H + 1.1)],
            M,
            "yellow",
            0.024,
            [((x, y, H), (x, y, H + 1.1)) for x in (-W / 2, -W / 4, 0, W / 4, W / 2)],
        )
        rail([(-W / 2, y, H + 0.55), (W / 2, y, H + 0.55)], M, "yellow", 0.016)
        box((0, y, H + 0.09), (W, 0.012, 0.12), M["yellow"], bevel=0)
    rail([(-W / 2, -D / 2, H + 1.1), (-W / 2, D / 2, H + 1.1)], M, "yellow", 0.024)
    rail([(-W / 2, -D / 2, H + 0.55), (-W / 2, D / 2, H + 0.55)], M, "yellow", 0.016)
    y0 = D / 2 + 0.10
    x0, x1 = -W / 2 - 1.6, W / 2 + 0.35
    n = 24
    for y in (y0, y0 + 0.80):
        beam((x0, y, 0.12), (x1, y, H - 0.02), 0.04, 0.22, M, "ground")
    for k in range(1, n):
        u = k / n
        box(
            (x0 + (x1 - x0) * u, y0 + 0.40, 0.12 + (H - 0.14) * u),
            (0.27, 0.78, 0.03),
            M["floor"],
            bevel=0.004,
        )
    for y in (y0, y0 + 0.80):
        rail(
            [(x0 + 0.05, y, 1.05), (x1 - 0.1, y, H + 1.02), (x1 + 0.1, y, H + 1.08)],
            M,
            "yellow",
            0.022,
            [
                (
                    (x0 + (x1 - x0) * u, y, 0.16 + (H - 0.14) * u),
                    (x0 + (x1 - x0) * u, y, 1.12 + (H - 0.1) * u),
                )
                for u in (0.04, 0.28, 0.52, 0.76, 0.97)
            ],
        )
        rail([(x0 + 0.05, y, 0.62), (x1 - 0.1, y, H + 0.56)], M, "yellow", 0.013)
    box((x1 + 0.42, y0 + 0.02, H + 0.01), (0.92, 1.62, 0.05), M["floor"], bevel=0.006)
    beam((W / 2, -D / 2, H - 0.05), (x1 + 0.85, -D / 2, H - 0.05), 0.06, 0.08, M, "ground")
    beam((x1 + 0.85, -D / 2, H - 0.05), (x1 + 0.85, y0 + 0.8, H - 0.05), 0.06, 0.08, M, "ground")
    beam((x1 + 0.85, y0 + 0.8, H - 0.05), (x1 + 0.85, y0 + 0.8, 0.3), 0.07, 0.07, M, "ground")
    beam((x1 + 0.85, -D / 2, H - 0.05), (x1 + 0.85, -D / 2, 0.3), 0.07, 0.07, M, "ground")
    rail(
        [
            (W / 2, -D / 2, H + 1.1),
            (x1 + 0.85, -D / 2, H + 1.1),
            (x1 + 0.86, -D / 2 + 0.1, H + 1.1),
            (x1 + 0.86, y0 + 0.8, H + 1.1),
        ],
        M,
        "yellow",
        0.024,
        [
            ((x1 + 0.85, -D / 2, H), (x1 + 0.85, -D / 2, H + 1.1)),
            ((x1 + 0.85, y0 + 0.8, H), (x1 + 0.85, y0 + 0.8, H + 1.1)),
        ],
    )
    for x, y in ((-W / 2, -D / 2), (-W / 2, D / 2), (W / 2, -D / 2), (x1 + 0.85, y0 + 0.8)):
        cyl((x - 0.04, y, 0.15), (x + 0.04, y, 0.15), 0.15, M["rubber"], n=28, bevel=0.01)
        box((x, y, 0.28), (0.14, 0.14, 0.05), M["steel"], bevel=0.006)
        cyl((x - 0.05, y, 0.15), (x + 0.05, y, 0.15), 0.05, M["steel"], n=14)


PARTS = dict(
    lock=lock,
    plant=plant,
    mast=mast,
    array=array,
    crates=crates,
    saddle=saddle,
    tower=tower,
    casters=casters,
    platform=platform,
)
