/**
 * The ground at Jezero Crater.
 *
 * Shape: geometry clipmaps (Losasso & Hoppe 2004). Square rings of triangles
 * follow the camera, each twice as coarse as the one inside it, and read their
 * height from NASA/USGS survey data: 1 m per pixel by the landing site, 30 m
 * across the crater, 230 m out to 150 km. Ring edges slide into the next
 * ring's grid, so there are no gaps or pops.
 *
 * Look: sand, gravel and bedrock textures are mixed by slope and by how bright
 * the ground is in the orbital photos (texture splatting). Hills cast real
 * shadows, and distant ground fades into the dusty air.
 *
 * Frame: metres, x east, y north, z up, origin at the landing site.
 */
import * as THREE from 'three';
import { loadHeights, loadJson } from '../core/assets.js';
import { ATMOSPHERE, FULLSCREEN, NOISE } from '../core/glsl.js';
import { MAP_INK } from '../core/mapInk.js';
import { GROUND_TILE, RELIEF, loadGround } from './ground.js';
import { CAUSTICS } from './IceHome.js';

/** Finest triangle size [m]. */
const S0 = 0.2;
/** Rings whose half-width is at most this are drawn with the ship (metre-scale depth); the rest go behind. */
export const NEAR_REACH = 420;

const HEIGHTS = /* glsl */ `
uniform highp sampler2D tHPad, tHNear, tHMid, tHFar; uniform vec4 bPad, bNear, bMid, bFar; // west edge, north edge, 1/width, 1/height
vec2 spot(vec4 b, vec2 p){ return vec2(p.x - b.x, b.y - p.y) * b.zw; }                      // 0–1 from the north-west corner
float within(vec4 b, vec2 p, float m){ vec2 u = spot(b, p); vec2 e = min(u, 1. - u) / b.zw; return smoothstep(0., m, min(e.x, e.y)); }
float hAt(highp sampler2D t, vec4 b, vec2 p){
  vec2 s = vec2(textureSize(t, 0)), q = clamp(spot(b, p) * s - .5, vec2(0.), s - 1.001); ivec2 i = ivec2(q); vec2 f = q - vec2(i);
  return mix(mix(texelFetch(t, i, 0).r, texelFetch(t, i + ivec2(1,0), 0).r, f.x), mix(texelFetch(t, i + ivec2(0,1), 0).r, texelFetch(t, i + ivec2(1,1), 0).r, f.x), f.y);
}
float height(vec2 p){
  float a = within(bPad, p, 90.); if (a >= 1.) return hAt(tHPad, bPad, p);
  float b = within(bNear, p, 420.), h;
  if (b < 1.) { float c = within(bMid, p, 3200.); h = c < 1. ? hAt(tHFar, bFar, p) : 0.; if (c > 0.) h = mix(h, hAt(tHMid, bMid, p), c); }
  if (b > 0.) h = mix(h, hAt(tHNear, bNear, p), b);
  return a > 0. ? mix(h, hAt(tHPad, bPad, p), a) : h;
}
`;
/** Terrain sun visibility, shared with the rocks. */
export const SUN_VIS = /* glsl */ `
uniform sampler2D tVisNear, tVisMid; uniform vec4 vbNear, vbMid;
float sunVisibility(vec2 p){
  vec2 u = vec2(p.x - vbNear.x, vbNear.y - p.y) * vbNear.zw, m = vec2(p.x - vbMid.x, vbMid.y - p.y) * vbMid.zw;
  vec2 e = min(u, 1. - u); float k = smoothstep(0., .04, min(e.x, e.y)); float far = texture(tVisMid, vec2(m.x, 1. - m.y)).r;
  vec2 em = min(m, 1. - m); far = mix(1., far, smoothstep(0., .03, min(em.x, em.y)));
  return k > 0. ? mix(far, texture(tVisNear, vec2(u.x, 1. - u.y)).r, k) : far;
}
`;
/** Puts the terrain's own shadow on the first directional light (the Sun). */
export const sunLightChunk = (expression) =>
  THREE.ShaderChunk.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    `getDirectionalLightInfo( directionalLight, directLight );\n    if (UNROLLED_LOOP_INDEX == 0) directLight.color *= ${expression};`,
  );

const GROUND = /* glsl */ `
uniform sampler2D tPad, tNear, tMid, tFar, tSand, tSandN, tGravel, tGravelN, tSlab, tSlabN;
uniform sampler2D tContact; uniform vec4 uContact, uBlast[3]; uniform vec3 uSunAt;
vec2 img(vec4 b, vec2 p){ vec2 u = spot(b, p); return vec2(u.x, 1. - u.y); }
vec2 slopeOf(vec3 t){ vec2 r = t.rg * 2. - 1.; return sign(r) * r * r; }
const mat2 TURN = mat2(.8253, .5646, -.5646, .8253);
const float WIDE = 2.37;
vec2 tiltOf(vec2 rg){ vec2 n = rg * 2. - 1.; return n / sqrt(max(.12, 1. - dot(n, n))); }
struct Layer { vec3 color; vec2 tilt; float h, wide; };
/**
 * One ground tile, sampled at two sizes and angles so the tiling does not show.
 * Where they meet, the higher surface wins, as with real stones lying on soil.
 */
Layer layer(sampler2D c, sampler2D n, vec2 p, float k){
  vec2 ua = p / ${GROUND_TILE}.0, ub = TURN * p / (${GROUND_TILE}.0 * WIDE) + .37; vec3 a = texture(n, ua).rgb, b = texture(n, ub).rgb;
  k = smoothstep(.42, .58, k + (b.b - a.b) * .5);
  Layer o; o.color = mix(texture(c, ua).rgb, texture(c, ub).rgb, k); o.tilt = mix(tiltOf(a.rg), tiltOf(b.rg) * TURN, k); o.h = mix(a.b, b.b, k); o.wide = k; return o;
}
#ifdef RELIEF_SHADOW
/** Shadows that pebbles, ripples and slabs throw on the ground: the relief is followed towards the Sun. */
float thrown(sampler2D n, vec2 p, float wide, float relief, float h0, float lod){
  float size = ${GROUND_TILE}.0 * mix(1., WIDE, wide), flat_ = max(1e-3, length(uSunAt.xy)), rise = uSunAt.z / flat_; vec2 d = uSunAt.xy / flat_, u = p / size; d /= size;
  if (wide > .5) { u = TURN * p / size + .37; d = TURN * d; }
  relief *= size / ${GROUND_TILE}.0; float z0 = h0 * relief, m = 0., t = .006 * size;
  for (int i = 0; i < 9; i++) { float z = textureLod(n, u + d * t, lod).b * relief; m = max(m, (z - z0 - t * rise) / (.0012 + t * .012)); t *= 1.62; if (z0 + t * rise > relief) break; }
  return 1. - smoothstep(0., 1., m);
}
#endif
struct Ground { vec3 color; vec3 normal; float rough, shade, open; };
Ground groundAt(vec2 p, float dist){
  float kn = within(bNear, p, 420.), km = within(bMid, p, 3200.), kp = within(bPad, p, 90.);
  vec3 g = texture(tFar, img(bFar, p)).rgb;
  vec2 slope = slopeOf(g); float bright = g.b;
  if (km > 0.) { vec3 m = texture(tMid, img(bMid, p)).rgb; slope = mix(slope, slopeOf(m), km); bright = mix(bright, m.b, km); }
  if (kn > 0.) { vec3 m = texture(tNear, img(bNear, p)).rgb; slope = mix(slope, slopeOf(m), kn); bright = mix(bright, m.b, kn); }
  if (kp > 0.) bright = mix(bright, mix(bright, texture(tPad, img(bPad, p)).r, .7), kp);
  float steep = length(slope);
  // Broad patches, finer than the photos but larger than the tiles.
  float n1 = fbm(p * .021, 5), n2 = fbm(p * .19 + 40., 4), n3 = vnoise(p * .9);
  float rockW = smoothstep(.46, .72, bright * .9 + (n1 - .5) * .95 + (n2 - .5) * .75 + steep * .8);
  float sandW = smoothstep(.5, .3, bright + (n1 - .5) * .7 + (n2 - .5) * .5) * smoothstep(.5, .16, steep);
  Layer s = layer(tSand, tSandN, p, n2), v = layer(tGravel, tGravelN, p, n3), r = layer(tSlab, tSlabN, p, n1 * .6 + n2 * .4);
  // Height blend: the higher material pokes through at the border.
  float ws = sandW + s.h * .30, wr = rockW + r.h * .55, wv = .42 + v.h * .45, top = max(ws, max(wr, wv)) - .14;
  ws = max(ws - top, 0.); wr = max(wr - top, 0.); wv = max(wv - top, 0.); float sum = ws + wr + wv; ws /= sum; wr /= sum; wv /= sum;
  vec2 tilt = s.tilt * ws + v.tilt * wv + r.tilt * wr;
  // Stones too small or too far to be drawn as objects still catch the light.
  float mid = smoothstep(14., 90., dist) * smoothstep(1400., 500., dist); vec3 c = s.color * ws + v.color * wv + r.color * wr;
  if (mid > 0.) { vec2 q = TURN * p / 27.; tilt += tiltOf(texture(tGravelN, q).rg) * .8 * mid * (1. - ws); c = mix(c, texture(tGravel, q).rgb, .35 * mid * (1. - ws)); }
  float close = smoothstep(26., 9., dist); Ground o; o.shade = 1.; o.open = 1.;
#ifdef RELIEF_SHADOW
  if (close > 0. && uSunAt.z > .004) {
    float lod = max(0., log2(max(length(dFdx(p)), length(dFdy(p))) * ${(2048 / 3).toFixed(1)}));
    float sh = wv > max(ws, wr) ? thrown(tGravelN, p, step(.5, v.wide), ${RELIEF.gravel.toFixed(3)}, v.h, lod) : ws > wr ? thrown(tSandN, p, step(.5, s.wide), ${RELIEF.sand.toFixed(3)}, s.h, lod) : thrown(tSlabN, p, step(.5, r.wide), ${RELIEF.slab.toFixed(3)}, r.h, lod);
    o.shade = mix(1., sh, close * .92);
  }
#endif
  vec3 dust = vec3(.30, .178, .101);
  float settled = smoothstep(.38, .72, bright * .7 + n1 * .5 + (n2 - .5) * .4) * (.55 - .3 * ws);
  // Under a landing ship the exhaust blows the dust away in streaks and leaves darker, coarser soil.
  float swept = 0.;
  for (int i = 0; i < 3; i++) if (uBlast[i].w > 0.) { vec2 d = p - uBlast[i].xy; float q = length(d) / uBlast[i].z; if (q < 1.6) { float a = atan(d.y, d.x); float ray = vnoise(vec2(a * 9.549, q * 1.7 + float(i) * 7.)) * .55 + vnoise(vec2(a * 28.65, q * 3.1)) * .45; swept = max(swept, uBlast[i].w * smoothstep(1.25, .12, q + (ray - .5) * 1.1)); } }
  settled *= 1. - swept; c = mix(c, dust, settled); c *= mix(vec3(1.), vec3(.70, .72, .75), swept);
  // Sand drifts against the stones; little light gets in between stone and ground.
  vec2 cu = (p - uContact.xy) * uContact.zw;
  if (uContact.z > 0. && all(greaterThan(cu, vec2(0.))) && all(lessThan(cu, vec2(1.)))) { vec2 k = texture(tContact, cu).rg; c = mix(c, dust * .86, min(1., k.g) * .62 * (1. - swept)); tilt *= 1. - .6 * min(1., k.g); o.open = 1. - .62 * k.r; }
  c *= mix(.66, 1.36, clamp(bright, 0., 1.)) * (.92 + .16 * n3);
  o.color = c; o.rough = .96; o.normal = normalize(vec3(-slope - tilt * .92, 1.)); return o;
}
`;

/** Map lines on the ground: metres east and north of the site become degrees. */
const inkOnGround = ({ lat, lon, elevation, cosLat }) => /* glsl */ `
  { float h = (vPos.z + ${elevation.toFixed(1)}) * .001; vec2 d = vPos.xy / vec2(${(59157.9 * cosLat).toFixed(1)}, 59157.9), g = vec2(${lon.toFixed(5)}, ${lat.toFixed(5)}) + d;
    // Degrees from the site keep enough digits for fine grid lines.
    vec2 w = vec2(length(vec2(dFdx(d.x), dFdy(d.x))), length(vec2(dFdx(d.y), dFdy(d.y))));
    diffuseColor.rgb = inked(diffuseColor.rgb, h, length(vec2(dFdx(h), dFdy(h))), g, w); }`;

export class Terrain {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {import('../core/quality.js').TIERS['low']} tier
   * @param {object} air Uniforms of the Mars Planet, so ground haze and sky always agree.
   * @param {{map?: boolean}} [o] map: takes height colours, contour lines and grid from the planet
   */
  constructor(renderer, tier, air, { map = false } = {}) {
    this.renderer = renderer;
    this.tier = tier;
    this.N = tier.grid; // cells across one ring (a multiple of 4)
    this.air = air;
    this.map = map;
    this.near = new THREE.Group();
    this.far = new THREE.Group();
    this.sun = new THREE.Vector3();
  }

  /** @param {import('../core/assets.js').Textures} textures */
  async load(textures) {
    const meta = await loadJson('jezero.json');
    const L = meta.levels;
    this.meta = meta;
    const names = ['pad', 'near', 'mid', 'far'];
    const [heights, images, ground] = await Promise.all([
      Promise.all(names.map((n) => loadHeights(`jezero_${n}_h.png`, L[n].hlo, L[n].hstep))),
      Promise.all(
        names.map((n) => textures.load(`jezero_${n}.jpg`, { wrap: false, gray: n === 'pad' })),
      ),
      loadGround(textures, this.tier),
    ]);
    this.boxes = {};
    this.heights = {};
    this.uniforms = { uRingMin: { value: 0 } };
    names.forEach((n, i) => {
      const { w, h, cx, cy } = L[n];
      const key = n[0].toUpperCase() + n.slice(1);
      const box = new THREE.Vector4(cx - w / 2, cy + h / 2, 1 / w, 1 / h);
      const t = new THREE.DataTexture(
        heights[i].data,
        heights[i].width,
        heights[i].height,
        THREE.RedFormat,
        THREE.FloatType,
      );
      t.internalFormat = 'R32F';
      t.needsUpdate = true;
      this.boxes[n] = box;
      this.heights[n] = { ...heights[i], box, texture: t };
      this.uniforms[`tH${key}`] = { value: t };
      this.uniforms[`t${key}`] = { value: images[i] };
      this.uniforms[`b${key}`] = { value: box };
    });
    /** Ships that have landed: x, y, radius the exhaust reached, how much it blew away. */
    this.blast = { value: [0, 1, 2].map(() => new THREE.Vector4()) };
    /** Where stones touch the ground (see Rocks): picture, and its west edge, south edge, 1/width, 1/height. */
    this.contact = { map: { value: null }, box: { value: new THREE.Vector4() } };
    this.sunAt = { value: new THREE.Vector3(0, 0, 1) };
    Object.assign(this.uniforms, ground, {
      uBlast: this.blast,
      tContact: this.contact.map,
      uContact: this.contact.box,
      uSunAt: this.sunAt,
    });
    this.setupVisibility();
    this.setupMeshes();
    return this;
  }

  /** Ground height [m] at a point, from the finest survey that covers it. */
  heightAt(x, y) {
    const pick = (n, margin) => {
      const { box: b, data, width: W, height: H } = this.heights[n];
      const u = (x - b.x) * b.z;
      const v = (b.y - y) * b.w;
      const e = Math.min(Math.min(u, 1 - u) / b.z, Math.min(v, 1 - v) / b.w);
      const k = THREE.MathUtils.smoothstep(e, 0, margin);
      if (k <= 0) return [0, 0];
      const px = THREE.MathUtils.clamp(u * W - 0.5, 0, W - 1.001);
      const py = THREE.MathUtils.clamp(v * H - 0.5, 0, H - 1.001);
      const i = Math.floor(px);
      const j = Math.floor(py);
      const f = px - i;
      const g = py - j;
      const at = (a, c) => data[c * W + a];
      return [
        k,
        (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) +
          (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g,
      ];
    };
    let h = 0;
    for (const [n, m] of [
      ['far', 1],
      ['mid', 3200],
      ['near', 420],
      ['pad', 90],
    ]) {
      const [k, q] = pick(n, m);
      h = h * (1 - k) + q * k;
    }
    return h;
  }

  /** How much of the Sun's disc a point can see past the hills (0–1). */
  sunSeenFrom(x, y, z, sun = this.sun) {
    const flat = Math.hypot(sun.x, sun.y);
    if (flat < 1e-4) return 1;
    const tan = sun.z / flat;
    let margin = 1;
    for (let t = 3; t < 14000; t *= 1.11)
      margin = Math.min(
        margin,
        (z +
          tan * t -
          (this.heightAt(x + (sun.x / flat) * t, y + (sun.y / flat) * t) - (t * t) / 6.78e6)) /
          t,
      );
    return THREE.MathUtils.smoothstep(margin, -0.0031, 0.0031);
  }

  /** Bakes hill shadows into two small maps; redone only when the Sun has moved. */
  setupVisibility() {
    const low = this.tier.name === 'low';
    const make = (w, h) =>
      new THREE.WebGLRenderTarget(w, h, {
        format: THREE.RedFormat,
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });
    this.vis = {
      near: make(low ? 768 : 1536, low ? 540 : 1080),
      mid: make(low ? 384 : 768, low ? 384 : 768),
    };
    this.visMaterial = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN,
      depthTest: false,
      depthWrite: false,
      defines: { STEPS: low ? 30 : 52 },
      uniforms: {
        ...this.uniforms,
        uBox: { value: new THREE.Vector4() },
        uSun: { value: new THREE.Vector3(0, 0, 1) },
        uStart: { value: 3 },
        uGrow: { value: 1.17 },
      },
      fragmentShader: `precision highp float; in vec2 vUv; out vec4 o; uniform vec4 uBox; uniform vec3 uSun; uniform float uStart, uGrow; ${HEIGHTS}
        void main(){
          vec2 p = vec2(uBox.x + vUv.x / uBox.z, uBox.y - (1. - vUv.y) / uBox.w), d = uSun.xy / max(1e-4, length(uSun.xy)); float tanA = uSun.z / max(1e-4, length(uSun.xy));
          float h0 = height(p) + .12 * uStart, t = uStart, m = 1.;
          for (int i = 0; i < STEPS; i++) { m = min(m, (h0 + tanA * t - height(p + d * t) + t * t / 6.78e6) / t); t *= uGrow; }
          o = vec4(smoothstep(-.0031, .0031, m)); }`,
    });
    const v = this.boxes;
    this.visUniforms = {
      tVisNear: { value: this.vis.near.texture },
      tVisMid: { value: this.vis.mid.texture },
      vbNear: { value: v.near },
      vbMid: { value: v.mid },
    };
    this.quad = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(9), 3),
      ),
      this.visMaterial,
    );
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  bakeVisibility(sun) {
    const u = this.visMaterial.uniforms;
    const before = this.renderer.getRenderTarget();
    u.uSun.value.copy(sun);
    const n = this.tier.name === 'low' ? 30 : 52;
    for (const [k, start, end] of [
      ['near', 3, 5000],
      ['mid', 40, 22000],
    ]) {
      u.uBox.value.copy(this.boxes[k]);
      u.uStart.value = start;
      u.uGrow.value = (end / start) ** (1 / n);
      this.renderer.setRenderTarget(this.vis[k]);
      this.renderer.render(this.quadScene, this.quadCamera);
    }
    this.renderer.setRenderTarget(before);
  }

  ringGeometry(hole) {
    const N = this.N;
    const half = N / 2;
    const inner = hole ? N / 4 - 2 : -1;
    const ids = new Int32Array((N + 1) * (N + 1)).fill(-1);
    const pos = [];
    const index = [];
    const vert = (i, j) => {
      const k = j * (N + 1) + i;
      if (ids[k] < 0) {
        ids[k] = pos.length / 3;
        pos.push(i - half, j - half, 0);
      }
      return ids[k];
    };
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = i - half;
        const y = j - half;
        if (hole && x >= -inner && x < inner && y >= -inner && y < inner) continue;
        const a = vert(i, j);
        const b = vert(i + 1, j);
        const c = vert(i, j + 1);
        const d = vert(i + 1, j + 1);
        if ((i + j) % 2) index.push(a, b, c, b, d, c);
        else index.push(a, b, d, a, d, c);
      }
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute(
      'normal',
      new THREE.BufferAttribute(
        new Float32Array(pos.length).map((_, i) => (i % 3 === 2 ? 1 : 0)),
        3,
      ),
    );
    g.setIndex(index);
    g.setAttribute('ring', new THREE.InstancedBufferAttribute(new Float32Array(4 * 16), 4));
    g.setAttribute('gap', new THREE.InstancedBufferAttribute(new Float32Array(4 * 16), 4));
    g.instanceCount = 0;
    return g;
  }

  material(fade) {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0,
      transparent: fade,
    });
    if (!fade && this.tier.name !== 'low') m.defines.RELIEF_SHADOW = '';
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, this.visUniforms, this.air, {
        uEye: this.eye,
        uHome: this.home,
        uClock: this.clock,
      });
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\n${HEIGHTS}\nattribute vec4 ring, gap; uniform vec3 uEye; varying vec3 vPos, vAirL, vAirT; varying vec4 vGap; ${ATMOSPHERE}`,
        )
        .replace(
          '#include <begin_vertex>',
          `
          float cell = ring.z; vec2 w = ring.xy + position.xy * cell, off = abs(w - uEye.xy) / (cell * ${(this.N / 2).toFixed(1)});
          float slide = smoothstep(.72, .92, max(off.x, off.y)); w -= mod(position.xy + 4096., 2.) * cell * slide;   // odd vertices slide onto the coarser grid
          float z = height(w); vPos = vec3(w, z); vGap = gap;
          vec3 transformed = vec3(w, z - dot(w, w) / 6.779e6);                                                          // Mars is round
          vec3 o = vec3(0., 0., uRadius) + uEye * .001, dv = (transformed - uEye) * .001; float far = length(dv); vAirT = vec3(1.); vAirL = vec3(0.);
          if (far > .05) vAirL = scatter(o, dv / far, 0., far, uSunDir, 5, .5, vAirT);`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vPos, vAirL, vAirT; varying vec4 vGap; uniform vec3 uEye; uniform vec4 uHome; uniform float uClock; ${NOISE} ${HEIGHTS} ${SUN_VIS} ${GROUND} ${CAUSTICS} ${this.map ? MAP_INK : ''}`,
        )
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
          if (vGap.x < vGap.z && all(greaterThan(vPos.xy, vGap.xy)) && all(lessThan(vPos.xy, vGap.zw))) discard;`,
        )
        .replace(
          '#include <color_fragment>',
          `Ground ground = groundAt(vPos.xy, length(vPos - uEye)); diffuseColor.rgb = ground.color; ${this.map ? inkOnGround(this.meta.site) : ''} ${fade ? 'diffuseColor.a = within(bFar, vPos.xy, 26000.);' : ''}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          'normal = normalize((viewMatrix * vec4(ground.normal, 0.)).xyz);',
        )
        .replace(
          '#include <lights_fragment_begin>',
          sunLightChunk('sunVisibility(vPos.xy) * ground.shade'),
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            { float back = max(0., dot(geometryViewDir, directionalLights[0].direction)); reflectedLight.directDiffuse *= .86 + .5 * pow(back, 9.); } // dusty ground brightens around your own shadow
          #endif`,
        )
        .replace(
          '#include <aomap_fragment>',
          'reflectedLight.indirectDiffuse = mix(vec3(dot(reflectedLight.indirectDiffuse, vec3(.3, .6, .1))), reflectedLight.indirectDiffuse, .5) * 1.25 * ground.open; reflectedLight.directDiffuse *= mix(1., ground.open, .45);\n#include <aomap_fragment>',
        )
        .replace(
          '#include <opaque_fragment>',
          `if (uHome.w > 0.) { float r = length(vPos.xy - uHome.xy); if (r < uHome.z * 5.) { float gap = max(0., r - uHome.z) + .5; vec3 warm = mix(vec3(.75, .8, .8), vec3(1., .66, .38), smoothstep(0., 7., gap)); outgoingLight += diffuseColor.rgb * warm * uHome.w * (.55 + .9 * ripples(vPos.xy * 1.05, uClock * .9) * smoothstep(11., 1., gap)) / (1. + gap * gap * .14); } }
          outgoingLight = outgoingLight * vAirT + vAirL;\n#include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => `terrain${fade}${this.map}`;
    return m;
  }

  setupMeshes() {
    this.eye = { value: new THREE.Vector3() };
    /** Ice house: x, y, radius, brightness of the light it spills on the ground. */
    this.home = { value: new THREE.Vector4(0, 0, 0, 0) };
    this.clock = { value: 0 };
    this.geometry = {
      full: [this.ringGeometry(false), this.ringGeometry(false)],
      ring: [this.ringGeometry(true), this.ringGeometry(true)],
    };
    this.materials = [this.material(false), this.material(true)];
    this.meshes = [0, 1].map((k) =>
      [this.geometry.full[k], this.geometry.ring[k]].map((g) => {
        const m = new THREE.Mesh(g, this.materials[k]);
        m.frustumCulled = false;
        m.receiveShadow = k === 0;
        (k ? this.far : this.near).add(m);
        return m;
      }),
    );
  }

  /**
   * @param {THREE.Vector3} eye Camera position [m, site frame].
   * @param {THREE.Vector3} sun Unit vector to the Sun.
   */
  update(eye, sun) {
    this.eye.value.copy(eye);
    this.sunAt.value.copy(sun);
    if (sun.angleTo(this.sun) > 0.0022) {
      this.sun.copy(sun);
      this.bakeVisibility(sun);
    }
    const above = Math.max(1.5, eye.z - this.heightAt(eye.x, eye.y));
    const first = Math.max(0, Math.floor(Math.log2((above * 0.0085) / S0)));
    const nearLayer = above < 260;
    const lists = [[], []];
    let gap = null;
    let level = first;
    for (; level < 24; level++) {
      const s = S0 * 2 ** level;
      const half = (this.N / 2) * s;
      const cx = Math.floor(eye.x / (2 * s) + 0.5) * 2 * s;
      const cy = Math.floor(eye.y / (2 * s) + 0.5) * 2 * s;
      const k = nearLayer && half <= NEAR_REACH ? 0 : 1;
      lists[k].push({ ring: [cx, cy, s, level], gap, full: gap === null });
      gap = [cx - half + s, cy - half + s, cx + half - s, cy + half - s]; // one cell of overlap: no pinholes
      if (half > 190e3) break;
    }
    lists.forEach((list, k) => {
      const count = [0, 0];
      for (const r of list) {
        const i = r.full ? 0 : 1;
        const g = (i ? this.geometry.ring : this.geometry.full)[k];
        g.attributes.ring.setXYZW(count[i], ...r.ring);
        g.attributes.gap.setXYZW(count[i], ...(r.gap ?? [1, 1, 0, 0]));
        count[i] += 1;
      }
      [this.geometry.full[k], this.geometry.ring[k]].forEach((g, i) => {
        g.instanceCount = count[i];
        g.attributes.ring.needsUpdate = g.attributes.gap.needsUpdate = true;
        this.meshes[k][i].visible = count[i] > 0;
      });
    });
    this.nearActive = nearLayer;
  }

  dispose() {
    [...this.geometry.full, ...this.geometry.ring].forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    Object.values(this.heights).forEach((h) => h.texture.dispose());
    Object.values(this.vis).forEach((t) => t.dispose());
    this.visMaterial.dispose();
    this.quad.geometry.dispose();
  }
}
