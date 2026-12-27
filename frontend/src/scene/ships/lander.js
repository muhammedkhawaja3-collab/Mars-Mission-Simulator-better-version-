/**
 * The crew lander used by the chemical and nuclear ships.
 *
 * It enters behind an inflatable heat shield 16.4 m across (the kind NASA flew
 * on the LOFTID test in 2022, at 6 m), drops it when the engines light, and
 * lands on eight engines and four legs. Nose along +Y, feet at y = 0.
 */
import * as THREE from 'three';
import { Assembly, bell, box, cylinder, lathe, strut, torus, windows } from './parts.js';
import { shipMaterials } from './buildShip.js';

export function buildLander(lib, accent = '#c9d1db') {
  const mats = shipMaterials(lib, accent);
  const group = new THREE.Group();
  const a = new Assembly('lander');
  // Descent stage: octagonal deck with four spherical tanks.
  const deck = 2.5;
  a.add(new THREE.CylinderGeometry(4.1, 4.1, 0.42, 8, 1), mats.grey, {
    p: [0, deck, 0],
    r: [0, Math.PI / 8, 0],
  });
  a.add(new THREE.CylinderGeometry(4.15, 3.7, 0.9, 8, 1), mats.gold, {
    p: [0, deck + 0.66, 0],
    r: [0, Math.PI / 8, 0],
  });
  for (let i = 0; i < 4; i++) {
    const t = (i / 4) * Math.PI * 2;
    a.add(new THREE.SphereGeometry(1.28, 32, 22), i % 2 ? mats.foil : mats.insulation, {
      p: [Math.cos(t) * 2.75, deck + 1.9, Math.sin(t) * 2.75],
    });
    a.add(torus(1.3, 0.05), mats.frame, {
      p: [Math.cos(t) * 2.75, deck + 1.9, Math.sin(t) * 2.75],
    });
  }
  // Eight engines in pairs, canted slightly outwards.
  const engines = [];
  for (let i = 0; i < 8; i++) {
    const t = (Math.floor(i / 2) / 4) * Math.PI * 2 + Math.PI / 4 + (i % 2 ? 0.2 : -0.2);
    const p = [Math.cos(t) * 3.1, deck - 0.45, Math.sin(t) * 3.1];
    a.add(bell(0.09, 0.42, 1.05, { segments: 28, wall: 0.02 }), mats.nozzle, { p });
    a.add(cylinder(0.17, 0.14, 0.35, { segments: 16, tile: 1 }), mats.frame, {
      p: [p[0], p[1] + 0.17, p[2]],
    });
    engines.push({ position: new THREE.Vector3(p[0], p[1] - 1.05, p[2]), radius: 0.42 });
  }
  // Legs.
  for (let i = 0; i < 4; i++) {
    const t = (i / 4) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const foot = [c * 6.3, 0.18, s * 6.3];
    a.add(strut([c * 3.9, deck + 0.7, s * 3.9], foot, 0.14, 14), mats.frame);
    a.add(
      strut(
        [c * 3.8 - s * 1.3, deck - 0.1, s * 3.8 + c * 1.3],
        [foot[0] * 0.86, 0.95, foot[2] * 0.86],
        0.075,
        10,
      ),
      mats.frame,
    );
    a.add(
      strut(
        [c * 3.8 + s * 1.3, deck - 0.1, s * 3.8 - c * 1.3],
        [foot[0] * 0.86, 0.95, foot[2] * 0.86],
        0.075,
        10,
      ),
      mats.frame,
    );
    a.add(
      lathe(
        [
          [0, 0.02],
          [0.62, 0.02],
          [0.74, 0.12],
          [0.6, 0.2],
          [0.2, 0.3],
          [0, 0.32],
        ],
        { segments: 30, tile: 1 },
      ),
      mats.foil,
      { p: [foot[0], 0, foot[2]] },
    );
  }
  // Ladder down one leg, and a porch.
  for (const s of [-0.22, 0.22])
    a.add(strut([4.3, deck + 0.35, s], [5.75, 0.62, s], 0.025, 6), mats.frame);
  for (let i = 0; i < 9; i++) {
    const u = i / 8;
    a.add(
      strut(
        [4.3 + 1.45 * u, deck + 0.35 - 2.25 * u, -0.22],
        [4.3 + 1.45 * u, deck + 0.35 - 2.25 * u, 0.22],
        0.018,
        6,
      ),
      mats.frame,
    );
  }
  a.add(box(1.5, 0.08, 1.5, 1), mats.grey, { p: [3.75, deck + 1.12, 0] });
  // Crew cabin and ascent stage.
  const cab = deck + 1.35;
  a.add(cylinder(2.05, 2.05, 3.1, { tile: 3 }), mats.panel, { p: [0, cab + 1.6, 0] });
  a.add(cylinder(2.05, 1.15, 1.15, { tile: 2 }), mats.capsule, { p: [0, cab + 3.72, 0] });
  a.add(cylinder(1.15, 1.05, 0.4, { tile: 1 }), mats.frame, { p: [0, cab + 4.5, 0] });
  a.add(cylinder(2.075, 2.075, 0.22, { tile: 2, open: true }), mats.accent, {
    p: [0, cab + 2.85, 0],
  });
  for (const y of [0.15, 3.1]) a.add(torus(2.07, 0.055), mats.frame, { p: [0, cab + y, 0] });
  windows(a, mats, { y: cab + 2.1, r: 2.05, count: 5, size: 0.3, from: -0.9, sweep: 1.8 });
  a.add(box(0.14, 1.75, 0.95, 1), mats.grey, { p: [2.02, cab + 1.05, 0] });
  a.add(new THREE.PlaneGeometry(0.34, 0.24), mats.window, {
    p: [2.1, cab + 1.5, 0],
    r: [0, Math.PI / 2, 0],
  });
  for (let i = 0; i < 3; i++) {
    const t = 2 + i * 1.05;
    a.add(new THREE.CapsuleGeometry(0.42, 1.15, 8, 18), mats.gold, {
      p: [Math.cos(t) * 2.5, cab + 1.4, Math.sin(t) * 2.5],
    });
  }
  for (let i = 0; i < 4; i++) {
    const t = (i / 4) * Math.PI * 2 + Math.PI / 4;
    a.add(box(0.4, 0.5, 0.4, 0.8), mats.panelTwo, {
      p: [Math.cos(t) * 2.25, cab + 3.3, Math.sin(t) * 2.25],
      r: [0, -t, 0],
    });
  }
  a.add(strut([0, cab + 4.6, 0], [0, cab + 6.4, 0], 0.03, 6), mats.frame);
  a.add(
    lathe(
      [
        [0, 0],
        [0.3, 0.05],
        [0.55, 0.18],
      ],
      { segments: 26, tile: 1 },
    ),
    mats.panelTwo,
    { p: [-1.3, cab + 4.4, 0], r: [0.5, 0, 0.7] },
  );
  // Floodlights under the deck.
  const lamps = [];
  for (const t of [0.35, 2.5]) {
    const p = [Math.cos(t) * 4.1, deck - 0.05, Math.sin(t) * 4.1];
    a.add(new THREE.SphereGeometry(0.13, 14, 10), mats.lamp, { p });
    lamps.push(new THREE.Vector3(...p));
  }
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
    engines,
    shield,
    skin,
    shieldRadius: R,
    lamps,
    base: 0,
    length: cab + 4.7,
    center: 4,
    plume: 'methalox',
    radius: 4.2,
    wings: [],
    spinners: [],
  });
  return group;
}
