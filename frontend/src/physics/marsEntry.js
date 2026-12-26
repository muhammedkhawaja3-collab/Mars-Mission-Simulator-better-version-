/**
 * Entry, descent and landing on Mars, flown step by step.
 *
 * Mars has just enough air to melt a spacecraft and not enough to stop one.
 * A crewed lander hits the top of the atmosphere at ≈ 4.7 km/s, loses about
 * 90 % of that speed to drag, and still has to finish the job on rockets.
 *
 * Model: planar point-mass flight over a round, non-rotating Mars with drag,
 * lift (banked up or down to hold a shallow path), gravity and thrust. SI units.
 *
 * Sources
 *   Atmosphere  COSPAR northern-hemisphere mean reference atmosphere, after
 *               A. Seiff, Adv. Space Res. 2 (1982) 3–17 (built from the Viking
 *               entries). Density at a given place and season varies by ± 20 % or more.
 *   Heating     Sutton–Graves stagnation-point law, k = 1.9027 × 10⁻⁴ kg^½/m for Mars.
 *   Lander      ASSUMPTIONS sized after NASA's 20 t-payload human lander studies
 *               (≈ 49 t at entry, 16.4 m inflatable heat shield, eight 100 kN
 *               methane engines at 360 s). Real designs are still being traded.
 *   Ship        ASSUMPTIONS for a 9 m × 50 m steel ship entering belly-first.
 */
import { MU_MARS, R_MARS, G0, MARS_ENTRY_INTERFACE_ALTITUDE, MARS_CAPTURE_APOAPSIS_ALTITUDE } from './constants.js';

/** [altitude km, density kg/m³, temperature K] */
const ATMOSPHERE = [
  [-4, 2.23e-2, 219], [0, 1.55e-2, 214], [4, 1.08e-2, 213.4], [8, 7.63e-3, 209.2], [12, 5.43e-3, 201.4],
  [16, 3.82e-3, 194.6], [20, 2.63e-3, 188.2], [24, 1.8e-3, 182.5], [28, 1.21e-3, 177.5], [30, 9.8e-4, 175],
  [40, 3.4e-4, 162.4], [50, 1.06e-4, 152.2], [60, 2.93e-5, 144.2], [70, 7.6e-6, 140], [80, 1.95e-6, 139],
  [90, 4.9e-7, 139], [100, 1.3e-7, 139], [125, 5e-9, 139],
];

/** Density [kg/m³] and temperature [K] of the reference atmosphere at an altitude above the datum [m]. */
export function marsAtmosphere(altitude) {
  const z = altitude / 1000;
  const T = ATMOSPHERE;
  if (z >= T[T.length - 1][0]) return { density: T[T.length - 1][1] * Math.exp(-(z - 125) / 8), temperature: 139 };
  let i = 0;
  while (i < T.length - 2 && z > T[i + 1][0]) i++;
  const [z0, d0, t0] = T[i];
  const [z1, d1, t1] = T[i + 1];
  const u = (z - z0) / (z1 - z0);
  return { density: Math.exp(Math.log(d0) + (Math.log(d1) - Math.log(d0)) * u), temperature: t0 + (t1 - t0) * u };
}

/** Speed of sound in CO₂ at a temperature [m/s] (γ = 1.3, R = 188.9 J/kg·K). */
export const marsSoundSpeed = (temperature) => Math.sqrt(1.3 * 188.9 * temperature);

/** Vehicles that land the crew. See the header for sources; all figures are assumptions. */
export const LANDERS = Object.freeze({
  lander: Object.freeze({
    id: 'lander', name: 'Crew lander with inflatable heat shield', entryMass: 49_000, area: Math.PI * 8.2 * 8.2,
    dragCoefficient: 1.55, liftToDrag: 0.2, noseRadius: 4.5, thrust: 8 * 100e3, isp: 360, throttle: 0.8, poweredDrag: 0.1,
  }),
  ship: Object.freeze({
    id: 'ship', name: 'Steel ship, belly-first', entryMass: 200_000, area: 9 * 50,
    dragCoefficient: 1.4, liftToDrag: 0.35, noseRadius: 4.5, thrust: 3 * 2300e3, isp: 350, throttle: 0.5, poweredDrag: 0.08,
  }),
});

/** Elevation of Jezero's floor at the Perseverance landing site [m] (HiRISE/MOLA, −2,570 m). */
export const JEZERO_ELEVATION = -2570;

/** Entry speed from the 1-sol capture orbit at the 125 km entry interface [m/s]. */
export function orbitalEntrySpeed(periapsisAltitude = 60e3) {
  const r = R_MARS + MARS_ENTRY_INTERFACE_ALTITUDE;
  const a = (2 * R_MARS + periapsisAltitude + MARS_CAPTURE_APOAPSIS_ALTITUDE) / 2;
  return Math.sqrt(MU_MARS * (2 / r - 1 / a));
}

/**
 * Flies one landing.
 * @param {object} p
 * @param {keyof typeof LANDERS} [p.lander='lander']
 * @param {number} [p.entrySpeed]       [m/s], default from the 1-sol orbit.
 * @param {number} [p.entryAngle=-0.2]  Flight-path angle at 125 km [rad].
 * @param {number} [p.groundElevation]  Landing-site elevation above the datum [m].
 * @returns {{samples: Array<object>, events: Array<{id:string,label:string,t:number}>, summary: object}}
 */
export function flyMarsLanding({
  lander = 'lander', entrySpeed = orbitalEntrySpeed(), entryAngle = -0.2, groundElevation = JEZERO_ELEVATION,
} = {}) {
  const L = LANDERS[lander];
  if (!L) throw new TypeError(`Unknown lander: ${String(lander)}`);

  // Unpowered part: fly on drag and lift until the engines must start.
  const dt = 0.1;
  const track = [];
  let s = { t: 0, h: MARS_ENTRY_INTERFACE_ALTITUDE, v: entrySpeed, g: entryAngle, x: 0, m: L.entryMass };
  const flight = (q, thrust) => {
    const r = R_MARS + q.h;
    const { density, temperature } = marsAtmosphere(q.h);
    const qbar = 0.5 * density * q.v * q.v;
    const dragScale = thrust > 0 ? L.poweredDrag : 1; // the jets push the airflow aside
    const drag = qbar * L.dragCoefficient * L.area * dragScale;
    // Hold a shallow path: lift up while descending steeply, roll it over if climbing.
    const want = thrust > 0 ? 0 : Math.max(-1, Math.min(1, (-0.055 - q.g) * 18));
    const lift = drag * L.liftToDrag * want;
    const grav = MU_MARS / (r * r);
    return {
      density, temperature, qbar, drag, grav,
      dv: -drag / q.m - thrust / q.m - grav * Math.sin(q.g),
      dg: lift / (q.m * q.v) - (grav / q.v - q.v / r) * Math.cos(q.g),
      dh: q.v * Math.sin(q.g),
      dx: (q.v * Math.cos(q.g) * R_MARS) / r,
      load: Math.hypot(drag + thrust, lift) / q.m / G0,
    };
  };
  const advance = (q, thrust, h = dt) => {
    const a = flight(q, thrust);
    const mid = { ...q, h: q.h + (a.dh * h) / 2, v: Math.max(0.05, q.v + (a.dv * h) / 2), g: Math.max(-Math.PI / 2, q.g + (a.dg * h) / 2) };
    const b = flight(mid, thrust);
    return {
      t: q.t + h, h: q.h + b.dh * h, v: Math.max(0.05, q.v + b.dv * h), g: Math.max(-Math.PI / 2, q.g + b.dg * h), x: q.x + b.dx * h,
      m: q.m - (thrust / (L.isp * G0)) * h,
    };
  };
  while (s.h > groundElevation && s.t < 1500) {
    track.push(s);
    s = advance(s, 0);
  }

  // Powered descent: find the ignition point that ends at walking pace just above the ground.
  const thrust = L.thrust * L.throttle;
  const hover = groundElevation + 12;
  const burnFrom = (i) => {
    let q = track[i];
    const path = [];
    while (q.v > 2.5 && q.h > hover - 400 && q.t < track[i].t + 400) {
      path.push(q);
      q = advance(q, thrust, 0.05);
    }
    return { path, end: q };
  };
  let lo = 0; // early ignition stops too high
  let hi = track.length - 1; // late ignition stops below the ground
  for (let k = 0; k < 40 && hi - lo > 1; k++) {
    const mid = (lo + hi) >> 1;
    if (burnFrom(mid).end.h > hover) lo = mid; else hi = mid;
  }
  const burn = burnFrom(lo);
  const full = track.slice(0, lo).map((q) => ({ ...q, thrust: 0 }));
  for (const q of burn.path) full.push({ ...q, thrust });
  // Final settle: straight down at 1.5 m/s.
  let q = { ...burn.end, g: -Math.PI / 2 };
  const settle = 1.5;
  while (q.h > groundElevation) {
    const hold = q.m * (MU_MARS / (R_MARS + q.h) ** 2);
    full.push({ ...q, v: settle, thrust: hold });
    q = { ...q, t: q.t + 0.1, h: Math.max(groundElevation, q.h - settle * 0.1 - Math.max(0, (q.h - hover) * 0.02)), m: q.m - (hold / (L.isp * G0)) * 0.1 };
  }
  full.push({ ...q, v: 0, thrust: 0 });

  // Telemetry at 0.5 s (0.1 s would be 6,000 points).
  const samples = [];
  let last = -1;
  const summary = { peakLoad: 0, peakHeating: 0, peakPressure: 0, speedAtIgnition: 0, altitudeAtIgnition: 0 };
  const events = [{ id: 'entry', label: 'Entry interface, 125 km', t: 0 }];
  let tHeat = 0;
  let tLoad = 0;
  let ignited = false;
  let subsonic = false;
  for (const p of full) {
    const f = flight(p, p.thrust);
    const heating = 1.9027e-4 * Math.sqrt(f.density / L.noseRadius) * p.v ** 3; // W/m²
    const load = p.v === 0 ? f.grav / G0 : f.load;
    const mach = p.v / marsSoundSpeed(f.temperature);
    if (!p.thrust && heating > summary.peakHeating) { summary.peakHeating = heating; tHeat = p.t; }
    if (!p.thrust && load > summary.peakLoad) { summary.peakLoad = load; tLoad = p.t; }
    summary.peakPressure = Math.max(summary.peakPressure, f.qbar);
    if (p.thrust && !ignited) {
      ignited = true;
      summary.speedAtIgnition = p.v;
      summary.altitudeAtIgnition = p.h - groundElevation;
      summary.machAtIgnition = mach;
      events.push({ id: 'ignition', label: 'Landing engines start', t: p.t });
    }
    if (!subsonic && mach < 1 && p.t > 60) { subsonic = true; events.push({ id: 'subsonic', label: 'Slower than sound', t: p.t }); }
    if (p.t - last >= 0.499 || p === full[full.length - 1]) {
      last = p.t;
      samples.push({
        t: p.t, altitude: p.h - groundElevation, datumAltitude: p.h, speed: p.v, angle: p.g, range: p.x, mass: p.m,
        thrust: p.thrust, load, mach, heating, pressure: f.qbar, density: f.density,
      });
    }
  }
  events.push({ id: 'heating', label: 'Peak heating', t: tHeat }, { id: 'load', label: 'Peak deceleration', t: tLoad });
  const end = full[full.length - 1];
  events.push({ id: 'touchdown', label: 'Touchdown', t: end.t });
  events.sort((a, b) => a.t - b.t);
  Object.assign(summary, {
    entrySpeed, duration: end.t, range: end.x, propellant: L.entryMass - end.m, landedMass: end.m,
    ballisticCoefficient: L.entryMass / (L.dragCoefficient * L.area),
    speedLostToAir: 1 - summary.speedAtIgnition / entrySpeed,
  });
  return { lander: L, samples, events, summary };
}

/** Linear interpolation of telemetry at time t. */
export function landingStateAt(samples, t) {
  if (t <= samples[0].t) return samples[0];
  const n = samples.length - 1;
  if (t >= samples[n].t) return samples[n];
  let lo = 0;
  let hi = n;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const u = (t - a.t) / (b.t - a.t);
  const out = {};
  for (const k of Object.keys(a)) out[k] = a[k] + (b[k] - a[k]) * u;
  return out;
}
