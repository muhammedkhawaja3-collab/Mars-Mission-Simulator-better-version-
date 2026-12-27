import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildRace } from '../../flight/race.js';
import { buildMissionResults } from '../../model/fleet.js';
import { norm } from '../../physics/ephemeris3d.js';
import { initialState } from '../../state/missionReducer.js';
import { WINDOW_IDS, eclipticToEquatorial, planetVectors } from '../../physics/index.js';
import { NearMap } from '../views/NearMap.js';

const race = buildRace(buildMissionResults(initialState.config).rockets);
const planet = (radius) => ({
  radius,
  mesh: new THREE.Object3D(),
  uniforms: { uTime: { value: 0 } },
  setPose() {},
  setDust() {},
});
const sky = {
  group: new THREE.Group(),
  sun: new THREE.Object3D(),
  setSun() {},
  setVisibility() {},
};

function open(about, key, w, h, free = { x: 1, y: 1 }, plans = race.plans) {
  const map = new NearMap({
    about,
    plans,
    key,
    planet: planet(about === 'earth' ? 6371 : 3389.5),
    sky,
  });
  map.init({ canvas: document.createElement('canvas'), pw: w, ph: h, pixelRatio: 1 });
  map.resize(w, h, w / h);
  map.free = free;
  map.enter();
  return map;
}
/** Shows a moment of a ship's film and says where every ship is in the picture (-1 to 1). */
function look(map, plan, clock) {
  map.setDate(plan.at(clock).utc);
  map.startRace();
  map.update(0);
  map.world.updateMatrixWorld(true);
  return map.ships
    .filter((s) => s.here)
    .map((s) => s.at.clone().add(map.world.position).project(map.camera));
}

describe('the map around a planet', () => {
  it.each([
    [1440, 900, { x: 0.65, y: 0.72 }],
    [390, 844, { x: 1, y: 0.45 }],
    [844, 390, { x: 0.45, y: 0.7 }],
  ])('keeps every ship and Earth in the free part of a %i by %i picture', (w, h, free) => {
    for (const plan of race.plans) {
      const map = open('earth', plan.rocket.key, w, h, free);
      for (let t = 0; t < 42; t += 2.1) {
        const spots = look(map, plan, t);
        expect(spots).toHaveLength(3);
        const earth = map.world.position.clone().project(map.camera);
        for (const p of [...spots, earth]) {
          expect(Math.abs(p.x)).toBeLessThan(free.x);
          expect(Math.abs(p.y)).toBeLessThan(free.y);
        }
        expect(map.eye.position.length()).toBeGreaterThan(6371 * 1.14); // never inside Earth
      }
      map.dispose();
    }
  });

  it('puts each ship where its flight plan says, and its path ends at the ship', () => {
    const map = open('earth', 'nuclear', 1440, 900);
    const plan = race.get('nuclear');
    for (const clock of [5, 14, 25, 41]) {
      const { utc } = plan.at(clock);
      look(map, plan, clock);
      for (const s of map.ships) {
        const state = s.plan.earthState((utc - s.plan.departureMs) / 1000);
        expect(s.at.length()).toBeCloseTo(norm(state.r) / 1e3, 3);
        expect(s.flown.visible).toBe(utc > s.plan.departureMs);
        if (!s.flown.visible) continue;
        const { instanceEnd } = s.flown.geometry.attributes;
        const i = s.flown.geometry.instanceCount - 1;
        const end = new THREE.Vector3().fromBufferAttribute(instanceEnd, i);
        expect(end.distanceTo(s.at)).toBeLessThan(0.1);
      }
    }
    map.dispose();
  });

  it('keeps the ships in the picture after someone turned it, and keeps their own zoom', () => {
    const map = open('earth', 'starship', 1440, 900, { x: 0.65, y: 0.7 });
    const plan = race.get('starship');
    look(map, plan, 33);
    map.rig.turn(0.8, -0.4);
    const spotsAt = (clock) => {
      map.setDate(plan.at(clock).utc);
      for (let i = 0; i < 90; i++) map.update(1 / 30);
      map.world.updateMatrixWorld(true);
      return map.ships.map((s) => s.at.clone().add(map.world.position).project(map.camera));
    };
    for (const t of [34, 37, 41])
      for (const p of spotsAt(t)) {
        expect(Math.abs(p.x)).toBeLessThan(0.65);
        expect(Math.abs(p.y)).toBeLessThan(0.7);
      }
    const before = map.rig.distance;
    map.rig.zoom(0.5);
    spotsAt(41);
    expect(map.rig.distance / before).toBeCloseTo(0.5, 1);
    map.dispose();
  });

  it('puts one dot on a path for every ten minutes flown', () => {
    const map = open('earth', 'chemical', 1440, 900);
    const plan = race.get('chemical');
    map.setDate(plan.departureMs + 65 * 60e3);
    for (const s of map.ships) expect(s.dots.geometry.drawRange.count).toBe(6);
    map.dispose();
  });

  it.each(WINDOW_IDS.flatMap((w) => ['fastest', 'cheapest', 'hohmann'].map((t) => [w, t])))(
    'never looks at the dark side of Earth only: %s, %s',
    (windowId, transferChoice) => {
      const { rockets } = buildMissionResults({ ...initialState.config, windowId, transferChoice });
      const { plans } = buildRace(rockets.filter((r) => !r.failed));
      const map = open('earth', plans[0].rocket.key, 1440, 900, undefined, plans);
      look(map, plans[0], 33);
      const sun = new THREE.Vector3(
        ...eclipticToEquatorial(planetVectors('earth', plans[0].departureMs).r),
      ).normalize();
      // Angle between the Sun and the camera, seen from Earth: under 115° a good part of Earth is lit.
      expect(map.eye.position.angleTo(sun.negate()) * (180 / Math.PI)).toBeLessThan(115);
      map.dispose();
    },
  );

  it('names the ships already on Mars, and shows only the ship that is arriving', () => {
    const map = open('mars', 'chemical', 1440, 900);
    const plan = race.get('chemical');
    for (const t of [1, 8, 13, 19]) {
      expect(look(map, plan, plan.starts.arrival + t)).toHaveLength(1);
      expect(map.labels.map((l) => l.text)[0]).toBe('Mars · Nuclear · Starship');
      expect(map.labels[1].text).toMatch(/^Chemical \d\.\d km\/s$/);
    }
    map.dispose();
  });
});
