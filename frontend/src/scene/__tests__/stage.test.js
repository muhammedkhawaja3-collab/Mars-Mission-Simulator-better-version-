import { describe, expect, it } from 'vitest';
import { Stage } from '../core/Stage.js';

/** Runs the resolution logic on a pretend device: `cost(scale)` is seconds per frame. */
function run(cost, seconds) {
  const s = Object.assign(Object.create(Stage.prototype), {
    scale: 1,
    slow: 0,
    fast: 0,
    drops: 0,
    limit: 1 / 38,
    resize() {},
  });
  for (let t = 0; t < seconds;) {
    const dt = cost(s.scale);
    s.adapt(dt);
    t += dt;
  }
  return s.scale;
}

describe('resolution follows the device', () => {
  it('stays sharp when frames are fast', () => expect(run(() => 1 / 60, 20)).toBe(1));
  it('drops when the picture is too heavy, and settles where it is smooth', () => {
    const scale = run((k) => 0.06 * k * k + 0.002, 20);
    expect(scale).toBeLessThan(0.75);
    expect(0.06 * scale * scale + 0.002).toBeLessThan(1 / 30);
  });
  it('comes back to full sharpness when a battery saver holds the rate at 30', () => {
    expect(run(() => 1 / 30, 20)).toBe(1);
  });
  it('never goes below 0.45, however slow, and does get there', () => {
    expect(run((k) => 0.5 * k * k + 0.01, 60)).toBeCloseTo(0.45, 5);
  });
});
