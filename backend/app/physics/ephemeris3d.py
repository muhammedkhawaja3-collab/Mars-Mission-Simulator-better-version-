"""Planet positions and velocities in three dimensions.

Mirror of ``frontend/src/physics/ephemeris3d.js`` (the JS engine is the source
of truth). Frame: heliocentric, J2000 mean ecliptic and equinox. SI units.

Source: E. M. Standish, "Approximate Positions of the Planets", JPL SSD,
Table 1 (valid 1800-2050), https://ssd.jpl.nasa.gov/planets/approx_pos.html.
"""

from __future__ import annotations

import math

from .constants import AU, DAY, J2000_EPOCH_MS, MU_SUN
from .ephemeris import solve_kepler

DEG = math.pi / 180
MS_PER_CENTURY = 36525 * DAY * 1000

#: Mean obliquity of the ecliptic at J2000 [rad] (IAU 1976: 23.43929111 deg).
OBLIQUITY_J2000 = 23.43929111 * DEG

#: (elements, rates per century): a AU, e, i, mean longitude, perihelion longitude, node (deg).
PLANET_ELEMENTS = {
    "earth": (
        (1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0),
        (0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0),
    ),
    "mars": (
        (1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891),
        (0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343),
    ),
}

Vec3 = tuple[float, float, float]


def dot(a, b) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a, b) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def norm(a) -> float:
    return math.sqrt(dot(a, a))


def sub(a, b) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def planet_vectors(planet: str, ms: float) -> tuple[Vec3, Vec3]:
    """Heliocentric position [m] and velocity [m/s] at a time in ms since the Unix epoch."""
    el, rate = PLANET_ELEMENTS[planet]
    t = (ms - J2000_EPOCH_MS) / MS_PER_CENTURY

    def at(k: int) -> float:
        return el[k] + rate[k] * t

    a = at(0) * AU
    e = at(1)
    inc = at(2) * DEG
    varpi = at(4) * DEG
    node = at(5) * DEG
    ecc = solve_kepler(at(3) * DEG - varpi, e)
    cos_e = math.cos(ecc)
    sin_e = math.sin(ecc)
    b = math.sqrt(1 - e * e)
    x = a * (cos_e - e)
    y = a * b * sin_e
    n = math.sqrt(MU_SUN / (a * a * a))
    k = (n * a) / (1 - e * cos_e)
    vx = -k * sin_e
    vy = k * b * cos_e
    return (
        perifocal_to_ecliptic(x, y, varpi - node, node, inc),
        perifocal_to_ecliptic(vx, vy, varpi - node, node, inc),
    )


def perifocal_to_ecliptic(x: float, y: float, arg_peri: float, node: float, inc: float) -> Vec3:
    """Rotate a perifocal vector (x to periapsis, y along motion) into the ecliptic frame."""
    cw, sw = math.cos(arg_peri), math.sin(arg_peri)
    c_o, s_o = math.cos(node), math.sin(node)
    ci, si = math.cos(inc), math.sin(inc)
    return (
        (cw * c_o - sw * s_o * ci) * x + (-sw * c_o - cw * s_o * ci) * y,
        (cw * s_o + sw * c_o * ci) * x + (-sw * s_o + cw * c_o * ci) * y,
        sw * si * x + cw * si * y,
    )


def ecliptic_to_equatorial(v) -> Vec3:
    """Ecliptic to equatorial J2000 (rotation about x by the obliquity)."""
    c, s = math.cos(OBLIQUITY_J2000), math.sin(OBLIQUITY_J2000)
    return (v[0], c * v[1] - s * v[2], s * v[1] + c * v[2])
