/**
 * Close-up ground textures, baked from noise on the GPU (no image files):
 * wind-rippled sand, gravel, and cracked bedrock. Each is a 3 m tile holding
 * R,G = surface tilt, B = height, A = brightness.
 */
import * as THREE from 'three';
import { FULLSCREEN, NOISE } from '../core/glsl.js';

const HEAD = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; ${NOISE}
float H(vec2 c, float n){ return hash12(mod(c, n) + n * 1.37); }
float tn(vec2 p, float n){ vec2 q = p * n, i = floor(q), f = fract(q); f = f*f*(3.-2.*f); return mix(mix(H(i, n), H(i + vec2(1,0), n), f.x), mix(H(i + vec2(0,1), n), H(i + vec2(1,1), n), f.x), f.y); }
float tf(vec2 p, float n, int k){ float a = .5, s = 0.; for (int i = 0; i < k; i++) { s += a * tn(p + float(i) * .137, n); n *= 2.; a *= .5; } return s; }
/** Rounded stones: x = height above the ground (0 where none), y = its random id. */
vec2 stones(vec2 p, float n, float cover, float lo, float hi){
  vec2 q = p * n, i = floor(q), f = fract(q); float best = 0., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), c = mod(i + g, n); vec2 r = hash22(c + n * 3.1); float k = hash12(c + 5.1);
    if (k > cover) continue;
    vec2 d = g + .2 + .6 * r - f; float s = mix(lo, hi, hash12(c + 9.7)); float a = k * 40.; d = mat2(cos(a), sin(a), -sin(a), cos(a)) * d; d.x *= mix(1., 1.7, hash12(c + 2.2));
    float e = length(d) / s + (vnoise(d * 9. / s + k * 91.) - .5) * .34; float h = sqrt(max(0., 1. - e * e)) * s;
    if (h > best) { best = h; id = hash12(c + 1.3); }
  }
  return vec2(best, id);
}
vec2 cracks(vec2 p, float n){ // x: distance to the nearest crack, y: plate id
  p += (vec2(tf(p, 6., 4), tf(p + .5, 6., 4)) - .5) * .09; vec2 q = p * n, i = floor(q), f = fract(q); vec2 mr; float md = 9., id = 0.; vec2 mg;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = mod(i + g, n); vec2 r = g + hash22(c + n) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; id = hash12(c + 4.4); } }
  md = 9.;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 g = mg + vec2(x, y); vec2 r = g + hash22(mod(i + g, n) + n) - f; vec2 d = r - mr; if (dot(d, d) > 1e-4) md = min(md, dot(.5 * (mr + r), normalize(d))); }
  return vec2(md, id);
}
`;
const RECIPE = {
  sand: `float w = tf(vUv, 3., 4); float ph = vUv.y * 13. + (w - .5) * 5.5 + sin(vUv.x * 6.2832) * .35; float r = pow(.5 + .5 * sin(ph * 6.2832), 1.6) * smoothstep(.36, .6, tf(vUv + .31, 2., 3));
    float grain = tn(vUv, 420.) * .5 + tn(vUv + .2, 780.) * .5; vec2 p1 = stones(vUv, 60., .16, .1, .3), p2 = stones(vUv + .37, 26., .06, .08, .24);
    float h = r * .016 + tf(vUv, 9., 5) * .02 + grain * .0016 + p1.x / 60. * 1.3 + p2.x / 26. * 1.2; float a = .5 + (r - .5) * .1 + (grain - .5) * .22 + (tf(vUv, 5., 4) - .5) * .18 - step(.001, p1.x + p2.x) * .14 * (.4 + p1.y); put(h, a);`,
  gravel: `vec2 s1 = stones(vUv, 17., .72, .18, .44), s2 = stones(vUv + .23, 41., .8, .16, .44), s3 = stones(vUv + .61, 90., .85, .15, .42), s0 = stones(vUv + .11, 7., .3, .1, .3);
    float base = tf(vUv, 8., 5) * .025, h = base; float id = .5; vec2 L[4]; L[0] = s3 / vec2(90., 1.); L[1] = s2 / vec2(41., 1.); L[2] = s1 / vec2(17., 1.); L[3] = s0 / vec2(7., 1.);
    float top = 0.; for (int i = 0; i < 4; i++) if (L[i].x > top) { top = L[i].x; id = L[i].y; }
    float grain = tn(vUv, 520.); h += top * 1.15; put(h + grain * .0012, .5 + (id - .5) * .5 * step(1e-4, top) + (grain - .5) * .2 + (tf(vUv, 6., 3) - .5) * .12 - .12 * smoothstep(.0, .006, .004 - top));`,
  rock: `vec2 a = cracks(vUv, 8.), b = cracks(vUv + .4, 19.); float n = tf(vUv, 9., 6), lay = tf(vUv, 3., 3); float fill = smoothstep(.45, .62, tf(vUv + .77, 4., 4)); // sand drifted into the low parts
    float w1 = .05 + .1 * n, c1 = smoothstep(0., w1, a.x), c2 = smoothstep(0., .07, b.x); float pit = smoothstep(.62, .8, tn(vUv + .1, 64.)) * .5 + smoothstep(.66, .82, tn(vUv + .7, 130.)) * .3; float chip = tf(vUv + .2, 34., 4);
    float slab = a.y * .022 + c1 * .013 + c2 * .005 * step(.4, a.y) + b.y * .007 + n * .022 + lay * .03 + chip * .009 - pit * .005; float sandy = lay * .03 + n * .008 + .021; float h = mix(slab, max(slab, sandy), fill); float g = tn(vUv, 380.);
    float bare = smoothstep(-.002, .003, slab - sandy * fill); put(h, .5 + (a.y - .5) * .22 * bare + (b.y - .5) * .1 * bare + (n - .5) * .34 + (g - .5) * .14 - (1. - c1) * .10 * bare - pit * .12 * bare);`,
};
/** Tile size in metres. */
export const GROUND_TILE = 3;

/** @returns {{sand:THREE.Texture, gravel:THREE.Texture, rock:THREE.Texture, dispose:() => void}} */
export function bakeGround(renderer, size = 1024) {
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
  const out = {};
  const targets = [];
  const before = renderer.getRenderTarget();
  const tilt = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: FULLSCREEN,
    depthTest: false,
    depthWrite: false,
    uniforms: { t: { value: null }, e: { value: 1 / size } },
    // Tilt is stored as slope, ±1.25 mapped to 0–1.
    fragmentShader: `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t; uniform float e; float h(vec2 d){ return texture(t, vUv + d * e).r; }
      void main(){ float k = 1. / (2. * e * ${GROUND_TILE}.0) * ${GROUND_TILE}.0; vec2 g = vec2(h(vec2(1,0)) - h(vec2(-1,0)), h(vec2(0,1)) - h(vec2(0,-1))) * k; vec4 c = texture(t, vUv); o = vec4(clamp(g / 2.5 + .5, 0., 1.), clamp(c.r * 8., 0., 1.), c.g); }`,
  });
  for (const [name, body] of Object.entries(RECIPE)) {
    const raw = new THREE.WebGLRenderTarget(size, size, {
      type: THREE.HalfFloatType,
      format: THREE.RGFormat,
      depthBuffer: false,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      minFilter: THREE.LinearFilter,
    });
    // Heights are in tile units (3 m), so slopes come out dimensionless.
    const m = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FULLSCREEN,
      fragmentShader: `${HEAD} void put(float h, float a){ o = vec4(h, clamp(a, 0., 1.), 0., 1.); } void main(){ ${body} }`,
      depthTest: false,
      depthWrite: false,
    });
    quad.material = m;
    renderer.setRenderTarget(raw);
    renderer.render(scene, cam);
    const rt = new THREE.WebGLRenderTarget(size, size, {
      depthBuffer: false,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()),
    });
    tilt.uniforms.t.value = raw.texture;
    quad.material = tilt;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    raw.dispose();
    m.dispose();
    targets.push(rt);
    out[name] = rt.texture;
  }
  renderer.setRenderTarget(before);
  tilt.dispose();
  quad.geometry.dispose();
  out.dispose = () => targets.forEach((t) => t.dispose());
  return out;
}
