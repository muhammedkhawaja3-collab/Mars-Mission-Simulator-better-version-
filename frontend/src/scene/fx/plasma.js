/**
 * The glow of atmospheric entry: gas squeezed and heated in front of the
 * heat shield, streaming back into a wake. In Mars' CO₂ air the visible light is
 * violet (excited CN) mixed with orange from the hot shield itself.
 */
import * as THREE from 'three';
import { NOISE } from '../core/glsl.js';

const VERT = /* glsl */ `
varying vec3 vP, vN, vV; varying float vS;
void main(){ vP = position; vS = uv.y; vec4 w = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`;
const FRAG = /* glsl */ `
precision highp float; varying vec3 vP, vN, vV; varying float vS; uniform float uHeat, uTime, uLen, uLong; ${NOISE}
void main(){
  float a = atan(vP.z, vP.x), along = vS;                                         // 0 at the nose, 1 at the end of the wake
  float edge = abs(dot(normalize(vN), normalize(vV)));
  float soft = smoothstep(0., .5, edge);                                          // no hard outline where the shell turns away
  float rim = pow(1. - edge, 2.2) * soft;
  float streak = fbm3(vec3(cos(a) * 3.2, sin(a) * 3.2, along * 7. - uTime * 5.5), 4);
  float fine = vnoise3(vec3(cos(a) * 11., sin(a) * 11., along * 16. - uTime * 14.));
  float front = exp(-along * 13.), wake = smoothstep(.02, .14, along) * exp(-along * 4.2);
  vec3 hot = vec3(1., .52, .2), violet = vec3(.62, .36, 1.);
  vec3 c = mix(hot, violet, clamp(rim * .6 + smoothstep(.0, .35, along), 0., .9));
  float torn = smoothstep(.36, .66, streak + .1 * (fine - .5));
  float cap = pow(edge, 1.4) * exp(-along * 5.) * 1.25 + .55 * rim;                // brightest where the gas stops dead, at the middle of the shield
  float g = (front * cap * (.7 + .55 * streak) + wake * soft * (.1 + .5 * rim) * torn * (.5 + fine)) * smoothstep(1., .6, along);
  if (uLong > 0.) g *= smoothstep(1., .55, abs(vP.z) / uLong);                       // along a hull it thins out towards both ends
  gl_FragColor = vec4(c * g * uHeat * uHeat * 3.4, 1.);
}`;

/**
 * @param {number} radius Heat-shield radius [m]
 * @param {number} length Wake length [m]
 * @param {object} [o]
 * @param {number} [o.bulge] How rounded the front is
 * @param {boolean} [o.long] Stretched along z to cover a ship flying belly first
 * @returns {THREE.Mesh} Nose towards +Y; set `userData.uniforms.uHeat` to 0–1.
 */
export function entryPlasma(radius, length, { bulge = 0.35, long = false } = {}) {
  const pts = [];
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const w = (i / n) ** 2.2 * length;
    const nose = Math.sqrt(1 - (1 - Math.min(1, w / (radius * bulge))) ** 2);
    const back = Math.max(0, w / radius - bulge); // the wake necks in behind the vehicle, then widens again
    const r = radius * 1.05 * nose * (1 - 0.42 * (1 - Math.exp(-back * 0.9)) + 0.05 * back);
    pts.push(new THREE.Vector2(Math.max(0.001, r), radius * bulge * 0.72 - w));
  }
  const g = new THREE.LatheGeometry(pts, 64);
  const uv = g.attributes.uv; // v: distance back from the nose, 0–1
  for (let i = 0; i < uv.count; i++) uv.setY(i, ((i % (n + 1)) / n) ** 2.2);
  const uniforms = {
    uHeat: { value: 0 },
    uTime: { value: 0 },
    uLen: { value: length },
    uLong: { value: long ? radius * 1.05 : 0 },
  };
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    }),
  );
  m.renderOrder = 31;
  m.frustumCulled = false;
  m.userData.uniforms = uniforms;
  return m;
}
