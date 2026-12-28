from ships import *

R = 4.1
AP = R * math.cos(math.pi / 8)
ZB = 2.0
ZT = 3.9
vert = lambda k, z=0.0, r=R: Vector(
    (r * math.cos(math.pi / 8 + k * math.pi / 4), r * math.sin(math.pi / 8 + k * math.pi / 4), z)
)


def beam(a, b, w, h, M, mat="alu"):
    a = Vector(a)
    b = Vector(b)
    d = (b - a).normalized()
    up = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    s = d.cross(up).normalized()
    u = s.cross(d)
    m = Matrix(((*d, 0), (*s, 0), (*u, 0), (0, 0, 0, 1))).transposed()
    box(
        (0, 0, 0),
        ((b - a).length, w, h),
        M[mat],
        matrix=Matrix.Translation((a + b) / 2) @ m,
        bevel=0.012,
    )


def octo(z0, z1, r, mat, M, inset=0.0):
    v = [vert(k, z0, r) for k in range(8)] + [vert(k, z1, r) for k in range(8)]
    f = [tuple(range(7, -1, -1)), tuple(range(8, 16))] + [
        (k, (k + 1) % 8, 8 + (k + 1) % 8, 8 + k) for k in range(8)
    ]
    return obj("oct", v, f, M[mat], smooth=False)


def small_engine(M, p):
    p = Vector(p)
    m = Matrix.Translation(p)
    pr = bell_profile(0.055, 0.42, 0.98, 14)
    lathe(
        [(r, z) for r, z in pr] + [(r + 0.010, z) for r, z in pr[::-1]],
        M["bell"],
        36,
        "bell",
        closed=True,
        matrix=m,
    )
    ring(p + Vector((0, 0, -0.95)), (0, 0, 1), 0.425, 0.012, M["steel"], 36, 6)
    ring(p + Vector((0, 0, -0.42)), (0, 0, 1), pr[8][0] + 0.02, 0.012, M["steel"], 36, 6)
    lathe(
        [
            (0.055, 0),
            (0.09, 0.03),
            (0.12, 0.09),
            (0.12, 0.24),
            (0.15, 0.25),
            (0.15, 0.29),
            (0.08, 0.31),
            (0.0, 0.31),
        ],
        M["steel"],
        24,
        "chamber",
        matrix=m,
    )
    for k in range(3):
        a = k * 2.09 + 0.4
        pipe(
            [
                p + Vector((math.cos(a) * 0.07, math.sin(a) * 0.07, 0.28)),
                p + Vector((math.cos(a) * 0.2, math.sin(a) * 0.2, 0.24)),
                p + Vector((math.cos(a) * 0.24, math.sin(a) * 0.24, 0.05)),
                p + Vector((math.cos(a) * 0.16, math.sin(a) * 0.16, -0.12)),
            ],
            0.018,
            M["pipe"],
            8,
            smooth=4,
        )
        box(
            p + Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, 0.12)),
            (0.08, 0.08, 0.12),
            M["dark"],
            rot=(0, 0, a),
        )


def descent(M):
    # decks, frame
    octo(ZT - 0.07, ZT, R * 1.01, "deck", M)
    octo(ZB, ZB + 0.05, R * 0.99, "blackb", M)
    for k in range(8):
        a, b = vert(k, ZB + 0.06), vert(k + 1, ZB + 0.06)
        beam(a, b, 0.13, 0.16, M)
        beam(vert(k, ZT - 0.15), vert(k + 1, ZT - 0.15), 0.13, 0.15, M)
        beam(vert(k, ZB), vert(k, ZT - 0.05), 0.12, 0.12, M)
        box(
            vert(k, ZT - 0.15),
            (0.24, 0.24, 0.22),
            M["cast"],
            rot=(0, 0, math.pi / 8 + k * math.pi / 4),
        )
        box(
            vert(k, ZB + 0.08),
            (0.24, 0.24, 0.22),
            M["cast"],
            rot=(0, 0, math.pi / 8 + k * math.pi / 4),
        )
        beam(vert(k, ZT - 0.12, R * 0.98), (0, 0, ZT - 0.12), 0.10, 0.12, M)
        mid = (vert(k, 0) + vert(k + 1, 0)) / 2
        n = mid.normalized()
        t = Vector((-n.y, n.x, 0))
        w = (vert(k + 1, 0) - vert(k, 0)).length
        ang = math.atan2(n.y, n.x)
        leg = k % 2 == 1
        if leg:  # closed bays behind the legs
            gold = k in (1, 5)
            c = n * (AP - 0.07)
            box(
                c + Vector((0, 0, (ZB + ZT) / 2)),
                (0.06, w - 0.26, ZT - ZB - 0.38),
                M["goldb" if gold else "whiteb"],
                rot=(0, 0, ang),
                bevel=0.02,
            )
            for s in (-1, 1):
                box(
                    c + t * s * (w * 0.5 - 0.30) + n * 0.05 + Vector((0, 0, ZB + 1.55)),
                    (0.05, 0.22, 0.26),
                    M["grey"],
                    rot=(0, 0, ang),
                )
            if not gold:
                box(
                    c + n * 0.05 + Vector((0, 0, ZB + 0.62)),
                    (0.06, 1.1, 0.7),
                    M["radiator"],
                    rot=(0, 0, ang),
                    bevel=0.012,
                )
            for s in (-0.42, 0, 0.42):
                for z in (ZB + 0.3, ZT - 0.35):
                    cyl(
                        c + n * 0.03 + t * s * w + Vector((0, 0, z)),
                        c + n * 0.055 + t * s * w + Vector((0, 0, z)),
                        0.022,
                        M["steel"],
                        n=8,
                    )
        else:  # open bays with the big tanks
            cyl(vert(k, ZB + 0.2), vert(k + 1, ZT - 0.2), 0.035, M["alu"], n=10)
            cyl(vert(k, ZT - 0.2), vert(k + 1, ZB + 0.2), 0.035, M["alu"], n=10)
            c = n * 2.42 + Vector((0, 0, 2.97))
            q = (k // 2) % 2
            sphere(c, 0.99, M["silverb" if q else "whiteb"], 44, 24)
            for z in (-0.33, 0.33):
                ring(c + Vector((0, 0, z)), (0, 0, 1), 0.94, 0.018, M["alu"], 44, 6)
            for g in range(5):
                b = 2 * math.pi * g / 5 + ang
                d = Vector((math.cos(b), math.sin(b), 0))
                cyl(
                    c + d * 0.93 + Vector((0, 0, 0.33)),
                    c + d * 1.18 + Vector((0, 0, 0.80)),
                    0.022,
                    M["alu"],
                    n=8,
                )
            cyl(c + Vector((0, 0, -0.99)), c + Vector((0, 0, -1.0)), 0.10, M["steel"], n=16)
            pipe(
                [
                    c + n * 0.1 + Vector((0, 0, -0.98)),
                    c + n * 0.3 + Vector((0, 0, -1.02)),
                    c + n * 0.75 + t * 0.4 + Vector((0, 0, -0.90)),
                    c + n * 0.80 + t * 0.95 + Vector((0, 0, -0.82)),
                ],
                0.04,
                M["pipe"],
                10,
                smooth=5,
            )
            for s in (-1, 1):
                p = n * (AP - 0.45) + t * s * (w * 0.5 - 0.42) + Vector((0, 0, ZB + 0.42))
                sphere(p, 0.26, M["carbon"], 22, 14)
                ring(p, (0, 0, 1), 0.262, 0.012, M["alu"], 24, 5)
                cyl(p + Vector((0, 0, 0.25)), p + Vector((0, 0, 0.32)), 0.03, M["steel"], n=10)
                pipe(
                    [
                        p + Vector((0, 0, 0.32)),
                        p + Vector((0, 0, 0.45)) - n * 0.1,
                        p - n * 0.4 + Vector((0, 0, 0.6)),
                    ],
                    0.012,
                    M["pipe"],
                    6,
                    smooth=3,
                )
    # floor of the open bays, underside blankets, engines in pairs between the legs
    for k in range(8):
        t = (k // 2) / 4 * 2 * math.pi + math.pi / 4 + (0.2 if k % 2 else -0.2)
        p = Vector((math.cos(t) * 3.1, math.sin(t) * 3.1, 1.86))
        lathe(
            [(0.30, 0.18), (0.34, 0.06), (0.22, -0.02), (0.14, -0.02)],
            M["gold"],
            24,
            "boot",
            matrix=Matrix.Translation(p),
        )
    lathe(
        [(0, ZB - 0.10), (2.2, ZB - 0.09), (2.35, ZB - 0.02), (2.35, ZB)], M["goldb"], 48, "belly"
    )
    box((0.9, -0.6, ZB - 0.18), (0.42, 0.32, 0.18), M["grey"])
    lathe(
        [(0, -0.02), (0.13, -0.02), (0.15, 0.05)],
        M["white"],
        24,
        "radar",
        matrix=Matrix.Translation((0.9, -0.6, ZB - 0.28)),
    )
    box((-1.1, 0.5, ZB - 0.15), (0.24, 0.24, 0.12), M["dark"])
    sphere((-1.1, 0.5, ZB - 0.23), 0.07, M["glass"], 14, 8)
    m = Matrix.Translation((3.9, 0, ZT + 1.62)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
    lathe(
        [
            (0, -0.02),
            (0.98, -0.02),
            (1.02, 0.03),
            (0.98, 0.07),
            (0.90, 0.08),
            (0.86, 0.05),
            (0, 0.05),
        ],
        M["paint"],
        56,
        "bulkhead",
        matrix=m,
    )
    bolts((3.9 + 0.07, 0, ZT + 1.62), (1, 0, 0), 0.94, 28, M, 0.012, 0.02)
    # a pressure hatch with one small window, latches all round, handrails, a camera and a light
    L = lambda x, y, z: m @ Vector((x, y, z))  # local: x down, y sideways, z out
    lathe(
        [(0.17, 0.085), (0.40, 0.100), (0.56, 0.080), (0.60, 0.06), (0.60, 0.05)],
        M["paint"],
        64,
        "hatch",
        matrix=m,
    )
    lathe(
        [
            (0.60, 0.05),
            (0.60, 0.095),
            (0.625, 0.115),
            (0.655, 0.115),
            (0.675, 0.095),
            (0.675, 0.05),
        ],
        M["alu"],
        64,
        "seal",
        matrix=m,
    )
    lathe(
        [
            (0.165, 0.075),
            (0.165, 0.125),
            (0.185, 0.140),
            (0.225, 0.135),
            (0.245, 0.115),
            (0.25, 0.085),
        ],
        M["dark"],
        48,
        "frame",
        matrix=m,
    )
    lathe([(0, 0.090), (0.17, 0.090)], M["glass"], 48, "pane", matrix=m)
    bolts(L(0, 0, 0.128), (1, 0, 0), 0.206, 16, M, 0.007, 0.012)
    for k in range(14):
        t = 2 * math.pi * (k + 0.5) / 14
        c = Vector((math.cos(t), math.sin(t), 0))
        q = m @ Matrix.Translation(c * 0.735 + Vector((0, 0, 0.085))) @ Matrix.Rotation(t, 4, "Z")
        o = box((0, 0, 0), (0.12, 0.055, 0.05), M["steel"], bevel=0.008)
        o.matrix_world = q
        o = box((0, 0, 0), (0.05, 0.10, 0.035), M["dark"], bevel=0.006)
        o.matrix_world = q @ Matrix.Translation((0.03, 0, -0.01))
    for k in range(3):  # stiffeners pressed into the hatch
        t = 2 * math.pi * k / 3 + 0.5
        for r0, r1 in ((0.29, 0.53),):
            cyl(
                L(math.cos(t) * r0, math.sin(t) * r0, 0.105),
                L(math.cos(t) * r1, math.sin(t) * r1, 0.092),
                0.016,
                M["paint"],
                n=10,
            )
    pipe(
        [L(-0.05, -0.50, 0.09), L(-0.05, -0.50, 0.17), L(0.30, -0.37, 0.17), L(0.30, -0.37, 0.10)],
        0.014,
        M["yellow"] if "yellow" in M else M["steel"],
        10,
        smooth=3,
    )
    pipe(
        [L(-0.96, -0.30, 0.06), L(-0.96, -0.30, 0.14), L(-0.96, 0.30, 0.14), L(-0.96, 0.30, 0.06)],
        0.014,
        M["steel"],
        10,
        smooth=3,
    )
    q = L(-0.62, 0.50, 0.05)
    cyl(q, q + Vector((0.13, 0, 0)), 0.05, M["dark"], n=18)
    sphere(q + Vector((0.125, 0, 0)), 0.038, M["glass"], 14, 8)
    box(q + Vector((0.03, 0, 0.07)), (0.10, 0.12, 0.035), M["white"], bevel=0.008)
    q = L(0.55, -0.64, 0.05)
    box(q + Vector((0.05, 0, 0)), (0.10, 0.20, 0.11), M["grey"], bevel=0.012)
    for k in range(3):
        cyl(
            q + Vector((0.10, (k - 1) * 0.055, 0)),
            q + Vector((0.135, (k - 1) * 0.055, 0)),
            0.019,
            M["steel"],
            n=12,
        )
    pipe(
        [
            q + Vector((0.13, -0.055, 0)),
            q + Vector((0.17, -0.10, -0.08)),
            q + Vector((0.10, -0.22, -0.16)),
            q + Vector((0.02, -0.30, -0.20)),
        ],
        0.014,
        M["cable"],
        8,
        smooth=5,
    )
    # cradle for the cabin, cargo, lines on deck
    for x in (-1.9, 0.1, 2.6):
        for s in (-1, 1):
            beam((x, s * 1.25, ZT), (x, s * 0.62, ZT + 0.42), 0.10, 0.12, M)
            beam((x, s * 1.35, ZT + 0.03), (x, s * 0.3, ZT + 0.03), 0.12, 0.07, M)
    for x, y, sx, sy, sz, m in (
        (2.7, -2.55, 0.8, 0.8, 0.55, "white"),
        (1.6, -2.9, 0.9, 0.55, 0.42, "grey"),
        (-2.7, -2.4, 0.7, 0.9, 0.62, "gold"),
        (2.75, 2.35, 0.75, 0.7, 0.5, "black"),
    ):
        box((x, y, ZT + sz / 2 + 0.05), (sx, sy, sz), M[m], bevel=0.03, seg=2)
        for i in (-1, 1):
            for j in (-1, 1):
                cyl(
                    (x + i * sx * 0.42, y + j * sy * 0.42, ZT),
                    (x + i * sx * 0.42, y + j * sy * 0.42, ZT + 0.06),
                    0.035,
                    M["alu"],
                    n=8,
                )
        for i in (-0.25, 0.25):
            box(
                (x + i * sx, y, ZT + sz / 2 + 0.05),
                (0.05, sy * 1.015, sz * 1.02),
                M["dark"],
                bevel=0.004,
            )
    sphere((-1.35, -2.9, ZT + 0.42), 0.36, M["carbon"], 26, 16)
    ring((-1.35, -2.9, ZT + 0.42), (0, 0, 1), 0.363, 0.014, M["alu"], 28, 5)
    cyl((-1.35, -2.9, ZT), (-1.35, -2.9, ZT + 0.1), 0.16, M["alu"], n=18)
    pipe(
        [
            (2.0, -1.9, ZT + 0.04),
            (1.0, -2.1, ZT + 0.05),
            (-0.4, -1.9, ZT + 0.04),
            (-1.2, -1.6, ZT + 0.05),
            (-1.3, -1.3, ZT + 0.3),
        ],
        0.025,
        M["cable"],
        8,
        smooth=5,
    )
    pipe(
        [
            (2.2, -2.0, ZT + 0.04),
            (1.0, -2.25, ZT + 0.05),
            (-0.6, -2.05, ZT + 0.04),
            (-2.2, -1.7, ZT + 0.05),
        ],
        0.018,
        M["pipe"],
        8,
        smooth=5,
    )
    # high-gain dish on a mast
    cyl((-3.1, -1.2, ZT), (-3.1, -1.2, ZT + 1.55), 0.05, M["alu"], n=14)
    box((-3.1, -1.2, ZT + 1.6), (0.18, 0.18, 0.16), M["dark"])
    q = Vector((0, 0, 1)).rotation_difference(Vector((-0.45, -0.5, 0.74))).to_matrix().to_4x4()
    m = Matrix.Translation((-3.12, -1.22, ZT + 1.74)) @ q
    lathe(
        [
            (0.05, 0.02),
            (0.34, 0.07),
            (0.62, 0.21),
            (0.64, 0.22),
            (0.62, 0.19),
            (0.34, 0.05),
            (0.05, 0),
        ],
        M["paint"],
        40,
        "dish",
        closed=True,
        matrix=m,
    )
    for k in range(3):
        a = 2 * math.pi * k / 3
        cyl(
            m @ Vector((math.cos(a) * 0.56, math.sin(a) * 0.56, 0.18)),
            m @ Vector((0, 0, 0.62)),
            0.009,
            M["alu"],
            n=6,
        )
    sphere(m @ Vector((0, 0, 0.60)), 0.05, M["dark"], 12, 8)
    # rails, open where the ladder goes
    ed = [vert(k, ZT, R * 0.985) for k in range(9)]
    LX = -1.2
    for k in range(8):
        a, b = ed[k], ed[k + 1]
        m_ = (a + b) / 2
        for u in (0, 0.5):
            p = a.lerp(b, u)
            cyl(p, p + Vector((0, 0, 1.02)), 0.018, M["paint"], n=8)
            cyl(p, p + Vector((0, 0, 0.05)), 0.04, M["alu"], n=10)
        if k == 1:
            continue
        for z in (0.55, 1.0):
            cyl(
                a + Vector((0, 0, z)),
                b + Vector((0, 0, z)),
                0.011,
                M["cable"] if z < 0.9 else M["paint"],
                n=6,
            )
    y0 = AP + 0.02
    y1 = AP + 1.22
    for s in (-0.26, 0.26):
        cyl((LX + s, y0, ZT - 0.02), (LX + s, y1, 0.30), 0.028, M["paint"], n=10)
        pipe(
            [
                (LX + s * 1.15, y0 - 0.55, ZT),
                (LX + s * 1.15, y0 - 0.55, ZT + 1.0),
                (LX + s * 1.15, y0 - 0.15, ZT + 1.05),
                (LX + s * 1.15, y0 + 0.10, ZT + 0.75),
                (LX + s * 1.15, y0 + 0.22, ZT - 0.35),
            ],
            0.018,
            M["gold2"],
            8,
            smooth=4,
        )
        box((LX + s, y1 + 0.02, 0.27), (0.10, 0.16, 0.06), M["alu"])
    for i in range(13):
        u = (i + 0.5) / 13.5
        cyl(
            (LX - 0.26, y0 + (y1 - y0) * u, ZT - 0.02 - (ZT - 0.32) * u),
            (LX + 0.26, y0 + (y1 - y0) * u, ZT - 0.02 - (ZT - 0.32) * u),
            0.017,
            M["alu"],
            n=8,
        )
    box((LX, (1.62 + AP) / 2, ZT + 0.015), (1.0, AP - 1.66, 0.02), M["dark"], bevel=0.004)


def leg(M):
    """One leg along +X; top fittings at x = 3.8, foot at x = 6.3 on the ground."""
    a = Vector((3.86, 0, 3.5))
    f = Vector((6.22, 0, 0.44))
    d = f - a
    u = d.normalized()
    cyl(a, a + d * 0.60, 0.145, M["paint"], n=28, bevel=0.02)
    cyl(a + d * 0.58, f, 0.10, M["steel"], n=24)
    cyl(a + d * 0.585, a + d * 0.635, 0.175, M["cast"], n=28, bevel=0.015)
    cyl(a + d * 0.72, a + d * 0.93, 0.128, M["gold"], n=26, bevel=0.02)
    cyl(a + d * 0.30, a + d * 0.34, 0.17, M["cast"], n=28, bevel=0.012)
    cyl(a - u * 0.05, a + u * 0.12, 0.175, M["cast"], n=28, bevel=0.015)
    box((3.80, 0, 3.5), (0.16, 0.52, 0.36), M["cast"], bevel=0.03)
    cyl((3.88, -0.27, 3.5), (3.88, 0.27, 3.5), 0.05, M["steel"], n=16)
    c = a + d * 0.61
    for s in (-1, 1):
        b = Vector((3.84, s * 1.18, 2.12))
        e = c + Vector((0, s * 0.17, 0))
        g = e - b
        cyl(b, b + g * 0.62, 0.075, M["paint"], n=18, bevel=0.012)
        cyl(b + g * 0.60, e, 0.05, M["steel"], n=16)
        sphere(e, 0.085, M["cast"], 16, 10)
        box(b - Vector((0.02, 0, 0)), (0.18, 0.24, 0.24), M["cast"], bevel=0.02)
        sphere(b, 0.10, M["steel"], 16, 10)
        cyl(b + g * 0.59, b + g * 0.64, 0.092, M["cast"], n=18)
        pipe(
            [
                a + Vector((0.02, s * 0.12, 0.1)),
                a + d * 0.25 + Vector((0.05, s * 0.17, 0.04)),
                a + d * 0.55 + Vector((0.05, s * 0.18, 0.02)),
                a + d * 0.66 + Vector((0.03, s * 0.13, 0)),
            ],
            0.012,
            M["cable"],
            6,
            smooth=4,
        )
    lathe(
        [
            (0, 0.03),
            (0.52, 0.03),
            (0.70, 0.10),
            (0.78, 0.22),
            (0.80, 0.23),
            (0.79, 0.19),
            (0.71, 0.06),
            (0.54, 0.0),
            (0.0, 0.0),
        ],
        M["alu"],
        44,
        "pad",
        matrix=Matrix.Translation((6.3, 0, 0)),
    )
    lathe(
        [(0, 0.05), (0.46, 0.05), (0.30, 0.20), (0.17, 0.27), (0.15, 0.38), (0.0, 0.42)],
        M["silver"],
        36,
        "pad cover",
        matrix=Matrix.Translation((6.3, 0, 0)),
    )
    for k in range(8):
        b = 2 * math.pi * k / 8
        beam(
            (6.3 + math.cos(b) * 0.20, math.sin(b) * 0.20, 0.20),
            (6.3 + math.cos(b) * 0.70, math.sin(b) * 0.70, 0.13),
            0.03,
            0.09,
            M,
        )
    sphere((6.27, 0, 0.42), 0.13, M["steel"], 20, 12)


def lander_mats(M):
    def panels(s):
        h = s.h
        sp = h["N"]("ShaderNodeSeparateXYZ")
        h["K"](h["co"], sp.inputs[0])
        fx = h["math"]("PINGPONG", h["math"]("MULTIPLY", sp.outputs[0], 1.6), 0.5)
        fy = h["math"]("PINGPONG", h["math"]("MULTIPLY", sp.outputs[1], 1.6), 0.5)
        e = h["math"]("MINIMUM", fx, fy)
        g = h["step"](0.006, 0.02, e)
        bx = h["math"]("PINGPONG", h["math"]("MULTIPLY", sp.outputs[0], 8.0), 0.5)
        by = h["math"]("PINGPONG", h["math"]("MULTIPLY", sp.outputs[1], 8.0), 0.5)
        dd = h["math"](
            "SQRT", h["math"]("ADD", h["math"]("POWER", bx, 2.0), h["math"]("POWER", by, 2.0))
        )
        near = h["step"](0.09, 0.06, e)
        bolt = h["math"]("MULTIPLY", h["step"](0.16, 0.10, dd), near)
        s.c = h["mix"](g, (0.07, 0.07, 0.07), s.c)
        s.bump = h["math"]("ADD", g, h["math"]("MULTIPLY", bolt, 0.6))

    M["deck"] = Mat(
        "deck",
        (0.33, 0.335, 0.33),
        0.50,
        0.15,
        var=0.12,
        wear=0.7,
        dirt=0.6,
        extra=panels,
        height=0.006,
    )
    return M
