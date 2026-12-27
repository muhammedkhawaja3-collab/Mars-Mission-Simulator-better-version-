import { describe, expect, it } from 'vitest';
import { spread } from '../core/spread.js';

const ship = (x, y, text = 'Chemical 26.3 km/s') => ({ x, y, text, kind: 'ship' });

describe('names on a map', () => {
  it('leaves names alone that have room', () => {
    const labels = [ship(10, 20), ship(60, 20), { x: 30, y: 60, text: 'Mars' }];
    expect(spread(structuredClone(labels), 1200, 800)).toEqual(labels);
  });
  it('moves crowded ship names apart, and never a planet', () => {
    const labels = spread(
      [ship(40, 50), ship(40.2, 50.1), ship(40.4, 50.2), { x: 41, y: 50, text: 'Earth' }],
      900,
      600,
    );
    expect(labels[3].y).toBe(50);
    const ys = labels.map((l) => (l.y / 100) * 600).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(22.9);
  });
  it('stacks them upwards where the picture ends', () => {
    const labels = spread([ship(30, 93), ship(31, 94), ship(32, 95)], 380, 230);
    const ys = labels.map((l) => (l.y / 100) * 230).sort((a, b) => a - b);
    expect(ys.at(-1)).toBeLessThan(230 - 12);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThan(22.9);
  });
});
