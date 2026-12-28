/**
 * Rocks: thousands of instances of twelve stones.
 *
 * The stones were grown for this app the way rock breaks and wears: joint planes,
 * flakes knocked off the edges, layers, gas holes, grooves cut by the wind. Each
 * lies on its steadiest side. Relief and colour come from one shared sheet.
 *
 * How many of each size comes from the rock-count model fitted to landing sites
 * by Golombek & Rapp (1997): the share of ground covered by rocks wider than D is
 * k·exp(−(1.79 + 0.152/k)·D). k is the total cover, about 7 % near Jezero.
 * Small rocks are only placed where the camera can see them.
 */
import * as THREE from 'three';
import { loadBinary, loadJson } from '../core/assets.js';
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

/** The stones in the sheet: the first four are drawn at boulder size, the others are finer copies for small ones. */
const BIG = [0, 1, 2, 3];
const SMALL = [4, 5, 6, 7, 8, 9, 10, 11];
/** Side of the square around the landing site for which contact with the ground is drawn [m]. */
const CONTACT = 130;
/** Where the wind carries the sand: Jezero's strong daytime wind blows from the east-south-east. */
const LEE = Math.PI * 0.89;

export class Rocks {
  /**
   * @param {import('../core/Stage.js').Stage} stage
   * @param {import('./Terrain.js').Terrain} terrain
   * @param {{clear?: Array<[number, number, number]>, focus?: [number, number]}} [opts] clear: circles [x, y, r] kept free
   */
  static async load({ textures, tier, renderer }, terrain, opts = {}) {
    const size = tier.name === 'high' ? '' : '_2k';
    const [meta, buffer, map, normals] = await Promise.all([
      loadJson('rocks.json'),
      loadBinary('rocks_mesh.png'),
      textures.load(`rock_color${size}.webp`, { srgb: true, wrap: false }),
      textures.load(`rock_normal${size}.webp`, { wrap: false }),
    ]);
    return new Rocks(terrain, tier, { ...opts, meta, buffer, map, normals, renderer });
  }

  constructor(terrain, tier, { clear = [], focus = [0, 0], ...files }) {
    Object.assign(this, files);
    this.group = new THREE.Group();
    this.cache = new Map();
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
    this.triangles = 0;
    this.material = this.makeMaterial(terrain);
    const low = tier.name === 'low' ? 1 : 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    this.meshes = [];
    // The cameras stand within about 110 m of the landing site, so distant rocks get coarser
    // copies (`level` per size, smallest first: 0 is the finest) and no place in the shadow map.
    const zones = [
      { from: 0, to: 24, level: [1, 1, 0, 0, 0], shadow: true },
      { from: 24, to: 60, level: [2, 2, 1, 1, 0], shadow: true },
      { from: 60, to: 120, level: [3, 3, 2, 1, 1], shadow: true },
      { from: 120, to: 230, level: [3, 3, 3, 2, 2], shadow: true },
      { from: 230, to: Infinity, level: [3, 3, 3, 3, 2], shadow: false },
    ];
    const lying = [];
    list.forEach((items, k) => {
      const shapes = k > 2 ? BIG : SMALL.filter((_, i) => i % 2 === k % 2);
      zones.forEach((z) => {
        const here = items.filter(([x, y]) => {
          const far = Math.hypot(x - focus[0], y - focus[1]);
          return far >= z.from && far < z.to;
        });
        shapes.forEach((shape, s) => {
          const mine = here.filter((_, i) => i % shapes.length === s);
          if (!mine.length) return;
          const g = this.geometry(shape, Math.min(3, z.level[k] + low));
          const { height } = this.meta.rocks[shape];
          const mesh = new THREE.InstancedMesh(g, this.material, mine.length);
          mine.forEach(([x, y, D], i) => {
            const sunk = 0.06 + 0.26 * rand() ** 1.5; // how much of it is in the soil
            const tall = 0.8 + rand() * 0.35;
            q.setFromEuler(e.set((rand() - 0.5) * 0.24, (rand() - 0.5) * 0.24, rand() * 6.28));
            m.compose(
              new THREE.Vector3(
                x,
                y,
                terrain.heightAt(x, y) -
                  sunk * height * tall * D -
                  0.02 * D -
                  (x * x + y * y) / 6.779e6,
              ),
              q,
              new THREE.Vector3(D * (0.9 + rand() * 0.2), D * (0.9 + rand() * 0.2), D * tall),
            );
            mesh.setMatrixAt(i, m);
            if (D > 0.09) lying.push([x, y, D, height * tall * (1 - sunk)]);
          });
          mesh.castShadow = k > 0 && z.shadow;
          mesh.receiveShadow = true;
          mesh.computeBoundingSphere();
          this.triangles += (g.index.count / 3) * mine.length;
          this.meshes.push(mesh);
          this.group.add(mesh);
        });
      });
    });
    this.drawContact(terrain, lying, focus, tier.name === 'high' ? 2048 : 1024);
  }

  /** One stone at one level of detail: a metre wide, resting on z = 0. */
  geometry(shape, level) {
    const key = shape * 4 + level;
    if (this.cache.has(key)) return this.cache.get(key);
    const r = this.meta.rocks[shape].lods[level];
    const p = new Uint16Array(this.buffer, ...r.pos);
    const n = new Int8Array(this.buffer, ...r.nor);
    const pos = new Float32Array(r.verts * 3);
    const nor = new Float32Array(r.verts * 3);
    for (let i = 0; i < r.verts; i++)
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] = r.lo[k] + p[i * 4 + k] * r.step[k];
        nor[i * 3 + k] = n[i * 4 + k] / 127;
      }
    const uv = Float32Array.from(new Uint16Array(this.buffer, ...r.uv), (v) => v / 65535);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(this.buffer, ...r.index), 1));
    this.cache.set(key, g);
    return g;
  }

  /**
   * A picture of the ground around the landing site, seen from above: red where a
   * stone keeps the sky off the ground, green where sand has drifted in its lee.
   */
  drawContact(terrain, stones, focus, size) {
    const [x0, y0] = [focus[0] - CONTACT / 2, focus[1] - CONTACT / 2];
    const near = stones.filter(
      ([x, y]) => Math.max(Math.abs(x - focus[0]), Math.abs(y - focus[1])) < CONTACT / 2,
    );
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('stone', new THREE.InstancedBufferAttribute(new Float32Array(near.flat()), 4));
    g.instanceCount = near.length;
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: { uBox: { value: new THREE.Vector4(x0, y0, 1 / CONTACT, 1 / CONTACT) } },
      vertexShader: `in vec4 stone; uniform vec4 uBox; out vec2 vP; out float vTall;
        void main(){ vP = position.xy * 3.2; vTall = stone.w; vec2 w = stone.xy + position.xy * stone.z * 1.6; gl_Position = vec4((w - uBox.xy) * uBox.zw * 2. - 1., 0., 1.); }`,
      // vP: 1 = one stone width from its middle.
      fragmentShader: `precision highp float; in vec2 vP; in float vTall; out vec4 o;
        void main(){ float r = length(vP); float near_ = smoothstep(.44 + .75 * vTall, .36, r); vec2 lee = vec2(${Math.cos(LEE).toFixed(4)}, ${Math.sin(LEE).toFixed(4)});
          float along = dot(vP, lee), side = abs(dot(vP, vec2(-lee.y, lee.x))); float tail = smoothstep(.46 * (1. - along / 3.1), 0., side) * smoothstep(-.1, .35, along) * smoothstep(3.1, .9, along);
          o = vec4(near_, max(tail * smoothstep(.12, .4, vTall), .8 * smoothstep(.72, .42, r)), 0., 1.); }`,
    });
    const target = new THREE.WebGLRenderTarget(size, size, {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
    });
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    const before = this.renderer.getRenderTarget();
    const color = this.renderer.getClearColor(new THREE.Color());
    const alpha = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(scene, new THREE.Camera());
    this.renderer.setRenderTarget(before);
    this.renderer.setClearColor(color, alpha);
    g.dispose();
    material.dispose();
    this.contact = target;
    terrain.contact.map.value = target.texture;
    terrain.contact.box.value.set(x0, y0, 1 / CONTACT, 1 / CONTACT);
  }

  makeMaterial(terrain) {
    const mat = new THREE.MeshStandardMaterial({
      map: this.map,
      roughness: 0.92,
      metalness: 0,
    });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, terrain.visUniforms, { tStone: { value: this.normals } });
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vW, vL, vTx, vTy, vTz; varying float vId;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vId = fract(instanceMatrix[3].x * 7.13 + instanceMatrix[3].y * 3.71); vL = position; vW = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
          vTx = instanceMatrix[0].xyz / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz); vTy = instanceMatrix[1].xyz / dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz); vTz = instanceMatrix[2].xyz / dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz);`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vW, vL, vTx, vTy, vTz; varying float vId; uniform sampler2D tStone; ${NOISE} ${SUN_VIS}`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 carved = texture2D(tStone, vMapUv).xyz * 2. - 1.; vec3 stoneN = normalize(vTx * carved.x + vTy * carved.y + vTz * carved.z);
          vec3 q = vW * 2.3 + vId * 31.; float n = fbm3(q, 3); diffuseColor.rgb *= mix(vec3(1.08, 1.08, 1.10), vec3(1.72, 1.50, 1.32), fract(vId * 9.7)) * (.86 + .28 * n);
          float up = smoothstep(.45, .97, stoneN.z + (n - .5) * .6) * (.42 + .55 * fract(vId * 5.7));                 // dust settles on top
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.29, .172, .098), up * .8);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.25, .150, .088), .60 * smoothstep(.26, .02, vL.z + (n - .5) * .16));   // and clings to the foot`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          'normal = normalize((viewMatrix * vec4(stoneN, 0.)).xyz);',
        )
        .replace('#include <lights_fragment_begin>', sunLightChunk('sunVisibility(vW.xy)'))
        .replace(
          '#include <aomap_fragment>',
          'reflectedLight.indirectDiffuse = mix(vec3(dot(reflectedLight.indirectDiffuse, vec3(.3, .6, .1))), reflectedLight.indirectDiffuse, .5) * 1.25 * (.45 + .55 * smoothstep(-.02, .34, vL.z));\n#include <aomap_fragment>',
        );
    };
    return mat;
  }

  dispose() {
    this.meshes.forEach((m) => m.dispose());
    this.cache.forEach((g) => g.dispose());
    this.contact.dispose();
    this.material.dispose();
  }
}
