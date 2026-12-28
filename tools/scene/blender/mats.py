from lib import *


def tubes(count):
    """Fine coolant tubes running down a nozzle wall."""

    def f(s):
        h = s.h
        sp = h["N"]("ShaderNodeSeparateXYZ")
        h["K"](h["co"], sp.inputs[0])
        a = h["math"]("ARCTAN2", sp.outputs[1], sp.outputs[0])
        w = h["math"]("SINE", h["math"]("MULTIPLY", a, float(count)))
        w = h["math"]("ABSOLUTE", w)
        s.bump = w if s.bump is None else h["math"]("ADD", w, h["math"]("MULTIPLY", s.bump, 0.3))
        g = h["step"](0.0, 0.35, w)
        s.c = h["mix"](g, (0.10, 0.095, 0.09), s.c)

    return f


def heat(z0, z1, strong=1.0):
    """Straw, brown and blue temper colours where the metal ran hot (z0 hot, z1 cool)."""

    def f(s):
        h = s.h
        sp = h["N"]("ShaderNodeSeparateXYZ")
        h["K"](h["co"], sp.inputs[0])
        n = h["math"](
            "ADD",
            sp.outputs[2],
            h["math"]("MULTIPLY", h["math"]("SUBTRACT", h["noise"](5), 0.5), abs(z1 - z0) * 0.5),
        )
        r = h["N"]("ShaderNodeValToRGB")
        mr = h["N"]("ShaderNodeMapRange")
        h["K"](n, mr.inputs[0])
        mr.inputs[1].default_value = z0
        mr.inputs[2].default_value = z1
        h["K"](mr.outputs[0], r.inputs[0])
        e = r.color_ramp.elements
        e[0].position = 0
        e[0].color = (0.20, 0.17, 0.19, 1)
        e[1].position = 1
        e[1].color = (1, 1, 1, 1)
        for p, c in (
            (0.18, (0.22, 0.25, 0.42, 1)),
            (0.34, (0.45, 0.28, 0.32, 1)),
            (0.5, (0.72, 0.50, 0.26, 1)),
            (0.72, (0.95, 0.84, 0.62, 1)),
        ):
            x = e.new(p)
            x.color = c
        m = h["N"]("ShaderNodeMix")
        m.data_type = "RGBA"
        m.blend_type = "MULTIPLY"
        m.inputs[0].default_value = strong
        h["K"](s.c, m.inputs[6])
        h["K"](r.outputs[0], m.inputs[7])
        s.c = m.outputs[2]

    return f


def both(*fs):
    def f(s):
        for q in fs:
            q(s)

    return f


def bands(period, width, col, axis=2):
    def f(s):
        h = s.h
        sp = h["N"]("ShaderNodeSeparateXYZ")
        h["K"](h["co"], sp.inputs[0])
        q = h["math"]("PINGPONG", sp.outputs[axis], period / 2)
        g = h["step"](width * 0.5, width * 0.8, q)
        s.c = h["mix"](g, col, s.c)

    return f


def make():
    M = {}
    M["tube"] = Mat(
        "tube",
        (0.60, 0.585, 0.56),
        0.30,
        1.0,
        var=0.10,
        extra=both(tubes(150), heat(-0.05, -1.0, 0.75)),
        height=0.004,
        dirt=0.5,
        bevel=0,
    )
    M["bell"] = Mat(
        "bell",
        (0.42, 0.40, 0.385),
        0.38,
        1.0,
        var=0.16,
        extra=heat(-0.2, -1.6, 0.8),
        grain=60,
        height=0.0006,
        dirt=0.4,
        bevel=0,
    )
    M["carbon"] = Mat(
        "carbon",
        (0.045, 0.045, 0.050),
        0.56,
        0.0,
        var=0.22,
        grain=140,
        height=0.0012,
        dirt=0.2,
        dirtcol=(0.09, 0.08, 0.07),
        bevel=0,
    )
    M["steel"] = Mat(
        "steel", (0.60, 0.59, 0.575), 0.28, 1.0, var=0.10, dirt=0.55, grain=50, height=0.0004
    )
    M["bolt"] = Mat("bolt", (0.42, 0.415, 0.41), 0.34, 1.0, var=0, dirt=0, bevel=0, roughvar=0)
    M["pipe"] = Mat(
        "pipe",
        (0.55, 0.54, 0.52),
        0.34,
        1.0,
        var=0.14,
        dirt=0.55,
        extra=heat(-0.4, 0.9, 0.45),
        bevel=0,
    )
    M["cast"] = Mat(
        "cast", (0.36, 0.355, 0.35), 0.52, 1.0, var=0.14, dirt=0.6, grain=90, height=0.0022
    )
    M["alu"] = Mat(
        "alu", (0.66, 0.66, 0.67), 0.36, 1.0, var=0.08, dirt=0.45, grain=70, height=0.0005
    )
    M["gold"] = Mat(
        "gold",
        (0.72, 0.44, 0.14),
        0.26,
        1.0,
        var=0.10,
        cloth=1,
        scale=0.55,
        height=0.035,
        dirt=0.3,
        bevel=0,
    )
    M["silver"] = Mat(
        "silver",
        (0.80, 0.79, 0.77),
        0.24,
        1.0,
        var=0.08,
        cloth=1,
        scale=0.6,
        height=0.03,
        dirt=0.35,
        bevel=0,
    )
    M["white"] = Mat(
        "white",
        (0.66, 0.655, 0.63),
        0.62,
        0.0,
        var=0.09,
        cloth=0,
        scale=0.9,
        height=0.035,
        dirt=0.45,
        bevel=0,
    )
    M["black"] = Mat(
        "black",
        (0.030, 0.030, 0.033),
        0.42,
        0.0,
        var=0.2,
        cloth=0,
        scale=0.8,
        height=0.03,
        dirt=0.2,
        dirtcol=(0.07, 0.065, 0.06),
        bevel=0,
    )
    M["goldb"] = Mat(
        "goldb",
        (0.72, 0.44, 0.14),
        0.25,
        1.0,
        var=0.10,
        cloth=1,
        scale=1.7,
        height=0.075,
        dirt=0.3,
        bevel=0,
    )
    M["silverb"] = Mat(
        "silverb",
        (0.80, 0.79, 0.77),
        0.24,
        1.0,
        var=0.08,
        cloth=1,
        scale=1.9,
        height=0.07,
        dirt=0.35,
        bevel=0,
    )
    M["whiteb"] = Mat(
        "whiteb",
        (0.66, 0.655, 0.63),
        0.60,
        0.0,
        var=0.09,
        cloth=0,
        scale=2.3,
        height=0.075,
        dirt=0.45,
        bevel=0,
    )
    M["blackb"] = Mat(
        "blackb",
        (0.030, 0.030, 0.033),
        0.36,
        0.0,
        var=0.2,
        cloth=0,
        scale=2.1,
        height=0.07,
        dirt=0.2,
        dirtcol=(0.07, 0.065, 0.06),
        bevel=0,
    )
    M["paint"] = Mat(
        "paint",
        (0.62, 0.625, 0.61),
        0.46,
        0.0,
        var=0.07,
        wear=0.7,
        dirt=0.55,
        grain=40,
        height=0.0005,
    )
    M["grey"] = Mat(
        "grey", (0.20, 0.205, 0.215), 0.5, 0.0, var=0.1, wear=0.8, dirt=0.5, grain=40, height=0.0006
    )
    M["dark"] = Mat(
        "dark",
        (0.035, 0.036, 0.040),
        0.45,
        0.2,
        var=0.15,
        wear=0.6,
        wearcol=(0.35, 0.35, 0.36),
        dirt=0.3,
        dirtcol=(0.09, 0.08, 0.07),
    )
    M["cable"] = Mat("cable", (0.05, 0.05, 0.052), 0.7, 0.0, var=0.2, dirt=0.2, bevel=0)
    M["copper"] = Mat("copper", (0.62, 0.33, 0.20), 0.34, 1.0, var=0.12, dirt=0.5, bevel=0)
    M["red"] = Mat("red", (0.45, 0.035, 0.02), 0.5, 0.0, var=0.1, wear=0.5, dirt=0.4)
    return M
