/**
 * Light in dusty air near the ground: sunbeams between shadows, the cloud a
 * landing kicks up, and lamp beams shining through it. Ray-marched at half
 * resolution through the scene's real shadow map, then laid over the picture.
 */
import * as THREE from 'three';
import { pass, U } from '../core/post.js';
import { NOISE } from '../core/glsl.js';

export const MAX_LAMPS = 4;

const FRAG = /* glsl */ `
precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;
uniform sampler2D tDepth, tShadow; uniform mat4 uInv, uShadowM; uniform vec3 uEye, uSun, uSunColor, uSky; uniform float uHaze, uTime, uFar, uHasShadow, uSunVis;
uniform vec3 uCloud;                 // landing spot (x, y, ground height)
uniform vec4 uDust;                  // strength, front radius, thickness, swirl age
uniform vec4 uLamp[${MAX_LAMPS}]; uniform vec3 uLampDir[${MAX_LAMPS}]; uniform vec3 uLampColor; uniform vec4 uFire; uniform vec3 uFireColor;
${NOISE}
float depthOf(vec4 c){ return dot(c, vec4(255. / 256., 255. / 256. / 256., 255. / 256. / 65536., 255. / 256. / 16777216.)); }
float cloud(vec3 p){
  vec2 q = p.xy - uCloud.xy; float r = length(q), h = p.z - uCloud.z + .3; if (uDust.x <= 0. || r > uDust.y * 1.25 || h < 0.) return 0.;
  float thick = uDust.z * (.35 + r * .055); float body = exp(-h / thick) * smoothstep(uDust.y * 1.25, uDust.y * .55, r) * smoothstep(1.5, 8., r + uDust.w * .4);
  if (body < .003) return 0.;
  vec2 d = q / max(r, .01);
  float streak = fbm3(vec3(d * 5., r * .11 - uTime * mix(.9, .05, clamp(uDust.w * .12, 0., 1.))) , 4), puff = fbm3(p * vec3(.16, .16, .3) + vec3(uTime * .12, 0., -uTime * .05), 4);
  return uDust.x * body * smoothstep(.28, .72, mix(streak, puff, clamp(uDust.w * .1, .25, .85)));
}
void main(){
  float z = texture(tDepth, vUv).r; vec4 a = uInv * vec4(vUv * 2. - 1., z * 2. - 1., 1.); vec3 end = a.xyz / a.w, d = end - uEye; float len = min(length(d), uFar); d = normalize(d);
  if (z >= 1.) len = uFar;
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588 * floor(mod(uTime * 24., 8.)), vec2(.06711056, .00583715)))), T = 1.; vec3 L = vec3(0.);
  float mu = dot(d, uSun); float phase = .0796 * (.55 + 1.9 * pow(max(0., .5 + .5 * mu), 5.) + 7. * pow(max(0., mu), 40.));   // dust throws light forward
  float prev = 0.;
  for (int i = 0; i < STEPS; i++) {
    float u = (float(i) + 1.) / float(STEPS), t1 = len * pow(u, 1.7), dt = t1 - prev, t = prev + dt * jit; prev = t1; vec3 p = uEye + d * t;
    float c = cloud(p), rho = uHaze + c; if (rho < 1e-6) continue;
    float lit = uSunVis;
    if (uHasShadow > .5 && lit > 0.) { vec4 s = uShadowM * vec4(p, 1.); if (all(greaterThan(s.xy, vec2(0.))) && all(lessThan(s.xy, vec2(1.))) && s.z < 1.) lit *= step(s.z - .0008, depthOf(texture(tShadow, s.xy))); }
    // Thick dust shades itself; the skylight stays.
    float self = exp(-c * 2.2 * uDust.z);
    vec3 src = uSunColor * lit * self * phase + uSky * .0796 * 2.6;
    for (int k = 0; k < ${MAX_LAMPS}; k++) { if (uLamp[k].w <= 0.) continue; vec3 q = p - uLamp[k].xyz; float r2 = dot(q, q) + .25; float cone = smoothstep(.80, .97, dot(q, uLampDir[k]) / sqrt(r2)); src += uLampColor * uLamp[k].w * cone / r2 * .12; }
    if (uFire.w > 0.) { vec3 q = p - uFire.xyz; src += uFireColor * uFire.w / (dot(q, q) + 9.) * .1; }
    float st = exp(-rho * dt); L += T * src * vec3(.90, .68, .49) * (1. - st); T *= st;
    if (T < .01) break;
  }
  o = vec4(L, T);
}`;

export class Volume {
  constructor(renderer, tier) {
    this.renderer = renderer;
    this.steps = tier.volumetric || 7;
    this.scale = tier.volumetric ? 0.5 : 0.34;
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.uniforms = {
      tDepth: U(null),
      tShadow: U(null),
      uInv: U(new THREE.Matrix4()),
      uShadowM: U(new THREE.Matrix4()),
      uEye: U(new THREE.Vector3()),
      uSun: U(new THREE.Vector3(0, 0, 1)),
      uSunColor: U(new THREE.Vector3()),
      uSky: U(new THREE.Vector3()),
      uHaze: U(0),
      uTime: U(0),
      uFar: U(400),
      uHasShadow: U(0),
      uSunVis: U(1),
      uCloud: U(new THREE.Vector3()),
      uDust: U(new THREE.Vector4()),
      uLamp: U(Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4())),
      uLampDir: U(Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3(0, 0, -1))),
      uLampColor: U(new THREE.Vector3(1, 0.93, 0.8)),
      uFire: U(new THREE.Vector4()),
      uFireColor: U(new THREE.Vector3(0.65, 0.65, 1)),
    };
    this.material = pass(FRAG, this.uniforms, { defines: { STEPS: this.steps } });
    this.quad = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(9), 3),
      ),
      this.material,
    );
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    /** Pass this to the pipeline as `look.volumetric`. */
    this.render = (depth, camera) => {
      const u = this.uniforms;
      u.tDepth.value = depth;
      u.uInv.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
      this.renderer.setRenderTarget(this.target);
      this.renderer.render(this.scene, this.camera);
      return this.target.texture;
    };
  }

  resize(w, h) {
    this.target.setSize(
      Math.max(2, Math.round(w * this.scale)),
      Math.max(2, Math.round(h * this.scale)),
    );
  }

  /** @param {THREE.DirectionalLight} light */
  setSun(light, dir, color, skyColor, visibility) {
    const u = this.uniforms;
    u.uSun.value.copy(dir);
    u.uSunColor.value.set(...color);
    u.uSky.value.set(...skyColor);
    u.uSunVis.value = visibility;
    const map = light.shadow.map?.texture;
    u.tShadow.value = map ?? null;
    u.uHasShadow.value = map ? 1 : 0;
    if (map) u.uShadowM.value.copy(light.shadow.matrix);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
