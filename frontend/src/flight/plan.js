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
  MU_SUN,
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
  transferBetween,
  vectorBetween,
} from '../physics/index.js';
import { cross, dot, norm, sub } from '../physics/ephemeris3d.js';
import { doseSoFar, outboundEventsUntil, propellantRemaining } from '../model/flight.js';

/** Where the crew lands: flat ground 400 m from the front of Jezero's river delta. */
export const LANDING_SITE = Object.freeze({
  lat: 18.45565,
  lon: 77.42597,
  elevation: -2552.6,
  name: 'Jezero Crater',
});
/** Perseverance's landing site (Octavia E. Butler Landing). */
export const PERSEVERANCE_SITE = Object.freeze({ lat: 18.4447, lon: 77.4508 });

/** Replay length of each phase [s] at 1×. */
export const PHASES = Object.freeze([
  { id: 'departure', label: 'Leave Earth', short: 'Leave', seconds: 30 },
  { id: 'cruise', label: 'Cruise', short: 'Cruise', seconds: 28 },
  { id: 'arrival', label: 'Reach Mars', short: 'Arrive', seconds: 20 },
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

/** Engine cluster this ship leaves Earth with. */
export function departureEngines(rocket) {
  const m = rocket.mission;
  if (DEPARTURE_ENGINES[rocket.key]) return DEPARTURE_ENGINES[rocket.key];
  return enginesForStage(m.mass.initialMassInLEO, (rocket.thrustKN ?? 110) * 1000);
}

/**
 * @param {import('../model/fleet.js').DisplayRocket} rocket A flyable rocket with a mission result.
 * @returns {object} The plan; see `at()` for the interesting part.
 */
export function buildFlightPlan(rocket) {
  const m = rocket.mission;
  if (!m?.feasible) throw new TypeError('Only a feasible mission can be flown');
  const depMs = Date.parse(m.departureDate);
  const arrMs = Date.parse(m.arrivalDate);
  const isShip = m.vehicle.marsCapture === 'aerocapture';
  // The replay always uses the real 3D orbits between the mission's own dates.
  const transfer = transferBetween(depMs, arrMs);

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
  const e1 = rotate(vHat, nE, -burn.asymptoteAngle);
  const e2 = cross(nE, e1);
  const to3 = (x, y) => add(scale(e1, x), scale(e2, y));
  const rLeo = R_EARTH + LEO_ALTITUDE;
  const omega = Math.sqrt(MU_EARTH / rLeo ** 3);
  const last = burn.samples[burn.samples.length - 1];
  const cut = { r: [last.x, last.y, 0], v: [last.vx, last.vy, 0] };
  const earthState = (t) => {
    if (t < 0) {
      const a = omega * t;
      const v = omega * rLeo;
      return {
        r: to3(rLeo * Math.cos(a), rLeo * Math.sin(a)),
        v: to3(-v * Math.sin(a), v * Math.cos(a)),
        mass: m.mass.initialMassInLEO,
        thrust: 0,
      };
    }
    if (t < burn.burnTime) {
      const s = sampleAt(burn.samples, t);
      return {
        r: to3(s.x, s.y),
        v: to3(s.vx, s.vy),
        mass: s.m,
        thrust: Math.min(engineCount * engines.thrust, 3 * G0 * s.m),
      };
    }
    const k = propagateKepler(cut.r, cut.v, t - burn.burnTime, MU_EARTH);
    return { r: to3(k.r[0], k.r[1]), v: to3(k.v[0], k.v[1]), mass: last.m, thrust: 0 };
  };

  /* ── Reaching Mars ── */
  const vIn = eclipticToEquatorial(sub(transfer.state.v2, transfer.state.arrivalPlanetVelocity));
  const vInf = norm(vIn);
  const rp = R_MARS + (isShip ? 46e3 : MARS_CAPTURE_PERIAPSIS_ALTITUDE);
  const eHyp = 1 + (rp * vInf * vInf) / MU_MARS;
  const marsPole = [0.44615, -0.40624, 0.79743];
  const nM = planeNormal(vIn, marsPole, (24 * Math.PI) / 180);
  const pHat = rotate(scale(unit(vIn), -1), nM, Math.acos(-1 / eHyp));
  const qHat = cross(nM, pHat);
  const vpHyp = Math.sqrt(vInf * vInf + (2 * MU_MARS) / rp);
  const aEll = (rp + R_MARS + MARS_CAPTURE_APOAPSIS_ALTITUDE) / 2;
  const vpEll = Math.sqrt(MU_MARS * (2 / rp - 1 / aEll));
  const ve = exhaustVelocity(m.vehicle.isp);
  const arrivalMass = m.mass.initialMassInLEO * Math.exp(-m.deltaV.departure / ve);
  const captureThrust = Math.min(engineCount * engines.thrust, 3 * G0 * arrivalMass);
  const captureTime = isShip
    ? 210
    : clamp((arrivalMass * ve * (1 - Math.exp(-(vpHyp - vpEll) / ve))) / captureThrust, 60, 2400);
  const toMars = (r) => add(scale(pHat, r[0]), scale(qHat, r[1]));
  const marsState = (t) => {
    const h = propagateKepler([rp, 0, 0], [0, vpHyp, 0], t, MU_MARS);
    const e = propagateKepler([rp, 0, 0], [0, vpEll, 0], t, MU_MARS);
    const w = smooth((t + captureTime / 2) / captureTime);
    const r = add(scale(h.r, 1 - w), scale(e.r, w));
    const v = add(scale(h.v, 1 - w), scale(e.v, w));
    const active = Math.abs(t) < captureTime / 2;
    // Deceleration from the change of speed across the pass.
    const load = active
      ? ((vpHyp - vpEll) / captureTime) * 1.5 * (1 - ((2 * t) / captureTime) ** 2)
      : 0;
    return { r: toMars(r), v: toMars(v), load: load / G0, active };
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
  const phases = PHASES.map((p) => {
    const q = { ...p, start: total, end: total + p.seconds };
    starts[p.id] = total;
    total += p.seconds;
    return q;
  });
  const departClock = knots([
    [0, -26 * 60],
    [0.2, -3 * 60],
    [0.27, 0],
    [0.7, burn.burnTime],
    [0.78, burn.burnTime + 6 * 60],
    [1, burn.burnTime + 3 * HOUR],
  ]);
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
  const surfaceClock = knots([
    [0, 6],
    [0.2, 120],
    [0.6, 1.86 * HOUR],
    [0.8, show - 0.35 * HOUR],
    [1, show],
  ]);

  const phaseAt = (clock) => phases.find((p) => clock < p.end) ?? phases[phases.length - 1];

  /** Ship's place around the Sun, ecliptic J2000 [m]. */
  const helio = (sec) =>
    propagateKepler(
      transfer.state.r1,
      transfer.state.v1,
      clamp(sec, 0, transfer.timeOfFlight),
      MU_SUN,
    );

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
      const t = departClock(u);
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
      const e = u < 0.5 ? 0.5 * (2 * u) ** 1.5 : 1 - 0.5 * (2 - 2 * u) ** 1.5;
      const t = mix(cruiseFrom, cruiseTo, e);
      const h = helio(t);
      const utc = depMs + t * 1000;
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
      const t = arriveClock(u);
      const s = marsState(t);
      const utc = arrMs + t * 1000;
      const dE = norm(sub(planetVectors('earth', utc).r, planetVectors('mars', utc).r));
      return {
        ...base,
        about: 'mars',
        met: (arrMs - depMs) / 1000 + t,
        toPeriapsis: t,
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
    engines: { ...engines, count: engineCount },
    landing,
    isShip,
    departureMs: depMs,
    arrivalMs: arrMs,
    touchdownMs,
    captureTime,
    captureSpeed: vpHyp,
    orbitSpeed: vpEll,
    phases,
    starts,
    total,
    at,
    helio,
    earthState,
    marsState,
    earthRise,
    frames: { earthNormal: nE, marsNormal: nM },
    captions: buildCaptions({
      rocket,
      m,
      earthRise,
      burnFromNight: dot(to3(rLeo, 0), eclipticToEquatorial(planetVectors('earth', depMs).r)) > 0,
      burn,
      transfer,
      landing,
      isShip,
      touchdownMs,
      captureTime,
      vpHyp,
      vpEll,
      engineCount,
    }),
  };
}

function sampleAt(samples, t) {
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const u = b.t > a.t ? clamp((t - a.t) / (b.t - a.t)) : 0;
  return Object.fromEntries(Object.keys(a).map((k) => [k, mix(a[k], b[k], u)]));
}

const f1 = (x) => x.toFixed(1);
const f2 = (x) => x.toFixed(2);
const minutes = (s) => (s < 90 ? `${Math.round(s)} seconds` : `${Math.round(s / 60)} minutes`);

/** Short, checkable explanations, each shown from a point `u` in its phase. */
function buildCaptions({
  rocket,
  m,
  earthRise,
  burnFromNight,
  burn,
  transfer,
  landing,
  isShip,
  captureTime,
  vpHyp,
  vpEll,
  engineCount,
}) {
  const S = landing.summary;
  const reserve = m.deltaV.planned - m.deltaV.total;
  const lossNote =
    burn.gravityLoss > reserve
      ? `Flown in one go, gravity wastes ${f2(burn.gravityLoss / 1000)} km/s, more than the ${f2(reserve / 1000)} km/s reserve. A real mission would split this into several shorter burns.`
      : `Gravity wastes ${f2(burn.gravityLoss / 1000)} km/s while it runs, which the ${f2(reserve / 1000)} km/s reserve covers.`;
  const launchedBy = m.launchVehicle.name.replace(/ \(.*/, '');
  return {
    departure: [
      {
        u: 0,
        title: 'Parked 400 km above Earth',
        text: `${isShip ? `The ship was filled up here by ${m.launches - 1} tanker flights.` : `The ship was put together here from ${m.launches} ${launchedBy} launch${m.launches === 1 ? '' : 'es'}.`} It circles Earth every 92 minutes, waiting for the right spot to leave from.`,
      },
      {
        u: 0.2,
        title: burnFromNight
          ? 'The burn starts over the night side'
          : 'The burn runs from day into night',
        text: `To leave in the direction the trip needs, the engines have to fire at exactly this point of the orbit. ${burnFromNight ? 'The lights below are' : 'Once it is dark below, the lights you see are'} real cities.`,
      },
      {
        u: 0.3,
        title: `${minutes(burn.burnTime)} of thrust`,
        text: `${engineCount} engine${engineCount > 1 ? 's' : ''} add ${f2(burn.idealDeltaV / 1000)} km/s. ${lossNote}`,
      },
      {
        u: 0.72,
        title: 'Escape',
        text: `Engines off at ${f1(burn.cutoffSpeed / 1000)} km/s. Earth can no longer pull the ship back, and it coasts from here.`,
      },
    ],
    cruise: [
      {
        u: 0,
        title: `${Math.round(transfer.timeOfFlight / DAY)} days of coasting`,
        text: `No engines, just gravity. The ship follows one long arc of ${Math.round(transfer.pathLength / 1e9)} million km around the Sun to where Mars will be.`,
      },
      {
        u: 0.3,
        title: 'Radiation builds up every day',
        text: `Outside Earth's magnetic field the crew takes about ${f1(1.84 * m.vehicle.gcrShieldingFactor)} mSv a day${m.vehicle.gcrShieldingFactor < 1 ? ': the rate Curiosity measured on its trip, less what the shielding stops' : ', the rate Curiosity measured on its own trip'}. NASA's career limit is 600 mSv.`,
      },
      {
        u: 0.62,
        title: 'Talking to home gets slower',
        text: 'Radio travels at the speed of light, and it is still minutes each way. The crew has to handle emergencies alone.',
      },
    ],
    arrival: [
      norm(transfer.state.arrivalPlanetVelocity) > norm(transfer.state.v2)
        ? {
            u: 0,
            title: 'Mars catches the ship',
            text: `Mars is moving faster around the Sun than the ship is, so it sweeps up from behind. Its gravity pulls the ship in to ${f1(vpHyp / 1000)} km/s.`,
          }
        : {
            u: 0,
            title: 'The ship catches Mars',
            text: `On a trip this fast the ship is still moving faster around the Sun than Mars is. Mars’ gravity pulls it in to ${f1(vpHyp / 1000)} km/s.`,
          },
      isShip
        ? {
            u: 0.42,
            title: 'Braking with air',
            text: `The ship dips to 46 km and lets the thin air slow it from ${f1(vpHyp / 1000)} to ${f1(vpEll / 1000)} km/s. No fuel used, but too high and it flies past Mars; too low and it burns up. Never yet tried with a crew.`,
          }
        : {
            u: 0.42,
            title: 'One burn to stay',
            text: `The engines fire backwards for ${minutes(captureTime)}, slowing the ship from ${f1(vpHyp / 1000)} to ${f1(vpEll / 1000)} km/s. If they fail, the ship flies past Mars and cannot come back.`,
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
