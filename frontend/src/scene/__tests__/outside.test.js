import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Outside, pathFor } from '../surface/Outside.js';

/** People without a picture: only what walking and standing need. */
function fakeCrew() {
  return {
    shown: { value: 1 },
    person() {
      const p = new THREE.Object3D();
      p.userData.bones = new Proxy({}, { get: (t, k) => (t[k] ??= new THREE.Bone()) });
      p.userData.rest = new Proxy({}, { get: (_, k) => [0, /foot/.test(k) ? 0.1 : /shin/.test(k) ? 0.5 : 0.95, 0] }); // prettier-ignore
      return p;
    },
    dispose() {},
  };
}

describe('people outside', () => {
  const crew = fakeCrew();
  const outside = new Outside(crew, () => 0);
  const path = pathFor([-12, 34], false, -1.2, 7.2);
  outside.arrange({ path, spot: [8.6, -4.4, -0.7], start: path.length * 0.2, west: 4.7 });
  const sun = new THREE.Vector3(0, 0.9, 0.4).normalize();
  const at = (film, minutes) => outside.update(film, minutes * 60, sun, 1);

  it('stay in while the dust of the landing still blows', () => {
    at(2, 1);
    expect(outside.people.some((p) => p.visible)).toBe(false);
    expect(outside.tracks.some((t) => t.visible)).toBe(false);
  });

  it('come out after some twenty minutes and leave a print for every step', () => {
    at(8, 25);
    expect(outside.people.every((p) => p.visible && p.castShadow)).toBe(true);
    expect(crew.shown.value).toBe(1);
    const steps = outside.tracks[0].count;
    const from = outside.people[0].position.clone();
    at(14, 40);
    expect(outside.tracks[0].count).toBeGreaterThan(steps);
    const walked = outside.people[0].position.distanceTo(from);
    expect(walked).toBeGreaterThan(3); // six seconds at 0.75 m/s
    expect(walked).toBeLessThan(5);
  });
});
