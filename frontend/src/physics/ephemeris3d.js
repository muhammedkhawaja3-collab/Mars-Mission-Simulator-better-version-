/**
 * Planet positions and velocities in three dimensions.
 *
 * ephemeris.js keeps the planets in one flat plane, which is right for a
 * textbook Hohmann transfer but hides two real effects: Mars' orbit is tilted
 * 1.85° to Earth's, and that tilt changes the launch energy of a real window
 * by several percent. This module keeps the full J2000 mean elements
 * (Standish, JPL, valid 1800–2050), including inclination and node.
 *
 * Frame: heliocentric, J2000 mean ecliptic and equinox (x to the equinox,
 * z to the north ecliptic pole). SI units (m, m/s); dates are UTC Date objects
 * (the ≈ 69 s UTC–TDB offset moves Mars by ≈ 1,700 km and is ignored).
 *
 * Source: E. M. Standish, "Approximate Positions of the Planets", JPL SSD,
 * Table 1, https://ssd.jpl.nasa.gov/planets/approx_pos.html. Stated accuracy
 * for 1800–2050: ≈ 20″ for the Earth–Moon barycentre and ≈ 40″ for Mars in
 * longitude (tens of thousands of km), far below what mission sizing needs.
 */
import { AU, DAY, MU_SUN, J2000_EPOCH_MS } from './constants.js';
import { solveKepler } from './ephemeris.js';

const DEG = Math.PI / 180;
const MS_PER_CENTURY = 36525 * DAY * 1000;

/** Mean obliquity of the ecliptic at J2000 [rad] (IAU 1976: 23.43929111°). */
export const OBLIQUITY_J2000 = 23.43929111 * DEG;

/**
 * J2000 mean elements and rates per Julian century:
 * [a AU, e, i °, mean longitude °, longitude of perihelion °, node °].
 */
export const PLANET_ELEMENTS = Object.freeze({
  mercury: Object.freeze({
    el: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    rate: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  }),
  venus: Object.freeze({
    el: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    rate: [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  }),
  earth: Object.freeze({
    el: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    rate: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  }),
  mars: Object.freeze({
    el: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    rate: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  }),
  jupiter: Object.freeze({
    el: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    rate: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  }),
  saturn: Object.freeze({
    el: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    rate: [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  }),
});

/** @typedef {[number, number, number]} Vec3 */

/** @param {Vec3} a @param {Vec3} b @returns {number} */
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
/** @param {Vec3} a @returns {number} */
export const norm = (a) => Math.sqrt(dot(a, a));
/** @param {Vec3} a @param {Vec3} b @returns {Vec3} */
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * Heliocentric state of a planet.
 * @param {'mercury'|'venus'|'earth'|'mars'|'jupiter'|'saturn'} planet
 * @param {Date|number} date UTC Date or ms since the Unix epoch.
 * @returns {{r: Vec3, v: Vec3}} Position [m] and velocity [m/s].
 */
export function planetVectors(planet, date) {
  const P = PLANET_ELEMENTS[planet];
  if (!P) throw new TypeError(`Unknown planet: ${String(planet)}`);
  const ms = typeof date === 'number' ? date : date?.getTime?.();
  if (!Number.isFinite(ms)) throw new TypeError('date must be a valid Date or time in ms');
  const T = (ms - J2000_EPOCH_MS) / MS_PER_CENTURY;
  const at = (k) => P.el[k] + P.rate[k] * T;
  const a = at(0) * AU;
  const e = at(1);
  const inc = at(2) * DEG;
  const varpi = at(4) * DEG;
  const node = at(5) * DEG;
  const E = solveKepler(at(3) * DEG - varpi, e);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const b = Math.sqrt(1 - e * e);
  // Perifocal position and velocity.
  const x = a * (cosE - e);
  const y = a * b * sinE;
  const n = Math.sqrt(MU_SUN / (a * a * a));
  const k = (n * a) / (1 - e * cosE);
  const vx = -k * sinE;
  const vy = k * b * cosE;
  return {
    r: perifocalToEcliptic(x, y, varpi - node, node, inc),
    v: perifocalToEcliptic(vx, vy, varpi - node, node, inc),
  };
}

/** Rotates a perifocal vector (x to periapsis, y along motion) into the ecliptic frame. */
export function perifocalToEcliptic(x, y, argPeri, node, inc) {
  const cw = Math.cos(argPeri);
  const sw = Math.sin(argPeri);
  const cO = Math.cos(node);
  const sO = Math.sin(node);
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  return [
    (cw * cO - sw * sO * ci) * x + (-sw * cO - cw * sO * ci) * y,
    (cw * sO + sw * cO * ci) * x + (-sw * sO + cw * cO * ci) * y,
    sw * si * x + cw * si * y,
  ];
}

/** Ecliptic → equatorial J2000 (rotation about x by the obliquity). @param {Vec3} v @returns {Vec3} */
export function eclipticToEquatorial(v) {
  const c = Math.cos(OBLIQUITY_J2000);
  const s = Math.sin(OBLIQUITY_J2000);
  return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]];
}

/** Earth–Mars distance [m] on a date. */
export function earthMarsDistance(date) {
  return norm(sub(planetVectors('mars', date).r, planetVectors('earth', date).r));
}
