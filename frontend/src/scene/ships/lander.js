/**
 * The crew lander used by the chemical and nuclear ships.
 *
 * It enters behind an inflatable heat shield 16.4 m across (the kind NASA flew
 * on the LOFTID test in 2022, at 6 m), drops it when the engines light, and
 * lands on eight engines and four legs. The crew rides in an airlock module, so
 * the door to the ground is already there. Nose along +Y, feet at y = 0.
 */
import * as THREE from 'three';
import { Assembly, cylinder, lathe, strut, torus } from './parts.js';
import { shipMaterials } from './buildShip.js';
import { at } from './kit.js';

const DECK = 3.9;
/** The eight engines, in pairs between the legs: angle and distance from the middle. */
const ENGINES = Array.from({ length: 8 }, (_, i) => {
  const t = (Math.floor(i / 2) / 4) * Math.PI * 2 + Math.PI / 4 + (i % 2 ? 0.2 : -0.2);
  return [Math.cos(t) * 3.1, 1.86, -Math.sin(t) * 3.1];
});

export function buildLander(lib, kit) {
  const mats = shipMaterials(lib);
  const group = new THREE.Group();
  kit.add(group, [
    ['descent'],
    ...[0, 1, 2, 3].map((k) => ['leg', at(0, 0, 0, 0, (k * Math.PI) / 2)]),
    ...ENGINES.map((p) => ['eng8', at(...p)]),
    ['cabin', at(3.9, DECK + 1.62, 0, 0, Math.PI)],
  ]);
  // Floodlights under the deck.
  const a = new Assembly('lamps');
  const lamps = [0.35, 2.5].map((t) => {
    const p = [Math.cos(t) * 4, 1.93, Math.sin(t) * 4];
    a.add(new THREE.SphereGeometry(0.11, 14, 10), mats.lamp, { p });
    return new THREE.Vector3(...p);
  });
  group.add(a.build());

  // Inflatable shield: stacked rings under a woven skin, a rigid nose, 70° half angle.
  const sh = new Assembly('shield');
  const R = 8.2;
  const cone = Math.tan((20 * Math.PI) / 180);
  const pts = [
    [0, -0.55],
    [1.2, -0.42],
    [2.1, -0.05],
  ];
  const rings = 7;
  for (let i = 0; i < rings; i++) {
    const r0 = 2.2 + ((R - 2.2) * i) / rings;
    const r1 = 2.2 + ((R - 2.2) * (i + 1)) / rings;
    for (let k = 1; k <= 6; k++) {
      const u = k / 6;
      const r = r0 + (r1 - r0) * u;
      pts.push([r, (r - 2.1) * cone - 0.13 * Math.sin(Math.PI * u)]);
    }
  }
  const skin = lib.get('fabric', {
    tint: 0xb98f5e,
    side: THREE.DoubleSide,
    normalScale: 0.8,
    emissive: '#ff6a24',
    emissiveIntensity: 0,
  });
  sh.add(lathe(pts, { segments: 96, tile: 2.4 }), skin);
  for (let i = 0; i < rings; i++) {
    const r = 2.5 + ((R - 2.6) * (i + 0.5)) / rings;
    sh.add(torus(r, 0.42, { radial: 16, tubular: 90 }), mats.whiteFabric, {
      p: [0, (r - 2.1) * cone + 0.46, 0],
    });
  }
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * Math.PI * 2;
    sh.add(
      strut(
        [Math.cos(t) * 2.2, 0.9, Math.sin(t) * 2.2],
        [Math.cos(t) * 7.6, 5.5 * cone + 0.95, Math.sin(t) * 7.6],
        0.05,
        6,
      ),
      mats.dark,
    );
  }
  sh.add(cylinder(2.3, 2.3, 0.6, { tile: 2 }), mats.grey, { p: [0, 0.6, 0] });
  const shield = sh.build();
  shield.position.y = -1.05;
  group.add(shield);
  Object.assign(group.userData, {
    engines: ENGINES.map(([x, y, z]) => ({
      position: new THREE.Vector3(x, y - 0.98, z),
      radius: 0.42,
      length: 0.98,
    })),
    shield,
    skin,
    shieldRadius: R,
    lamps,
    base: 0,
    length: 8.4,
    center: 4,
    plume: 'methalox',
    radius: 4.2,
    wings: [],
    spinners: [],
  });
  return group;
}
