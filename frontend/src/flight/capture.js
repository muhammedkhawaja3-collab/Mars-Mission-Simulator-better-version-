/**
 * Slowing down at Mars, flown in small steps: from the path a ship comes in on
 * to the orbit it wants to end in. A weak engine has to brake for so long that
 * it has gone a good way around Mars by the end, so it must aim higher than the
 * orbit it wants. This works out both the aim and the braking.
 *
 * For the pictures and the readings of the flight; the propellant comes from
 * the mission physics.
 */
import { MU_MARS, propagateKepler } from '../physics/index.js';

const STEP = 15; // seconds

/** Finds x where f(x) is as good as zero, from two guesses (secant method). */
function solve(f, a, b, close, rounds = 14) {
  let fa = f(a);
  let fb = f(b);
  for (let i = 0; i < rounds && Math.abs(fb) > close && fb !== fa; i++) {
    [a, fa, b] = [b, fb, b - (fb * (b - a)) / (fb - fa)];
    fb = f(b);
  }
  return b;
}

/**
 * @param {object} o
 * @param {number} o.vInf Speed relative to Mars far away [m/s].
 * @param {number} o.periapsis Lowest point of the orbit to end in, from the centre of Mars [m].
 * @param {number} o.semiMajorAxis Size of that orbit [m].
 * @param {number} o.seconds How long the braking takes, half of it before the closest point.
 * @param {(x: number) => number} [o.shape] How the braking is spread over that time: x from 0 to 1, average 1.
 * @param {boolean} [o.aim] Aim higher for a long burn. A ship that brakes with air has to come in at the height it needs.
 * @returns {{aim: number, samples: Array<{t:number, x:number, y:number, vx:number, vy:number, m:number}>}}
 *   aim: closest distance of the path it comes in on [m]. Samples are in the plane of the orbit: closest
 *   point of that path on +x, moving towards +y. t: seconds from the closest point; m: braking [m/s²].
 */
export function flyCapture({
  vInf,
  periapsis,
  semiMajorAxis,
  seconds,
  shape = () => 1,
  aim = true,
}) {
  const steps = Math.max(24, Math.ceil(seconds / STEP));
  const h = seconds / steps;
  const speedAt = (r) => Math.sqrt(vInf ** 2 + (2 * MU_MARS) / r);

  const fly = (closest, brake) => {
    const first = propagateKepler([closest, 0, 0], [0, speedAt(closest), 0], -seconds / 2, MU_MARS);
    let s = [first.r[0], first.r[1], first.v[0], first.v[1]];
    const push = (t) => brake * shape(Math.min(1, Math.max(0, t / seconds)));
    const slope = ([x, y, vx, vy], t) => {
      const g = -MU_MARS / Math.hypot(x, y) ** 3;
      const b = -push(t) / Math.hypot(vx, vy);
      return [vx, vy, g * x + b * vx, g * y + b * vy];
    };
    const step = (a, d, k) => a.map((q, i) => q + d[i] * k);
    const samples = [];
    for (let i = 0; i <= steps; i++) {
      const t = i * h;
      samples.push({ t: t - seconds / 2, x: s[0], y: s[1], vx: s[2], vy: s[3], m: push(t) });
      const k1 = slope(s, t);
      const k2 = slope(step(s, k1, h / 2), t + h / 2);
      const k3 = slope(step(s, k2, h / 2), t + h / 2);
      const k4 = slope(step(s, k3, h), t + h);
      s = s.map((q, j) => q + (h / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
    }
    return samples;
  };
  const energy = ({ x, y, vx, vy }) => (vx ** 2 + vy ** 2) / 2 - MU_MARS / Math.hypot(x, y);
  const wanted = -MU_MARS / (2 * semiMajorAxis);

  /** The braking that ends with the right energy, for a path that comes in at this height. */
  const brakeFor = (closest) => {
    const ideal =
      (speedAt(closest) - Math.sqrt(Math.max(0, MU_MARS * (2 / closest - 1 / semiMajorAxis)))) /
      seconds;
    return solve((b) => energy(fly(closest, b).at(-1)) - wanted, ideal, ideal * 1.1, 1);
  };
  /** Lowest point of the orbit it ends in. */
  const lowest = ({ x, y, vx, vy }) => {
    const spin = x * vy - y * vx;
    const e = Math.sqrt(Math.max(0, 1 - spin ** 2 / (MU_MARS * semiMajorAxis)));
    return semiMajorAxis * (1 - e);
  };
  const closest = aim
    ? solve(
        (r) => lowest(fly(r, brakeFor(r)).at(-1)) - periapsis,
        periapsis,
        periapsis + 1.5e5,
        2000,
      )
    : periapsis;
  return { aim: closest, samples: fly(closest, brakeFor(closest)) };
}
