"""The 3D trajectory solver against NASA's published Earth-to-Mars table.

Source: L. M. Burke, R. D. Falck and M. L. McGuire, "Interplanetary Mission
Design Handbook: Earth-to-Mars Mission Opportunities 2026 to 2045",
NASA/TM-2010-216764, Tables 2-5 (departure, arrival, C3, arrival v-infinity).
"""

from __future__ import annotations

import pytest

from app.physics.jscompat import RangeError, ms_from_iso
from app.physics.lambert import solve_lambert
from app.physics.trajectory3d import transfer_between

NASA_ROWS = [
    ("2026-11-14", "2027-08-09", 11.11, 2.915),
    ("2026-10-31", "2027-08-19", 9.144, 2.729),
    ("2028-12-10", "2029-07-20", 9.048, 4.892),
    ("2028-12-02", "2029-10-16", 8.928, 3.261),
    ("2031-01-28", "2031-08-06", 9.00, 5.541),
    ("2031-02-23", "2032-01-09", 8.237, 5.53),
    ("2033-04-06", "2033-10-01", 8.412, 3.956),
    ("2033-04-28", "2034-01-27", 7.781, 4.377),
]


@pytest.mark.parametrize(("dep", "arr", "c3", "v_arr"), NASA_ROWS)
def test_matches_nasa_handbook(dep: str, arr: str, c3: float, v_arr: float) -> None:
    w = transfer_between(ms_from_iso(f"{dep}T00:00:00Z"), ms_from_iso(f"{arr}T00:00:00Z"))
    assert w["c3"] / 1e6 == pytest.approx(c3, rel=1.5e-3)
    assert w["vInfArrival"] / 1e3 == pytest.approx(v_arr, rel=1e-3)


def test_lambert_rejects_impossible_input() -> None:
    with pytest.raises(RangeError):
        solve_lambert((1.5e11, 0, 0), (0, 2.2e11, 0), 0)
    with pytest.raises(RangeError):
        solve_lambert((1.5e11, 0, 0), (-2.2e11, 0, 0), 2e7)
