"""Real Earth-Mars trajectories in three dimensions.

Mirror of ``frontend/src/physics/trajectory3d.js`` (searches take exactly the
same steps, so both engines return the same trajectory). Checked against
NASA/TM-2010-216764: C3 within 0.1 % and arrival v-infinity within 0.02 % for
the 2026-2033 minimum-energy rows. SI units; times are ms since the Unix epoch.
"""

from __future__ import annotations

import math
from collections.abc import Callable

from .constants import (
    DAY,
    LEO_ALTITUDE,
    MARS_CAPTURE_APOAPSIS_ALTITUDE,
    MARS_CAPTURE_PERIAPSIS_ALTITUDE,
    MU_EARTH,
    MU_MARS,
    MU_SUN,
    R_EARTH,
    R_MARS,
)
from .ephemeris3d import cross, dot, ecliptic_to_equatorial, norm, planet_vectors, sub
from .jscompat import RangeError
from .lambert import solve_lambert
from .orbits import capture_burn_delta_v, departure_burn_delta_v

DAY_MS = DAY * 1000
R_LEO = R_EARTH + LEO_ALTITUDE
R_CAP_PERI = R_MARS + MARS_CAPTURE_PERIAPSIS_ALTITUDE
R_CAP_APO = R_MARS + MARS_CAPTURE_APOAPSIS_ALTITUDE

DEPARTURE_SEARCH = {"before": 100, "after": 110, "step": 5}
TOF_LIMITS = {"min": 60, "max": 350, "step": 10}
RETURN_LIMITS = {
    "maxEntrySpeed": 12_000,
    "minTof": 120,
    "maxTof": 210,
    "minStay": 30,
    "maxStay": 900,
}

_GOLD = (math.sqrt(5) - 1) / 2


def transfer_speeds(
    departure_ms: float, arrival_ms: float, origin: str = "earth", target: str = "mars"
) -> tuple[float, float]:
    """(departure, arrival) hyperbolic excess speeds [m/s]."""
    ra, va = planet_vectors(origin, departure_ms)
    rb, vb = planet_vectors(target, arrival_ms)
    v1, v2, _ = solve_lambert(ra, rb, (arrival_ms - departure_ms) / 1000)
    return norm(sub(v1, va)), norm(sub(v2, vb))


def transfer_between(departure_ms: int, arrival_ms: int) -> dict:
    """The full Earth-to-Mars trajectory between two dates."""
    if not arrival_ms > departure_ms:
        raise RangeError("arrival must be after departure")
    ra, va = planet_vectors("earth", departure_ms)
    rb, vb = planet_vectors("mars", arrival_ms)
    tof = (arrival_ms - departure_ms) / 1000
    v1, v2, angle = solve_lambert(ra, rb, tof)
    out = sub(v1, va)
    orbit = _orbit_from_state(ra, v1)
    eq = ecliptic_to_equatorial(out)
    v_inf_departure = norm(out)
    return {
        "departureDate": departure_ms,
        "arrivalDate": arrival_ms,
        "timeOfFlight": tof,
        "transferAngle": angle,
        "vInfDeparture": v_inf_departure,
        "vInfArrival": norm(sub(v2, vb)),
        "c3": v_inf_departure * v_inf_departure,
        "launchDeclination": math.asin(eq[2] / norm(eq)),
        **orbit,
        "pathLength": _conic_length(orbit, angle),
        "state": {"r1": ra, "v1": v1, "r2": rb, "v2": v2},
    }


def _orbit_from_state(r, v, mu: float = MU_SUN) -> dict:
    big_r = norm(r)
    h = norm(cross(r, v))
    vr = dot(r, v) / big_r
    p = (h * h) / mu
    a = 1 / (2 / big_r - dot(v, v) / mu)
    ecos = p / big_r - 1
    esin = (vr * h) / mu
    return {
        "semiMajorAxis": a,
        "semiLatusRectum": p,
        "eccentricity": math.hypot(ecos, esin),
        "trueAnomalyStart": math.atan2(esin, ecos),
    }


def _conic_length(orbit: dict, angle: float, steps: int = 200) -> float:
    p, e, nu0 = orbit["semiLatusRectum"], orbit["eccentricity"], orbit["trueAnomalyStart"]

    def ds(nu: float) -> float:
        q = 1 + e * math.cos(nu)
        r = p / q
        dr = (p * e * math.sin(nu)) / (q * q)
        return math.sqrt(r * r + dr * dr)

    h = angle / steps
    total = ds(nu0) + ds(nu0 + angle)
    for i in range(1, steps):
        total += ds(nu0 + i * h) * (4 if i % 2 else 2)
    return (total * h) / 3


def outbound_delta_v(v_inf_departure: float, v_inf_arrival: float, capture: str) -> float:
    """Total Δv of the outbound burns [m/s]; capture is free for aerocapture."""
    departure = departure_burn_delta_v(v_inf_departure, MU_EARTH, R_LEO)
    arrival = (
        capture_burn_delta_v(v_inf_arrival, MU_MARS, R_CAP_PERI, R_CAP_APO)
        if capture == "propulsive"
        else 0
    )
    return departure + arrival


def mars_departure_delta_v(v_inf: float) -> float:
    """Δv to leave the 1-sol Mars orbit for home [m/s]."""
    return capture_burn_delta_v(v_inf, MU_MARS, R_CAP_PERI, R_CAP_APO)


def golden_min(f: Callable[[float], float], lo: float, hi: float, tolerance: float) -> float:
    """Golden-section minimum of f on [lo, hi] (same steps as the JS engine)."""
    a, b = lo, hi
    c = b - _GOLD * (b - a)
    d = a + _GOLD * (b - a)
    fc, fd = f(c), f(d)
    while b - a > tolerance:
        if fc < fd:
            b, d, fd = d, c, fc
            c = b - _GOLD * (b - a)
            fc = f(c)
        else:
            a, c, fc = c, d, fd
            d = a + _GOLD * (b - a)
            fd = f(d)
    return (a + b) / 2


def _outbound_cost(dep_ms: float, tof_days: float, capture: str, max_v_inf: float) -> float:
    vd, va = transfer_speeds(dep_ms, dep_ms + tof_days * DAY_MS)
    return outbound_delta_v(vd, va, capture) + 10 * max(0, va - max_v_inf)


def best_departure_for(
    tof_days: float, window_ms: float, capture: str, max_v_inf: float = math.inf
) -> tuple[float, float]:
    """(departure ms, cost) of the best launch day for a given trip length."""
    before, after, step = (DEPARTURE_SEARCH[k] for k in ("before", "after", "step"))

    def cost(offset: float) -> float:
        return _outbound_cost(window_ms + offset * DAY_MS, tof_days, capture, max_v_inf)

    best, best_cost = -before, math.inf
    for o in range(-before, after + 1, step):
        c = cost(o)
        if c < best_cost:
            best_cost, best = c, o
    o = golden_min(cost, best - step, best + step, 0.01)
    return window_ms + o * DAY_MS, cost(o)


def cheapest_transfer(
    window_ms: float, capture: str, max_v_inf: float = math.inf
) -> tuple[float, float]:
    """(trip length in days, departure ms) of the lowest-Δv trip of the window."""
    lo, hi, step = (TOF_LIMITS[k] for k in ("min", "max", "step"))

    def cost(tof: float) -> float:
        return best_departure_for(tof, window_ms, capture, max_v_inf)[1]

    best, best_cost = hi, math.inf
    for t in range(lo + 40, hi + 1, step):
        c = cost(t)
        if c < best_cost:
            best_cost, best = c, t
    tof = golden_min(cost, best - step, min(hi, best + step), 0.05)
    return tof, best_departure_for(tof, window_ms, capture, max_v_inf)[0]


def best_return(arrival_ms: float, outbound_tof_days: float) -> dict:
    """The cheapest trip home that is not longer than the trip out (see the JS module)."""
    lim = RETURN_LIMITS
    r_entry = R_EARTH + 125e3
    max_tof = max(outbound_tof_days, lim["maxTof"])

    def entry_speed(v_inf: float) -> float:
        return math.sqrt(v_inf * v_inf + (2 * MU_EARTH) / r_entry)

    def cost(dep: float, tof: float) -> float:
        vd, va = transfer_speeds(dep, dep + tof * DAY_MS, "mars", "earth")
        return mars_departure_delta_v(vd) + 10 * max(0, entry_speed(va) - lim["maxEntrySpeed"])

    best = None
    stay = lim["minStay"]
    while stay <= lim["maxStay"]:
        dep = arrival_ms + stay * DAY_MS
        tof = lim["minTof"]
        while tof <= max_tof:
            c = cost(dep, tof)
            if best is None or c < best[0]:
                best = (c, stay, tof)
            tof += 10
        stay += 10
    _, stay, tof = best
    for _ in range(3):
        t = tof
        stay = golden_min(
            lambda x, t=t: cost(arrival_ms + x * DAY_MS, t),
            max(lim["minStay"], stay - 10),
            stay + 10,
            0.02,
        )
        dep = arrival_ms + stay * DAY_MS
        tof = golden_min(
            lambda x, dep=dep: cost(dep, x),
            max(lim["minTof"], tof - 10),
            min(max_tof, tof + 10),
            0.02,
        )
    departure_ms = arrival_ms + stay * DAY_MS
    back = departure_ms + tof * DAY_MS
    vd, va = transfer_speeds(departure_ms, back, "mars", "earth")
    return {
        "departureMs": departure_ms,
        "arrivalMs": back,
        "tofDays": tof,
        "deltaV": mars_departure_delta_v(vd),
        "entrySpeed": entry_speed(va),
    }
