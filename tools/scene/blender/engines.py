from mats import *


def bell_profile(rt, re, L, n=26, p=0.62, a=1.0):
    # a real bell opens fast behind the throat and straightens out towards the exit
    out = []
    for i in range(n + 1):
        u = (i / n) ** 1.35
        r = rt + (re - rt) * (1 - (1 - u) ** 1.75) ** p
        out.append((r, -L * u))
    return out


def nozzle(M, rt, re, L, split=0.42, wall=0.012, n=64, up="tube", low="carbon", flanges=3, cut=26):
    pr = bell_profile(rt, re, L, cut)
    k = min(max(2, int(round(split * len(pr)))), len(pr) - 1)
    a = pr[: k + 1]
    b = pr[k:]
    for part, m in ((a, up), (b, low)):
        if len(part) < 2:
            continue
        w = wall if m != "carbon" else wall * 0.5
        lathe(
            [(r, z) for r, z in part] + [(r + w, z) for r, z in part[::-1]],
            M[m],
            n,
            "bell",
            closed=True,
        )
    r, z = pr[k]
    ring((0, 0, z), (0, 0, 1), r + wall * 1.1, 0.022, M["steel"], n, 8)
    for i in range(flanges):
        q = pr[int(round(k + (len(pr) - 1 - k) * (i + 1) / flanges))]
        ring(
            (0, 0, q[1] + (0.012 if i == flanges - 1 else 0)),
            (0, 0, 1),
            q[0] + wall * 0.9,
            0.014,
            M[low if i < flanges - 1 else "steel"],
            n,
            6,
        )
    return pr


def bolts(c, axis, R, n, M, r=0.012, h=0.018):
    q = Vector((0, 0, 1)).rotation_difference(Vector(axis).normalized())
    for i in range(n):
        a = 2 * math.pi * i / n
        p = Vector(c) + q @ Vector((R * math.cos(a), R * math.sin(a), 0))
        cyl(p, p + Vector(axis).normalized() * h, r, M["bolt"], n=6, caps=True)


def flange(c, axis, R, M, t=0.022, n=20, nb=10):
    ax = Vector(axis).normalized()
    c = Vector(c)
    cyl(c - ax * t, c + ax * t, R, M["steel"], n=n)
    bolts(c + ax * t, ax, R * 0.84, nb, M)


def actuator(a, b, M, r=0.035):
    a = Vector(a)
    b = Vector(b)
    d = b - a
    cyl(a, a + d * 0.56, r, M["alu"], n=14, bevel=0.006)
    cyl(a + d * 0.5, b, r * 0.45, M["steel"], n=10)
    cyl(a + d * 0.52, a + d * 0.6, r * 1.25, M["steel"], n=14)
    sphere(a, r * 1.1, M["cast"], 10, 7)
    sphere(b, r * 0.95, M["cast"], 10, 7)
    box(a + d * 0.25 + Vector((0, 0, r * 1.5)), (r * 2.2, r * 1.4, r * 1.8), M["dark"])


def rl10(M):
    """Hydrogen and oxygen expander engine of the RL10 class: exit 2.14 m wide, throat at z = 0, exit at z = -2.9."""
    pr = nozzle(M, 0.068, 1.07, 2.9, split=0.40)
    jr, jz = pr[int(round(0.40 * 26))]
    lathe(
        [
            (0.068, 0),
            (0.085, 0.03),
            (0.128, 0.11),
            (0.135, 0.2),
            (0.135, 0.40),
            (0.20, 0.40),
            (0.20, 0.46),
            (0.16, 0.47),
            (0.16, 0.55),
            (0.0, 0.56),
        ],
        M["tube"],
        28,
        "chamber",
    )
    for z in (0.08, 0.2, 0.32):
        ring((0, 0, z), (0, 0, 1), 0.142 if z > 0.1 else 0.125, 0.011, M["steel"], 28, 6)
    bolts((0, 0, 0.46), (0, 0, 1), 0.182, 18, M, 0.009, 0.014)
    # manifolds: cold hydrogen goes in half way down the bell, comes back at the injector
    ring((0, 0, jz + 0.05), (0, 0, 1), jr + 0.045, 0.045, M["pipe"], 48, 10)
    ring((0, 0, 0.37), (0, 0, 1), 0.175, 0.036, M["pipe"], 32, 10)
    for i in range(24):
        a = 2 * math.pi * i / 24
        pipe(
            [
                (math.cos(a) * (jr + 0.03), math.sin(a) * (jr + 0.03), jz + 0.09),
                (math.cos(a) * (jr - 0.015), math.sin(a) * (jr - 0.015), jz + 0.17),
            ],
            0.010,
            M["pipe"],
            6,
            smooth=1,
        )
    # turbopumps on one side of the chamber, gearbox between them
    cyl((0.33, -0.06, -0.16), (0.33, -0.06, 0.10), 0.115, M["cast"], n=26, bevel=0.02)
    cyl((0.33, -0.06, 0.10), (0.33, -0.06, 0.17), 0.075, M["steel"], n=22)
    cyl((0.33, -0.06, -0.23), (0.33, -0.06, -0.16), 0.075, M["steel"], n=22, r2=0.10)
    cyl((0.33, -0.06, 0.17), (0.33, -0.06, 0.36), 0.092, M["cast"], n=24, bevel=0.02)
    flange((0.33, -0.06, 0.37), (0, 0, 1), 0.10, M)
    box((0.33, 0.12, -0.02), (0.17, 0.13, 0.24), M["cast"], bevel=0.03, seg=2)
    cyl((0.33, 0.23, -0.12), (0.33, 0.23, 0.10), 0.088, M["cast"], n=22, bevel=0.02)
    cyl((0.33, 0.23, 0.10), (0.33, 0.23, 0.18), 0.058, M["steel"], n=20)
    flange((0.33, 0.23, 0.19), (0, 0, 1), 0.082, M)
    for z in (-0.10, 0.0, 0.08):
        ring((0.33, -0.06, z), (0, 0, 1), 0.117, 0.007, M["steel"], 24, 5)
    # inlet ducts from the tanks, with bellows so the engine can swing
    for x, y, z0, r in ((0.33, -0.06, 0.40, 0.072), (0.33, 0.23, 0.22, 0.055)):
        cyl((x, y, z0), (x * 0.86, y, z0 + 0.16), r, M["silver"], n=18)
        bellows((x * 0.86, y, z0 + 0.16), (x * 0.72, y, z0 + 0.44), r * 0.92, M["steel"], 6, 18)
        cyl((x * 0.72, y, z0 + 0.44), (x * 0.6, y, z0 + 0.78), r, M["white"], n=18)
        flange((x * 0.86, y, z0 + 0.15), (-0.29, 0, 1), r * 1.3, M, 0.012, 18, 8)
    # big lines: pump to jacket, jacket to turbine, turbine to injector, oxygen to the dome
    pipe(
        [
            (0.33, -0.17, -0.02),
            (0.40, -0.30, -0.10),
            (0.44, -0.33, -0.45),
            (jr * 0.86, -jr * 0.62, jz + 0.05),
        ],
        0.036,
        M["silver"],
        12,
        smooth=6,
    )
    pipe(
        [
            (-0.13, -0.115, 0.36),
            (-0.26, -0.21, 0.33),
            (-0.30, -0.10, 0.12),
            (-0.17, 0.20, -0.02),
            (0.10, 0.26, -0.06),
            (0.25, 0.21, -0.07),
        ],
        0.032,
        M["pipe"],
        12,
        smooth=6,
    )
    pipe(
        [
            (0.33, -0.06, -0.23),
            (0.30, -0.10, -0.36),
            (0.08, -0.26, -0.30),
            (-0.10, -0.24, 0.10),
            (-0.13, -0.14, 0.52),
            (-0.05, -0.05, 0.60),
            (0, 0, 0.56),
        ],
        0.040,
        M["pipe"],
        12,
        smooth=6,
    )
    pipe(
        [
            (0.33, 0.32, -0.03),
            (0.30, 0.40, 0.10),
            (0.18, 0.33, 0.42),
            (0.07, 0.14, 0.60),
            (0.02, 0.03, 0.57),
        ],
        0.030,
        M["steel"],
        12,
        smooth=6,
    )
    for p, d in (
        ((-0.29, -0.17, 0.26), (0.2, 0.5, 0.6)),
        ((0.42, -0.32, -0.30), (0, 0, 1)),
        ((0.24, 0.37, 0.30), (-0.4, -0.3, 1)),
    ):
        dv = Vector(d).normalized()
        c = Vector(p)
        cyl(c - dv * 0.055, c + dv * 0.055, 0.056, M["cast"], n=16, bevel=0.01)
        o = dv.orthogonal().normalized()
        cyl(c, c + o * 0.13, 0.030, M["steel"], n=12)
        cyl(c + o * 0.12, c + o * 0.20, 0.041, M["dark"], n=14, bevel=0.008)
    # electronics, bottles, small lines and harness
    box((-0.23, 0.10, 0.18), (0.10, 0.20, 0.24), M["grey"], bevel=0.014)
    box((-0.24, 0.10, 0.33), (0.07, 0.14, 0.05), M["dark"])
    for k in range(4):
        cyl((-0.29, 0.03 + 0.045 * k, 0.15), (-0.33, 0.03 + 0.045 * k, 0.15), 0.012, M["alu"], n=8)
    sphere((-0.12, 0.27, 0.12), 0.085, M["gold"], 18, 12)
    ring((-0.12, 0.27, 0.12), (0, 0, 1), 0.087, 0.006, M["alu"], 20, 5)
    g = np.random.default_rng(4)
    for k in range(9):
        a = g.uniform(0, 6.28)
        q = [
            Vector(
                (
                    math.cos(a + t * 1.4) * (0.18 + 0.05 * k / 9 + 0.03 * math.sin(3 * t + k)),
                    math.sin(a + t * 1.4) * (0.18 + 0.05 * k / 9),
                    -0.22 + t * 0.75 + 0.05 * math.sin(5 * t + k),
                )
            )
            for t in np.linspace(0, 1, 6)
        ]
        pipe(q, 0.0065 + 0.004 * (k % 3 == 0), M["cable" if k % 2 else "pipe"], 6, smooth=3)
    for s in (0, 1):
        a = 2.3 + s * 1.9
        pipe(
            [
                (math.cos(a) * 0.17, math.sin(a) * 0.17, 0.30),
                (math.cos(a) * 0.26, math.sin(a) * 0.26, -0.1),
                (math.cos(a) * (jr * 0.9), math.sin(a) * (jr * 0.9), jz + 0.25),
                (math.cos(a) * (jr + 0.04), math.sin(a) * (jr + 0.04), jz - 0.25),
                (math.cos(a) * (pr[18][0] + 0.03), math.sin(a) * (pr[18][0] + 0.03), pr[18][1]),
            ],
            0.008,
            M["cable"],
            6,
            smooth=4,
        )
    # gimbal: a cone of struts, the joint, and two hydraulic arms
    ring((0, 0, 0.60), (0, 0, 1), 0.12, 0.022, M["alu"], 24, 8)
    lathe(
        [(0.0, 0.56), (0.12, 0.58), (0.12, 0.62), (0.05, 0.70), (0.05, 0.76), (0.0, 0.76)],
        M["cast"],
        20,
        "joint",
    )
    box((0, 0, 0.80), (0.22, 0.10, 0.07), M["alu"], bevel=0.012)
    box((0, 0, 0.86), (0.12, 0.24, 0.07), M["alu"], bevel=0.012)
    cyl((0, 0, 0.89), (0, 0, 0.95), 0.19, M["alu"], n=24, bevel=0.01)
    bolts((0, 0, 0.95), (0, 0, 1), 0.16, 10, M, 0.012, 0.014)
    for a in (0.5, 2.07):
        actuator(
            (math.cos(a) * 0.16, math.sin(a) * 0.16, 0.12),
            (math.cos(a) * 0.52, math.sin(a) * 0.52, 0.92),
            M,
        )


def harness(M, seed, n, r0, r1, z0, z1, turn=1.4, thin=0.006):
    g = np.random.default_rng(seed)
    for k in range(n):
        a = g.uniform(0, 6.28)
        q = []
        for t in np.linspace(0, 1, 6):
            r = r0 + (r1 - r0) * t + 0.03 * math.sin(4 * t + k)
            b = a + t * turn * g.uniform(0.6, 1.2)
            q.append(
                (math.cos(b) * r, math.sin(b) * r, z0 + (z1 - z0) * t + 0.05 * math.sin(6 * t + k))
            )
        pipe(q, thin * (1 + 0.7 * (k % 3 == 0)), M["cable" if k % 2 else "pipe"], 6, smooth=3)


def ntr(M):
    """Nuclear thermal engine: reactor above a hydrogen-cooled bell 2.7 m wide. Throat z = 0, exit z = -4.4, mounting plane z = 3.2."""
    pr = nozzle(M, 0.17, 1.35, 4.4, split=0.36, n=64, flanges=4, cut=28)
    jr, jz = pr[int(round(0.36 * 28))]
    lathe(
        [(0.17, 0), (0.20, 0.05), (0.34, 0.18), (0.50, 0.30), (0.56, 0.36), (0.62, 0.40)],
        M["tube"],
        48,
        "throat",
    )
    ring((0, 0, jz + 0.06), (0, 0, 1), jr + 0.06, 0.062, M["pipe"], 56, 10)
    ring((0, 0, 0.20), (0, 0, 1), 0.42, 0.045, M["pipe"], 40, 10)
    # pressure vessel round the core and reflector, bolted flanges, ribs
    lathe(
        [
            (0.0, 0.40),
            (0.66, 0.40),
            (0.66, 0.47),
            (0.60, 0.47),
            (0.60, 2.02),
            (0.66, 2.02),
            (0.66, 2.09),
            (0.60, 2.11),
            (0.54, 2.20),
            (0.40, 2.30),
            (0.0, 2.33),
        ],
        M["steel"],
        56,
        "vessel",
    )
    bolts((0, 0, 0.47), (0, 0, 1), 0.632, 30, M, 0.012, 0.02)
    bolts((0, 0, 2.09), (0, 0, 1), 0.632, 30, M, 0.012, 0.02)
    for z in (0.75, 1.05, 1.35, 1.65):
        ring((0, 0, z), (0, 0, 1), 0.607, 0.014, M["steel"], 56, 6)
    for k in range(12):
        a = 2 * math.pi * k / 12
        c = (math.cos(a), math.sin(a))
        cyl(
            (c[0] * 0.50, c[1] * 0.50, 2.10),
            (c[0] * 0.50, c[1] * 0.50, 2.46),
            0.052,
            M["alu"],
            n=14,
            bevel=0.008,
        )
        cyl(
            (c[0] * 0.50, c[1] * 0.50, 2.46),
            (c[0] * 0.50, c[1] * 0.50, 2.53),
            0.036,
            M["dark"],
            n=12,
        )
        box(
            (c[0] * 0.605, c[1] * 0.605, 1.2),
            (0.02, 0.05, 1.42),
            M["steel"],
            rot=(0, 0, a),
            bevel=0.006,
        )
    # shadow shield: tungsten and lithium hydride in a steel case, cut as a cone so the crew sits in its shade
    lathe(
        [(0, 2.60), (0.80, 2.60), (0.835, 2.63), (0.90, 2.96), (0.88, 3.0), (0, 3.0)],
        M["grey"],
        56,
        "shadow",
    )
    ring((0, 0, 2.62), (0, 0, 1), 0.82, 0.018, M["steel"], 56, 6)
    ring((0, 0, 2.98), (0, 0, 1), 0.90, 0.018, M["steel"], 56, 6)
    bolts((0, 0, 3.0), (0, 0, 1), 0.80, 24, M, 0.012, 0.018)
    # hydrogen: down three insulated lines into the bell, back up through the reflector
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.35
        c = lambda r, z, d=0.0: (math.cos(a + d) * r, math.sin(a + d) * r, z)
        pipe(
            [
                c(0.60, 2.52, 0.5),
                c(0.83, 2.38, 0.3),
                c(0.90, 2.0),
                c(0.86, 1.2),
                c(0.78, 0.55),
                c(0.80, -0.1),
                c(jr * 1.02 + 0.10, jz + 0.35),
                c(jr + 0.06, jz + 0.08),
            ],
            0.058,
            M["silver" if k != 1 else "pipe"],
            12,
            smooth=5,
        )
        bellows(c(0.88, 1.55), c(0.865, 1.25), 0.066, M["steel"], 6, 16)
        for z in (0.9, 1.85):
            v = Vector(c(0.88, z))
            cyl(Vector(c(0.58, z)), v, 0.014, M["alu"], n=8)
            ring(v, (0, 0, 1), 0.075, 0.012, M["alu"], 16, 5)
    # two turbopumps above the shield line, with their drive and exhaust pipes
    for s in (0, 1):
        a = 2.0 + s * 2.4
        ux, uy = math.cos(a), math.sin(a)
        P = Vector((ux * 1.02, uy * 1.02, 2.36))
        cyl(P - Vector((0, 0, 0.26)), P + Vector((0, 0, 0.10)), 0.135, M["cast"], n=26, bevel=0.02)
        cyl(P + Vector((0, 0, 0.10)), P + Vector((0, 0, 0.24)), 0.085, M["steel"], n=22)
        cyl(P + Vector((0, 0, 0.24)), P + Vector((0, 0, 0.42)), 0.115, M["cast"], n=24, bevel=0.02)
        flange(P + Vector((0, 0, 0.43)), (0, 0, 1), 0.12, M, 0.018)
        bellows(P + Vector((0, 0, 0.45)), P + Vector((0, 0, 0.78)), 0.082, M["steel"], 6, 18)
        for z in (-0.16, -0.04):
            ring(P + Vector((0, 0, z)), (0, 0, 1), 0.137, 0.008, M["steel"], 24, 5)
        pipe(
            [
                P + Vector((-ux * 0.02, -uy * 0.02, -0.27)),
                P + Vector((-ux * 0.1, -uy * 0.1, -0.45)),
                (ux * 0.72, uy * 0.72, 1.7),
                (ux * 0.64, uy * 0.64, 1.4),
            ],
            0.045,
            M["pipe"],
            12,
            smooth=5,
        )
        pipe(
            [
                P + Vector((-uy * 0.13, ux * 0.13, -0.10)),
                (math.cos(a + 0.45) * 0.95, math.sin(a + 0.45) * 0.95, 2.35),
                (math.cos(a + 0.7) * 0.72, math.sin(a + 0.7) * 0.72, 2.5),
                (math.cos(a + 0.8) * 0.45, math.sin(a + 0.8) * 0.45, 2.42),
                (math.cos(a + 0.8) * 0.2, math.sin(a + 0.8) * 0.2, 2.32),
            ],
            0.048,
            M["silver"],
            12,
            smooth=5,
        )
        q = P + Vector((uy * 0.2, -ux * 0.2, -0.1))
        cyl(q, q + Vector((uy * 0.14, -ux * 0.14, 0)), 0.032, M["steel"], n=12)
        cyl(
            q + Vector((uy * 0.13, -ux * 0.13, 0)),
            q + Vector((uy * 0.22, -ux * 0.22, 0)),
            0.045,
            M["dark"],
            n=14,
            bevel=0.008,
        )
    box(
        (math.cos(0.1) * 0.80, math.sin(0.1) * 0.80, 1.0),
        (0.16, 0.30, 0.42),
        M["grey"],
        rot=(0, 0, 0.1),
        bevel=0.014,
    )
    box(
        (math.cos(5.2) * 0.78, math.sin(5.2) * 0.78, 1.45),
        (0.14, 0.26, 0.30),
        M["grey"],
        rot=(0, 0, 5.2),
        bevel=0.014,
    )
    harness(M, 5, 12, 0.66, 0.78, 0.35, 2.45, 1.1, 0.008)
    # thrust frame
    ring((0, 0, 3.16), (0, 0, 1), 0.62, 0.045, M["alu"], 48, 8)
    for k in range(8):
        a = 2 * math.pi * k / 8
        b = a + (math.pi / 8) * (1 if k % 2 else -1)
        cyl(
            (math.cos(a) * 0.64, math.sin(a) * 0.64, 2.06),
            (math.cos(b) * 0.96, math.sin(b) * 0.96, 2.72),
            0.026,
            M["alu"],
            n=10,
        )
        cyl(
            (math.cos(b) * 0.96, math.sin(b) * 0.96, 2.72),
            (math.cos(b) * 0.62, math.sin(b) * 0.62, 3.16),
            0.026,
            M["alu"],
            n=10,
        )
    for a in (0.9, 2.47):
        actuator(
            (math.cos(a) * 0.62, math.sin(a) * 0.62, 0.52),
            (math.cos(a) * 1.18, math.sin(a) * 1.18, 3.1),
            M,
            0.045,
        )


def meth(M, re, L, vac):
    """Methane engine with staged combustion, all pumps stacked above the chamber. Throat z = 0, exit z = -L."""
    rt = 0.145
    pr = nozzle(
        M,
        rt,
        re,
        L,
        split=0.45 if vac else 1.0,
        n=64 if vac else 48,
        up="bell" if not vac else "tube",
        low="bell",
        flanges=4 if vac else 1,
        cut=24,
    )
    if not vac:
        ring((0, 0, -L * 0.55), (0, 0, 1), pr[15][0] + 0.02, 0.016, M["steel"], 48, 6)
    jr, jz = pr[8]
    ring((0, 0, jz), (0, 0, 1), jr + 0.045, 0.05, M["cast"], 48, 10)
    lathe(
        [
            (rt, 0),
            (rt + 0.03, 0.05),
            (0.215, 0.20),
            (0.225, 0.55),
            (0.30, 0.56),
            (0.30, 0.64),
            (0.25, 0.66),
            (0.25, 0.78),
            (0.21, 0.84),
            (0.0, 0.86),
        ],
        M["steel"],
        36,
        "chamber",
    )
    bolts((0, 0, 0.64), (0, 0, 1), 0.275, 20, M, 0.012, 0.018)
    for z in (0.12, 0.28, 0.42):
        ring((0, 0, z), (0, 0, 1), 0.232 if z > 0.15 else 0.205, 0.013, M["steel"], 36, 6)
    # oxygen stack in line above, methane stack beside
    lathe(
        [
            (0, 0.84),
            (0.17, 0.86),
            (0.20, 0.94),
            (0.20, 1.16),
            (0.25, 1.18),
            (0.25, 1.24),
            (0.19, 1.26),
            (0.22, 1.36),
            (0.22, 1.52),
            (0.15, 1.60),
            (0.13, 1.70),
            (0.0, 1.72),
        ],
        M["cast"],
        36,
        "lox pump",
    )
    bolts((0, 0, 1.24), (0, 0, 1), 0.228, 16, M, 0.011, 0.016)
    c = (0.43, 0.05)
    lathe(
        [
            (0, 0.02),
            (0.10, 0.03),
            (0.15, 0.12),
            (0.16, 0.40),
            (0.20, 0.42),
            (0.20, 0.48),
            (0.14, 0.50),
            (0.17, 0.62),
            (0.17, 0.86),
            (0.22, 0.88),
            (0.22, 0.94),
            (0.15, 0.96),
            (0.18, 1.06),
            (0.18, 1.24),
            (0.12, 1.32),
            (0.10, 1.42),
            (0.0, 1.44),
        ],
        M["cast"],
        32,
        "fuel pump",
        matrix=Matrix.Translation((c[0], c[1], 0)),
    )
    bolts((c[0], c[1], 0.48), (0, 0, 1), 0.182, 14, M, 0.010, 0.015)
    bolts((c[0], c[1], 0.94), (0, 0, 1), 0.20, 14, M, 0.010, 0.015)
    pipe(
        [
            (c[0], c[1], 0.03),
            (c[0] * 0.95, c[1], -0.10),
            (0.30, 0.0, -0.12),
            (0.20, -0.12, 0.02),
            (0.22, -0.20, 0.30),
            (0.16, -0.19, 0.62),
        ],
        0.075,
        M["pipe"],
        14,
        smooth=6,
    )
    pipe(
        [
            (c[0] + 0.10, c[1] + 0.12, 0.70),
            (0.50, 0.36, 0.55),
            (0.34, 0.44, 0.10),
            (jr * 0.62, jr * 0.78, jz + 0.06),
        ],
        0.050,
        M["steel"],
        12,
        smooth=6,
    )
    pipe(
        [(-0.17, 0.12, 1.44), (-0.38, 0.20, 1.30), (-0.40, 0.12, 0.80), (-0.24, 0.06, 0.70)],
        0.055,
        M["steel"],
        12,
        smooth=6,
    )
    pipe(
        [(-0.18, -0.12, 1.02), (-0.34, -0.24, 0.96), (-0.36, -0.22, 0.62), (-0.20, -0.12, 0.52)],
        0.046,
        M["pipe"],
        12,
        smooth=6,
    )
    pipe(
        [
            (0.10, 0.22, 1.10),
            (0.24, 0.36, 1.02),
            (0.36, 0.24, 1.0),
            (c[0] - 0.06, c[1] + 0.12, 0.98),
        ],
        0.034,
        M["steel"],
        10,
        smooth=6,
    )
    for x, y, z0, r in ((0, 0, 1.71, 0.115), (c[0], c[1], 1.43, 0.092)):
        bellows((x, y, z0), (x * 0.96, y, z0 + 0.30), r, M["steel"], 6, 20)
        flange((x * 0.96, y, z0 + 0.31), (0, 0, 1), r * 1.35, M, 0.014, 20, 10)
        cyl((x * 0.96, y, z0 + 0.32), (x * 0.9, y, z0 + 0.55), r * 1.02, M["silver"], n=20)
    for p, d in (
        ((-0.40, 0.16, 1.05), (0.1, 0.1, 1)),
        ((-0.36, -0.23, 0.80), (0, 0.1, 1)),
        ((0.42, 0.42, 0.32), (0.3, -0.1, 1)),
        ((0.23, -0.19, 0.18), (0.1, 0, 1)),
    ):
        dv = Vector(d).normalized()
        q = Vector(p)
        cyl(q - dv * 0.07, q + dv * 0.07, 0.075, M["cast"], n=16, bevel=0.012)
        o = (q - Vector((0, 0, q.z))).normalized()
        cyl(q, q + o * 0.16, 0.036, M["steel"], n=12)
        cyl(q + o * 0.15, q + o * 0.25, 0.05, M["dark"], n=14, bevel=0.008)
    box((-0.20, -0.34, 1.2), (0.24, 0.14, 0.30), M["grey"], rot=(0, 0, 0.5), bevel=0.014)
    box((0.14, -0.36, 0.9), (0.20, 0.12, 0.22), M["grey"], rot=(0, 0, -0.3), bevel=0.014)
    harness(M, 8, 14, 0.28, 0.40, 0.0, 1.5, 1.6, 0.008)
    for a in (2.4, 4.1):
        actuator(
            (math.cos(a) * 0.24, math.sin(a) * 0.24, 0.10),
            (math.cos(a) * 0.62, math.sin(a) * 0.62, 1.62),
            M,
            0.05,
        )
    for a in (0.0, 2.09, 4.19):
        cyl(
            (math.cos(a) * 0.22, math.sin(a) * 0.22, 1.30),
            (math.cos(a) * 0.40, math.sin(a) * 0.40, 1.92),
            0.028,
            M["alu"],
            n=10,
        )
