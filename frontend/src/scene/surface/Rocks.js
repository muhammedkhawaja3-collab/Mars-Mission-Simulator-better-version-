/**
 * Rocks: thousands of instances of a few sculpted shapes.
 *
 * How many of each size comes from the rock-count model fitted to landing sites
 * by Golombek & Rapp (1997): the share of ground covered by rocks wider than D is
 * k·exp(−(1.79 + 0.152/k)·D). k is the total cover, about 7 % near Jezero.
 * Small rocks are only placed where the camera can see them.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE } from '../core/glsl.js';
import { SUN_VIS, sunLightChunk } from './Terrain.js';

/** Fraction of the ground covered by rocks. */
export const ROCK_COVER = 0.07;

/** Rocks per m² with a diameter of at least d metres. */
export function rocksPerSquareMetre(d, k = ROCK_COVER) {
  const q = 1.79 + 0.152 / k;
  let n = 0;
  const steps = 400;
  const top = 3;
  for (let i = 0; i < steps; i++) {
    // dN = 4/π · k·q·e^(−qD) / D² dD, on a log grid
    const a = d * (top / d) ** (i / steps);
    const b = d * (top / d) ** ((i + 1) / steps);
    const m = Math.sqrt(a * b);
    n += ((4 / Math.PI) * k * q * Math.exp(-q * m) * (b - a)) / (m * m);
  }
  return n;
}

const mulberry = (seed) => () => {
  let t = (seed += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** One rock: a ball cut by random planes, then roughened. Unit diameter, sitting partly buried. */
function rockGeometry(rand, detail) {
  let g = new THREE.IcosahedronGeometry(0.5, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  const cuts = Array.from({ length: 13 }, () => ({
    n: new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 1.7 - 0.85).normalize(),
    d: 0.2 + rand() * 0.2,
  }));
  const stretch = [0.8 + rand() * 0.45, 0.7 + rand() * 0.35, 0.5 + rand() * 0.35];
  const v = new THREE.Vector3();
  const waves = Array.from({ length: 7 }, (_, i) => ({
    k: new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).multiplyScalar(
      4 + i * 3.4,
    ),
    a: 0.017 / (1 + i * 0.6),
    f: rand() * 6.28,
  }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const c of cuts) {
      const e = v.dot(c.n) - c.d;
      if (e > 0) v.addScaledVector(c.n, -e);
    }
    let bump = 0;
    for (const w of waves) bump += w.a * Math.sin(v.dot(w.k) * 2 + w.f);
    v.multiplyScalar(1 + bump);
    p.setXYZ(i, v.x * stretch[0], v.y * stretch[1], v.z * stretch[2] + 0.16 * stretch[2]);
  }
  g.computeVertexNormals();
  return g;
}

export class Rocks {
  /**
   * @param {import('./Terrain.js').Terrain} terrain
   * @param {{rocks:number, name:string}} tier
   * @param {{clear?: Array<[number, number, number]>, focus?: [number, number]}} [opts] clear: circles [x, y, r] kept free
   */
  constructor(terrain, tier, { clear = [], focus = [0, 0] } = {}) {
    this.group = new THREE.Group();
    const rand = mulberry(20210218); // the day Perseverance landed near here
    const rings = [
      // [smallest diameter, outer radius]: where each size starts to matter
      { d: 0.05, D: 0.11, r: 11 },
      { d: 0.11, D: 0.24, r: 34 },
      { d: 0.24, D: 0.55, r: 95 },
      { d: 0.55, D: 1.1, r: 260 },
      { d: 1.1, D: 2.6, r: 700 },
    ];
    const budget = tier.rocks;
    const want = rings.map(
      (q) => (rocksPerSquareMetre(q.d) - rocksPerSquareMetre(q.D)) * Math.PI * q.r * q.r,
    );
    const total = want.reduce((a, b) => a + b, 0);
    const shrink = Math.min(1, budget / total); // fewer rocks: pull the circles in, keep the density true
    const list = rings.map(() => []);
    rings.forEach((q, k) => {
      const R = q.r * Math.sqrt(shrink);
      const n = Math.round(want[k] * shrink);
      for (let i = 0; i < n; i++) {
        const a = rand() * Math.PI * 2;
        const rr = R * Math.sqrt(rand());
        const x = focus[0] + Math.cos(a) * rr;
        const y = focus[1] + Math.sin(a) * rr;
        // Sizes follow the same law inside the bin (inverse-square, tilted by the exponential).
        let D;
        do {
          const u = rand();
          D = 1 / (1 / q.d + u * (1 / q.D - 1 / q.d));
        } while (rand() > Math.exp(-3.96 * (D - q.d)));
        if (clear.some(([cx, cy, cr]) => Math.hypot(x - cx, y - cy) < cr + D)) continue;
        list[k].push([x, y, D]);
      }
    });
    this.count = list.reduce((a, l) => a + l.length, 0);
    const low = tier.name === 'low';
    const detail = low ? [1, 1, 2, 3, 4] : [1, 2, 3, 7, 10];
    this.material = this.makeMaterial(terrain);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    this.meshes = [];
    // The cameras stand within about 110 m of the landing site, so distant rocks need fewer
    // triangles (`detail` per size, smallest first) and no place in the shadow map.
    const zones = [
      { from: 0, to: 60, detail: [9, 9, 9, 9, 10], shadow: true },
      { from: 60, to: 120, detail: [1, 1, 2, 5, 8], shadow: true },
      { from: 120, to: 230, detail: [1, 1, 1, 3, 3], shadow: true },
      { from: 230, to: Infinity, detail: [1, 1, 1, 2, 2], shadow: false },
    ];
    const jobs = list.flatMap((items, k) =>
      zones.map((z) => ({
        k,
        z,
        items: items.filter(([x, y]) => {
          const far = Math.hypot(x - focus[0], y - focus[1]);
          return far >= z.from && far < z.to;
        }),
      })),
    );
    jobs.forEach(({ items, k, z }) => {
      const shapes = k > 2 ? 4 : 3;
      for (let s = 0; s < shapes; s++) {
        const mine = items.filter((_, i) => i % shapes === s);
        if (!mine.length) continue;
        const g = rockGeometry(rand, Math.min(detail[k], z.detail[k]));
        const mesh = new THREE.InstancedMesh(g, this.material, mine.length);
        mine.forEach(([x, y, D], i) => {
          const h = terrain.heightAt(x, y);
          q.setFromEuler(e.set((rand() - 0.5) * 0.5, (rand() - 0.5) * 0.5, rand() * 6.28));
          m.compose(
            new THREE.Vector3(x, y, h - D * 0.05 - (x * x + y * y) / 6.779e6),
            q,
            new THREE.Vector3(D, D, D * (0.75 + rand() * 0.5)),
          );
          mesh.setMatrixAt(i, m);
        });
        mesh.castShadow = k > 0 && z.shadow;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        this.meshes.push(mesh);
        this.group.add(mesh);
      }
    });
  }

  makeMaterial(terrain) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, terrain.visUniforms);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vW, vWn, vL; varying float vId;',
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvId = fract(instanceMatrix[3].x * 7.13 + instanceMatrix[3].y * 3.71); vL = position; vW = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz; vWn = normalize(mat3(instanceMatrix) * normal);',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vW, vWn, vL; varying float vId; ${NOISE} ${SUN_VIS}
          float bumps(vec3 q){ return fbm3(q * 5., 4) * .7 + .3 * smoothstep(.5, .75, vnoise3(q * 23.)); }`,
        )
        .replace(
          '#include <color_fragment>',
          `
          float scale = 1. / max(1e-3, length(dFdx(vW)) + length(dFdy(vW)));
          vec3 q = vW + vId * 31.; float n = fbm3(q * 2.3, 4), fine = bumps(q);
          vec3 basalt = mix(vec3(.128, .104, .092), vec3(.25, .175, .125), vId) * (.65 + .7 * n);
          vec3 coat = vec3(.32, .19, .108);
          float up = smoothstep(.25, .95, vWn.z + (n - .5) * .7) * (.35 + .45 * fract(vId * 5.7));       // dust settles on top
          diffuseColor.rgb = mix(basalt * (.75 + .5 * fine), coat, up * .75);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.21, .128, .08), .55 * smoothstep(.12, -.02, vL.z));    // and drifts against the base`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
          float e = .012; vec3 gN = vec3(bumps(q + vec3(e,0,0)), bumps(q + vec3(0,e,0)), bumps(q + vec3(0,0,e))) - fine;
          normal = normalize(normal - (viewMatrix * vec4(gN, 0.)).xyz * 3.2 * smoothstep(20., 240., scale));`,
        )
        .replace('#include <lights_fragment_begin>', sunLightChunk('sunVisibility(vW.xy)'))
        .replace(
          '#include <aomap_fragment>',
          'reflectedLight.indirectDiffuse = mix(vec3(dot(reflectedLight.indirectDiffuse, vec3(.3, .6, .1))), reflectedLight.indirectDiffuse, .5) * 1.25;\n#include <aomap_fragment>',
        );
    };
    return mat;
  }

  dispose() {
    this.meshes.forEach((m) => {
      m.geometry.dispose();
      m.dispose();
    });
    this.material.dispose();
  }
}
