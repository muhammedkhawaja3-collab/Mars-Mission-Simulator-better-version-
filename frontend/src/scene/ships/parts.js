/**
 * Building blocks for spacecraft. Everything is in metres with the ship's nose
 * along +Y; textures are laid out in metres too, so a rivet is the same size
 * on every part. Geometry is collected per material and merged at the end,
 * which keeps a whole ship to a dozen or so draw calls.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();

/** Collects geometry by material, then merges it into as few meshes as possible. */
export class Assembly {
  constructor(name = 'ship') {
    this.name = name;
    this.bins = new Map();
    this.lights = [];
  }

  /**
   * @param {THREE.BufferGeometry} geometry
   * @param {THREE.Material} material
   * @param {{p?:number[], r?:number[], s?:number|number[]}} [t] Position, Euler rotation (XYZ), scale.
   */
  add(geometry, material, { p = [0, 0, 0], r = [0, 0, 0], s = 1 } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    const sc = Array.isArray(s) ? s : [s, s, s];
    g.applyMatrix4(
      M.compose(new THREE.Vector3(...p), Q.setFromEuler(E.set(...r)), new THREE.Vector3(...sc)),
    );
    for (const k of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.bins.has(material)) this.bins.set(material, []);
    this.bins.get(material).push(g);
    return this;
  }

  /** @returns {THREE.Group} One mesh per material, ready for shadows. */
  build({ shadows = true } = {}) {
    const group = new THREE.Group();
    group.name = this.name;
    for (const [material, list] of this.bins) {
      const mesh = new THREE.Mesh(mergeGeometries(list, false), material);
      mesh.castShadow = shadows && !material.isMeshBasicMaterial;
      mesh.receiveShadow = shadows && !material.isMeshBasicMaterial;
      group.add(mesh);
      list.forEach((g) => g.dispose());
    }
    this.bins.clear();
    return group;
  }
}

/** Rescales UVs so one texture tile covers `tile` metres. */
export function uvScale(g, su, sv) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

/** Surface of revolution from [radius, height] points; UVs in metres / tile. */
export function lathe(points, { segments = 64, tile = 4, start = 0, sweep = Math.PI * 2 } = {}) {
  const pts = points.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y));
  const g = new THREE.LatheGeometry(pts, segments, start, sweep);
  let len = 0;
  const run = [0];
  for (let i = 1; i < pts.length; i++) {
    len += pts[i].distanceTo(pts[i - 1]);
    run.push(len);
  }
  const rMax = Math.max(...pts.map((q) => q.x));
  const around = Math.max(1, Math.round((rMax * sweep) / tile));
  const uv = g.attributes.uv;
  const n = pts.length;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around, run[i % n] / tile);
  return g;
}

/** Tank with elliptical domes: total height includes the domes. */
export function tankProfile(r, height, dome = 0.5, steps = 10) {
  const d = r * dome;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push([r * Math.sin(a), d - d * Math.cos(a)]);
  }
  for (let i = 1; i <= 6; i++) pts.push([r, d + ((height - 2 * d) * i) / 6]);
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    pts.push([r * Math.cos(a), height - d + d * Math.sin(a)]);
  }
  return pts;
}

/** Height of a domed tank that holds a volume [m³] at a radius [m]. */
export function tankHeight(volume, r, dome = 0.5) {
  const domes = (4 / 3) * Math.PI * r * r * (r * dome);
  return Math.max(r * dome * 2 + 0.6, (volume - domes) / (Math.PI * r * r) + 2 * r * dome);
}

export function cylinder(r0, r1, h, { segments = 48, tile = 4, open = false } = {}) {
  const g = new THREE.CylinderGeometry(r1, r0, h, segments, 1, open);
  return uvScale(g, Math.max(1, Math.round((Math.PI * (r0 + r1)) / tile)), h / tile);
}

export function box(x, y, z, tile = 2) {
  const g = new THREE.BoxGeometry(x, y, z);
  return uvScale(g, Math.max(x, z) / tile, Math.max(y, Math.min(x, z)) / tile);
}

export const torus = (r, t, { arc = Math.PI * 2, radial = 14, tubular = 72 } = {}) => {
  const g = new THREE.TorusGeometry(r, t, radial, tubular, arc);
  g.rotateX(Math.PI / 2);
  return uvScale(
    g,
    Math.max(1, Math.round((r * arc) / 2)),
    Math.max(1, Math.round((t * 6.28) / 2)),
  );
};

/** A tube between two points. */
export function strut(a, b, r, segments = 8) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const d = B.clone().sub(A);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, r, len, segments, 1);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
  );
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}

/** Bell nozzle opening towards −Y, throat at y = 0. */
export function bell(throat, exit, length, { segments = 40, wall = 0.04 } = {}) {
  const pts = [];
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push([throat + (exit - throat) * Math.sin((u * Math.PI) / 2) ** 0.78, -length * u]);
  }
  const outer = pts.map(([r, y]) => [r + wall, y]).reverse();
  const g = new THREE.LatheGeometry(
    [...pts, ...outer].map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
  // v runs from throat (0) to exit (1) on both walls so the heat tint lands right.
  const uv = g.attributes.uv;
  const pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, -pos.getY(i) / length);
  return g;
}

/** Square or triangular open truss along +Y. */
export function truss(asm, material, { length, width, bays, y0 = 0, sides = 4, r = 0.09 }) {
  const ring = (y) =>
    Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2 + Math.PI / sides;
      return [Math.cos(a) * width, y, Math.sin(a) * width];
    });
  for (let b = 0; b < bays; b++) {
    const lo = ring(y0 + (length * b) / bays);
    const hi = ring(y0 + (length * (b + 1)) / bays);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      asm.add(strut(lo[i], hi[i], r), material);
      asm.add(strut(lo[i], lo[j], r * 0.7), material);
      asm.add(strut(lo[i], hi[j], r * 0.55), material);
      if (b === bays - 1) asm.add(strut(hi[i], hi[j], r * 0.7), material);
    }
  }
}

/** Cluster of thrusters used for attitude control. */
export function rcsPod(asm, mats, p, yaw) {
  asm.add(box(0.7, 0.9, 0.5, 1), mats.panel, { p, r: [0, yaw, 0] });
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (const [dx, dy, rx, rz] of [
    [0.4, 0, 0, Math.PI / 2],
    [-0.4, 0, 0, -Math.PI / 2],
    [0, 0.5, Math.PI, 0],
    [0, -0.5, 0, 0],
  ]) {
    asm.add(bell(0.04, 0.13, 0.26, { segments: 14, wall: 0.01 }), mats.nozzle, {
      p: [p[0] + dx * c, p[1] + dy, p[2] - dx * s],
      r: [rx, yaw, rz],
    });
  }
}

/** Dish antenna on a boom pointing along +Z of its own frame. */
export function dish(asm, mats, p, r, rot = [0, 0, 0]) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    pts.push([r * u, r * 0.28 * u * u]);
  }
  asm.add(lathe(pts, { segments: 40, tile: 1.5 }), mats.panelTwo, { p, r: rot });
  const e = new THREE.Euler(...rot);
  const tip = new THREE.Vector3(0, r * 0.75, 0)
    .applyEuler(e)
    .toArray()
    .map((q, i) => q + p[i]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const rim = new THREE.Vector3(Math.cos(a) * r * 0.8, r * 0.18, Math.sin(a) * r * 0.8)
      .applyEuler(e)
      .toArray()
      .map((q, k) => q + p[k]);
    asm.add(strut(rim, tip, 0.03, 6), mats.frame);
  }
  asm.add(new THREE.SphereGeometry(r * 0.09, 12, 8), mats.frame, { p: tip });
}

/** A round pane of window glass; its texture positions are metres from the middle, plus 0.5. */
export function pane(size) {
  const g = new THREE.CircleGeometry(size, 28);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * 2 * size, 0.5 + (uv.getY(i) - 0.5) * 2 * size);
  return g;
}

/** Ring of small windows around a cylinder. */
export function windows(asm, mats, { y, r, count, size = 0.42, from = 0, sweep = Math.PI * 2 }) {
  for (let i = 0; i < count; i++) {
    const a = from + (sweep * (i + 0.5)) / count;
    const p = [Math.sin(a) * (r + 0.02), y, Math.cos(a) * (r + 0.02)];
    asm.add(new THREE.TorusGeometry(size, size * 0.18, 10, 32), mats.frame, { p, r: [0, a, 0] });
    asm.add(pane(size * 0.92), mats.window, { p, r: [0, a, 0] });
  }
}
