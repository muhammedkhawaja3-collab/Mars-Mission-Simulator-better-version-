"""Lambert's problem: the orbit that joins two points in a given time.

Mirror of ``frontend/src/physics/lambert.js``. Method: D. Izzo, "Revisiting
Lambert's problem", Celestial Mechanics and Dynamical Astronomy 121 (2015)
1-15, zero-revolution prograde case. SI units.
"""

from __future__ import annotations

import math

from .constants import MU_SUN
from .ephemeris3d import Vec3, cross, norm, sub
from .jscompat import RangeError


def _hyp2f1b(z: float) -> float:
    term = 1.0
    total = 1.0
    for j in range(200):
        term *= (((3 + j) * (1 + j)) / (2.5 + j)) * (z / (j + 1))
        nxt = total + term
        if nxt == total:
            break
        total = nxt
    return total


def _time_for_x(x: float, lam: float) -> float:
    d = abs(x - 1)
    k = lam * lam
    e = x * x - 1
    rho = abs(e)
    z = math.sqrt(1 + k * e)
    if d < 0.01:
        eta = z - lam * x
        s1 = 0.5 * (1 - lam - x * eta)
        q = (4 / 3) * _hyp2f1b(s1)
        return (eta * eta * eta * q + 4 * lam * eta) / 2
    y = math.sqrt(rho)
    g = x * z - lam * e
    if e < 0:
        dd = math.acos(min(1, max(-1, g)))
    else:
        f = y * (z - lam * x)
        dd = math.log(f + g)
    return (x - lam * z - dd / y) / e


def _time_derivatives(x: float, t: float, lam: float) -> tuple[float, float, float]:
    l2 = lam * lam
    l3 = l2 * lam
    umx2 = 1 - x * x
    y = math.sqrt(1 - l2 * umx2)
    y3 = y * y * y
    y5 = y3 * y * y
    d1 = (3 * t * x - 2 + (2 * l3 * x) / y) / umx2
    d2 = (3 * t + 5 * x * d1 + (2 * (1 - l2) * l3) / y3) / umx2
    d3 = (7 * x * d2 + 8 * d1 - (6 * (1 - l2) * l2 * l3 * x) / y5) / umx2
    return d1, d2, d3


def solve_lambert(r1, r2, tof: float, mu: float = MU_SUN) -> tuple[Vec3, Vec3, float]:
    """Velocities at each end [m/s] and the angle swept [rad] for the direct prograde transfer."""
    if not tof > 0:
        raise RangeError("time of flight must be positive")
    big_r1 = norm(r1)
    big_r2 = norm(r2)
    c = norm(sub(r2, r1))
    if not (big_r1 > 0 and big_r2 > 0 and c > 0):
        raise RangeError("positions must be distinct and non-zero")
    s = (big_r1 + big_r2 + c) / 2
    i1 = tuple(q / big_r1 for q in r1)
    i2 = tuple(q / big_r2 for q in r2)
    h = cross(i1, i2)
    hn = norm(h)
    if hn < 1e-12:
        raise RangeError("positions are collinear with the Sun: the transfer plane is undefined")
    h = tuple(q / hn for q in h)
    lam = math.sqrt(max(0, 1 - c / s))
    long_way = h[2] < 0
    if long_way:
        lam = -lam
    sgn = -1 if long_way else 1
    t1 = tuple(q * sgn for q in cross(h, i1))
    t2 = tuple(q * sgn for q in cross(h, i2))

    big_t = math.sqrt((2 * mu) / (s * s * s)) * tof
    l2 = lam * lam
    l3 = l2 * lam
    t00 = math.acos(lam) + lam * math.sqrt(1 - l2)
    t11 = (2 / 3) * (1 - l3)
    if big_t >= t00:
        x = -(big_t - t00) / (big_t - t00 + 4)
    elif big_t <= t11:
        x = ((5 / 2) * (t11 * (t11 - big_t))) / (big_t * (1 - l2 * l3)) + 1
    else:
        x = math.pow(big_t / t00, math.log(2) / math.log(t11 / t00)) - 1

    for _ in range(25):
        delta = _time_for_x(x, lam) - big_t
        d1, d2, d3 = _time_derivatives(x, delta + big_t, lam)
        d1sq = d1 * d1
        nxt = x - (delta * (d1sq - (delta * d2) / 2)) / (
            d1 * (d1sq - delta * d2) + (d3 * delta * delta) / 6
        )
        step = abs(nxt - x)
        x = nxt
        if step < 1e-13:
            break

    gamma = math.sqrt((mu * s) / 2)
    rho = (big_r1 - big_r2) / c
    sigma = math.sqrt(1 - rho * rho)
    y = math.sqrt(1 - l2 + l2 * x * x)
    vr1 = (gamma * (lam * y - x - rho * (lam * y + x))) / big_r1
    vr2 = (-gamma * (lam * y - x + rho * (lam * y + x))) / big_r2
    vt = gamma * sigma * (y + lam * x)
    vt1 = vt / big_r1
    vt2 = vt / big_r2
    angle = math.atan2(hn, i1[0] * i2[0] + i1[1] * i2[1] + i1[2] * i2[2])
    return (
        tuple(vr1 * i1[k] + vt1 * t1[k] for k in range(3)),
        tuple(vr2 * i2[k] + vt2 * t2[k] for k in range(3)),
        2 * math.pi - angle if long_way else angle,
    )
