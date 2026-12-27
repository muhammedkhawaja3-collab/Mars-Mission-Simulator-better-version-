/**
 * A small block of noise that repeats in all three directions, baked once on the
 * GPU. Red: billows, like the tops of cumulus clouds (Perlin noise over inverted
 * cell noise). Green: smooth, stretched wisps. Reading it is many times cheaper
 * than working out the same noise in the shader for every pixel.
 */
import * as THREE from 'three';
import { FULLSCREEN } from './glsl.js';

const N = 64;
const cache = new WeakMap();

const FRAG = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform float uZ;
vec3 h3(vec3 p, float n){ p = mod(p, n) + n * 1.7; p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float perlin(vec3 p, float n){ p *= n; vec3 i = floor(p), f = p - i, u = f*f*f*(f*(f*6.-15.)+10.); float s = 0.;
  for (int k = 0; k < 8; k++) { vec3 c = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1), g = h3(i + c, n) * 2. - 1., w = mix(1. - u, u, c); s += w.x * w.y * w.z * dot(g, f - c); } return s; }
float cells(vec3 p, float n){ p *= n; vec3 i = floor(p), f = p - i; float d = 9.;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z), r = g + h3(i + g, n) - f; d = min(d, dot(r, r)); } return 1. - sqrt(d); }
void main(){
  vec3 p = vec3(vUv, uZ);
  float w = cells(p, 5.) * .60 + cells(p, 10.) * .27 + cells(p, 20.) * .13, v = perlin(p, 5.) * .62 + perlin(p, 10.) * .27 + perlin(p, 20.) * .15;
  float billow = clamp(w * .72 + v * .62 + .16, 0., 1.);
  float wisp = perlin(p, 4.) * .55 + perlin(p, 8.) * .30 + perlin(p, 16.) * .17;
  o = vec4(billow, clamp(wisp * 1.1 + .5, 0., 1.), 0., 1.);
}`;

/** @param {THREE.WebGLRenderer} renderer @returns {THREE.Data3DTexture} Shared by everything this renderer draws. */
export function noiseVolume(renderer) {
  if (cache.has(renderer)) return cache.get(renderer).texture;
  const target = new THREE.WebGL3DRenderTarget(N, N, N, {
    format: THREE.RGFormat,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  target.texture.wrapS = target.texture.wrapT = target.texture.wrapR = THREE.RepeatWrapping;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: FULLSCREEN,
    fragmentShader: FRAG,
    uniforms: { uZ: { value: 0 } },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(9), 3),
    ),
    material,
  );
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const camera = new THREE.Camera();
  const before = renderer.getRenderTarget();
  for (let z = 0; z < N; z++) {
    material.uniforms.uZ.value = (z + 0.5) / N;
    target.texture.generateMipmaps = z === N - 1; // once, when all layers are there
    renderer.setRenderTarget(target, z);
    renderer.render(scene, camera);
  }
  renderer.setRenderTarget(before);
  material.dispose();
  quad.geometry.dispose();
  cache.set(renderer, target);
  return target.texture;
}
