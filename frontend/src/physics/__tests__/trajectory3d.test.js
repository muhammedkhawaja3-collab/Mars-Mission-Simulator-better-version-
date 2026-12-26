import { describe, expect, it } from 'vitest';
import {
  DAY, MARS_ENTRY_INTERFACE_ALTITUDE, MU_MARS, MU_SUN, R_MARS, WINDOWS, bestReturn, entrySpeed, planetVectors, propagateKepler, simulateMission, solveLambert, transferBetween,
} from '../index.js';
import { norm, sub } from '../ephemeris3d.js';
import { earthState, marsState } from '../ephemeris.js';

const at = (d) => Date.parse(`${d}T00:00:00Z`);

/**
 * L. M. Burke, R. D. Falck and M. L. McGuire, "Interplanetary Mission Design
 * Handbook: Earth-to-Mars Mission Opportunities 2026 to 2045",
 * NASA/TM-2010-216764, Tables 2–5: departure, arrival, C3 [km²/s²], arrival v∞ [km/s].
 */
export const NASA_TM_2010_216764 = [
  ['2026 fast', '2026-11-14', '2027-08-09', 11.11, 2.915],
  ['2026 slow', '2026-10-31', '2027-08-19', 9.144, 2.729],
  ['2028 fast', '2028-12-10', '2029-07-20', 9.048, 4.892],
  ['2028 slow', '2028-12-02', '2029-10-16', 8.928, 3.261],
  ['2031 fast', '2031-01-28', '2031-08-06', 9.0, 5.541],
  ['2031 slow', '2031-02-23', '2032-01-09', 8.237, 5.53],
  ['2033 fast', '2033-04-06', '2033-10-01', 8.412, 3.956],
  ['2033 slow', '2033-04-28', '2034-01-27', 7.781, 4.377],
  ['2026 lowest arrival', '2026-11-06', '2027-09-08', 9.646, 2.565],
  ['2028 lowest arrival', '2028-11-20', '2029-09-18', 9.315, 2.966],
  ['2031 lowest arrival', '2030-12-13', '2031-09-25', 12.48, 3.445],
  ['2033 lowest arrival', '2033-04-20', '2033-11-06', 9.266, 3.311],
];

describe('3D trajectories against NASA/TM-2010-216764', () => {
  it.each(NASA_TM_2010_216764)('%s: %s → %s', (_, dep, arr, c3, vArr) => {
    const w = transferBetween(at(dep), at(arr));
    expect(Math.abs(w.c3 / 1e6 / c3 - 1)).toBeLessThan(0.0015);
    expect(Math.abs(w.vInfArrival / 1e3 / vArr - 1)).toBeLessThan(0.001);
  });

  it('finds the NASA 2033 round trip (AAS 24, 18 Apr 2033 → 6 Nov 2033, home from 10 May 2035, 551-day stay)', () => {
    const m = simulateMission({ vehicle: 'chemical', windowId: '2033-03', orbitModel: '3d', transferChoice: { kind: 'cheapest' } });
    expect(Math.abs(Date.parse(m.departureDate) - at('2033-04-18')) / (DAY * 1000)).toBeLessThan(3);
    expect(Math.abs(Date.parse(m.returnLeg.departureDate) - at('2035-05-10')) / (DAY * 1000)).toBeLessThan(5);
    expect(Math.abs(m.duration.surfaceStay / DAY - 551)).toBeLessThan(5);
  });
});

describe('Lambert solver', () => {
  it('returns the orbit it was given (round trip through a known ellipse)', () => {
    const r0 = [1.496e11, 0, 0];
    const v0 = [1500, 32500, 700];
    for (const days of [80, 160, 250, 330]) {
      const end = propagateKepler(r0, v0, days * DAY);
      const { v1, v2 } = solveLambert(r0, end.r, days * DAY);
      expect(norm(sub(v1, v0))).toBeLessThan(1e-3);
      expect(norm(sub(v2, end.v))).toBeLessThan(1e-3);
    }
  });

  it('conserves energy and lands on Mars', () => {
    const w = transferBetween(at('2028-12-20'), at('2029-07-01'));
    const end = propagateKepler(w.state.r1, w.state.v1, w.timeOfFlight);
    expect(norm(sub(end.r, planetVectors('mars', at('2029-07-01')).r))).toBeLessThan(1000); // < 1 km after ~6 months
    const energy = (r, v) => norm(v) ** 2 / 2 - MU_SUN / norm(r);
    expect(energy(w.state.r2, w.state.v2)).toBeCloseTo(energy(w.state.r1, w.state.v1), 0);
  });

  it('rejects impossible input', () => {
    expect(() => solveLambert([1.5e11, 0, 0], [0, 2.2e11, 0], 0)).toThrow(RangeError);
    expect(() => solveLambert([1.5e11, 0, 0], [-2.2e11, 0, 0], 2e7)).toThrow(RangeError);
  });
});

describe('3D ephemeris', () => {
  it('agrees with the planar model in distance and longitude, and adds Mars’ tilt', () => {
    let maxLatitude = 0;
    for (const w of WINDOWS) {
      const d = new Date(w.arrivalDate);
      const m = planetVectors('mars', d);
      const flat = marsState(d);
      expect(norm(m.r) / flat.r).toBeCloseTo(1, 4);
      const lon = Math.atan2(m.r[1], m.r[0]);
      expect(Math.abs(Math.sin(lon - flat.longitude))).toBeLessThan(5e-4);
      maxLatitude = Math.max(maxLatitude, Math.abs(Math.asin(m.r[2] / norm(m.r))));
      expect(norm(planetVectors('earth', d).r) / earthState(d).r).toBeCloseTo(1, 4);
    }
    expect((maxLatitude * 180) / Math.PI).toBeGreaterThan(0.5);
    expect((maxLatitude * 180) / Math.PI).toBeLessThan(1.86);
  });
});

describe("simulateMission with orbitModel '3d'", () => {
  const base = { orbitModel: '3d', windowId: '2028-12', crewSize: 4, riskTolerance: 5 };

  it('flies faster or cheaper than the flat-orbit shortcut, never the reverse', () => {
    for (const vehicle of ['chemical', 'nuclear', 'starship']) {
      const flat = simulateMission({ ...base, orbitModel: 'planar', vehicle });
      const real = simulateMission({ ...base, vehicle });
      const cheap = simulateMission({ ...base, vehicle, transferChoice: { kind: 'cheapest' } });
      expect(real.transitTime).toBeLessThan(flat.transitTime);
      expect(cheap.deltaV.total).toBeLessThanOrEqual(real.deltaV.total);
      expect(cheap.mass.propellant).toBeLessThan(real.mass.propellant);
    }
  });

  it('keeps every vehicle inside its tanks and its heat-shield limit', () => {
    for (const windowId of WINDOWS.map((w) => w.id)) {
      const ship = simulateMission({ ...base, windowId, vehicle: 'starship' });
      expect(entrySpeed(ship.vInfArrival, MU_MARS, R_MARS + MARS_ENTRY_INTERFACE_ALTITUDE)).toBeLessThanOrEqual(7500);
      expect(ship.mass.propellant).toBeLessThanOrEqual(ship.vehicle.propellantCapacity);
    }
  });

  it('flies exact dates, and says why when they cannot be flown', () => {
    const ok = simulateMission({ ...base, vehicle: 'starship', transferChoice: { kind: 'dates', departure: '2028-12-10', arrival: '2029-07-20' } });
    expect(ok.departureDate).toBe('2028-12-10T00:00:00.000Z');
    expect(ok.arrivalDate).toBe('2029-07-20T00:00:00.000Z');
    const no = simulateMission({ ...base, vehicle: 'chemical', transferChoice: { kind: 'dates', departure: '2028-10-01', arrival: '2029-01-15' } });
    expect(no.feasible).toBe(false);
    expect(no.infeasibleReason).toMatch(/propellant/);
    expect(() => simulateMission({ ...base, vehicle: 'chemical', transferChoice: { kind: 'hohmann' } })).toThrow(TypeError);
  });

  it('comes home in a real window, slowly enough for a capsule', () => {
    const arrival = at('2029-07-20');
    const back = bestReturn(arrival, 222);
    expect(back.departureMs).toBeGreaterThan(arrival + 30 * DAY * 1000);
    expect(back.entrySpeed).toBeLessThan(12_010);
  });
});
