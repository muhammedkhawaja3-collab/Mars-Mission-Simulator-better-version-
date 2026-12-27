/**
 * The path a mission flies around the Sun, ready to be drawn or followed.
 *
 * Missions on the real orbits come straight from Lambert's problem. The textbook
 * mission is different: its half-ellipse lies flat, and joining the same two
 * dates on the real, tilted orbits would need a path almost at right angles to
 * them (Lambert's problem breaks down at 180°). So the half-ellipse is drawn as
 * the textbook has it, and bent gently, by a few degrees at most, to end at the
 * real Mars.
 */
import { MU_SUN, planetVectors, propagateKepler, transferBetween } from '../physics/index.js';
import { cross, norm, sub } from '../physics/ephemeris3d.js';
import { clamp } from './format.js';

const add = (a, b, k = 1) => a.map((q, i) => q + b[i] * k);
const scale = (a, k) => a.map((q) => q * k);

function textbookPath(m, departureMs, arrivalMs) {
  const T = m.transitTime;
  const earth = planetVectors('earth', departureMs);
  const mars = planetVectors('mars', arrivalMs);
  const a = Math.cbrt(MU_SUN * (T / Math.PI) ** 2); // half the ellipse takes half its period
  const along = cross([0, 0, 1], earth.r);
  const start = scale(along, Math.sqrt(MU_SUN * (2 / norm(earth.r) - 1 / a)) / norm(along));
  const end = propagateKepler(earth.r, start, T, MU_SUN);
  const miss = sub(mars.r, end.r);
  // Same direction as drawn, but exactly the speeds the textbook model worked with.
  const excess = (v, planet, speed) =>
    add(planet, scale(sub(v, planet), speed / norm(sub(v, planet))));
  return {
    timeOfFlight: T,
    vInfDeparture: m.vInfDeparture,
    vInfArrival: m.vInfArrival,
    pathLength: m.pathLength,
    state: {
      r1: earth.r,
      v1: excess(start, earth.v, m.vInfDeparture),
      r2: mars.r,
      v2: excess(end.v, mars.v, m.vInfArrival),
      departurePlanetVelocity: earth.v,
      arrivalPlanetVelocity: mars.v,
    },
    at(sec) {
      const x = clamp(sec / T, 0, 1);
      const k = propagateKepler(earth.r, start, x * T, MU_SUN);
      return {
        r: add(k.r, miss, x * x * (3 - 2 * x)),
        v: add(k.v, miss, (6 * x * (1 - x)) / T),
      };
    },
  };
}

/**
 * @param {object} mission A feasible MissionResult.
 * @returns {{departureMs:number, arrivalMs:number, timeOfFlight:number, vInfDeparture:number, vInfArrival:number,
 *   pathLength:number, state:object, at:(sec:number) => {r:number[], v:number[]}}}
 *   `at`: place and speed [m, m/s, ecliptic J2000] some seconds after launch, held at both ends of the trip.
 */
export function missionPath(mission) {
  const departureMs = Date.parse(mission.departureDate);
  const arrivalMs = Date.parse(mission.arrivalDate);
  const halfTurn = Math.abs(mission.transferAngle - Math.PI) < 1e-6;
  if (mission.inputs.orbitModel === 'planar' && halfTurn)
    return { departureMs, arrivalMs, ...textbookPath(mission, departureMs, arrivalMs) };
  const t = transferBetween(departureMs, arrivalMs);
  return {
    ...t,
    departureMs,
    arrivalMs,
    at: (sec) => propagateKepler(t.state.r1, t.state.v1, clamp(sec, 0, t.timeOfFlight), MU_SUN),
  };
}
