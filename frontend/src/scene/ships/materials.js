/**
 * Physically based materials for the spacecraft and base, made from noise on
 * the GPU at start-up (no image files). Each recipe writes a colour map and a
 * height field; the normal map comes from the height, and ambient occlusion,
 * roughness and metalness are packed the way three.js expects (R, G, B).
 */
import * as THREE from 'three';
import { FULLSCREEN, NOISE } from '../core/glsl.js';

const SUN_CHUNK = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n    if (UNROLLED_LOOP_INDEX == 0) directLight.color *= uSunVis;',
);

const RECIPE_HEAD = /* glsl */ `
precision highp float; in vec2 vUv; layout(location = 0) out vec4 oColor; layout(location = 1) out vec4 oSurf; ${NOISE}
// Tileable value noise: p in [0,1)², n cells per tile.
float tn(vec2 p, float n){ vec2 q = p * n, i = floor(q), f = fract(q); f = f*f*(3.-2.*f);
  #define H(o) hash12(mod(i + o, n) + n * 1.37)
  return mix(mix(H(vec2(0)), H(vec2(1,0)), f.x), mix(H(vec2(0,1)), H(vec2(1,1)), f.x), f.y); }
float tf(vec2 p, float n, int k){ float a = .5, s = 0.; for (int i = 0; i < k; i++) { s += a * tn(p + float(i) * .137, n); n *= 2.; a *= .5; } return s; }
vec3 cells(vec2 p, float n){ vec2 q = p * n, i = floor(q), f = fract(q); float d1 = 9., d2 = 9.; float id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); vec2 c = mod(i + g, n); vec2 o = hash22(c + n); vec2 r = g + o - f; float d = dot(r, r); if (d < d1) { d2 = d1; d1 = d; id = hash12(c + 7.7); } else if (d < d2) d2 = d; }
  return vec3(sqrt(d1), sqrt(d2), id); }
float groove(float x, float w){ x = abs(fract(x + .5) - .5); return smoothstep(0., w, x); }
void put(vec3 c, float h, float ao, float rough, float metal){ oColor = vec4(c, h); oSurf = vec4(ao, clamp(rough, .04, 1.), metal, 1.); }
`;

/** uv (0–1 across one tile) → colour, height, occlusion, roughness, metalness. */
const RECIPES = {
  // Rolled stainless plate: weld seams, faint waviness, cold-worked streaks.
  steel: `float seam = groove(vUv.y, .006), v = groove(vUv.x + .5 * step(.5, vUv.y) , .003);
    float wave = tf(vUv, 3., 3), streak = tn(vec2(vUv.x, vUv.y * .02), 180.) * .5 + tn(vec2(vUv.x * .05, vUv.y), 90.) * .5, blot = tf(vUv + 3.1, 6., 4);
    float weld = exp(-pow((abs(fract(vUv.y + .5) - .5)) / .012, 2.));
    put(vec3(.62, .615, .60) * (.92 + .12 * blot) * mix(vec3(.8, .74, .68), vec3(1.), smoothstep(0., .5, 1. - weld * .7)), wave * .5 + seam * .05 + v * .02 + streak * .012, mix(.75, 1., seam), .2 + .16 * blot + .08 * streak + weld * .15, 1.);`,
  // Multi-layer insulation: crinkled metallised film, taped in panels.
  foil: `vec3 a = cells(vUv + .02 * tf(vUv, 8., 3), 9.), b = cells(vUv + .4, 23.); float c = tf(vUv, 14., 4);
    float ridge = (a.y - a.x) * .8 + (b.y - b.x) * .35 + c * .4; float tape = groove(vUv.x * 2., .03) * groove(vUv.y * 2., .03);
    put(mix(vec3(.93, .92, .90), vec3(.86, .85, .83), c), ridge * .9 + tape * .15, .7 + .3 * smoothstep(0., .4, a.y - a.x), .2 + .16 * c, 1.);`,
  gold: `vec3 a = cells(vUv + .02 * tf(vUv, 8., 3), 9.), b = cells(vUv + .4, 23.); float c = tf(vUv, 14., 4);
    float ridge = (a.y - a.x) * .8 + (b.y - b.x) * .35 + c * .4; float tape = groove(vUv.x * 2., .03) * groove(vUv.y * 2., .03);
    put(mix(vec3(.95, .64, .25), vec3(.8, .47, .16), c), ridge * .9 + tape * .15, .65 + .35 * smoothstep(0., .4, a.y - a.x), .22 + .16 * c, 1.);`,
  // Painted panels: large plates with thin seams and fasteners, each a slightly different white.
  panel: `vec2 q = vUv * vec2(2., 3.); vec2 i = floor(q), f = fract(q); float id = hash12(i + 3.3);
    if (id > .6) { f.x = fract(f.x * 2.); i.x += .5; id = hash12(i + 9.1); }
    vec2 e = min(f, 1. - f) * vec2(2., 1.33); float m = min(e.x, e.y); float g = smoothstep(.002, .011, m);
    vec2 k = vec2(abs(fract(f.x * 14.) - .5), abs(fract(f.y * 9.) - .5)); float rivet = (smoothstep(.13, .07, length(vec2(k.x, (e.y - .035) * 9.))) + smoothstep(.13, .07, length(vec2((e.x - .035) * 9., k.y))));
    float dirt = tf(vUv, 4., 6), fine = tn(vUv, 160.);
    put(vec3(.70, .705, .70) * (.94 + .08 * id) * (1. - .22 * smoothstep(.48, .82, dirt)) * mix(.8, 1., g), g * .3 + clamp(rivet, 0., 1.) * .06 + dirt * .05 + fine * .004, mix(.6, 1., g), .36 + .3 * dirt + .05 * fine, .02);`,
  // Quilted multi-layer blanket over a cold tank: soft, stitched, slightly billowed.
  quilt: `vec2 q = vUv * vec2(3., 3.); vec2 f = fract(q), i = floor(q); vec2 e = min(f, 1. - f); float pill = pow(clamp(e.x * e.y * 7., 0., 1.), .35); float n = tf(vUv, 7., 5), w = tf(vUv + .3, 26., 3); float id = hash12(i);
    put(vec3(.72, .70, .665) * (.93 + .07 * id) * (1. - .14 * smoothstep(.5, .85, n)), pill * .55 + n * .3 + w * .1, .72 + .28 * pill, .46 + .2 * n, .04);`,
  // Ceramic heat-shield tiles.
  tile: `vec2 r = vUv * vec2(16., 14.); float row = floor(r.y); r.x += .5 * mod(row, 2.); vec2 f = fract(r), i = vec2(mod(floor(r.x), 16.), row); float hx = max(abs(f.x - .5) * 1.0, abs(f.y - .5));
    float g = smoothstep(.5, .465, hx), id = hash12(i), n = tf(vUv, 24., 3);
    put(vec3(.026, .026, .028) * (.88 + .24 * id) + .006 * n, g * .3 + id * .012 + n * .02, mix(.7, 1., g), .58 + .2 * n + .06 * id, .0);`,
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
  quilt: 2.4,
  tile: 1.5,
  solar: 1,
  radiator: 1.6,
  fabric: 2.2,
  frame: 0.8,
  nozzle: 0.8,
  dark: 1,
};

/** Bakes every recipe once per renderer. */
export class MaterialLibrary {
  constructor(renderer, size = 512) {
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
      uniforms: { tH: { value: null }, uE: { value: 1 / size }, uD: { value: 1 } },
      fragmentShader: `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tH; uniform float uE, uD;
        float h(vec2 d){ return texture(tH, vUv + d * uE).a; }
        void main(){ float dx = (h(vec2(1,0)) - h(vec2(-1,0))) + .5*(h(vec2(1,1)) - h(vec2(-1,1)) + h(vec2(1,-1)) - h(vec2(-1,-1)));
          float dy = (h(vec2(0,1)) - h(vec2(0,-1))) + .5*(h(vec2(1,1)) - h(vec2(1,-1)) + h(vec2(-1,1)) - h(vec2(-1,-1)));
          o = vec4(normalize(vec3(-dx * uD, -dy * uD, .35)) * .5 + .5, 1.); }`,
    });
    const before = renderer.getRenderTarget();
    for (const [name, body] of Object.entries(RECIPES)) {
      const a = new THREE.WebGLRenderTarget(size, size, { ...opts, count: 2 });
      const mat = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: FULLSCREEN,
        fragmentShader: `${RECIPE_HEAD}void main(){ ${body} }`,
        depthTest: false,
        depthWrite: false,
      });
      quad.material = mat;
      renderer.setRenderTarget(a);
      renderer.render(scene, cam);
      const n = new THREE.WebGLRenderTarget(size, size, opts);
      normalMat.uniforms.tH.value = a.textures[0];
      normalMat.uniforms.uD.value = DEPTH[name];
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

  /** A plain glowing surface (windows, lamps). Bloom comes from its brightness. */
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
