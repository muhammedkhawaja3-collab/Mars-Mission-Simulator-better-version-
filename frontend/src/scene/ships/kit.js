/**
 * Real space hardware, in two boxes that each share one set of textures.
 *
 * `kit`: modules of the Gateway, the station NASA and its partners designed for
 * lunar orbit, from NASA's own 3D model. At true size and in line they make the
 * crew section of the ships, and the airlock is the lander's cabin.
 *
 * `parts`: engines, crew capsule, thrusters, landing stage and legs, modelled for
 * this app after published drawings and photographs of hardware of that kind.
 *
 * `site`: what stands on the ground: the entrance of the ice house, water plant,
 * mast, solar panels and crates on Mars; stands and stairs in the assembly hall.
 *
 * Every part is one mesh in the ship's frame (nose +Y, metres).
 */
import * as THREE from 'three';
import { loadBinary, loadJson } from '../core/assets.js';

/** Height [m] at which each module of the crew section starts, from its bottom. */
export const STACK = { bus: 0, halo: 5.69, ihab: 13.62, erm: 21.3, top: 27.87 };
/** Height at which the solar wings turn [m]. */
export const WING_Y = 2.97;

/** The two boxes: name and the size of its colour picture. */
const BOXES = [
  ['kit', 4096, 3072],
  ['parts', 4096, 4096],
  ['site', 3072, 3072],
];

export class Kit {
  /**
   * @param {import('../core/Stage.js').Stage} stage
   * @param {import('./materials.js').MaterialLibrary} lib
   */
  static async load(stage, lib) {
    const { textures, tier } = stage;
    const full = tier.name === 'high';
    const kit = new Kit();
    kit.lod = tier.name === 'low' ? 1 : 0;
    kit.glass = lib.glass();
    kit.cache = new Map();
    kit.boxes = await Promise.all(
      BOXES.map(async ([name, w, h]) => {
        // Phones and tablets get the pictures at half size: a quarter of the memory.
        const size = full ? undefined : [w / 2, h / 2];
        const [meta, buffer, map, normalMap, orm] = await Promise.all([
          loadJson(`${name}.json`),
          loadBinary(`${name}_mesh.png`),
          textures.load(`${name}_color.webp`, { srgb: true, wrap: false, size }),
          textures.load(`${name}_normal.webp`, { wrap: false, size }),
          textures.load(`${name}_orm.webp`, { wrap: false, size: full ? undefined : [w / 4, h / 4] }), // prettier-ignore
        ]);
        const open = name === 'kit'; // its docking rings have cut-out struts and open shells
        const material = lib.addRim(
          new THREE.MeshStandardMaterial({
            map,
            normalMap,
            aoMap: orm,
            roughnessMap: orm,
            metalnessMap: orm,
            roughness: 1,
            metalness: 1,
            alphaTest: open ? 0.5 : 0,
            side: open ? THREE.DoubleSide : THREE.FrontSide,
            shadowSide: open ? THREE.FrontSide : THREE.BackSide,
          }),
        );
        return { parts: meta.parts, buffer, material };
      }),
    );
    return kit;
  }

  box(name) {
    const b = this.boxes.find((x) => x.parts[name]);
    if (!b) throw new Error(`No part called ${name}`);
    return b;
  }

  /** Unpacked arrays of one part. */
  arrays(name) {
    if (this.cache.has(name)) return this.cache.get(name);
    const { parts, buffer } = this.box(name);
    const m = parts[name][Math.min(this.lod, parts[name].length - 1)];
    const p = new Uint16Array(buffer, ...m.pos);
    const n = new Int8Array(buffer, ...m.nor);
    const position = new Float32Array(m.verts * 3);
    const normal = new Float32Array(m.verts * 3);
    for (let i = 0; i < m.verts; i++)
      for (let k = 0; k < 3; k++) {
        position[i * 3 + k] = m.lo[k] + p[i * 4 + k] * m.step[k];
        normal[i * 3 + k] = n[i * 4 + k] / 127;
      }
    const uv = Float32Array.from(new Uint16Array(buffer, ...m.uv), (v) => v / 65535);
    const out = { position, normal, uv, index: new Uint16Array(buffer, ...m.index) };
    this.cache.set(name, out);
    return out;
  }

  /**
   * Several parts as one geometry. Equal lists share it.
   * @param {Array<[string, THREE.Matrix4?]>} list
   */
  geometry(list) {
    const key = JSON.stringify(list.map(([n, m]) => [n, m?.elements]));
    if (this.cache.has(key)) return this.cache.get(key);
    const parts = list.map(([name, matrix]) => ({ ...this.arrays(name), matrix }));
    const count = parts.reduce((s, p) => s + p.position.length / 3, 0);
    const length = parts.reduce((s, p) => s + p.index.length, 0);
    const position = new Float32Array(count * 3);
    const normal = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const index = count > 65535 ? new Uint32Array(length) : new Uint16Array(length);
    let v = 0;
    let k = 0;
    for (const p of parts) {
      const a = new THREE.BufferAttribute(p.position.slice(), 3);
      const b = new THREE.BufferAttribute(p.normal.slice(), 3);
      if (p.matrix) {
        a.applyMatrix4(p.matrix);
        b.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(p.matrix));
      }
      position.set(a.array, v * 3);
      normal.set(b.array, v * 3);
      uv.set(p.uv, v * 2);
      for (let i = 0; i < p.index.length; i++) index[k + i] = p.index[i] + v;
      v += p.position.length / 3;
      k += p.index.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    this.cache.set(key, g);
    return g;
  }

  /**
   * Adds parts to a group, joined into as few meshes as possible. Parts with
   * windows bring their panes along.
   * @param {THREE.Object3D} group @param {Array<[string, THREE.Matrix4?]>} list
   */
  add(group, list) {
    const bins = new Map();
    const put = (material, item) =>
      bins.has(material) ? bins.get(material).push(item) : bins.set(material, [item]);
    for (const [name, matrix] of list) {
      put(this.box(name).material, [name, matrix]);
      if (this.boxes.some((b) => b.parts[`${name}Glass`]))
        put(this.glass, [`${name}Glass`, matrix]);
    }
    for (const [material, items] of bins) {
      const m = new THREE.Mesh(this.geometry(items), material);
      m.castShadow = material !== this.glass;
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }

  /** Many copies of one part, placed with setMatrixAt. */
  instances(name, count) {
    const m = new THREE.InstancedMesh(this.geometry([[name]]), this.box(name).material, count);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  /** Forgets the joined geometry of ships that are no longer shown. */
  forget() {
    for (const [key, c] of this.cache)
      if (c.isBufferGeometry) {
        c.dispose();
        this.cache.delete(key);
      }
  }

  dispose() {
    for (const c of this.cache.values()) if (c.isBufferGeometry) c.dispose();
    this.cache.clear();
    this.boxes.forEach((b) => b.material.dispose());
  }
}

/** A place for a part: metres, then turns about x, y and z. */
export const at = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'))
    .setPosition(x, y, z);
