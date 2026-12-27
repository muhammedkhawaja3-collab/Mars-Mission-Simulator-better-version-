/**
 * Stars, Milky Way and Sun.
 *
 * 9,931 real stars (XHIP catalogue, magnitude 6.6 and brighter) with their
 * measured brightness and colour, so the constellations are the real ones. The
 * Milky Way follows measured brightness outlines, with seeded dust detail. Directions are J2000
 * equatorial; `group.quaternion` turns them into the scene's own axes.
 */
import * as THREE from 'three';
import { loadJson } from '../core/assets.js';
import { NOISE } from '../core/glsl.js';

/** Blackbody-like colour for a B−V index (Ballesteros 2012 temperature, then a compact RGB fit). */
export function starColor(bv) {
  const t = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
  const k = Math.min(400, Math.max(10, t / 100));
  const r = k <= 66 ? 1 : Math.min(1, 1.2929 * (k - 60) ** -0.1332);
  const g =
    k <= 66
      ? Math.min(1, 0.39008 * Math.log(k) - 0.63184)
      : Math.min(1, 1.1299 * (k - 60) ** -0.0755);
  const b = k >= 66 ? 1 : k <= 19 ? 0 : Math.min(1, 0.54321 * Math.log(k - 10) - 1.19625);
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return [lin(r), lin(g), lin(Math.max(0, b))];
}

const STAR_VERT = /* glsl */ `
attribute vec3 tint; attribute float mag; uniform float uSize, uGain; varying vec3 vC; varying float vS;
void main(){
  vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); p.z = p.w * .99999; gl_Position = p;
  float flux = pow(10., -.4 * mag);            // brightness relative to magnitude 0
  float s = clamp(1.6 + 1.9 * pow(flux, .3), 1.7, 5.) * uSize;
  gl_PointSize = s; vS = s; vC = tint * pow(flux, .78) * uGain * 14. / (s * s / (uSize * uSize));
}`;
const STAR_FRAG = /* glsl */ `
precision highp float; varying vec3 vC; varying float vS;
void main(){ vec2 q = gl_PointCoord - .5; float a = exp(-dot(q, q) * 14.); gl_FragColor = vec4(vC * a, 1.); }`;
const BAND_VERT = /* glsl */ `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); p.z = p.w * .99999; gl_Position = p; }`;
const BAND_FRAG = /* glsl */ `
precision highp float; varying vec3 vD; uniform sampler2D tMap; uniform float uGain; ${NOISE}
const mat3 GAL = mat3(-.0548755604, .4941094279, -.8676661490, -.8734370902, -.4448296300, -.1980763734, -.4838350155, .7469822445, .4559837762);
void main(){ vec3 g = GAL * normalize(vD); // equatorial J2000 → galactic
  float l = atan(g.y, g.x), b = asin(clamp(g.z, -1., 1.));
  vec2 uv = vec2(.5 - l / 6.2831853, .5 + b / 3.14159265); vec3 c = textureLod(tMap, uv, 0.).rgb; c *= c;
  // The glow is really millions of faint stars: break it up at the finest scale.
  vec3 q = normalize(vD) * 620.; float dust = .72 + .5 * vnoise3(q) + .35 * (vnoise3(q * 2.7) - .5); vec3 cell = floor(q * 1.4); float tiny = step(.985, hash13(cell)) * smoothstep(.5, .1, length(fract(q * 1.4) - .5));
  gl_FragColor = vec4(c * (dust + tiny * 5.) * uGain, 1.); }`;
const SUN_FRAG = /* glsl */ `
precision highp float; varying vec2 vP; uniform float uDisc, uGain, uGlare; uniform vec3 uTint;
void main(){
  float r = length(vP); vec3 c = vec3(0.);
  float e = fwidth(r) * .75; float disc = smoothstep(uDisc + e, uDisc - e, r);
  float mu = sqrt(max(0., 1. - pow(r / uDisc, 2.)));
  c += disc * vec3(1., .96, .9) * (1. - .6 * (1. - mu)) * uGain;     // limb darkening
  float g = max(r, uDisc);                                            // light spread inside the lens
  float edge = smoothstep(1., .35, r), a2 = atan(vP.y, vP.x);
  float rays = pow(abs(cos(a2 * 4. + .3)), 90.) + .45 * pow(abs(cos(a2 * 4. + 1.15)), 60.);   // light bent by the lens aperture's blades
  c += uGlare * vec3(1., .95, .88) * (pow(uDisc / g, 2.7) * .9 + pow(uDisc / g, 1.55) * .006 + rays * pow(uDisc / g, 1.5) * .05) * edge;
  gl_FragColor = vec4(c * uTint, 1.); }`;

export class Sky {
  constructor(tier) {
    this.group = new THREE.Group();
    this.tier = tier;
    this.starUniforms = { uSize: { value: 1 }, uGain: { value: 1 } };
    this.bandUniforms = { tMap: { value: null }, uGain: { value: 0 } };
    const additive = {
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      toneMapped: false,
    };
    this.band = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 24),
      new THREE.ShaderMaterial({
        vertexShader: BAND_VERT,
        fragmentShader: BAND_FRAG,
        uniforms: this.bandUniforms,
        side: THREE.BackSide,
        ...additive,
      }),
    );
    this.band.renderOrder = 0;
    this.band.frustumCulled = false;
    this.group.add(this.band);
    // The Sun: a disc of the right angular size plus the glare any real lens adds.
    this.sunUniforms = {
      uDisc: { value: 0.01 },
      uGain: { value: 4000 },
      uGlare: { value: 12 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
    };
    this.sun = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        vertexShader:
          'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = 0.; }',
        fragmentShader: SUN_FRAG,
        uniforms: this.sunUniforms,
        ...additive,
      }),
    );
    this.sun.frustumCulled = false;
    this.sun.renderOrder = 2;
  }

  /** @param {import('../core/assets.js').Textures} textures */
  async load(textures) {
    const [cat, band] = await Promise.all([
      loadJson('stars.json'),
      textures.load('milky_way.webp'),
    ]);
    const n = cat.stars.length / 4;
    const pos = new Float32Array(n * 3);
    const tint = new Float32Array(n * 3);
    const mag = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const ra = (cat.stars[i * 4] / 100) * (Math.PI / 180);
      const dec = (cat.stars[i * 4 + 1] / 100) * (Math.PI / 180);
      pos.set([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)], i * 3);
      mag[i] = cat.stars[i * 4 + 2] / 100;
      tint.set(starColor(cat.stars[i * 4 + 3] / 100), i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    g.setAttribute('mag', new THREE.BufferAttribute(mag, 1));
    this.stars = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        uniforms: this.starUniforms,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        toneMapped: false,
      }),
    );
    this.stars.frustumCulled = false;
    this.stars.renderOrder = 1;
    this.group.add(this.stars);
    this.bandUniforms.tMap.value = band;
    this.names = cat.names;
    return this;
  }

  /**
   * @param {number} visibility 0–1. A camera exposed for a sunlit planet sees no stars; this fades them in the dark.
   * @param {number} pixelRatio
   */
  setVisibility(visibility, pixelRatio = 1, milkyWay = 1) {
    this.starUniforms.uGain.value = visibility * 9;
    this.starUniforms.uSize.value = pixelRatio;
    this.bandUniforms.uGain.value = visibility * 0.26 * milkyWay;
  }

  /**
   * @param {THREE.Vector3} dir Direction to the Sun (scene axes).
   * @param {number} distanceAu
   * @param {THREE.Camera} camera
   * @param {number} [strength=1] Dims the disc and glare (for example through dust).
   * @param {THREE.Color|number[]} [tint]
   */
  setSun(dir, distanceAu, camera, strength = 1, tint) {
    const top = tint ? Math.max(...tint, 1e-6) : 1;
    if (tint) this.sunUniforms.uTint.value.set(tint[0] / top, tint[1] / top, tint[2] / top);
    else this.sunUniforms.uTint.value.set(1, 1, 1);
    this.sun.visible = strength > 1e-5;
    const D = 1000;
    const half = 0.6; // the glare quad covers ± 0.6 rad
    this.sun.position.copy(dir).multiplyScalar(D);
    this.sun.scale.setScalar(D * half);
    this.sun.quaternion.copy(camera.quaternion);
    this.sunUniforms.uDisc.value = Math.tan(0.00465 / distanceAu) / half; // 0.267° half-width at 1 AU
    this.sunUniforms.uGain.value = 5200 * strength;
    this.sunUniforms.uGlare.value = 26 * strength;
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    this.sun.geometry.dispose();
    this.sun.material.dispose();
  }
}
