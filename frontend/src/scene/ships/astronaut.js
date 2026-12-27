/** A person in a surface suit, 1.85 m tall: gives every scene its scale. Feet at y = 0, facing +Z. */
import * as THREE from 'three';
import { Assembly, box, cylinder, strut, torus } from './parts.js';

export function buildAstronaut(lib, { stripe = '#e2572b', pose = 'stand' } = {}) {
  const suit = lib.get('fabric', { tint: 0xf3efe8, normalScale: 0.7 });
  const hard = lib.get('panel', { tint: 0xf2f2ef, normalScale: 0.35 });
  const dark = lib.get('dark');
  const mark = lib.get('fabric', { tint: stripe });
  const visor = lib.get('gold', { normalScale: 0.03, roughness: 0.35 });
  const lamp = lib.glow('#fff2dc', pose === 'lamp' ? 40 : 5);
  const a = new Assembly('astronaut');
  const limb = (p, q, r0) => a.add(new THREE.CapsuleGeometry(1, 1, 6, 16), suit, tube(p, q, r0));
  const stride = pose === 'walk' ? 0.2 : 0.05;
  for (const s of [-1, 1]) {
    const hip = [0.13 * s, 0.94, 0];
    const knee = [0.15 * s, 0.52, stride * s + 0.04];
    const foot = [0.15 * s, 0.13, stride * 1.4 * s - 0.02];
    limb(hip, knee, 0.115);
    limb(knee, foot, 0.098);
    a.add(box(0.19, 0.13, 0.35, 0.3), dark, { p: [foot[0], 0.065, foot[2] + 0.055] });
    a.add(torus(0.11, 0.018, { tubular: 20, radial: 6 }), mark, {
      p: [knee[0], 0.6, knee[2] - 0.01],
    });
    const sh = [0.25 * s, 1.42, 0];
    const el = [0.36 * s, 1.14, 0.03 - stride * s * 0.8];
    const ha = [0.33 * s, 0.9, 0.16 - stride * s * 1.2];
    limb(sh, el, 0.085);
    limb(el, ha, 0.074);
    a.add(new THREE.SphereGeometry(0.072, 14, 10), dark, { p: ha });
    a.add(new THREE.SphereGeometry(0.115, 16, 12), hard, { p: sh });
    a.add(cylinder(0.028, 0.028, 0.05, { segments: 12, tile: 1 }), lamp, {
      p: [0.17 * s, 1.75, 0.11],
      r: [Math.PI / 2, 0, 0],
    });
  }
  a.add(new THREE.CapsuleGeometry(0.21, 0.3, 8, 24), hard, { p: [0, 1.22, 0], s: [1.08, 1, 0.82] });
  a.add(box(0.44, 0.62, 0.22, 0.6), hard, { p: [0, 1.28, -0.25] });
  a.add(box(0.26, 0.17, 0.1, 0.4), dark, { p: [0, 1.25, 0.2] });
  a.add(torus(0.17, 0.03, { tubular: 28, radial: 8 }), dark, { p: [0, 1.52, 0] });
  a.add(new THREE.SphereGeometry(0.165, 28, 20), hard, { p: [0, 1.67, -0.01] });
  a.add(new THREE.SphereGeometry(0.158, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.42), visor, {
    p: [0, 1.67, 0.018],
    r: [Math.PI / 2, 0, 0],
  });
  a.add(strut([0.12, 1.12, 0.2], [0.2, 1.3, -0.16], 0.016), dark);
  return a.build();
}

/** Transform that stretches a unit capsule (radius 1, length 1) between two points. */
function tube(p, q, r) {
  const A = new THREE.Vector3(...p);
  const B = new THREE.Vector3(...q);
  const d = B.clone().sub(A);
  const len = d.length();
  const e = new THREE.Euler().setFromQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
  );
  return {
    p: [(A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2],
    r: [e.x, e.y, e.z],
    s: [r, (len + r * 1.2) / 3, r],
  };
}
