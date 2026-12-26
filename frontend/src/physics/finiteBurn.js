/**
 * The departure burn as it is really flown.
 *
 * The mission model treats burns as instantaneous. Real engines need minutes:
 * while they run, the ship climbs, part of the thrust is wasted fighting
 * gravity, and the burn costs more Δv than the ideal figure. This module flies
 * the burn step by step (fourth-order Runge–Kutta, thrust along the velocity)
 * and reports how long it takes and how much extra Δv ("gravity loss") it needs.
 *
 * Planar two-body motion about Earth; SI units.
 */
import { MU_EARTH, R_EARTH, LEO_ALTITUDE, G0 } from './constants.js';
import { departureBurnDeltaV } from './orbits.js';

/**
 * Engines assumed for each reference stage (ASSUMPTIONS: the engine counts are
 * ours; the per-engine thrusts are published or widely reported figures).
 *   chemical  5 × RL10C-3 class, 108 kN each (Aerojet Rocketdyne data sheet: 24,340 lbf)
 *   nuclear   3 × 111 kN (25 klbf), the NASA DRA 5.0 nuclear stage
 *   starship  3 × Raptor Vacuum class, 2,530 kN each (≈ 258 tf, reported), throttled to 3 g
 */
export const DEPARTURE_ENGINES = Object.freeze({
  chemical: Object.freeze({ count: 5, thrust: 108.3e3, label: '5 × RL10-class' }),
  nuclear: Object.freeze({ count: 3, thrust: 111.2e3, label: '3 × 25 klbf nuclear thermal' }),
  starship: Object.freeze({ count: 3, thrust: 2530e3, label: '3 × vacuum Raptor-class' }),
});

/** Highest acceleration allowed with crew aboard [m/s²] (ASSUMPTION: 3 g). */
export const MAX_CREW_ACCELERATION = 3 * G0;

/** Engine count for a custom stage: enough for ≈ 0.12 g at ignition, 1 to 9 engines. */
export function enginesForStage(initialMass, thrustPerEngine) {
  const count = Math.min(9, Math.max(1, Math.ceil((0.12 * G0 * initialMass) / thrustPerEngine)));
  return { count, thrust: thrustPerEngine, label: `${count} engine${count > 1 ? 's' : ''}` };
}

/**
 * Flies the trans-Mars injection burn from a circular 400 km orbit.
 *
 * @param {object} p
 * @param {number} p.initialMass Mass at ignition [kg].
 * @param {number} p.isp         [s]
 * @param {number} p.thrust      Total thrust [N].
 * @param {number} p.vInf        Required hyperbolic excess speed [m/s].
 * @param {number} [p.mu] @param {number} [p.radius] Planet constants (Earth, 400 km orbit).
 * @param {number} [p.maxAcceleration] Throttle limit [m/s²].
 * @returns {{burnTime:number, propellant:number, deltaV:number, idealDeltaV:number, gravityLoss:number,
 *   cutoffRadius:number, cutoffSpeed:number, peakAcceleration:number, asymptoteAngle:number,
 *   samples: Array<{t:number,x:number,y:number,vx:number,vy:number,m:number}>}}
 *   asymptoteAngle is the direction the ship finally leaves in, measured from the
 *   ignition point; `samples` start at (radius, 0) moving towards +y.
 */
export function flyDepartureBurn({
  initialMass, isp, thrust, vInf, mu = MU_EARTH, radius = R_EARTH + LEO_ALTITUDE, maxAcceleration = MAX_CREW_ACCELERATION,
}) {
  for (const [k, v] of Object.entries({ initialMass, isp, thrust, radius })) {
    if (!(v > 0) || !Number.isFinite(v)) throw new RangeError(`${k} must be positive`);
  }
  if (!(vInf >= 0)) throw new RangeError('vInf must be ≥ 0');
  const ve = isp * G0;
  const target = (vInf * vInf) / 2;
  const idealDeltaV = departureBurnDeltaV(vInf, mu, radius);
  // Step: about 1/1500 of the ideal burn, between 0.05 and 2 s.
  const ideal = ((initialMass * ve) / thrust) * (1 - Math.exp(-idealDeltaV / ve));
  const dt = Math.min(2, Math.max(0.05, ideal / 1500));
  let s = [radius, 0, 0, Math.sqrt(mu / radius), initialMass];
  const energy = (q) => (q[2] * q[2] + q[3] * q[3]) / 2 - mu / Math.hypot(q[0], q[1]);
  const accel = (m) => Math.min(thrust / m, maxAcceleration);
  const f = (q) => {
    const r = Math.hypot(q[0], q[1]);
    const v = Math.hypot(q[2], q[3]);
    const g = -mu / (r * r * r);
    const a = accel(q[4]);
    return [q[2], q[3], g * q[0] + (a * q[2]) / v, g * q[1] + (a * q[3]) / v, (-a * q[4]) / ve];
  };
  const step = (q, h) => {
    const add = (a, b, c) => a.map((x, i) => x + b[i] * c);
    const k1 = f(q);
    const k2 = f(add(q, k1, h / 2));
    const k3 = f(add(q, k2, h / 2));
    const k4 = f(add(q, k3, h));
    return q.map((x, i) => x + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
  };
  const sample = (t, q) => ({ t, x: q[0], y: q[1], vx: q[2], vy: q[3], m: q[4] });
  const samples = [sample(0, s)];
  let t = 0;
  let peak = accel(initialMass);
  let nextSample = 0;
  const limit = 4 * 3600;
  while (energy(s) < target) {
    let next = step(s, dt);
    if (energy(next) >= target) {
      // Shorten the last step so the engines cut off exactly at the target energy.
      let lo = 0;
      let hi = dt;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (energy(step(s, mid)) < target) lo = mid; else hi = mid;
      }
      next = step(s, hi);
      t += hi;
      s = next;
      break;
    }
    s = next;
    t += dt;
    peak = Math.max(peak, accel(s[4]));
    if (t >= nextSample) { samples.push(sample(t, s)); nextSample = t + 5; }
    if (t > limit || s[4] < initialMass * 0.02) throw new RangeError('This stage cannot complete the departure burn');
  }
  samples.push(sample(t, s));
  const deltaV = ve * Math.log(initialMass / s[4]);
  return {
    burnTime: t,
    propellant: initialMass - s[4],
    deltaV,
    idealDeltaV,
    gravityLoss: deltaV - idealDeltaV,
    cutoffRadius: Math.hypot(s[0], s[1]),
    cutoffSpeed: Math.hypot(s[2], s[3]),
    peakAcceleration: peak,
    asymptoteAngle: asymptoteOf(s, mu),
    samples,
  };
}

/** Direction [rad] in which a hyperbolic planar state finally leaves. */
function asymptoteOf([x, y, vx, vy], mu) {
  const r = Math.hypot(x, y);
  const h = x * vy - y * vx;
  const ex = (vy * h) / mu - x / r;
  const ey = (-vx * h) / mu - y / r;
  const e = Math.hypot(ex, ey);
  return Math.atan2(ey, ex) + Math.sign(h) * Math.acos(Math.max(-1, -1 / e));
}
