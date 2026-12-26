/**
 * Real Earth→Mars trajectories in three dimensions.
 *
 * Combines the inclined, eccentric planet orbits (ephemeris3d.js) with a
 * Lambert solver (lambert.js), the same patched-conic method NASA's mission
 * design handbooks use. For any launch and arrival date it returns the launch
 * energy (C3), the arrival speed and the orbit itself.
 *
 * Checked against NASA/TM-2010-216764 (Burke, Falck & McGuire, "Interplanetary
 * Mission Design Handbook: Earth-to-Mars Mission Opportunities 2026 to 2045"):
 * C3 within 0.1 % and arrival v∞ within 0.02 % for every minimum-energy row of
 * the 2026, 2028, 2031 and 2033 opportunities (__tests__/trajectory3d.test.js).
 *
 * What is still simplified: burns are instantaneous (finiteBurn.js estimates
 * the difference), each planet's pull acts only at its own end of the trip,
 * and there are no mid-course corrections.
 *
 * SI units; angles in radians; times are ms since the Unix epoch.
 */
import {
  DAY, MU_SUN, MU_EARTH, MU_MARS, R_EARTH, R_MARS, LEO_ALTITUDE,
  MARS_CAPTURE_PERIAPSIS_ALTITUDE, MARS_CAPTURE_APOAPSIS_ALTITUDE,
} from './constants.js';
import { cross, dot, eclipticToEquatorial, norm, planetVectors, sub } from './ephemeris3d.js';
import { solveLambert } from './lambert.js';
import { captureBurnDeltaV, departureBurnDeltaV } from './orbits.js';

const DAY_MS = DAY * 1000;
const R_LEO = R_EARTH + LEO_ALTITUDE;
const R_CAP_PERI = R_MARS + MARS_CAPTURE_PERIAPSIS_ALTITUDE;
const R_CAP_APO = R_MARS + MARS_CAPTURE_APOAPSIS_ALTITUDE;

/** Search limits for departures around a window's reference date [days]. */
export const DEPARTURE_SEARCH = Object.freeze({ before: 100, after: 110, step: 5 });
/** Shortest and longest one-way trips considered [days]. */
export const TOF_LIMITS = Object.freeze({ min: 60, max: 350, step: 10 });
/**
 * Return leg (ASSUMPTIONS): fastest Earth entry a crew capsule is asked to
 * survive (12 km/s at 125 km; Orion returned from the Moon at ≈ 11 km/s), and
 * the longest trip home considered when the outbound leg is shorter than this.
 */
export const RETURN_LIMITS = Object.freeze({ maxEntrySpeed: 12_000, minTof: 120, maxTof: 210, minStay: 30, maxStay: 900 });

/**
 * @typedef {object} Transfer3D
 * @property {Date} departureDate
 * @property {Date} arrivalDate
 * @property {number} timeOfFlight      [s]
 * @property {number} transferAngle     Heliocentric angle swept [rad].
 * @property {number} vInfDeparture     Hyperbolic excess speed leaving Earth [m/s].
 * @property {number} vInfArrival       Hyperbolic excess speed at Mars [m/s].
 * @property {number} c3                Launch energy v∞² [m²/s²].
 * @property {number} launchDeclination Declination of the departure asymptote, equatorial J2000 [rad].
 * @property {number} semiMajorAxis     [m]
 * @property {number} eccentricity
 * @property {number} semiLatusRectum   [m]
 * @property {number} trueAnomalyStart  [rad]
 * @property {number} pathLength        Distance flown around the Sun [m].
 * @property {object} state             Ship and planet vectors at both ends (ecliptic J2000).
 */

/** Launch energy and speeds only: the fast path used by searches and the launch-window chart. */
export function transferSpeeds(departureMs, arrivalMs, from = 'earth', to = 'mars') {
  const a = planetVectors(from, departureMs);
  const b = planetVectors(to, arrivalMs);
  const L = solveLambert(a.r, b.r, (arrivalMs - departureMs) / 1000);
  return { vInfDeparture: norm(sub(L.v1, a.v)), vInfArrival: norm(sub(L.v2, b.v)), transferAngle: L.transferAngle };
}

/**
 * The full trajectory between two dates.
 * @param {number} departureMs
 * @param {number} arrivalMs
 * @param {'earth'|'mars'} [from='earth']
 * @param {'earth'|'mars'} [to='mars']
 * @returns {Transfer3D}
 */
export function transferBetween(departureMs, arrivalMs, from = 'earth', to = 'mars') {
  if (!(arrivalMs > departureMs)) throw new RangeError('arrival must be after departure');
  const a = planetVectors(from, departureMs);
  const b = planetVectors(to, arrivalMs);
  const tof = (arrivalMs - departureMs) / 1000;
  const L = solveLambert(a.r, b.r, tof);
  const out = sub(L.v1, a.v);
  const inn = sub(L.v2, b.v);
  const orbit = orbitFromState(a.r, L.v1);
  const eq = eclipticToEquatorial(out);
  const vInfDeparture = norm(out);
  return {
    departureDate: new Date(departureMs),
    arrivalDate: new Date(arrivalMs),
    timeOfFlight: tof,
    transferAngle: L.transferAngle,
    vInfDeparture,
    vInfArrival: norm(inn),
    c3: vInfDeparture * vInfDeparture,
    launchDeclination: Math.asin(eq[2] / norm(eq)),
    ...orbit,
    pathLength: conicLength(orbit, L.transferAngle),
    state: { r1: a.r, v1: L.v1, r2: b.r, v2: L.v2, departurePlanetVelocity: a.v, arrivalPlanetVelocity: b.v },
  };
}

/** Size, shape and starting point of the orbit through a state vector. */
export function orbitFromState(r, v, mu = MU_SUN) {
  const R = norm(r);
  const h = norm(cross(r, v));
  const vr = dot(r, v) / R;
  const semiLatusRectum = (h * h) / mu;
  const semiMajorAxis = 1 / (2 / R - dot(v, v) / mu);
  const ecosNu = semiLatusRectum / R - 1;
  const esinNu = (vr * h) / mu;
  return {
    semiMajorAxis,
    semiLatusRectum,
    eccentricity: Math.hypot(ecosNu, esinNu),
    trueAnomalyStart: Math.atan2(esinNu, ecosNu),
  };
}

/** Length of the orbit from its starting point through an angle (Simpson's rule, 200 steps) [m]. */
function conicLength({ semiLatusRectum: p, eccentricity: e, trueAnomalyStart: nu0 }, angle, steps = 200) {
  const ds = (nu) => {
    const q = 1 + e * Math.cos(nu);
    const r = p / q;
    const dr = (p * e * Math.sin(nu)) / (q * q);
    return Math.sqrt(r * r + dr * dr);
  };
  const h = angle / steps;
  let sum = ds(nu0) + ds(nu0 + angle);
  for (let i = 1; i < steps; i++) sum += ds(nu0 + i * h) * (i % 2 ? 4 : 2);
  return (sum * h) / 3;
}

/**
 * Moves a state along its orbit by dt seconds (universal variables, any conic).
 * Used to place the ship on its path at any moment.
 */
export function propagateKepler(r0, v0, dt, mu = MU_SUN) {
  const R0 = norm(r0);
  const vr0 = dot(r0, v0) / R0;
  const alpha = 2 / R0 - dot(v0, v0) / mu;
  const sm = Math.sqrt(mu);
  let chi = alpha > 0 ? sm * dt * alpha : Math.sign(dt || 1) * Math.sqrt(1 / Math.abs(alpha)) * Math.log1p(Math.abs(sm * dt * alpha));
  let C = 0;
  let S = 0;
  for (let i = 0; i < 60; i++) {
    const z = alpha * chi * chi;
    [C, S] = stumpff(z);
    const f = ((R0 * vr0) / sm) * chi * chi * C + (1 - alpha * R0) * chi * chi * chi * S + R0 * chi - sm * dt;
    const df = ((R0 * vr0) / sm) * chi * (1 - z * S) + (1 - alpha * R0) * chi * chi * C + R0;
    const step = f / df;
    chi -= step;
    if (Math.abs(step) < 1e-9 * (1 + Math.abs(chi))) break;
  }
  const z = alpha * chi * chi;
  [C, S] = stumpff(z);
  const f = 1 - ((chi * chi) / R0) * C;
  const g = dt - (chi * chi * chi * S) / sm;
  const r = r0.map((q, i) => f * q + g * v0[i]);
  const R = norm(r);
  const fd = (sm / (R * R0)) * (z * S - 1) * chi;
  const gd = 1 - ((chi * chi) / R) * C;
  return { r, v: r0.map((q, i) => fd * q + gd * v0[i]) };
}

function stumpff(z) {
  if (z > 1e-6) {
    const s = Math.sqrt(z);
    return [(1 - Math.cos(s)) / z, (s - Math.sin(s)) / (z * s)];
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z);
    return [(Math.cosh(s) - 1) / -z, (Math.sinh(s) - s) / (-z * s)];
  }
  return [0.5 - z / 24, 1 / 6 - z / 120];
}

/* ── Burns ──────────────────────────────────────────────────────────────── */

/** Δv for the two outbound burns [m/s]; capture is 0 for aerocapture. */
export function outboundDeltaV(speeds, capture) {
  const departure = departureBurnDeltaV(speeds.vInfDeparture, MU_EARTH, R_LEO);
  const arrival = capture === 'propulsive' ? captureBurnDeltaV(speeds.vInfArrival, MU_MARS, R_CAP_PERI, R_CAP_APO) : 0;
  return { departure, capture: arrival, total: departure + arrival };
}

/** Δv to leave the 1-sol Mars orbit for home [m/s] (the capture burn run backwards). */
export const marsDepartureDeltaV = (vInf) => captureBurnDeltaV(vInf, MU_MARS, R_CAP_PERI, R_CAP_APO);

/* ── Searches ───────────────────────────────────────────────────────────── */

const GOLD = (Math.sqrt(5) - 1) / 2;

/** Golden-section minimum of f on [lo, hi]. Deterministic, so the Python mirror takes the same steps. */
export function goldenMin(f, lo, hi, tolerance) {
  let a = lo;
  let b = hi;
  let c = b - GOLD * (b - a);
  let d = a + GOLD * (b - a);
  let fc = f(c);
  let fd = f(d);
  while (b - a > tolerance) {
    if (fc < fd) {
      b = d; d = c; fd = fc;
      c = b - GOLD * (b - a); fc = f(c);
    } else {
      a = c; c = d; fc = fd;
      d = a + GOLD * (b - a); fd = f(d);
    }
  }
  return (a + b) / 2;
}

/** Search cost of an outbound trip [m/s]: total Δv, plus a steep penalty above an arrival-speed limit. */
function outboundCost(depMs, tofDays, capture, maxVInfArrival) {
  const s = transferSpeeds(depMs, depMs + tofDays * DAY_MS);
  const over = Math.max(0, s.vInfArrival - maxVInfArrival);
  return outboundDeltaV(s, capture).total + 10 * over;
}

/**
 * Best launch day for a given trip length, in the window around a reference date.
 * @returns {{departureMs:number, cost:number}}
 */
export function bestDepartureFor(tofDays, windowMs, capture, maxVInfArrival = Infinity) {
  const { before, after, step } = DEPARTURE_SEARCH;
  const cost = (offset) => outboundCost(windowMs + offset * DAY_MS, tofDays, capture, maxVInfArrival);
  let best = -before;
  let bestCost = Infinity;
  for (let o = -before; o <= after; o += step) {
    const c = cost(o);
    if (c < bestCost) { bestCost = c; best = o; }
  }
  const o = goldenMin(cost, best - step, best + step, 0.01);
  return { departureMs: windowMs + o * DAY_MS, cost: cost(o) };
}

/** Lowest-Δv trip of the window: {departureMs, tofDays, cost}. */
export function cheapestTransfer(windowMs, capture, maxVInfArrival = Infinity) {
  const { min, max, step } = TOF_LIMITS;
  const cost = (tof) => bestDepartureFor(tof, windowMs, capture, maxVInfArrival).cost;
  let best = max;
  let bestCost = Infinity;
  for (let t = min + 40; t <= max; t += step) {
    const c = cost(t);
    if (c < bestCost) { bestCost = c; best = t; }
  }
  const tofDays = goldenMin(cost, best - step, Math.min(max, best + step), 0.05);
  return { tofDays, ...bestDepartureFor(tofDays, windowMs, capture, maxVInfArrival) };
}

/**
 * The trip home: the cheapest Mars departure after the outbound arrival that is
 * no longer than the outbound trip (or RETURN_LIMITS.maxTof, whichever is
 * longer) and reaches Earth slowly enough for a capsule to survive entry.
 * @returns {{departureMs:number, arrivalMs:number, tofDays:number, deltaV:number, entrySpeed:number}}
 */
export function bestReturn(arrivalMs, outboundTofDays) {
  const R = RETURN_LIMITS;
  const rEntry = R_EARTH + 125e3;
  const maxTof = Math.max(outboundTofDays, R.maxTof);
  const cost = (dep, tof) => {
    const s = transferSpeeds(dep, dep + tof * DAY_MS, 'mars', 'earth');
    const entry = Math.sqrt(s.vInfArrival * s.vInfArrival + (2 * MU_EARTH) / rEntry);
    return marsDepartureDeltaV(s.vInfDeparture) + 10 * Math.max(0, entry - R.maxEntrySpeed);
  };
  let best = null;
  for (let stay = R.minStay; stay <= R.maxStay; stay += 10) {
    const dep = arrivalMs + stay * DAY_MS;
    for (let tof = R.minTof; tof <= maxTof; tof += 10) {
      const c = cost(dep, tof);
      if (!best || c < best.c) best = { c, stay, tof };
    }
  }
  // Refine one variable at a time; the valley is smooth, so three passes settle it.
  let { stay, tof } = best;
  for (let i = 0; i < 3; i++) {
    const t = tof;
    stay = goldenMin((x) => cost(arrivalMs + x * DAY_MS, t), Math.max(R.minStay, stay - 10), stay + 10, 0.02);
    const dep = arrivalMs + stay * DAY_MS;
    tof = goldenMin((x) => cost(dep, x), Math.max(R.minTof, tof - 10), Math.min(maxTof, tof + 10), 0.02);
  }
  const departureMs = arrivalMs + stay * DAY_MS;
  const back = departureMs + tof * DAY_MS;
  const s = transferSpeeds(departureMs, back, 'mars', 'earth');
  return {
    departureMs,
    arrivalMs: back,
    tofDays: tof,
    deltaV: marsDepartureDeltaV(s.vInfDeparture),
    entrySpeed: Math.sqrt(s.vInfArrival * s.vInfArrival + (2 * MU_EARTH) / rEntry),
  };
}

/**
 * Launch-window ("porkchop") chart data: launch energy and arrival speed for
 * every combination of launch day and trip length around a window.
 * @param {object} p
 * @param {number} p.windowMs Reference departure of the window.
 * @param {number} [p.before=90] Days before it. @param {number} [p.after=110] Days after it.
 * @param {number} [p.tofMin=90] @param {number} [p.tofMax=350] Trip length range [days].
 * @param {number} [p.columns=101] @param {number} [p.rows=105] Grid size.
 */
export function porkchop({ windowMs, before = 90, after = 110, tofMin = 90, tofMax = 350, columns = 101, rows = 105 }) {
  const c3 = new Float32Array(columns * rows);
  const vInfArrival = new Float32Array(columns * rows);
  for (let j = 0; j < rows; j++) {
    const tof = tofMin + ((tofMax - tofMin) * j) / (rows - 1);
    for (let i = 0; i < columns; i++) {
      const dep = windowMs + (-before + ((before + after) * i) / (columns - 1)) * DAY_MS;
      const s = transferSpeeds(dep, dep + tof * DAY_MS);
      c3[j * columns + i] = (s.vInfDeparture / 1000) ** 2;
      vInfArrival[j * columns + i] = s.vInfArrival / 1000;
    }
  }
  return { windowMs, before, after, tofMin, tofMax, columns, rows, c3, vInfArrival };
}
