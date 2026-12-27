/** The atmosphere maths of core/glsl.js in JavaScript, for lights and exposure. */
import { PLANETS } from './Planet.js';

function chapman(X, h, c) {
  const q = Math.sqrt(1.5708 * (X + h));
  if (c >= 0) return (q / ((q - 1) * c + 1)) * Math.exp(-h);
  const x0 = Math.sqrt(Math.max(0, 1 - c * c)) * (X + h);
  return Math.min(
    1e4,
    2 * Math.sqrt(1.5708 * x0) * Math.exp(Math.min(60, X - x0)) -
      (q / (1 - (q - 1) * c)) * Math.exp(-h),
  );
}

/**
 * Colour of sunlight after crossing the air.
 * @param {'mars'|'earth'} planet
 * @param {number} altitude km
 * @param {number} cosZenith Cosine of the Sun's angle from straight up
 * @param {number} [dust] Optical depth of the dust (Mars)
 * @returns {[number, number, number]} Fraction left in red, green, blue
 */
export function sunThroughAir(planet, altitude, cosZenith, dust) {
  const P = PLANETS[planet];
  const r = P.radius + altitude;
  if (cosZenith < 0 && r * Math.sqrt(1 - cosZenith ** 2) < P.radius - 0.02 * P.hM) return [0, 0, 0];
  const k = dust === undefined ? 1 : dust / (P.betaMe[0] * P.hM);
  const gas = P.hR * chapman(P.radius / P.hR, altitude / P.hR, cosZenith);
  const haze = P.hM * chapman(P.radius / P.hM, altitude / P.hM, cosZenith) * k;
  return [0, 1, 2].map((i) => Math.exp(-(P.betaR[i] * gas + P.betaMe[i] * haze)));
}
