/**
 * Lambert's problem: the orbit that joins two points in a given time.
 *
 * Given where Earth is on the launch date and where Mars is on the arrival
 * date, there is exactly one direct (less than one revolution), prograde orbit
 * around the Sun that connects them in that time. Its velocities at each end
 * tell you how hard the ship must leave Earth and how fast it meets Mars.
 *
 * Method: D. Izzo, "Revisiting Lambert's problem", Celestial Mechanics and
 * Dynamical Astronomy 121 (2015) 1–15, zero-revolution case, with Householder
 * iterations on the free parameter x. SI units.
 */
import { MU_SUN } from './constants.js';
import { cross, norm, sub } from './ephemeris3d.js';

/** Hypergeometric ₂F₁(3, 1; 5/2; z) used by Battin's time-of-flight series. */
function hyp2F1b(z) {
  let term = 1;
  let sum = 1;
  for (let j = 0; j < 200; j++) {
    term *= (((3 + j) * (1 + j)) / (2.5 + j)) * (z / (j + 1));
    const next = sum + term;
    if (next === sum) break;
    sum = next;
  }
  return sum;
}

/** Non-dimensional time of flight for a given x (no full revolutions). */
function timeForX(x, lambda) {
  const d = Math.abs(x - 1);
  const K = lambda * lambda;
  const E = x * x - 1;
  const rho = Math.abs(E);
  const z = Math.sqrt(1 + K * E);
  if (d < 0.01) {
    // Battin's series: accurate close to the parabolic case.
    const eta = z - lambda * x;
    const S1 = 0.5 * (1 - lambda - x * eta);
    const Q = (4 / 3) * hyp2F1b(S1);
    return (eta * eta * eta * Q + 4 * lambda * eta) / 2;
  }
  // Lancaster–Blanchard form.
  const y = Math.sqrt(rho);
  const g = x * z - lambda * E;
  let dd;
  if (E < 0) {
    dd = Math.acos(Math.min(1, Math.max(-1, g)));
  } else {
    const f = y * (z - lambda * x);
    dd = Math.log(f + g);
  }
  return (x - lambda * z - dd / y) / E;
}

/** First three derivatives of the time of flight with respect to x. */
function timeDerivatives(x, T, lambda) {
  const l2 = lambda * lambda;
  const l3 = l2 * lambda;
  const umx2 = 1 - x * x;
  const y = Math.sqrt(1 - l2 * umx2);
  const y3 = y * y * y;
  const y5 = y3 * y * y;
  const d1 = (3 * T * x - 2 + (2 * l3 * x) / y) / umx2;
  const d2 = (3 * T + 5 * x * d1 + (2 * (1 - l2) * l3) / y3) / umx2;
  const d3 = (7 * x * d2 + 8 * d1 - (6 * (1 - l2) * l2 * l3 * x) / y5) / umx2;
  return [d1, d2, d3];
}

/**
 * Solves Lambert's problem for the direct prograde transfer.
 * @param {[number,number,number]} r1 Start position [m].
 * @param {[number,number,number]} r2 End position [m].
 * @param {number} tof Time of flight [s], > 0.
 * @param {number} [mu=MU_SUN] Gravitational parameter [m³/s²].
 * @returns {{v1:[number,number,number], v2:[number,number,number], transferAngle:number}}
 *   Velocities at each end [m/s] and the angle swept [rad].
 * @throws {RangeError} For a non-positive time or coincident/collinear points.
 */
export function solveLambert(r1, r2, tof, mu = MU_SUN) {
  if (!(tof > 0)) throw new RangeError('time of flight must be positive');
  const R1 = norm(r1);
  const R2 = norm(r2);
  const c = norm(sub(r2, r1));
  if (!(R1 > 0 && R2 > 0 && c > 0)) throw new RangeError('positions must be distinct and non-zero');
  const s = (R1 + R2 + c) / 2;
  const i1 = r1.map((q) => q / R1);
  const i2 = r2.map((q) => q / R2);
  let h = cross(i1, i2);
  const hn = norm(h);
  if (hn < 1e-12) throw new RangeError('positions are collinear with the Sun: the transfer plane is undefined');
  h = h.map((q) => q / hn);
  let lambda = Math.sqrt(Math.max(0, 1 - c / s));
  // Prograde (same sense as the planets, +z): sweep more than 180° when the
  // short way round would be retrograde.
  const longWay = h[2] < 0;
  if (longWay) lambda = -lambda;
  const sgn = longWay ? -1 : 1;
  const t1 = cross(h, i1).map((q) => q * sgn);
  const t2 = cross(h, i2).map((q) => q * sgn);

  const T = Math.sqrt((2 * mu) / (s * s * s)) * tof;
  const l2 = lambda * lambda;
  const l3 = l2 * lambda;
  const T00 = Math.acos(lambda) + lambda * Math.sqrt(1 - l2);
  const T1 = (2 / 3) * (1 - l3);
  let x;
  if (T >= T00) x = -(T - T00) / (T - T00 + 4);
  else if (T <= T1) x = ((5 / 2) * (T1 * (T1 - T))) / (T * (1 - l2 * l3)) + 1;
  else x = Math.pow(T / T00, Math.LN2 / Math.log(T1 / T00)) - 1;

  for (let i = 0; i < 25; i++) {
    const delta = timeForX(x, lambda) - T;
    const [d1, d2, d3] = timeDerivatives(x, delta + T, lambda);
    const d1sq = d1 * d1;
    const next =
      x -
      (delta * (d1sq - (delta * d2) / 2)) /
        (d1 * (d1sq - delta * d2) + (d3 * delta * delta) / 6);
    const step = Math.abs(next - x);
    x = next;
    if (step < 1e-13) break;
  }

  const gamma = Math.sqrt((mu * s) / 2);
  const rho = (R1 - R2) / c;
  const sigma = Math.sqrt(1 - rho * rho);
  const y = Math.sqrt(1 - l2 + l2 * x * x);
  const vr1 = (gamma * (lambda * y - x - rho * (lambda * y + x))) / R1;
  const vr2 = (-gamma * (lambda * y - x + rho * (lambda * y + x))) / R2;
  const vt = gamma * sigma * (y + lambda * x);
  const vt1 = vt / R1;
  const vt2 = vt / R2;
  const angle = Math.atan2(hn, i1[0] * i2[0] + i1[1] * i2[1] + i1[2] * i2[2]);
  return {
    v1: [vr1 * i1[0] + vt1 * t1[0], vr1 * i1[1] + vt1 * t1[1], vr1 * i1[2] + vt1 * t1[2]],
    v2: [vr2 * i2[0] + vt2 * t2[0], vr2 * i2[1] + vt2 * t2[1], vr2 * i2[2] + vt2 * t2[2]],
    transferAngle: longWay ? 2 * Math.PI - angle : angle,
  };
}
