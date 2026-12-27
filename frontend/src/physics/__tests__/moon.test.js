import { describe, expect, it } from 'vitest';
import { eclipticToEquatorial, moonOfDate, moonVector, planetVectors } from '../index.js';

const DEG = Math.PI / 180;
const angle = (a, b) =>
  Math.acos(
    a.reduce((s, x, i) => s + x * b[i], 0) / Math.hypot(...a) / Math.hypot(...b),
  );

describe('the Moon', () => {
  it('matches the worked example in Meeus (12 April 1992, 0h)', () => {
    const m = moonOfDate(Date.UTC(1992, 3, 12));
    const lon = (((m.lon / DEG) % 360) + 360) % 360;
    expect(lon).toBeCloseTo(133.1627, 1);
    expect(m.lat / DEG).toBeCloseTo(-3.2291, 1);
    expect(Math.abs(m.distance / 1000 - 368409.7)).toBeLessThan(150);
  });

  it('hides the Sun during the total eclipse of 8 April 2024 (18:17 UTC)', () => {
    const ms = Date.UTC(2024, 3, 8, 18, 17);
    const sun = planetVectors('earth', ms).r.map((x) => -x);
    expect(angle(moonVector(ms), sun)).toBeLessThan(0.5 * DEG); // seen from the centre of Earth
  });

  it('is opposite the Sun at the total lunar eclipse of 14 March 2025 (06:59 UTC)', () => {
    const ms = Date.UTC(2025, 2, 14, 6, 59);
    const away = planetVectors('earth', ms).r;
    expect(angle(moonVector(ms), away)).toBeLessThan(0.6 * DEG);
    expect(eclipticToEquatorial(moonVector(ms))).toHaveLength(3);
  });
});
