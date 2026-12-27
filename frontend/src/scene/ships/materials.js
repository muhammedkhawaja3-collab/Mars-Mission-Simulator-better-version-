/**
 * Physically based materials for the spacecraft and base, made on the GPU at
 * start-up. Each recipe writes a colour map and a height field; the normal map
 * comes from the height, and ambient occlusion, roughness and metalness are
 * packed the way three.js expects (R, G, B).
 *
 * The one picture file, cloth.webp, holds two sheets of simulated film: a thermal
 * blanket held by buttons and a crumpled foil. Both were pinned to a frame a little
 * too small for them and left to buckle, so the wrinkles are real ones.
 */
import * as THREE from 'three';
import { FULLSCREEN, NOISE } from '../core/glsl.js';

const SUN_CHUNK = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n    if (UNROLLED_LOOP_INDEX == 0) directLight.color *= uSunVis;',
);

const RECIPE_HEAD = /* glsl */ `
precision highp float; in vec2 vUv; layout(location = 0) out vec4 oColor; layout(location = 1) out vec4 oSurf; layout(location = 2) out vec4 oHigh; uniform sampler2D tCloth; ${NOISE}
// Simulated film, sheet 0 (blanket) or 1 (foil): slope in xy, openness in z.
vec3 film(vec2 p, float sheet){ p = fract(p); p.x = clamp(p.x, .001, .999); return textureLod(tCloth, vec2((p.x + sheet) * .5, p.y), 0.).xyz * vec3(2., 2., 1.) - vec3(1., 1., 0.); }
// Tileable value noise: p in [0,1)², n cells per tile.
float tn(vec2 p, float n){ vec2 q = p * n, i = floor(q), f = fract(q); f = f*f*(3.-2.*f);
  #define H(o) hash12(mod(i + o, n) + n * 1.37)
  return mix(mix(H(vec2(0)), H(vec2(1,0)), f.x), mix(H(vec2(0,1)), H(vec2(1,1)), f.x), f.y); }
float tf(vec2 p, float n, int k){ float a = .5, s = 0.; for (int i = 0; i < k; i++) { s += a * tn(p + float(i) * .137, n); n *= 2.; a *= .5; } return s; }
vec3 cells(vec2 p, float n){ vec2 q = p * n, i = floor(q), f = fract(q); float d1 = 9., d2 = 9.; float id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 c = mod(i + g, n); vec2 o = hash22(c + n); vec2 r = g + o - f; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = hash12(c + 7.7); } else if (d < d2) d2 = d; }
  return vec3(sqrt(d1), sqrt(d2), id); }
float groove(float x, float w){ x = abs(fract(x + .5) - .5); return smoothstep(0., w, x); }
void put(vec3 c, float h, float ao, float rough, float metal){ oColor = vec4(c, h); oSurf = vec4(ao, clamp(rough, .04, 1.), metal, 1.); oHigh = vec4(h); }
`;

/** uv (0–1 across one tile) → colour, height, occlusion, roughness, metalness. */
const RECIPES = {
  // Rolled stainless rings, two to a tile, with staggered plate joints: weld beads, heat tint, faint buckling.
  steel: `vec2 q = vec2(vUv.x, vUv.y * 2.); float row = floor(q.y); q.x += .5 * row; float ey = abs(fract(q.y + .5) - .5), ex = abs(fract(q.x + .5) - .5);
    float bead = exp(-pow(ey / .010, 2.)) + .8 * exp(-pow(ex / .0045, 2.)), warm = exp(-pow(ey / .045, 2.)) + .6 * exp(-pow(ex / .02, 2.));
    float wave = tf(vUv, 3., 3), dent = tn(vec2(vUv.x * 2., vUv.y), 6.) * smoothstep(0., .3, ey), streak = tn(vec2(vUv.x, vUv.y * .02), 180.) * .5 + tn(vec2(vUv.x * .05, vUv.y), 90.) * .5, blot = tf(vUv + 3.1, 6., 4), id = hash12(vec2(floor(q.x), row) + 2.7);
    vec3 c = vec3(.60, .595, .58) * (.90 + .10 * blot + .06 * id); c *= mix(vec3(1.), mix(vec3(.72, .60, .46), vec3(.55, .56, .70), smoothstep(.4, .9, warm)), .42 * clamp(warm, 0., 1.));
    put(c, wave * .5 + dent * .3 + bead * .05 + streak * .006 + tn(vUv, 220.) * .003 * bead, 1. - .2 * clamp(bead, 0., 1.), .19 + .11 * blot + .08 * streak + .16 * clamp(bead, 0., 1.) + .05 * id, 1.);`,
  // Multi-layer insulation: crumpled metallised film, taped in panels.
  foil: `vec3 w = film(vUv * 2., 1.); float c = tf(vUv, 14., 4); vec2 t = abs(fract(vUv * 2. + .5) - .5); float tape = 1. - smoothstep(.012, .016, min(t.x, t.y));
    put(mix(mix(vec3(.90, .89, .87), vec3(.80, .79, .77), c), vec3(.70, .70, .69), tape * .6), tape * .04, mix(.45, 1., w.z), .17 + .16 * c + .12 * tape, 1.);`,
  gold: `vec3 w = film(vUv * 2., 1.); float c = tf(vUv, 14., 4); vec2 t = abs(fract(vUv * 2. + .5) - .5); float tape = 1. - smoothstep(.012, .016, min(t.x, t.y));
    put(mix(mix(vec3(.93, .60, .21), vec3(.76, .43, .13), c), vec3(.80, .52, .20), tape * .6), tape * .04, mix(.42, 1., w.z), .19 + .15 * c + .12 * tape, 1.);`,
  // Painted panels: large plates with thin seams and fasteners, each a slightly different white.
  panel: `vec2 q = vUv * vec2(2., 3.); vec2 i = floor(q), f = fract(q); float id = hash12(i + 3.3);
    if (id > .6) { f.x = fract(f.x * 2.); i.x += .5; id = hash12(i + 9.1); }
    vec2 e = min(f, 1. - f) * vec2(2., 1.33); float m = min(e.x, e.y); float g = smoothstep(.002, .011, m);
    vec2 k = vec2(abs(fract(f.x * 14.) - .5), abs(fract(f.y * 9.) - .5)); float rivet = (smoothstep(.13, .07, length(vec2(k.x, (e.y - .035) * 9.))) + smoothstep(.13, .07, length(vec2((e.x - .035) * 9., k.y))));
    float dirt = tf(vUv, 4., 6), fine = tn(vUv, 160.);
    put(vec3(.70, .705, .70) * (.94 + .08 * id) * (1. - .22 * smoothstep(.48, .82, dirt)) * mix(.8, 1., g), g * .3 + clamp(rivet, 0., 1.) * .06 + dirt * .05 + fine * .004, mix(.6, 1., g), .36 + .3 * dirt + .05 * fine, .02);`,
  // Glass-cloth blankets over a cold tank, two metres a side: buttons, laced seams, vent holes, handling marks.
  quilt: `vec3 w = film(vUv, 0.); vec2 q = vUv * 2., i = floor(q), f = fract(q); vec2 e = min(f, 1. - f); float m = min(e.x, e.y), id = hash12(i + 4.1);
    float seam = smoothstep(.004, .012, m), hem = smoothstep(.055, .050, m), along = e.x < e.y ? f.y : f.x, lace = hem * smoothstep(.34, .22, abs(fract(along * 26.) - .5)) * smoothstep(.012, .02, m) * smoothstep(.042, .034, m);
    vec2 v = abs(fract(vUv * 16.) - .5); float vent = smoothstep(.075, .05, length(v)) * step(.055, m); vec2 b = abs(fract(vUv * 4.) - .5); float knob = smoothstep(.034, .028, length(b));
    float n = tf(vUv, 7., 5), weave = .5 + .25 * (sin(vUv.x * 1600.) + sin(vUv.y * 1600.)), drip = tn(vec2(vUv.x, vUv.y * .06), 70.) * tf(vUv + .2, 4., 4);
    vec3 c = vec3(.70, .685, .655) * (.94 + .09 * id) * (1. - .16 * smoothstep(.5, .85, n)) * (1. - .22 * smoothstep(.36, .62, drip)); c = mix(c, vec3(.40, .39, .37), lace * .5 + vent * .35); c = mix(c, vec3(.32, .32, .33), knob * .8); c *= mix(.35, 1., seam);
    put(c, seam * .12 + hem * .05 - lace * .04 - vent * .03 + knob * .10 + weave * .002, mix(.45, 1., w.z) * mix(.55, 1., seam), .52 + .2 * n - .15 * knob, .04 + .5 * knob);`,
  // Hexagonal ceramic tiles: each a slightly different black, some worn at the edge or replaced.
  tile: `vec2 r = vUv * vec2(12., 14.), s = vec2(1., 1.); vec2 h1 = vec2(floor(r.x + .5), floor(r.y / 2. + .5) * 2.), h2 = vec2(floor(r.x) + .5, floor((r.y - 1.) / 2. + .5) * 2. + 1.); vec2 d1 = r - h1, d2 = r - h2; vec2 k = vec2(1., .8660254);
    #define HEX(d) max(abs((d).x), dot(abs((d) * vec2(1., .857)), vec2(.5, .8660254)))
    float a = HEX(d1), b = HEX(d2); vec2 c = a < b ? h1 : h2; float hx = min(a, b); c = vec2(mod(c.x, 12.), mod(c.y, 14.)); float g = smoothstep(.497, .468, hx), id = hash12(c + .37), id2 = hash12(c * 1.7 + 9.1), n = tf(vUv, 24., 4), chip = step(.955, id2) * smoothstep(.40, .47, hx + .14 * (tn(vUv + id, 90.) - .5));
    vec3 col = vec3(.030, .030, .032) * (.72 + .60 * id) + .008 * n; col = mix(col, vec3(.095, .09, .085), chip); col = mix(col, vec3(.055, .052, .05), step(.93, id) * .8); col = mix(vec3(.085, .08, .075), col, g);
    put(col, g * .3 + (id - .5) * .03 + n * .02 - chip * .08, mix(.55, 1., g), .50 + .22 * n + .14 * id - .1 * step(.93, id), 0.);`,
  // Solar cells: dark blue wafers, silver busbars.
  solar: `vec2 q = vUv * vec2(8., 8.); vec2 f = fract(q), i = floor(q); float g = smoothstep(0., .03, min(min(f.x, 1.-f.x), min(f.y, 1.-f.y))); float bus = smoothstep(.02, .008, abs(f.x - .33)) + smoothstep(.02, .008, abs(f.x - .67)); float fine = .5 + .5 * sin(f.y * 160.); float id = hash12(i);
    vec3 c = mix(vec3(.014, .022, .07), vec3(.02, .032, .095), id); c = mix(c, vec3(.5), bus * .7); c = mix(vec3(.55, .52, .45), c, g); put(c, g * .06, 1., mix(.5, .3, g) + fine * .02, mix(.2, .1, g));`,
  // White radiator skin with coolant tubes.
  radiator: `float t = groove(vUv.x * 10., .12), n = tf(vUv, 9., 4); put(vec3(.84, .85, .86) * (.95 + .08 * n), (1. - t) * .5 + n * .02, mix(.8, 1., t), .38 + .12 * n, .05);`,
  // Woven high-temperature fabric.
  fabric: `vec2 q = vUv * 64.; float w = sin(q.x * 6.2832) * .5 + .5, h = sin(q.y * 6.2832) * .5 + .5; float over = step(.5, fract((floor(q.x) + floor(q.y)) * .5)); float weave = mix(w, h, over), n = tf(vUv, 7., 5);
    put(vec3(.62, .55, .46) * (.8 + .3 * n), weave * .12 + n * .25, .75 + .25 * weave, .82 - .1 * n, 0.);`,
  // Bare structural aluminium.
  frame: `float n = tf(vUv, 12., 4); put(vec3(.52, .53, .55) * (.85 + .25 * n), n * .06, 1., .42 + .18 * n, .9);`,
  // Nozzle alloy with heat tint towards the hot end (v = 0 at the throat).
  nozzle: `float n = tf(vUv, 20., 3), ring = groove(vUv.y * 9., .05), t = 1. - vUv.y; vec3 c = mix(vec3(.10, .095, .10), vec3(.34, .22, .13), smoothstep(.2, .7, t)); c = mix(c, vec3(.16, .17, .26), smoothstep(.65, .95, t)); put(c * (.85 + .3 * n), ring * .1 + n * .03, 1., .34 + .16 * n, .95);`,
  // Regolith-dusted concrete or sintered ground.
  dark: `float n = tf(vUv, 10., 5); put(vec3(.055, .057, .062) * (.8 + .5 * n), n * .1, 1., .5 + .25 * n, .3);`,
};

/** How deep each surface's relief is (normal strength). */
const DEPTH = {
  steel: 0.9,
  foil: 5,
  gold: 5,
  panel: 1.5,
  quilt: 1.6,
  tile: 1.5,
  solar: 1,
  radiator: 1.6,
  fabric: 2.2,
  frame: 0.8,
  nozzle: 0.8,
  dark: 1,
};

/** Which simulated film a recipe is made of: [sheet, repeats, strength]. */
const FILM = { foil: [1, 2, 0.85], gold: [1, 2, 0.95], quilt: [0, 1, 0.75] };

/** Bakes every recipe once per renderer. */
export class MaterialLibrary {
  /** Fetches the film picture, then bakes. @param {import('../core/Stage.js').Stage} stage */
  static async create({ renderer, textures, tier }) {
    const cloth = await textures.load('cloth.webp', { anisotropy: 1 });
    return new MaterialLibrary(renderer, tier.name === 'low' ? 256 : 512, cloth);
  }

  constructor(renderer, size = 512, cloth = null) {
    this.renderer = renderer;
    this.maps = {};
    this.materials = new Map();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(9), 3),
      ),
      null,
    );
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const opts = {
      depthBuffer: false,
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: aniso,
    };
    const normalMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tH: { value: null },
        tCloth: { value: cloth },
        uE: { value: 1 / size },
        uD: { value: 1 },
        uFilm: { value: new THREE.Vector3() },
      },
      fragmentShader: `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tH, tCloth; uniform float uE, uD; uniform vec3 uFilm;
        float h(vec2 d){ return texture(tH, fract(vUv + d * uE)).r; }
        void main(){ float dx = (h(vec2(1,0)) - h(vec2(-1,0))) + .5*(h(vec2(1,1)) - h(vec2(-1,1)) + h(vec2(1,-1)) - h(vec2(-1,-1)));
          float dy = (h(vec2(0,1)) - h(vec2(0,-1))) + .5*(h(vec2(1,1)) - h(vec2(1,-1)) + h(vec2(-1,1)) - h(vec2(-1,-1)));
          vec2 p = fract(vUv * uFilm.y), film = uFilm.z > 0. ? textureLod(tCloth, vec2((clamp(p.x, .001, .999) + uFilm.x) * .5, p.y), 0.).xy * 2. - 1. : vec2(0.);
          vec3 a = normalize(vec3(-dx * uD, -dy * uD, .35)), b = normalize(vec3(film * uFilm.z, sqrt(max(.05, 1. - dot(film, film)))));
          o = vec4(normalize(vec3(a.xy * b.z + b.xy * a.z, a.z * b.z)) * .5 + .5, 1.); }`,
    });
    const before = renderer.getRenderTarget();
    for (const [name, body] of Object.entries(RECIPES)) {
      const a = new THREE.WebGLRenderTarget(size, size, { ...opts, count: 3 });
      // Heights keep their fine steps, or smooth steel would show terraces.
      Object.assign(a.textures[2], {
        type: THREE.HalfFloatType,
        format: THREE.RedFormat,
        generateMipmaps: false,
        minFilter: THREE.LinearFilter,
        anisotropy: 1,
      });
      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: FULLSCREEN,
        fragmentShader: `${RECIPE_HEAD}void main(){ ${body} }`,
        uniforms: { tCloth: { value: cloth } },
        depthTest: false,
        depthWrite: false,
      });
      quad.material = mat;
      renderer.setRenderTarget(a);
      renderer.render(scene, cam);
      const n = new THREE.WebGLRenderTarget(size, size, opts);
      normalMat.uniforms.tH.value = a.textures[2];
      normalMat.uniforms.uD.value = DEPTH[name];
      normalMat.uniforms.uFilm.value.set(...((cloth && FILM[name]) || [0, 1, 0]));
      quad.material = normalMat;
      renderer.setRenderTarget(n);
      renderer.render(scene, cam);
      mat.dispose();
      this.maps[name] = {
        color: a.textures[0],
        surface: a.textures[1],
        normal: n.texture,
        targets: [a, n],
      };
    }
    renderer.setRenderTarget(before);
    normalMat.dispose();
    quad.geometry.dispose();
    /** How bright the cabins look from outside: faint by day, warm at night. */
    this.cabin = { value: 0.16 };
    /** Shared rim light: colour, direction and strength (set per scene). */
    this.rim = {
      uRimColor: { value: new THREE.Color(0, 0, 0) },
      uRimDir: { value: new THREE.Vector3(0, 0, 1) },
      uSunVis: { value: 1 },
      uHeat: { value: 0 },
      uWind: { value: new THREE.Vector3(0, 0, 1) },
    };
  }

  /**
   * A material by recipe name.
   * @param {keyof typeof RECIPES} name
   * @param {object} [o] {tint, roughness, metalness, envMapIntensity, emissive, key, side, clearcoat, normalScale}
   */
  get(name, o = {}) {
    const key = name + JSON.stringify(o);
    if (this.materials.has(key)) return this.materials.get(key);
    const m = this.maps[name];
    const Type = o.clearcoat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
    const mat = new Type({
      map: m.color,
      normalMap: m.normal,
      aoMap: m.surface,
      roughnessMap: m.surface,
      metalnessMap: m.surface,
      color: o.tint ?? 0xffffff,
      roughness: o.roughness ?? 1,
      metalness: o.metalness ?? 1,
      envMapIntensity: o.envMapIntensity ?? 1,
      side: o.side ?? THREE.FrontSide,
    });
    if (o.clearcoat) {
      mat.clearcoat = o.clearcoat;
      mat.clearcoatRoughness = 0.05;
    }
    if (o.emissive) {
      mat.emissive = new THREE.Color(o.emissive);
      mat.emissiveIntensity = o.emissiveIntensity ?? 1;
    }
    const s = o.normalScale ?? 1;
    mat.normalScale.set(s, s);
    mat.aoMap.channel = 0;
    this.addRim(mat);
    this.materials.set(key, mat);
    return mat;
  }

  /**
   * Window glass with a lit room behind it. The room is not modelled: the line of
   * sight is followed to the walls of a box, so it shifts as you move past.
   * Texture positions are metres from the middle of the pane, plus 0.5.
   */
  glass() {
    if (this.materials.has('glass')) return this.materials.get('glass');
    const mat = this.addRim(
      new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.05, envMapIntensity: 1.5 }),
    );
    const rim = mat.onBeforeCompile;
    mat.onBeforeCompile = (s) => {
      rim(s);
      s.uniforms.uCabin = this.cabin;
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec2 vPane; varying vec3 vInto; varying float vRoom;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          { vec3 n = normalize(normal), t = abs(n.y) > .95 ? vec3(1., 0., 0.) : normalize(cross(vec3(0., 1., 0.), n)), b = cross(n, t);
            vec3 e = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz; vPane = uv - .5; vInto = vec3(dot(e, t), dot(e, b), -dot(e, n));
            vRoom = fract(sin(dot(floor(n * 9. + .5), vec3(12.98, 78.23, 37.7))) * 4375.5); }`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vPane; varying vec3 vInto; varying float vRoom; uniform float uCabin;
          vec3 room(vec2 at, vec3 d, float id){
            d = normalize(d); d.z = max(d.z, .03); vec3 lo = vec3(-1.2, -1.05, -1.), hi = vec3(1.2, 1.1, 2.3), o = vec3(at + (id - .5) * .5, 0.);
            vec3 t = (mix(lo, hi, step(0., d)) - o) / d; float k = min(t.x, min(t.y, t.z)); vec3 p = o + d * k; vec3 wall = vec3(.80, .78, .72); vec2 q; float lamp = 0.;
            if (k == t.y) { q = p.xz; if (d.y > 0.) lamp = smoothstep(.17, .12, abs(p.x)) * smoothstep(.02, .06, abs(fract(p.z * .9) - .5)); else wall = vec3(.24, .27, .32); }
            else q = k == t.z ? p.xy : p.zy;
            vec2 g = abs(fract(q * vec2(2.2, 1.8) + id) - .5); float seam = smoothstep(.485, .465, max(g.x, g.y)); vec2 c = floor(q * vec2(2.2, 1.8) + id); float tone = fract(sin(dot(c, vec2(41.3, 17.7)) + id * 9.) * 917.3);
            wall *= (.72 + .28 * tone) * mix(.35, 1., seam); if (tone > .86 && k == t.z) wall = mix(vec3(.10, .32, .55), vec3(.35, .75, .80), step(.5, fract(q.y * 14.))) * 1.3;
            if (tone < .10) wall *= vec3(.80, .52, .26);
            float light = .22 + .78 * exp(-1.1 * (1.1 - p.y)) / (1. + .12 * k * k); return wall * light * vec3(1., .88, .70) + lamp * vec3(3.2, 2.9, 2.4);
          }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          { float through = 1. - pow(1. - saturate(normalize(vInto).z), 4.); totalEmissiveRadiance += room(vPane, vInto, vRoom) * uCabin * through; }`,
        );
    };
    mat.customProgramCacheKey = () => 'glass';
    this.materials.set('glass', mat);
    return mat;
  }

  /** A plain glowing surface (lamps). Bloom comes from its brightness. */
  glow(color, strength) {
    const key = `glow${color}${strength}`;
    if (!this.materials.has(key))
      this.materials.set(
        key,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(color).multiplyScalar(strength),
          toneMapped: false,
        }),
      );
    return this.materials.get(key);
  }

  /**
   * Adds Fresnel rim light (grazing edges catch the glow of whatever is behind the
   * object) and entry heating (surfaces that face the wind glow, the head-on ones most).
   */
  addRim(mat) {
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.rim);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec3 uRimColor; uniform vec3 uRimDir, uWind; uniform float uSunVis, uHeat;',
        )
        .replace('#include <lights_fragment_begin>', SUN_CHUNK)
        .replace(
          '#include <opaque_fragment>',
          `{
          vec3 rimN = normal; float edge = pow(1. - saturate(dot(rimN, normalize(vViewPosition))), 3.5);
          float side = smoothstep(-.35, .75, dot(rimN, normalize((viewMatrix * vec4(uRimDir, 0.)).xyz)));
          outgoingLight += uRimColor * edge * side * (.35 + .65 * diffuseColor.rgb);
          if (uHeat > 0.) { float h = uHeat * pow(saturate(dot(rimN, normalize((viewMatrix * vec4(uWind, 0.)).xyz))), 1.3); outgoingLight += vec3(1., .13 + .36 * h, .015 + .16 * h * h) * h * h * 1.6; }
        }
        #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => 'rim';
    return mat;
  }

  setRim(color, dir) {
    this.rim.uRimColor.value.set(...color);
    this.rim.uRimDir.value.copy(dir);
  }

  /** @param {number} heat 0–1 @param {THREE.Vector3} dir Direction of travel through the air. */
  setHeat(heat, dir) {
    this.rim.uHeat.value = heat;
    if (dir) this.rim.uWind.value.copy(dir);
  }

  dispose() {
    Object.values(this.maps).forEach((m) => m.targets.forEach((t) => t.dispose()));
    this.materials.forEach((m) => m.dispose());
    this.materials.clear();
  }
}
