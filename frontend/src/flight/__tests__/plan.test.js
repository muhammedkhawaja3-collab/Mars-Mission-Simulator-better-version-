import { describe, expect, it } from 'vitest';
import { LANDING_SITE, PERSEVERANCE_SITE, buildFlightPlan, captionAt } from '../plan.js';
import { buildMissionResults, computePlayerStats } from '../../model/fleet.js';
import { initialState } from '../../state/missionReducer.js';
import {
  DAY,
  MU_EARTH,
  R_EARTH,
  R_MARS,
  eclipticToEquatorial,
  planetVectors,
} from '../../physics/index.js';
import { dot, norm, sub } from '../../physics/ephemeris3d.js';

const config = { ...initialState.config };
const { fleet } = buildMissionResults(config);
const plans = fleet.filter((r) => !r.failed).map(buildFlightPlan);

describe('flight plan', () => {
  it.each(plans.map((p) => [p.rocket.label, p]))(
    '%s: runs forward in time through every phase without jumps',
    (_, plan) => {
      let last = null;
      const seen = new Set();
      for (let c = 0; c <= plan.total; c += 0.25) {
        const s = plan.at(c);
        seen.add(s.phase);
        if (last) expect(s.utc).toBeGreaterThanOrEqual(last.utc - 1);
        if (last && last.phase === s.phase && s.position) {
          const gap = norm(sub(s.position, last.position));
          const dt = (s.utc - last.utc) / 1000;
          expect(gap).toBeLessThan(Math.max(last.speed, s.speed) * dt * 1.35 + 2e4);
        }
        last = s;
        for (const v of Object.values(s))
          if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      }
      expect([...seen]).toEqual(['departure', 'cruise', 'arrival', 'landing', 'surface']);
    },
  );

  it.each(plans.map((p) => [p.rocket.label, p]))(
    '%s: leaves Earth in the direction the trajectory needs',
    (_, plan) => {
      const start = plan.at(0);
      expect(norm(start.position) - R_EARTH).toBeCloseTo(400e3, 0);
      const far = plan.earthState(plan.burn.burnTime + 60 * DAY);
      const need = eclipticToEquatorial(
        sub(plan.transfer.state.v1, plan.transfer.state.departurePlanetVelocity),
      );
      const cos = dot(far.v, need) / norm(far.v) / norm(need);
      expect(cos).toBeGreaterThan(0.9995);
      const energy = norm(far.v) ** 2 / 2 - MU_EARTH / norm(far.r);
      expect(Math.sqrt(2 * energy) / plan.transfer.vInfDeparture).toBeCloseTo(1, 3);
    },
  );

  it.each(plans.map((p) => [p.rocket.label, p]))(
    '%s: arrives along the real approach direction and ends in the 1-sol orbit',
    (_, plan) => {
      const before = plan.marsState(-20 * DAY);
      const need = eclipticToEquatorial(
        sub(plan.transfer.state.v2, plan.transfer.state.arrivalPlanetVelocity),
      );
      expect(dot(before.v, need) / norm(before.v) / norm(need)).toBeGreaterThan(0.999);
      // One lap later it is at its lowest again: 250 km, or 42 km for the ship that brakes with air.
      const height = (t) => norm(plan.marsState(t).r) - R_MARS;
      const around = (from, to) =>
        Array.from({ length: 400 }, (_, i) => height(from + ((to - from) * i) / 399));
      expect(plan.marsLap / 3600).toBeCloseTo(24.5, 0);
      const low = Math.min(...around(plan.marsLap - 2400, plan.marsLap + 2400));
      expect(low / 1e3).toBeCloseTo(plan.isShip ? 42 : 250, -0.5);
      const top = Math.max(...around(0, plan.marsLap));
      expect(top).toBeGreaterThan(33e6);
      expect(top).toBeLessThan(34.5e6); // bound: still near Mars a day later
    },
  );

  it.each(plans.map((p) => [p.rocket.label, p]))(
    '%s: brakes at Mars in one smooth move, and never flies too low',
    (_, plan) => {
      const half = plan.captureTime / 2;
      for (const t of [-half, half]) {
        const [a, b] = [plan.marsState(t - 0.01), plan.marsState(t + 0.01)];
        expect(norm(sub(a.r, b.r))).toBeLessThan(0.021 * norm(a.v));
        expect(norm(sub(a.v, b.v))).toBeLessThan(1);
      }
      for (let i = -60; i <= 60; i++) {
        const s = plan.marsState((i / 30) * plan.captureTime);
        expect(norm(s.r) - R_MARS).toBeGreaterThan(plan.isShip ? 41e3 : 249e3);
        // Between two moments the ship goes as far as its speed says.
        const next = plan.marsState((i / 30) * plan.captureTime + 0.5);
        expect(norm(sub(next.r, s.r)) / 0.5 / norm(s.v)).toBeCloseTo(1, 2);
      }
      expect(plan.captureSpeed).toBeGreaterThan(plan.orbitSpeed + 1000);
      // "Closest in" reaches zero where the height stops falling.
      const moments = Array.from({ length: 2000 }, (_, i) =>
        plan.at(plan.starts.arrival + (i / 2000) * 20),
      );
      const lowest = moments.reduce((a, b) => (b.altitude < a.altitude ? b : a));
      expect(Math.abs(lowest.toPeriapsis)).toBeLessThan(plan.captureTime / 40);
    },
  );

  it('cruises from Earth to Mars, and the telemetry agrees with the ephemeris', () => {
    const plan = plans[0];
    const a = plan.at(plan.starts.cruise);
    const b = plan.at(plan.starts.arrival - 0.01);
    expect(a.earthDistance).toBeLessThan(5e8);
    expect(b.marsDistance).toBeLessThan(5e8);
    expect(b.dose).toBeGreaterThan(a.dose);
    expect(b.signalDelay).toBeCloseTo(
      norm(sub(planetVectors('earth', b.utc).r, b.ecliptic)) / 299792458,
      3,
    );
    expect(b.signalDelay / 60).toBeGreaterThan(3);
    expect(b.signalDelay / 60).toBeLessThan(22.5);
  });

  it('lands softly in the late afternoon and then watches the Sun set', () => {
    for (const plan of plans) {
      const down = plan.at(plan.starts.surface - 0.01);
      expect(down.landed).toBe(true);
      expect(down.altitude).toBeCloseTo(0, 2);
      const first = plan.at(plan.starts.surface + 0.1);
      const end = plan.at(plan.total);
      expect(first.localTime).toBeCloseTo(16.55, 1);
      expect(first.sunAltitude).toBeGreaterThan(0.15);
      expect(end.sunAltitude).toBeLessThan(-0.05);
    }
  });

  it('gives the dust a minute to blow away before time races on to the first walk', () => {
    for (const plan of plans) {
      const after = (seconds) => plan.at(plan.starts.surface + seconds).sinceLanding;
      expect(after(0)).toBeLessThan(10);
      expect(after(2.2)).toBeLessThan(60);
      expect(after(4.4)).toBeGreaterThan(20 * 60);
      expect(plan.at(plan.starts.surface + 17.5).sunAltitude).toBeGreaterThan(0); // the house by daylight
    }
  });

  it('has a caption for every moment, with no leftovers in the numbers', () => {
    for (const plan of plans) {
      for (let c = 0; c <= plan.total; c += 1) {
        const cap = captionAt(plan, plan.at(c));
        expect(cap.title.length).toBeGreaterThan(3);
        expect(cap.text).not.toMatch(/NaN|undefined|Infinity|null/);
      }
    }
  });

  it('puts the landing 1.5 km from Perseverance', () => {
    const R = 3396190;
    const rad = Math.PI / 180;
    const north = (LANDING_SITE.lat - PERSEVERANCE_SITE.lat) * rad * R;
    const east =
      (LANDING_SITE.lon - PERSEVERANCE_SITE.lon) * rad * R * Math.cos(LANDING_SITE.lat * rad);
    expect(Math.hypot(north, east) / 1000).toBeCloseTo(1.54, 1);
    expect(north).toBeGreaterThan(0);
    expect(east).toBeLessThan(0);
  });

  it('flies a custom rocket too', () => {
    const player = computePlayerStats(
      {
        name: 'Test',
        color: '#fff',
        engine: 'bimodal',
        tank: 'lrg',
        shield: 'none',
        hab: 'standard',
      },
      config,
    );
    expect(player.failed).toBe(false);
    const plan = buildFlightPlan(player);
    expect(plan.at(20).speed).toBeGreaterThan(7000);
  });
});
