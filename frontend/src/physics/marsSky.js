/**
 * Mars time and the Martian sky.
 *
 * Answers: what season and time of day is it at a place on Mars, and where in
 * the sky are the Sun, Earth, the moons and the stars?
 *
 * Sources
 *   Time and season  M. Allison and M. McEwen, Planet. Space Sci. 48 (2000) 215–235,
 *                    as implemented by NASA GISS Mars24 (algorithm page). Good to a few seconds.
 *   Rotation         IAU Working Group on Cartographic Coordinates and Rotational
 *                    Elements (2009): pole and prime meridian of Mars, Phobos, Deimos.
 *                    A tidally locked moon's prime meridian points at Mars, so its
 *                    rotation also gives its position (to about 1°).
 *   Earth            Greenwich sidereal angle, IAU 1982 linear term.
 *   Moon             Low-precision series of the Astronomical Almanac (≈ 0.3°).
 *
 * Longitudes are degrees east; angles in the API are radians unless named *Deg.
 */
import { DAY } from './constants.js';
import { OBLIQUITY_J2000, cross, dot, eclipticToEquatorial, norm, planetVectors, sub } from './ephemeris3d.js';

const DEG = Math.PI / 180;
const DAY_MS = DAY * 1000;
/** TT − UTC [s] since 2017; good enough either side of today for a clock on Mars. */
const TT_MINUS_UTC = 69.184;
/** Mean solar day on Mars [s]. */
export const SOL = 88775.244;
/** Speed of light [m/s] (exact). */
export const LIGHT_SPEED = 299_792_458;

const daysSinceJ2000 = (ms) => (ms + TT_MINUS_UTC * 1000 - Date.UTC(2000, 0, 1, 12)) / DAY_MS;
const sind = (x) => Math.sin(x * DEG);
const cosd = (x) => Math.cos(x * DEG);
const mod = (a, b) => ((a % b) + b) % b;

/** Short-period perturbations of Mars' longitude by the other planets: amplitude °, period yr, phase °. */
const PERTURBERS = [
  [0.0071, 2.2353, 49.409], [0.0057, 2.7543, 168.173], [0.0039, 1.1177, 191.837], [0.0037, 15.7866, 21.736],
  [0.0021, 2.1354, 15.704], [0.002, 2.4694, 95.528], [0.0018, 32.8493, 49.095],
];

/**
 * Season and mean/true solar time on Mars.
 * @param {number} ms UTC, ms since the Unix epoch.
 * @param {number} [lonEastDeg=0]
 * @returns {{ls:number, declinationDeg:number, meanTime:number, localMeanTime:number, localTrueTime:number, equationOfTimeDeg:number}}
 *   ls: areocentric solar longitude [°] (0 = northern spring). Times are hours, 0–24.
 */
export function marsClock(ms, lonEastDeg = 0) {
  const d = daysSinceJ2000(ms);
  const M = 19.3871 + 0.52402073 * d;
  const alpha = 270.3871 + 0.524038496 * d;
  let pbs = 0;
  for (const [a, tau, phi] of PERTURBERS) pbs += a * cosd((0.985626 * d) / tau + phi);
  const eoc = (10.691 + 3e-7 * d) * sind(M) + 0.623 * sind(2 * M) + 0.05 * sind(3 * M) + 0.005 * sind(4 * M) + 0.0005 * sind(5 * M) + pbs;
  const ls = mod(alpha + eoc, 360);
  const eot = 2.861 * sind(2 * ls) - 0.071 * sind(4 * ls) + 0.002 * sind(6 * ls) - eoc;
  const meanTime = mod(24 * ((d - 4.5) / 1.0274912517 + 44796 - 0.0009626), 24);
  const localMeanTime = mod(meanTime + lonEastDeg / 15, 24);
  return {
    ls,
    declinationDeg: Math.asin(0.42565 * sind(ls)) / DEG + 0.25 * sind(ls),
    meanTime,
    localMeanTime,
    localTrueTime: mod(localMeanTime + eot / 15, 24),
    equationOfTimeDeg: eot,
  };
}

/** Northern-hemisphere season name for a solar longitude. */
export const marsSeason = (ls) => ['spring', 'summer', 'autumn', 'winter'][Math.floor(mod(ls, 360) / 90)];

/** The first UTC time after `ms` at which local true solar time at a longitude equals `hour`. */
export function nextLocalTime(ms, lonEastDeg, hour) {
  let t = ms;
  for (let i = 0; i < 4; i++) {
    let wait = mod(hour - marsClock(t, lonEastDeg).localTrueTime, 24);
    if (i > 0 && wait > 12) wait -= 24; // refine around the first answer
    t += (wait / 24) * SOL * 1000;
  }
  return t;
}

/** Sun's altitude and azimuth (from north through east) at a place on Mars [rad], from the Mars24 formulas. */
export function sunAt(ms, latDeg, lonEastDeg) {
  const c = marsClock(ms, lonEastDeg);
  const H = (c.localTrueTime - 12) * 15; // hour angle, positive after noon
  const sinAlt = sind(c.declinationDeg) * sind(latDeg) + cosd(c.declinationDeg) * cosd(latDeg) * cosd(H);
  const altitude = Math.asin(sinAlt);
  const azimuth = Math.atan2(-sind(H) * cosd(c.declinationDeg), sind(c.declinationDeg) * cosd(latDeg) - cosd(c.declinationDeg) * sind(latDeg) * cosd(H));
  return { altitude, azimuth: mod(azimuth, 2 * Math.PI) };
}

/* ── Orientation of bodies in the J2000 equatorial frame ────────────────── */

/** Body axes (columns x to the prime meridian, y, z to the north pole) from IAU pole and W angles [°]. */
function axesFrom(ra, dec, w) {
  const z = [cosd(dec) * cosd(ra), cosd(dec) * sind(ra), sind(dec)];
  const node = [-sind(ra), cosd(ra), 0]; // ascending node of the equator on the ICRF equator
  const y0 = cross(z, node);
  const cw = cosd(w);
  const sw = sind(w);
  const x = [0, 1, 2].map((i) => node[i] * cw + y0[i] * sw);
  return { x, y: cross(z, x), z };
}

/** Mars body-fixed axes in equatorial J2000. @param {number} ms */
export function marsAxes(ms) {
  const d = daysSinceJ2000(ms);
  const T = d / 36525;
  return axesFrom(317.68143 - 0.1061 * T, 52.8865 - 0.0609 * T, 176.63 + 350.89198226 * d);
}

/** Earth body-fixed axes in equatorial J2000 (precession ignored: ≈ 0.4° by 2035). */
export function earthAxes(ms) {
  const d = (ms - Date.UTC(2000, 0, 1, 12)) / DAY_MS;
  const g = 280.46061837 + 360.98564736629 * d;
  return { x: [cosd(g), sind(g), 0], y: [-sind(g), cosd(g), 0], z: [0, 0, 1] };
}

/** Outward unit vector at a latitude/longitude, in the frame of the given axes. */
export function surfaceNormal(axes, latDeg, lonEastDeg) {
  const a = cosd(latDeg) * cosd(lonEastDeg);
  const b = cosd(latDeg) * sind(lonEastDeg);
  const c = sind(latDeg);
  return [0, 1, 2].map((i) => a * axes.x[i] + b * axes.y[i] + c * axes.z[i]);
}

/** Local east, north and up at a place, in the frame of the given axes. */
export function localFrame(axes, latDeg, lonEastDeg) {
  const up = surfaceNormal(axes, latDeg, lonEastDeg);
  const e = cross(axes.z, up);
  const n = norm(e);
  const east = e.map((q) => q / n);
  return { east, north: cross(up, east), up };
}

/** Altitude and azimuth of an equatorial J2000 direction in a local frame [rad]. */
export function altAz(direction, frame) {
  const n = norm(direction);
  return {
    altitude: Math.asin(dot(direction, frame.up) / n),
    azimuth: mod(Math.atan2(dot(direction, frame.east), dot(direction, frame.north)), 2 * Math.PI),
  };
}

/** Direction and distance from one planet to another body, equatorial J2000 [m]. */
export function vectorBetween(from, to, ms) {
  const a = planetVectors(from, ms).r;
  const b = to === 'sun' ? [0, 0, 0] : planetVectors(to, ms).r;
  return eclipticToEquatorial(sub(b, a));
}

/* ── Moons ──────────────────────────────────────────────────────────────── */

/** Mean orbital radii of the Martian moons [m] and their mean radii [m] (NASA/JPL). */
export const MARS_MOONS = Object.freeze({
  phobos: Object.freeze({ distance: 9.376e6, radius: 11.08e3, period: 7.6538 * 3600 }),
  deimos: Object.freeze({ distance: 23.463e6, radius: 6.2e3, period: 30.312 * 3600 }),
});

/** Position of Phobos or Deimos relative to Mars, equatorial J2000 [m] (circular orbit, ≈ 1–2° phase). */
export function marsMoonPosition(moon, ms) {
  const d = daysSinceJ2000(ms);
  const T = d / 36525;
  let axes;
  if (moon === 'phobos') {
    const m1 = 169.51 - 0.435764 * d;
    const m2 = 192.93 + 1128.40967 * d + 8.864 * T * T;
    axes = axesFrom(317.68 - 0.108 * T + 1.79 * sind(m1), 52.9 - 0.061 * T - 1.08 * cosd(m1),
      35.06 + 1128.844585 * d + 8.864 * T * T - 1.42 * sind(m1) - 0.78 * sind(m2));
  } else if (moon === 'deimos') {
    const m3 = 53.47 - 0.018151 * d;
    axes = axesFrom(316.65 - 0.108 * T + 2.98 * sind(m3), 53.52 - 0.061 * T - 1.78 * cosd(m3),
      79.41 + 285.161897 * d - 0.52 * T * T - 2.58 * sind(m3) + 0.19 * cosd(m3));
  } else throw new TypeError(`Unknown moon: ${String(moon)}`);
  const r = MARS_MOONS[moon].distance;
  return axes.x.map((q) => -q * r); // the prime meridian faces Mars
}

/** Position of the Moon relative to Earth, equatorial J2000 [m] (≈ 0.3°). */
export function moonPosition(ms) {
  const T = (ms - Date.UTC(2000, 0, 1, 12)) / DAY_MS / 36525;
  const lon = 218.32 + 481267.881 * T + 6.29 * sind(135 + 477198.87 * T) - 1.27 * sind(259.3 - 413335.36 * T)
    + 0.66 * sind(235.7 + 890534.22 * T) + 0.21 * sind(269.9 + 954397.74 * T) - 0.19 * sind(357.5 + 35999.05 * T)
    - 0.11 * sind(186.5 + 966404.03 * T);
  const lat = 5.13 * sind(93.3 + 483202.02 * T) + 0.28 * sind(228.2 + 960400.89 * T) - 0.28 * sind(318.3 + 6003.15 * T)
    - 0.17 * sind(217.6 - 407332.21 * T);
  const parallax = 0.9508 + 0.0518 * cosd(135 + 477198.87 * T) + 0.0095 * cosd(259.3 - 413335.36 * T)
    + 0.0078 * cosd(235.7 + 890534.22 * T) + 0.0028 * cosd(269.9 + 954397.74 * T);
  const r = 6.378137e6 / sind(parallax);
  // The series is for the ecliptic of date; the ≈ 0.4° of precession by 2035 is ignored.
  const v = [r * cosd(lat) * cosd(lon), r * cosd(lat) * sind(lon), r * sind(lat)];
  const c = Math.cos(OBLIQUITY_J2000);
  const s = Math.sin(OBLIQUITY_J2000);
  return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]];
}
