/**
 * The flight as a timeline.
 *
 * Takes one simulated mission and answers, for any moment of the replay: where
 * is the ship, how fast is it going, what date is it, and what is happening?
 * Everything comes from the physics engine; the only invention here is the
 * pacing (nine months have to fit into a couple of minutes).
 *
 * No graphics and no React, so all of it can be tested.
 *
 * Frames: positions are J2000 equatorial, metres, relative to the body named in
 * `about` ('earth', 'sun' or 'mars').
 */
import {
  DAY,
  DEPARTURE_ENGINES,
  G0,
  JEZERO_ELEVATION,
  LANDERS,
  LIGHT_SPEED,
  MU_EARTH,
  MU_MARS,
  R_EARTH,
  R_MARS,
  LEO_ALTITUDE,
  MARS_CAPTURE_APOAPSIS_ALTITUDE,
  MARS_CAPTURE_PERIAPSIS_ALTITUDE,
  AU,
  eclipticToEquatorial,
  enginesForStage,
  exhaustVelocity,
  flyDepartureBurn,
  flyMarsLanding,
  landingStateAt,
  marsClock,
  marsSeason,
  SOL,
  altAz,
  localFrame,
  marsAxes,
  nextLocalTime,
  planetVectors,
  propagateKepler,
  sunAt,
  toMilliSieverts,
  vectorBetween,
} from '../physics/index.js';
import { cross, dot, norm, sub } from '../physics/ephemeris3d.js';
import { doseSoFar, outboundEventsUntil, propellantRemaining } from '../model/flight.js';
import { missionPath } from '../model/path.js';
import { flyCapture } from './capture.js';

/** Where the crew lands: flat ground 400 m from the front of Jezero's river delta. */
export const LANDING_SITE = Object.freeze({
  lat: 18.45565,
  lon: 77.42597,
  elevation: -2552.6,
  name: 'Jezero Crater',
});
/** Perseverance's landing site (Octavia E. Butler Landing). */
export const PERSEVERANCE_SITE = Object.freeze({ lat: 18.4447, lon: 77.4508 });

/** Replay length of each phase [s] at 1×. The cruise is this long for the slowest ship in the flight. */
export const PHASES = Object.freeze([
  { id: 'departure', label: 'Leave Earth', short: 'Leave', seconds: 42 },
  { id: 'cruise', label: 'Cruise', short: 'Cruise', seconds: 46 },
  { id: 'arrival', label: 'Reach Mars', short: 'Orbit', seconds: 20 },
  { id: 'landing', label: 'Land', short: 'Land', seconds: 38 },
  { id: 'surface', label: 'On Mars', short: 'Mars', seconds: 44 },
]);

const HOUR = 3600;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, u) => a + (b - a) * u;
const smooth = (x) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const scale = (v, k) => v.map((q) => q * k);
const add = (a, b) => a.map((q, i) => q + b[i]);
const unit = (v) => scale(v, 1 / norm(v));
/** Rotates v about a unit axis. */
const rotate = (v, axis, angle) =>
  add(
    add(scale(v, Math.cos(angle)), scale(cross(axis, v), Math.sin(angle))),
    scale(axis, dot(axis, v) * (1 - Math.cos(angle))),
  );

/** Orbit-plane normal containing a direction, tilted by at least `inclination` to a pole. */
function planeNormal(direction, pole, inclination) {
  const d = unit(direction);
  const sinDec = clamp(dot(d, pole), -1, 1);
  const cosI = Math.min(Math.cos(inclination), Math.sqrt(1 - sinDec * sinDec));
  const a = unit(sub(pole, scale(d, sinDec))); // closest the normal can get to the pole
  const b = cross(d, a);
  const ca = cosI / Math.sqrt(1 - sinDec * sinDec);
  return unit(add(scale(a, ca), scale(b, Math.sqrt(Math.max(0, 1 - ca * ca)))));
}

/**
 * When Earth is best placed in a dark sky during the first night: an evening or
 * a morning star, depending on where the two planets are.
 */
function bestViewOfEarth(fromMs) {
  let best = { ms: fromMs + 3.1 * HOUR * 1000, altitude: -1, azimuth: 0 };
  for (let h = 2.4; h < 15; h += 0.1) {
    const ms = fromMs + h * (SOL / 24) * 1000;
    if (sunAt(ms, LANDING_SITE.lat, LANDING_SITE.lon).altitude > -0.19) continue;
    const e = altAz(
      vectorBetween('mars', 'earth', ms),
      localFrame(marsAxes(ms), LANDING_SITE.lat, LANDING_SITE.lon),
    );
    if (Math.min(e.altitude, 0.42) > Math.min(best.altitude, 0.42) + 0.002) best = { ms, ...e };
  }
  return best;
}

/** Piecewise-linear map through [x, y] knots. */
function knots(points) {
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i];
      if (x <= x1) {
        const [x0, y0] = points[i - 1];
        return mix(y0, y1, (x - x0) / (x1 - x0));
      }
    }
    return points[points.length - 1][1];
  };
}

/** Smooth, always-rising curve through [x, y] knots (monotone cubic, Fritsch and Carlson 1980). */
function smoothKnots(points) {
  const n = points.length;
  const slope = (i) => (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);
  const m = points.map((_, i) => {
    if (i === 0) return slope(0);
    if (i === n - 1) return slope(n - 2);
    return (2 * slope(i - 1) * slope(i)) / (slope(i - 1) + slope(i));
  });
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > points[i + 1][0]) i += 1;
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const h = x1 - x0;
    const u = clamp((x - x0) / h);
    return (
      y0 * (1 + 2 * u) * (1 - u) ** 2 +
      h * m[i] * u * (1 - u) ** 2 +
      y1 * u * u * (3 - 2 * u) +
      h * m[i + 1] * u * u * (u - 1)
    );
  };
}

/** Seconds around ignition that pass in (nearly) real time. */
const BEAT = 5;
/** Where in the departure phase the engines light. */
export const IGNITION = 0.27;
/** Where in it they stop. */
export const CUTOFF = 0.69;
/** The part of the cruise that the film shows as a map, with every ship on its real path. */
export const MAP_SHOT = Object.freeze({ from: 0.17, to: 0.71 });
/** From here on the film shows the departure as a map: every ship on its way around and out from Earth. */
export const LEAVE_SHOT = Object.freeze({ from: 0.755, to: 1 });

/** The single turn (axis and angle) that takes one orbit, {e1, n}, to another. */
function turnBetween(a, b) {
  const [A, B] = [a, b].map(({ e1, n }) => [e1, cross(n, e1), n]);
  // Rotation matrix B·Aᵀ, then its axis and angle.
  const m = (i, j) => A.reduce((sum, _, k) => sum + B[k][i] * A[k][j], 0);
  const angle = Math.acos(clamp((m(0, 0) + m(1, 1) + m(2, 2) - 1) / 2, -1, 1));
  const axis = [m(2, 1) - m(1, 2), m(0, 2) - m(2, 0), m(1, 0) - m(0, 1)];
  return norm(axis) < 1e-9 ? { axis: a.n, angle: 0 } : { axis: unit(axis), angle };
}

/** Engine cluster this ship leaves Earth with. */
export function departureEngines(rocket) {
  const m = rocket.mission;
  if (DEPARTURE_ENGINES[rocket.key]) return DEPARTURE_ENGINES[rocket.key];
  return enginesForStage(m.mass.initialMassInLEO, (rocket.thrustKN ?? 110) * 1000);
}

/**
 * @param {import('../model/fleet.js').DisplayRocket} rocket A flyable rocket with a mission result.
 * @param {{longest?: number}} [race] Days the slowest ship in the same flight needs.
 * @returns {object} The plan; see `at()` for the interesting part.
 */
export function buildFlightPlan(rocket, { longest = rocket.transit } = {}) {
  const m = rocket.mission;
  if (!m?.feasible) throw new TypeError('Only a feasible mission can be flown');
  const depMs = Date.parse(m.departureDate);
  const arrMs = Date.parse(m.arrivalDate);
  const isShip = m.vehicle.marsCapture === 'aerocapture';
  const transfer = missionPath(m);

  /* ── Leaving Earth ── */
  const engines = departureEngines(rocket);
  const vOut = eclipticToEquatorial(sub(transfer.state.v1, transfer.state.departurePlanetVelocity));
  let burn;
  let engineCount = engines.count;
  for (;;) {
    try {
      burn = flyDepartureBurn({
        initialMass: m.mass.initialMassInLEO,
        isp: m.vehicle.isp,
        thrust: engineCount * engines.thrust,
        vInf: transfer.vInfDeparture,
      });
      break;
    } catch (err) {
      if (!(err instanceof RangeError) || engineCount > 60) throw err;
      engineCount *= 2; // too little thrust for one pass: fly it with more engines
    }
  }
  const pole = [0, 0, 1];
  const nE = planeNormal(vOut, pole, (28.5 * Math.PI) / 180); // Cape Canaveral's latitude
  const vHat = unit(vOut);
  const own = { e1: rotate(vHat, nE, -burn.asymptoteAngle), n: nE };
  /*
   * Ships that leave together start from one orbit, side by side. Each should really light its
   * engines at its own point of the orbit, to end up going the right way, so a shared start is
   * turned into the ship's own path little by little, long after the others are out of sight.
   */
  let shared = null; // {axis, angle} from this ship's own orbit to the shared one
  const swing = (t) => {
    const from = Math.asinh(40 / BEAT);
    const to = Math.asinh((burn.burnTime + 1.5 * HOUR) / BEAT);
    return shared.angle * (1 - smooth((Math.asinh(Math.max(0, t) / BEAT) - from) / (to - from)));
  };
  /** Where a point of the ship's orbit plane is in space, t seconds after ignition. */
  const to3 = (x, y, t = 0) => {
    const e1 = shared ? rotate(own.e1, shared.axis, swing(t)) : own.e1;
    const n = shared ? rotate(own.n, shared.axis, swing(t)) : own.n;
    return add(scale(e1, x), scale(cross(n, e1), y));
  };
  /** Starts from another ship's orbit instead of this one's own. */
  const shareOrbit = (other) => {
    const turn = turnBetween(own, other);
    shared = turn.angle > 1e-6 ? turn : null;
  };
  const rLeo = R_EARTH + LEO_ALTITUDE;
  const omega = Math.sqrt(MU_EARTH / rLeo ** 3);
  const last = burn.samples[burn.samples.length - 1];
  const cut = { r: [last.x, last.y, 0], v: [last.vx, last.vy, 0] };
  /**
   * The ship near Earth, in its own orbit plane: ignition at (400 km orbit, 0),
   * moving towards +y. t is seconds since ignition; before it the ship is parked.
   */
  const planar = (t) => {
    if (t < 0) {
      const a = omega * t;
      const v = omega * rLeo;
      return {
        x: rLeo * Math.cos(a),
        y: rLeo * Math.sin(a),
        vx: -v * Math.sin(a),
        vy: v * Math.cos(a),
        m: m.mass.initialMassInLEO,
        thrust: 0,
      };
    }
    if (t < burn.burnTime) {
      const s = burnAt(burn.samples, t);
      return { ...s, thrust: Math.min(engineCount * engines.thrust, 3 * G0 * s.m) };
    }
    const k = propagateKepler(cut.r, cut.v, t - burn.burnTime, MU_EARTH);
    return { x: k.r[0], y: k.r[1], vx: k.v[0], vy: k.v[1], m: last.m, thrust: 0 };
  };
  const earthState = (t) => {
    const s = planar(t);
    return { r: to3(s.x, s.y, t), v: to3(s.vx, s.vy, t), mass: s.m, thrust: s.thrust };
  };
  /** How far around Earth the ship flies while its engines run, in laps. */
  const burnLaps =
    burn.samples.reduce((sum, q, i, all) => {
      const p = all[Math.max(0, i - 1)];
      return sum + Math.atan2(p.x * q.y - p.y * q.x, p.x * q.x + p.y * q.y);
    }, 0) /
    (2 * Math.PI);
  const pathNearEarth = distanceTable([
    ...burn.samples.map((q) => [q.t, q.x, q.y]),
    ...Array.from({ length: 40 }, (_, i) => {
      const t = burn.burnTime + 3 * HOUR * ((i + 1) / 40) ** 1.6;
      const q = planar(t);
      return [t, q.x, q.y];
    }),
  ]);

  /* ── Reaching Mars ── */
  const vIn = eclipticToEquatorial(sub(transfer.state.v2, transfer.state.arrivalPlanetVelocity));
  const vInf = norm(vIn);
  const rp = R_MARS + (isShip ? 46e3 : MARS_CAPTURE_PERIAPSIS_ALTITUDE);
  const vpHyp = Math.sqrt(vInf * vInf + (2 * MU_MARS) / rp);
  const aEll = (rp + R_MARS + MARS_CAPTURE_APOAPSIS_ALTITUDE) / 2;
  const vpEll = Math.sqrt(MU_MARS * (2 / rp - 1 / aEll));
  const ve = exhaustVelocity(m.vehicle.isp);
  const arrivalMass = m.mass.initialMassInLEO * Math.exp(-m.deltaV.departure / ve);
  const captureThrust = Math.min(engineCount * engines.thrust, 3 * G0 * arrivalMass);
  const captureTime = isShip
    ? 210
    : clamp((arrivalMass * ve * (1 - Math.exp(-(vpHyp - vpEll) / ve))) / captureThrust, 60, 2400);
  // Air brakes hardest in the middle of the pass; an engine a little harder as the tanks empty.
  const lighter = 1 - Math.exp(-(vpHyp - vpEll) / ve);
  const capture = flyCapture({
    vInf,
    periapsis: rp,
    semiMajorAxis: aEll,
    seconds: captureTime,
    aim: !isShip,
    shape: isShip
      ? (x) => 1.5 * (1 - (2 * x - 1) ** 2)
      : (x) => lighter / (1 - x * lighter) / -Math.log(1 - lighter),
  });
  const slowed = capture.samples.at(-1);
  const [speedIn, speedOut] = [capture.samples[0], slowed].map((q) => Math.hypot(q.vx, q.vy));
  /** When it is really closest to Mars: a little after the point it aimed for, because it is braking. */
  const closestAt = (() => {
    const rising = ({ x, y, vx, vy }) => x * vx + y * vy;
    const i = capture.samples.findIndex((q) => rising(q) >= 0);
    if (i < 1) return 0;
    const [a, b] = [capture.samples[i - 1], capture.samples[i]];
    return mix(a.t, b.t, rising(a) / (rising(a) - rising(b)));
  })();
  const eHyp = 1 + (capture.aim * vInf * vInf) / MU_MARS;
  const marsPole = [0.44615, -0.40624, 0.79743];
  const nM = planeNormal(vIn, marsPole, (24 * Math.PI) / 180);
  const pHat = rotate(scale(unit(vIn), -1), nM, Math.acos(-1 / eHyp));
  const qHat = cross(nM, pHat);
  const toMars = (x, y) => add(scale(pHat, x), scale(qHat, y));
  /** The ship near Mars, t seconds from the closest point of the path it comes in on. */
  const marsState = (t) => {
    if (Math.abs(t) <= captureTime / 2) {
      const s = burnAt(capture.samples, t);
      return { r: toMars(s.x, s.y), v: toMars(s.vx, s.vy), load: s.m / G0, active: true };
    }
    const { r, v } =
      t < 0
        ? propagateKepler(
            [capture.aim, 0, 0],
            [0, Math.sqrt(vInf * vInf + (2 * MU_MARS) / capture.aim), 0],
            t,
            MU_MARS,
          )
        : propagateKepler(
            [slowed.x, slowed.y, 0],
            [slowed.vx, slowed.vy, 0],
            t - captureTime / 2,
            MU_MARS,
          );
    return { r: toMars(r[0], r[1]), v: toMars(v[0], v[1]), load: 0, active: false };
  };

  /* ── Landing ── */
  const landing = flyMarsLanding({
    lander: isShip ? 'ship' : 'lander',
    groundElevation: LANDING_SITE.elevation,
  });
  const T = landing.summary.duration;
  // Late afternoon two sols after arrival: long shadows, then sunset.
  const touchdownMs = nextLocalTime(arrMs + 2 * DAY * 1000, LANDING_SITE.lon, 16.55);
  const ignition = landing.events.find((e) => e.id === 'ignition').t;

  /* ── Pacing ── */
  const starts = {};
  let total = 0;
  // The days between the planets go by at one pace for every ship: a faster ship gets there sooner here too.
  const share = Math.max(0.5, Math.min(1, rocket.transit / longest));
  const phases = PHASES.map((p) => {
    const seconds = p.id === 'cruise' ? Math.round(p.seconds * share * 10) / 10 : p.seconds;
    const q = { ...p, seconds, start: total, end: total + seconds };
    starts[p.id] = total;
    total += seconds;
    return q;
  });
  // Slows to almost real time while the engines light, then speeds up again.
  const spread = (t) => Math.asinh(t / BEAT);
  const departCurve = smoothKnots([
    [0, spread(-20 * 60)],
    [IGNITION, 0],
    [CUTOFF, spread(burn.burnTime)],
    [0.77, spread(burn.burnTime + 6 * 60)],
    [1, spread(burn.burnTime + 3 * HOUR)],
  ]);
  const departClock = (u) => BEAT * Math.sinh(departCurve(u));
  const cruiseFrom = burn.burnTime + 3 * HOUR;
  const cruiseTo = (arrMs - depMs) / 1000 - 8 * HOUR - captureTime;
  const arriveClock = (u) =>
    u < 0.6
      ? -8 * HOUR * (1 - u / 0.6) ** 2.7 - captureTime * 0.75 * (1 - u / 0.6)
      : mix(0, captureTime * 0.75, clamp((u - 0.6) / 0.16)) + 7 * 60 * clamp((u - 0.76) / 0.24);
  const landClock = knots([
    [0, 0],
    [0.13, 88],
    [0.5, ignition - 22],
    [0.6, ignition - 2],
    [0.9, T],
    [1, T + 6],
  ]);
  const earthRise = bestViewOfEarth(touchdownMs);
  const show = (earthRise.ms - touchdownMs) / 1000;
  // The dust blows away within a minute. Then time races ahead: nobody opens the door that soon.
  const surfaceClock = knots([
    [0, 6],
    [0.05, 55],
    [0.1, 0.4 * HOUR],
    [0.22, 0.5 * HOUR],
    [0.42, 1.04 * HOUR],
    [0.6, 1.86 * HOUR],
    [0.8, show - 0.35 * HOUR],
    [1, show],
  ]);

  /** Calendar time [ms] at a point `u` of each phase. */
  const calendar = {
    departure: (u) => depMs + departClock(u) * 1000,
    cruise: (u) =>
      depMs +
      1000 *
        mix(
          cruiseFrom,
          cruiseTo,
          u < 0.5 ? 0.5 * (2 * u) ** 1.5 : 1 - 0.5 * Math.max(0, 2 - 2 * u) ** 1.5,
        ),
    arrival: (u) => arrMs + arriveClock(u) * 1000,
    landing: (u) => touchdownMs + (landClock(u) - T) * 1000,
    surface: (u) => touchdownMs + surfaceClock(u) * 1000,
  };

  const phaseAt = (clock) => phases.find((p) => clock < p.end) ?? phases[phases.length - 1];

  /**
   * The replay time that shows a calendar moment. The two days in Mars orbit
   * before the landing are not shown, and neither is anything after the first
   * night: both lead to the start of the landing.
   */
  function clockAt(utc) {
    for (const p of phases) {
      const f = calendar[p.id];
      if (utc > f(1) + 1) continue;
      if (utc <= f(0)) return p.start + (p.start ? 0.01 : 0);
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 44; i++) {
        const mid = (lo + hi) / 2;
        if (f(mid) < utc) lo = mid;
        else hi = mid;
      }
      return Math.min(p.end - 0.001, p.start + hi * p.seconds);
    }
    return starts.landing + 0.01;
  }

  /** Ship's place around the Sun, ecliptic J2000 [m]. */
  const helio = transfer.at;

  const pathToMars = distanceTable(
    Array.from({ length: 161 }, (_, i) => {
      const t = (i / 160) * transfer.timeOfFlight;
      return [t, ...helio(t).r];
    }),
  );

  /**
   * What this ship is doing at a calendar moment, whatever the replay shows.
   * Used to put all ships into one picture and to compare them.
   * @param {number} utc [ms]
   * @param {'earth'|'sun'} [seenFrom] What speeds are measured against while both make sense.
   * @returns {{stage: 'parked'|'burning'|'coasting'|'arriving'|'orbit'|'landing'|'landed', t:number,
   *   speed:number|null, flown:number, share:number, marsDistance:number}}
   *   t: seconds since ignition. speed [m/s]. flown: metres since leaving. share: part of the way done, 0–1.
   */
  function where(utc, seenFrom = 'sun') {
    const t = (utc - depMs) / 1000;
    const left = (arrMs - utc) / 1000;
    if (utc >= touchdownMs || left <= captureTime / 2)
      return {
        stage: utc >= touchdownMs ? 'landed' : utc >= touchdownMs - T * 1000 ? 'landing' : 'orbit',
        t,
        speed: null,
        flown: transfer.pathLength,
        share: 1,
        marsDistance: 0,
      };
    const stage =
      t < 0
        ? 'parked'
        : t < burn.burnTime
          ? 'burning'
          : left < 8 * HOUR + captureTime
            ? 'arriving'
            : 'coasting';
    const h = helio(t);
    const marsDistance = norm(sub(planetVectors('mars', utc).r, h.r));
    if (seenFrom === 'earth') {
      const s = planar(t);
      const flown = pathNearEarth(t);
      return {
        stage,
        t,
        speed: Math.hypot(s.vx, s.vy),
        flown,
        share: flown / transfer.pathLength,
        marsDistance,
      };
    }
    const share = pathToMars(t) / transfer.pathLength;
    return { stage, t, speed: norm(h.v), flown: pathToMars(t), share, marsDistance };
  }

  /**
   * Everything about one moment.
   * @param {number} clock Replay time [s], 0 to `total`.
   */
  function at(clock) {
    const c = clamp(clock, 0, total);
    const phase = phaseAt(c);
    const u = clamp((c - phase.start) / phase.seconds);
    const base = { clock: c, phase: phase.id, u, label: phase.label };
    if (phase.id === 'departure') {
      const t = (calendar.departure(u) - depMs) / 1000;
      const s = earthState(t);
      const r = norm(s.r);
      const spent = t <= 0 ? 0 : ve * Math.log(m.mass.initialMassInLEO / s.mass);
      return {
        ...base,
        about: 'earth',
        met: t,
        utc: depMs + t * 1000,
        position: s.r,
        velocity: s.v,
        burning: t > 0 && t < burn.burnTime,
        altitude: r - R_EARTH,
        speed: norm(s.v),
        load: s.thrust / s.mass / G0,
        deltaV: spent,
        burnLeft: Math.max(0, burn.burnTime - Math.max(0, t)),
        propellant: Math.max(0, m.mass.propellant - (m.mass.initialMassInLEO - s.mass)),
      };
    }
    if (phase.id === 'cruise') {
      const utc = calendar.cruise(u);
      const t = (utc - depMs) / 1000;
      const h = helio(t);
      const dE = norm(sub(planetVectors('earth', utc).r, h.r));
      const dM = norm(sub(planetVectors('mars', utc).r, h.r));
      const day = t / DAY;
      return {
        ...base,
        about: 'sun',
        met: t,
        utc,
        position: eclipticToEquatorial(h.r),
        velocity: eclipticToEquatorial(h.v),
        ecliptic: h.r,
        day,
        days: transfer.timeOfFlight / DAY,
        earthDistance: dE,
        marsDistance: dM,
        sunDistance: norm(h.r) / AU,
        speed: norm(h.v),
        signalDelay: dE / LIGHT_SPEED,
        dose: doseSoFar(rocket, day),
        sunlight: (AU / norm(h.r)) ** 2,
        events: outboundEventsUntil(rocket, day),
        propellant: propellantRemaining(rocket, day),
      };
    }
    if (phase.id === 'arrival') {
      const utc = calendar.arrival(u);
      const t = (utc - arrMs) / 1000;
      const s = marsState(t);
      const dE = norm(sub(planetVectors('earth', utc).r, planetVectors('mars', utc).r));
      return {
        ...base,
        about: 'mars',
        met: (arrMs - depMs) / 1000 + t,
        /** Seconds from the middle of the braking, and from the lowest point. */
        toBraking: t,
        toPeriapsis: t - closestAt,
        utc,
        position: s.r,
        velocity: s.v,
        burning: s.active && !isShip,
        aerobraking: s.active && isShip,
        altitude: norm(s.r) - R_MARS,
        speed: norm(s.v),
        load: s.load,
        signalDelay: dE / LIGHT_SPEED,
        propellant: propellantRemaining(rocket, m.transitTime / DAY, {
          arrived: t > captureTime / 2,
        }),
      };
    }
    if (phase.id === 'landing') {
      const t = landClock(u);
      const s = landingStateAt(landing.samples, t);
      const event = [...landing.events].reverse().find((e) => e.t <= t);
      return {
        ...base,
        about: 'mars',
        met: (touchdownMs - depMs) / 1000 + t - T,
        sinceEntry: Math.min(t, T),
        utc: touchdownMs + (t - T) * 1000,
        ...s,
        burning: s.thrust > 0,
        landed: t >= T,
        event: event?.id,
        toGo: landing.summary.range - s.range,
      };
    }
    const t = surfaceClock(u);
    const utc = touchdownMs + t * 1000;
    const clockMars = marsClock(utc, LANDING_SITE.lon);
    const sun = sunAt(utc, LANDING_SITE.lat, LANDING_SITE.lon);
    const dE = norm(sub(planetVectors('earth', utc).r, planetVectors('mars', utc).r));
    return {
      ...base,
      about: 'mars',
      met: (utc - depMs) / 1000,
      sinceLanding: t,
      utc,
      landed: true,
      localTime: clockMars.localTrueTime,
      ls: clockMars.ls,
      season: marsSeason(clockMars.ls),
      sunAltitude: sun.altitude,
      sunAzimuth: sun.azimuth,
      signalDelay: dE / LIGHT_SPEED,
      earthDistance: dE,
    };
  }

  return {
    rocket,
    mission: m,
    transfer,
    burn,
    burnLaps,
    engines: { ...engines, count: engineCount },
    landing,
    isShip,
    departureMs: depMs,
    arrivalMs: arrMs,
    touchdownMs,
    captureTime,
    /** Speed when the braking starts and when it ends. */
    captureSpeed: speedIn,
    orbitSpeed: speedOut,
    phases,
    starts,
    total,
    at,
    clockAt,
    where,
    helio,
    planar,
    place: to3,
    orbit: own,
    shareOrbit,
    earthState,
    marsState,
    marsLap: 2 * Math.PI * Math.sqrt(aEll ** 3 / MU_MARS),
    earthRise,
    captions: buildCaptions({
      rocket,
      m,
      earthRise,
      burnFromNight: dot(to3(rLeo, 0), eclipticToEquatorial(planetVectors('earth', depMs).r)) > 0,
      burn,
      burnLaps,
      transfer,
      landing,
      isShip,
      touchdownMs,
      captureTime,
      speedIn,
      speedOut,
      engineCount,
    }),
  };
}

/** Index of the sample at or before t. */
function before(samples, t, time = (q) => q.t) {
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (time(samples[mid]) <= t) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * The burn between two samples: a cubic through both positions and speeds, good
 * to a few centimetres, so two ships side by side do not jitter.
 */
function burnAt(samples, t) {
  const i = before(samples, t);
  const a = samples[i];
  const b = samples[i + 1];
  const h = b.t - a.t;
  if (!(h > 0)) return { ...b };
  const u = clamp((t - a.t) / h);
  const w = 1 - u;
  const pos = (p, v) =>
    a[p] * (1 + 2 * u) * w * w +
    b[p] * u * u * (3 - 2 * u) +
    h * (a[v] * u * w * w - b[v] * u * u * w);
  const vel = (p, v) =>
    (6 * u * w * (b[p] - a[p])) / h + a[v] * w * (1 - 3 * u) + b[v] * u * (3 * u - 2);
  return {
    t,
    x: pos('x', 'vx'),
    y: pos('y', 'vy'),
    vx: vel('x', 'vx'),
    vy: vel('y', 'vy'),
    m: mix(a.m, b.m, u),
  };
}

/** Distance flown along points [t, x, y(, z)], as a function of t. */
function distanceTable(points) {
  let sum = 0;
  const rows = points.map((p, i) => {
    if (i) sum += Math.hypot(...p.slice(1).map((q, k) => q - points[i - 1][k + 1]));
    return [p[0], sum];
  });
  return (t) => {
    if (t <= rows[0][0]) return 0;
    const i = before(rows, t, (q) => q[0]);
    const [t0, s0] = rows[i];
    const [t1, s1] = rows[i + 1];
    return s0 + ((s1 - s0) * (t - t0)) / Math.max(1e-9, t1 - t0); // carries on at the last speed
  };
}

const f1 = (x) => x.toFixed(1);
const f2 = (x) => x.toFixed(2);
export const minutes = (s) =>
  s < 90 ? `${Math.round(s)} seconds` : `${Math.round(s / 60)} minutes`;

/** "62% of a lap", "1.4 laps" */
export const laps = (n) =>
  n < 0.995 ? `${Math.round(n * 100)}% of a lap` : `${n.toFixed(1)} laps`;
/** Time between the dots on the paths of the two maps in the film. */
export const DOTS = Object.freeze({ nearEarth: 10 * 60, toMars: 5 * DAY });

/** How the ship got into Earth orbit. */
export function origin(m, isShip, who) {
  const launcher = m.launchVehicle.name.replace(/ \(.*/, '');
  return isShip
    ? `${who} was filled up here by ${m.launches - 1} tanker flights.`
    : `${who} was put together here from ${m.launches} ${launcher} launch${m.launches === 1 ? '' : 'es'}.`;
}

/** Short, checkable explanations, each shown from a point `u` in its phase. */
function buildCaptions({
  rocket,
  m,
  earthRise,
  burnFromNight,
  burn,
  burnLaps,
  transfer,
  landing,
  isShip,
  captureTime,
  speedIn,
  speedOut,
  engineCount,
}) {
  const S = landing.summary;
  const reserve = m.deltaV.planned - m.deltaV.total;
  const lossNote =
    burn.gravityLoss > reserve
      ? `Flown in one go, gravity wastes ${f2(burn.gravityLoss / 1000)} km/s, more than the ${f2(reserve / 1000)} km/s reserve. A real mission would split this into several shorter burns.`
      : `Gravity wastes ${f2(burn.gravityLoss / 1000)} km/s while it runs, which the ${f2(reserve / 1000)} km/s reserve covers.`;
  return {
    departure: [
      {
        u: 0,
        title: 'Parked 400 km above Earth',
        text: `${origin(m, isShip, 'The ship')} It circles Earth every 92 minutes, waiting for the right spot to leave from.`,
      },
      {
        u: IGNITION,
        title: burnFromNight
          ? 'The burn starts over the night side'
          : 'The burn runs from day into night',
        text: `To leave in the direction the trip needs, the engines have to fire at exactly this point of the orbit. ${burnFromNight ? 'The lights below are' : 'Once it is dark below, the lights you see are'} real cities.`,
      },
      {
        u: 0.43,
        title: `${minutes(burn.burnTime)} of thrust`,
        text: `${engineCount} engine${engineCount > 1 ? 's' : ''} add ${f2(burn.idealDeltaV / 1000)} km/s. ${lossNote}`,
      },
      {
        u: CUTOFF + 0.01,
        title: 'Escape',
        text: `Engines off at ${f1(burn.cutoffSpeed / 1000)} km/s. Earth can no longer pull the ship back, and it coasts from here.`,
      },
      {
        u: LEAVE_SHOT.from,
        title: 'The way out, from above',
        text: `The engines pushed for ${minutes(burn.burnTime)}, ${laps(burnLaps)} around Earth. The dots are 10 minutes apart. They get closer together because Earth keeps pulling on the ship.`,
      },
    ],
    cruise: [
      {
        u: 0,
        title: `${Math.round(transfer.timeOfFlight / DAY)} days of coasting`,
        text: `No engines, just gravity. The ship follows one long arc of ${Math.round(transfer.pathLength / 1e9)} million km around the Sun to where Mars will be.`,
      },
      {
        u: MAP_SHOT.from,
        title: 'Uphill, away from the Sun',
        text: `The ship slows down the whole way, from ${f1(norm(transfer.state.v1) / 1000)} to ${f1(norm(transfer.state.v2) / 1000)} km/s, because it climbs away from the Sun like a ball thrown upwards.`,
      },
      {
        u: MAP_SHOT.to,
        title: 'Radiation builds up every day',
        text: `Outside Earth's magnetic field the crew takes about ${f1(1.84 * m.vehicle.gcrShieldingFactor)} mSv a day${m.vehicle.gcrShieldingFactor < 1 ? ': the rate Curiosity measured on its trip, less what the shielding stops' : ', the rate Curiosity measured on its own trip'}. NASA's career limit is 600 mSv.`,
      },
      {
        u: 0.86,
        title: 'Talking to home gets slower',
        text: 'Radio travels at the speed of light, and it is still minutes each way. The crew has to handle emergencies alone.',
      },
    ],
    arrival: [
      norm(transfer.state.arrivalPlanetVelocity) > norm(transfer.state.v2)
        ? {
            u: 0,
            title: 'Mars catches the ship',
            text: `Mars is moving faster around the Sun than the ship is, so it sweeps up from behind. Its gravity pulls the ship in to ${f1(speedIn / 1000)} km/s.`,
          }
        : {
            u: 0,
            title: 'The ship catches Mars',
            text: `On a trip this fast the ship is still moving faster around the Sun than Mars is. Mars’ gravity pulls it in to ${f1(speedIn / 1000)} km/s.`,
          },
      isShip
        ? {
            u: 0.42,
            title: 'Braking with air',
            text: `The ship dips to 46 km and lets the thin air slow it from ${f1(speedIn / 1000)} to ${f1(speedOut / 1000)} km/s. No fuel used, but too high and it flies past Mars; too low and it burns up. Never yet tried with a crew.`,
          }
        : {
            u: 0.42,
            title: 'One burn to stay',
            text: `The engines fire backwards for ${minutes(captureTime)}, slowing the ship from ${f1(speedIn / 1000)} to ${f1(speedOut / 1000)} km/s. If they fail, the ship flies past Mars and cannot come back.`,
          },
      {
        u: 0.8,
        title: 'In orbit around Mars',
        text: 'A long, stretched orbit that takes one Martian day. Stopping here is far cheaper than circling low.',
      },
    ],
    landing: [
      {
        u: 0,
        title: 'Top of the atmosphere, 125 km',
        text: `${isShip ? 'The ship' : 'The crew lander'} comes in at ${f1(S.entrySpeed / 1000)} km/s. Mars has just enough air to burn a ship and not enough to stop one.`,
      },
      {
        u: 0.16,
        title: 'Peak heating',
        text: `The heat shield takes ${Math.round(S.peakHeating / 1e4)} watts on every square centimetre, and the crew feels up to ${f1(S.peakLoad)} g after months of weightlessness.`,
      },
      {
        u: 0.5,
        title: 'Air has done all it can',
        text: `Drag took off ${Math.round(S.speedLostToAir * 100)}% of the speed. The engines light at ${Math.round(S.speedAtIgnition)} m/s, still ${f1(S.machAtIgnition)} times the speed of sound, ${f1(S.altitudeAtIgnition / 1000)} km up.`,
      },
      {
        u: 0.74,
        title: 'Jezero Crater',
        text: 'This is the real ground: NASA survey data at 1 metre per pixel. The cliffs to the west are an ancient river delta.',
      },
      {
        u: 0.905,
        title: 'Touchdown',
        text: `${minutes(S.duration)} from the top of the air to the ground.`,
      },
    ],
    surface: [
      {
        u: 0,
        title: 'Jezero Crater, Mars',
        text: `Perseverance landed 1.5 km south-east of here in 2021. Around 3.5 billion years ago this was a lake.`,
      },
      {
        u: 0.24,
        title: 'A home made of ice',
        text: 'The dome is a concept studied by NASA: a shell of water ice stops radiation better than metal of the same mass, and still lets daylight in.',
      },
      {
        u: 0.42,
        title: 'Sunsets here are blue',
        text: 'Fine dust scatters blue light forward, so the sky glows blue around the Sun and butterscotch everywhere else. The opposite of Earth.',
      },
      earthRise.altitude > 0.06
        ? {
            u: 0.66,
            title: 'That bright dot is Earth',
            text: `Home, ${Math.round(norm(vectorBetween('mars', 'earth', earthRise.ms)) / 1e9)} million km away. It shows up here as ${marsClock(earthRise.ms, LANDING_SITE.lon).localTrueTime > 12 ? 'an evening' : 'a morning'} star.`,
          }
        : {
            u: 0.66,
            title: 'The same stars as home',
            text: 'The constellations look exactly as they do from Earth. The stars are that far away.',
          },
      {
        u: 0.86,
        title: 'Waiting for the way home',
        text: `The planets line up again in ${Math.round(m.duration.surfaceStay / DAY)} days. ${rocket.label} brings the crew home ${Math.round(m.duration.total / DAY)} days after leaving, with about ${Math.round(toMilliSieverts(m.dose.total)).toLocaleString('en-US')} mSv of radiation.`,
      },
    ],
  };
}

/** The caption that applies at a moment. */
export function captionAt(plan, state) {
  return (
    [...plan.captions[state.phase]].reverse().find((c) => state.u >= c.u) ??
    plan.captions[state.phase][0]
  );
}

export { JEZERO_ELEVATION, LANDERS };
