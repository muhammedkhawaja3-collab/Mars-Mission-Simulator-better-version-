import { describe, expect, it } from 'vitest';
import {
  DEPARTURE_ENGINES, MAX_CREW_ACCELERATION, MU_EARTH, altAz, bestDepartureFor, departureBurnDeltaV, enginesForStage,
  flyDepartureBurn, flyMarsLanding, landingStateAt, localFrame, marsAtmosphere, marsAxes, marsClock, marsMoonPosition,
  moonPosition, nextLocalTime, orbitalEntrySpeed, sunAt, vectorBetween, WINDOWS,
} from '../index.js';
import { norm } from '../ephemeris3d.js';

const deg = 180 / Math.PI;

describe('finite departure burn', () => {
  const base = { initialMass: 336e3, isp: 460, vInf: 3000 };

  it('costs exactly the ideal Δv when thrust is enormous', () => {
    const b = flyDepartureBurn({ ...base, thrust: 4e9, maxAcceleration: 1e5 });
    expect(b.idealDeltaV).toBeCloseTo(departureBurnDeltaV(3000, MU_EARTH, 6778137), 6);
    expect(b.gravityLoss).toBeLessThan(1);
    expect(b.gravityLoss).toBeGreaterThan(-0.5);
  });

  it('loses more to gravity the weaker the engines, and leaves with the right energy', () => {
    const strong = flyDepartureBurn({ ...base, thrust: 2e6 });
    const weak = flyDepartureBurn({ ...base, thrust: 5e5 });
    expect(weak.burnTime).toBeGreaterThan(strong.burnTime);
    expect(weak.gravityLoss).toBeGreaterThan(strong.gravityLoss);
    for (const b of [strong, weak]) {
      const e = b.cutoffSpeed ** 2 / 2 - MU_EARTH / b.cutoffRadius;
      expect(Math.sqrt(2 * e)).toBeCloseTo(3000, 1);
      expect(b.propellant).toBeCloseTo(336e3 * (1 - Math.exp(-b.deltaV / (460 * 9.80665))), 0);
    }
  });

  it('never pushes the crew past 3 g', () => {
    const e = DEPARTURE_ENGINES.starship;
    const b = flyDepartureBurn({ initialMass: 445e3, isp: 380, thrust: e.count * e.thrust, vInf: 3000 });
    expect(b.peakAcceleration).toBeLessThanOrEqual(MAX_CREW_ACCELERATION + 1e-9);
  });

  it('sizes a sensible engine cluster for custom stages', () => {
    expect(enginesForStage(330e3, 110e3).count).toBe(4);
    expect(enginesForStage(330e3, 3830e3).count).toBe(1);
    expect(enginesForStage(5e6, 1e3).count).toBe(9);
  });
});

describe('Mars entry, descent and landing', () => {
  it('starts from the DRA 5.0 orbit at ≈ 4.7 km/s', () => {
    expect(orbitalEntrySpeed()).toBeGreaterThan(4650);
    expect(orbitalEntrySpeed()).toBeLessThan(4750);
  });

  it.each(['lander', 'ship'])('lands the %s softly, on engines, within crew limits', (lander) => {
    const { samples, events, summary } = flyMarsLanding({ lander });
    const end = samples[samples.length - 1];
    expect(end.altitude).toBeCloseTo(0, 3);
    expect(samples[samples.length - 2].speed).toBeLessThan(3);
    expect(summary.peakLoad).toBeGreaterThan(2);
    expect(summary.peakLoad).toBeLessThan(6);
    expect(summary.speedLostToAir).toBeGreaterThan(0.85);
    expect(summary.duration).toBeGreaterThan(300);
    expect(summary.duration).toBeLessThan(520);
    expect(events.map((e) => e.id)).toEqual(['entry', 'heating', 'load', 'ignition', 'subsonic', 'touchdown']);
    for (let i = 1; i < samples.length; i++) expect(samples[i].altitude).toBeLessThanOrEqual(samples[i - 1].altitude + 400);
  });

  it('gets steeper and harder with a steeper entry angle', () => {
    const soft = flyMarsLanding({ entryAngle: -0.17 }).summary;
    const hard = flyMarsLanding({ entryAngle: -0.23 }).summary;
    expect(hard.peakLoad).toBeGreaterThan(soft.peakLoad);
    expect(hard.peakHeating).toBeGreaterThan(soft.peakHeating);
  });

  it('uses an atmosphere that thins with height, ≈ 1 % of Earth’s at the ground', () => {
    expect(marsAtmosphere(0).density / 1.225).toBeCloseTo(0.0127, 3);
    let last = Infinity;
    for (let h = -3000; h < 140e3; h += 1000) {
      const { density } = marsAtmosphere(h);
      expect(density).toBeLessThan(last);
      last = density;
    }
    expect(landingStateAt([{ t: 0, a: 0 }, { t: 2, a: 10 }], 1).a).toBe(5);
  });
});

describe('Mars time and sky', () => {
  it('matches the Mars24 worked examples (NASA GISS)', () => {
    // 6 January 2000, 00:00 UTC, and the Spirit landing, 3 January 2004, 13:46:31 UTC.
    const a = marsClock(Date.UTC(2000, 0, 6) - 5000); // the 2000 example uses TT − UTC = 64.184 s
    expect(a.ls).toBeCloseTo(277.18677, 2);
    expect(a.equationOfTimeDeg).toBeCloseTo(-5.18774, 2);
    expect(Math.abs(a.meanTime - 23.99425) * 3600).toBeLessThan(3);
    const b = marsClock(Date.UTC(2004, 0, 3, 13, 46, 31) - 5000);
    expect(b.ls).toBeCloseTo(327.32416, 2);
    expect(Math.abs(b.meanTime - (13 + 9 / 60 + 56 / 3600)) * 3600).toBeLessThan(3);
  });

  it('puts the Sun in the same place two independent ways (clock formulas and orbit geometry)', () => {
    for (const w of WINDOWS) {
      for (let k = 0; k < 6; k++) {
        const ms = Date.parse(w.arrivalDate) + k * 14_000_000;
        const direct = sunAt(ms, 18.44, 77.45);
        const viaOrbit = altAz(vectorBetween('mars', 'sun', ms), localFrame(marsAxes(ms), 18.44, 77.45));
        expect(Math.abs(direct.altitude - viaOrbit.altitude) * deg).toBeLessThan(0.35);
      }
    }
  });

  it('finds a chosen local time of day', () => {
    const t = nextLocalTime(Date.UTC(2029, 6, 20), 77.45, 17.25);
    expect(marsClock(t, 77.45).localTrueTime).toBeCloseTo(17.25, 3);
    expect(t).toBeGreaterThan(Date.UTC(2029, 6, 20));
    expect(t - Date.UTC(2029, 6, 20)).toBeLessThan(89_000_000);
  });

  it('keeps the moons at their real distances and speeds', () => {
    const t = Date.UTC(2029, 0, 1);
    expect(norm(marsMoonPosition('phobos', t)) / 9.376e6).toBeCloseTo(1, 6);
    const a = marsMoonPosition('phobos', t);
    const b = marsMoonPosition('phobos', t + 7.6538 * 3.6e6);
    expect(norm(a.map((q, i) => q - b[i])) / 9.376e6).toBeLessThan(0.02);
    expect(norm(moonPosition(t)) / 3.844e8).toBeGreaterThan(0.92);
    expect(norm(moonPosition(t)) / 3.844e8).toBeLessThan(1.07);
    // Total solar eclipse of 12 August 2026: the Moon covers the Sun as seen from Earth.
    const e = Date.UTC(2026, 7, 12, 17, 46);
    const m = moonPosition(e);
    const s = vectorBetween('earth', 'sun', e);
    const sep = Math.acos((m[0] * s[0] + m[1] * s[1] + m[2] * s[2]) / norm(m) / norm(s)) * deg;
    expect(sep).toBeLessThan(1.6);
  });

  it('exposes the departure search used by the chart', () => {
    expect(bestDepartureFor(200, Date.parse(WINDOWS[1].departureDate), 'propulsive').cost).toBeLessThan(6100);
  });
});
