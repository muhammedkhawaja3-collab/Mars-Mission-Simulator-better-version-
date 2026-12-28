import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  HIGHLIGHTS,
  KINDS,
  LANDINGS,
  RADIUS,
  axesAt,
  cameraAt,
  contourStep,
  coordinates,
  distanceKm,
  findPlaces,
  gridStep,
  heightText,
  hitGlobe,
  kmText,
  placeFrom,
  placeNames,
  scaleBar,
  smoothPath,
} from '../marsMap.js';

const places = JSON.parse(readFileSync('public/scene/mars_places.json', 'utf8')).map(placeFrom);
const place = (name) => places.find((p) => p.name === name);
const dot = (a, b) => a.reduce((s, q, i) => s + q * b[i], 0);

describe('what is on the map', () => {
  it('has the official names, each with a kind we can say in plain words', () => {
    expect(places.length).toBeGreaterThan(1900);
    for (const p of places) {
      expect(KINDS[p.code], p.name).toBeTruthy();
      expect(Math.abs(p.lat)).toBeLessThanOrEqual(90);
      expect(p.lon).toBeGreaterThanOrEqual(0);
      expect(p.lon).toBeLessThan(360);
    }
    expect(new Set(places.map((p) => p.id)).size).toBe(places.length);
  });
  it('finds every famous place among them', () => {
    for (const name of Object.keys(HIGHLIGHTS)) expect(place(name), name).toBeTruthy();
    expect(place('Olympus Mons')).toMatchObject({ lat: 18.65, lon: 226.2, km: 610 });
  });
  it('puts the rovers in the craters they landed in', () => {
    const at = (id) => LANDINGS.find((l) => l.id === id);
    const inside = (id, crater) =>
      expect(distanceKm(at(id), place(crater)), id).toBeLessThan(place(crater).km / 2);
    inside('curiosity', 'Gale');
    inside('spirit', 'Gusev');
    inside('perseverance', 'Jezero');
    inside('crew', 'Jezero');
    expect(distanceKm(at('crew'), at('perseverance'))).toBeCloseTo(1.5, 1);
    expect(distanceKm(at('viking2'), place('Utopia Planitia'))).toBeLessThan(1800);
    expect(distanceKm(at('insight'), at('curiosity'))).toBeCloseTo(548, -1);
  });
  it('searches by any part of a name, without minding accents or case', () => {
    const all = [...LANDINGS, ...places];
    expect(findPlaces('olymp', all)[0].name).toBe('Olympus Mons');
    expect(findPlaces('  GALE ', all)[0].name).toBe('Gale');
    expect(findPlaces('viking', all).map((p) => p.name)).toContain('Viking 1');
    expect(findPlaces('mons', all).every((p) => /mons/i.test(p.name))).toBe(true);
    expect(findPlaces('', all)).toEqual([]);
    expect(findPlaces('zzzz', all)).toEqual([]);
  });
});

describe('geometry', () => {
  it('measures great circles', () => {
    expect(distanceKm({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(Math.PI * RADIUS, 3);
    expect(distanceKm({ lat: 90, lon: 12 }, { lat: 0, lon: 200 })).toBeCloseTo(
      (Math.PI / 2) * RADIUS,
      3,
    );
    expect(distanceKm({ lat: 10, lon: 359 }, { lat: 10, lon: 1 })).toBeLessThan(120);
  });
  it('gives axes at right angles, with north to the north', () => {
    const { up, east, north } = axesAt(18.4, 77.4);
    for (const [a, b] of [
      [up, east],
      [up, north],
      [east, north],
    ])
      expect(dot(a, b)).toBeCloseTo(0, 12);
    expect(north[2]).toBeGreaterThan(0);
  });
  it('looks at the place it is told to, from the right distance', () => {
    for (const v of [
      { lat: 18.4, lon: 77.4, distance: 5, tilt: 1.1, heading: 2 },
      { lat: -60, lon: 300, distance: 9000, tilt: 0, heading: 0 },
    ]) {
      const cam = cameraAt(v);
      const hit = hitGlobe(cam.eye, cam.forward);
      expect(hit.lat).toBeCloseTo(v.lat, 6);
      expect(hit.lon).toBeCloseTo(v.lon, 6);
      expect(Math.hypot(...cam.eye)).toBeGreaterThan(RADIUS);
      expect(dot(cam.forward, cam.up)).toBeCloseTo(0, 12);
      expect(dot(cam.right, cam.up)).toBeCloseTo(0, 12);
    }
  });
  it('knows when a ray goes past the planet', () => {
    const cam = cameraAt({ lat: 0, lon: 0, distance: 9000, tilt: 0, heading: 0 });
    expect(hitGlobe(cam.eye, cam.up)).toBeNull();
    expect(
      hitGlobe(
        cam.eye,
        cam.forward.map((q) => -q),
      ),
    ).toBeNull();
  });
  it('flies out, across and in again', () => {
    const p = smoothPath(13800, 5.5, 1744);
    expect(p.at(0).share).toBeCloseTo(0, 9);
    expect(p.at(1).share).toBeCloseTo(1, 6);
    expect(p.at(0).distance).toBeCloseTo(13800, 6);
    expect(p.at(1).distance).toBeCloseTo(5.5, 3);
    // It never skims low over ground far from where it is going.
    for (let k = 0; k <= 1; k += 0.05)
      expect((1 - p.at(k).share) * 1744).toBeLessThan(p.at(k).distance * 1.1 + 0.1);
    expect(
      Math.max(...[0.3, 0.5, 0.7].map((k) => smoothPath(900, 900, 8000).at(k).distance)),
    ).toBeGreaterThan(5000);
    expect(smoothPath(100, 10, 0).at(0.5).distance).toBeCloseTo(Math.sqrt(1000), 6);
  });
});

describe('reading the map', () => {
  it('offers a round scale bar that fits', () => {
    for (const km of [9.8, 1.3, 0.21, 0.004, 0.0007]) {
      const b = scaleBar(km, 120);
      expect(b.width).toBeLessThanOrEqual(120);
      expect(b.width).toBeGreaterThan(40);
      expect(String(b.km / 10 ** Math.floor(Math.log10(b.km) + 1e-9))).toMatch(/^[125](\.0+\d*)?$/);
    }
    expect(scaleBar(10).text).toBe('1,000 km');
    expect(scaleBar(0.002).text).toBe('200 m');
  });
  it('draws finer lines closer up', () => {
    const steps = [9, 2, 0.6, 0.2, 0.05, 0.02, 0.001].map(contourStep);
    expect(steps).toEqual([...steps].sort((a, b) => b - a));
    const grid = [9, 2, 0.6, 0.2, 0.05, 0.001].map(gridStep);
    expect(grid).toEqual([...grid].sort((a, b) => b - a));
  });
  it('writes positions and heights the way people read them', () => {
    expect(coordinates({ lat: -4.5895, lon: 137.4417 })).toBe('4.59° S, 137.44° E');
    expect(coordinates({ lat: 2, lon: 359.999 })).toBe('2.00° N, 0.00° E');
    expect(heightText(-2552)).toBe('−2,550 m');
    expect(heightText(3)).toBe('0 m');
    expect(kmText(0.42)).toBe('420 m');
    expect(kmText(1.52)).toBe('1.5 km');
    expect(kmText(3753.2)).toBe('3,753 km');
  });
  it('never lets two names cover each other, and keeps clear of the buttons', () => {
    const list = Array.from({ length: 60 }, (_, i) => ({
      id: i,
      x: (i * 137) % 800,
      y: (i * 71) % 500,
      w: 60 + (i % 5) * 12,
      weight: 100 - i,
      centered: i % 4 === 0,
      room: 80,
    }));
    const blocked = [[0, 0, 236, 58]];
    const kept = placeNames(list, 800, 500, 30, blocked);
    expect(kept.length).toBeGreaterThan(10);
    expect(kept[0].id).toBe(1); // the heaviest that is not under the buttons
    const box = (k) => {
      const left =
        k.side === 'middle' ? k.x + k.dx - k.w / 2 : k.side === 'right' ? k.x + 9 : k.x - 9 - k.w;
      return [left, k.y + k.dy - 10, left + k.w, k.y + k.dy + 10];
    };
    const boxes = [...blocked, ...kept.map(box)];
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        expect(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]).toBe(true);
      }
  });
});
