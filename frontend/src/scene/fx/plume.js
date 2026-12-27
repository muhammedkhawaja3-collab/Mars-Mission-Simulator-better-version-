/**
 * Rocket exhaust, ray-marched as a glowing volume.
 *
 * In space there is no air to hold the gas in, so it fans out from the nozzle
 * and fades within a few lengths: from the side a vacuum engine is a pale haze,
 * and the brightest thing about it is its own nozzle, which runs red to orange
 * hot and takes a while to cool. In Mars' thin air (≈ 700 Pa) it stays in a
 * long barrel that ends in a bright Mach disk. That shock pattern needs air
 * around it, so it is only drawn there. The first disk sits at
 * 0.67 · throat · √(chamber pressure ÷ air pressure) (Ashkenas & Sherman 1966).
 */
import * as THREE from 'three';
import { NOISE } from '../core/glsl.js';

/** Colours of each exhaust [linear RGB]: hot core, thin outer gas; `glow`: overall brightness. */
export const EXHAUST = Object.freeze({
  hydrolox: { core: [0.62, 0.72, 1.0], outer: [0.22, 0.34, 1.0], glow: 0.34, light: 0x9db4ff }, // steam: faint blue
  methalox: { core: [0.78, 0.78, 1.0], outer: [0.4, 0.42, 1.0], glow: 0.62, light: 0xa9a4ff }, // blue-violet
  kerolox: { core: [1.0, 0.66, 0.34], outer: [1.0, 0.42, 0.13], glow: 1.0, light: 0xffa860 }, // glowing soot
  hydrogen: { core: [1.0, 0.6, 0.5], outer: [0.62, 0.2, 0.34], glow: 0.26, light: 0xff9a80 }, // no combustion, just hot gas
});

const VERT = /* glsl */ `
varying vec3 vRo, vRd; varying float vLen, vSeed;
uniform float uLen, uFan;
void main(){
  // Unit cylinder (radius 1, y 0…−1) stretched into a cone that holds the plume; units are exit radii.
  float s = -position.y; float R = 1.25 + uFan * uLen * s;
  vec3 local = vec3(position.x * R, position.y * uLen + .25, position.z * R);
  mat4 m = modelMatrix * instanceMatrix; mat4 inv = inverse(m);
  vRo = (inv * vec4(cameraPosition, 1.)).xyz; vRd = local - vRo; vLen = uLen;
  vSeed = float(gl_InstanceID) * 7.31;
  gl_Position = projectionMatrix * viewMatrix * m * vec4(local, 1.);
}`;
const FRAG = /* glsl */ `
precision highp float; varying vec3 vRo, vRd; varying float vLen, vSeed;
uniform vec3 uCore, uOuter; uniform float uThrottle, uTime, uDisk, uFan, uGain; ${NOISE}
/** Glow at a point: x = hot core, y = thin outer gas. */
vec2 gas(vec3 p){
  float s = -p.y, r = length(p.xz); if (s < -.2) return vec2(0.);
  float sp = max(s, 0.);
  float flow = .82 + .36 * vnoise3(vec3(p.xz * 1.7, s * .35 + uTime * 26.) + vSeed);
  if (uDisk <= 0.) {
    float s0 = 1.7, d = length(vec3(p.x, sp + s0, p.z)), c = (sp + s0) / d, rho = pow(s0 / d, 2.) * mix(pow(max(c, 0.), 16.), pow(max(c, 0.), 5.), .35);
    float edge = smoothstep(1.02 + 1.5 * sp, .55 + .3 * sp, r) * smoothstep(-.2, .15, s);
    float cone = exp(-pow((r - max(0., 1. - sp / 7.)) / .16, 2.)) * smoothstep(7.5, 0., sp);
    return vec2(pow(rho, 1.6) * (1. + .9 * cone) * edge, pow(rho, 1.05) * .5 * edge) * flow;
  }
  float c = sp / uDisk, cell = fract(c), n = floor(c), fade = exp(-c * .55);
  float R = mix(1., 1. + .052 * uDisk, sin(3.1416 * min(cell * 1.12, 1.))) * (n < 1. ? 1. : .72);
  float barrel = smoothstep(R * 1.04, R * .3, r);                                   // thin gas has no hard edge
  float shell = exp(-pow((r - R * .78) / (.17 * R), 2.)) * .34;
  float disk = exp(-pow((cell - .93) * 16., 2.)) * smoothstep(R * .75, 0., r) * 2.4;
  float reheat = smoothstep(.93, 1., cell) + (n >= 1. ? exp(-cell * 5.) : 0.);
  float open = pow(1. / (1. + .16 * sp * step(c, 1.)), 1.1);
  return vec2((barrel * open * open * .22 + disk * .8 + reheat * barrel * .34) * fade, (shell * .55 + barrel * .16) * fade) * flow;
}
void main(){
  vec3 d = normalize(vRd), o = vRo; float yTop = .25, yEnd = -vLen;
  // Slab, then an enclosing cylinder.
  float R = 1.25 + uFan * vLen; float a = dot(d.xz, d.xz), b = dot(o.xz, d.xz), h = b*b - a * (dot(o.xz, o.xz) - R*R);
  if (h < 0.) discard; h = sqrt(h); float t0 = (-b - h) / max(a, 1e-6), t1 = (-b + h) / max(a, 1e-6);
  float ya = (yTop - o.y) / d.y, yb = (yEnd - o.y) / d.y; t0 = max(max(t0, min(ya, yb)), 0.); t1 = min(t1, max(ya, yb));
  // Closest approach to the axis: put the steps around it.
  if (t1 <= t0) discard;
  float tc = clamp(-b / max(a, 1e-6), t0, t1), span = min(t1 - t0, 9. + abs(o.y + d.y * tc) * 1.6);
  t0 = max(t0, tc - span * .5); t1 = min(t1, t0 + span);
  float dt = (t1 - t0) / float(STEPS), j = hash12(gl_FragCoord.xy + fract(uTime) * 61.); vec2 e = vec2(0.);
  for (int i = 0; i < STEPS; i++) e += gas(o + d * (t0 + (float(i) + j) * dt)) * dt;
  vec3 c = (uCore * e.x * 6.5 + uOuter * e.y * 2.2) * uThrottle * uGain;
  float end = smoothstep(0., .55, 1. - abs(o.y + d.y * tc) / vLen);
  gl_FragColor = vec4(c * mix(1., end, step(o.y + d.y * tc, 0.)), 1.);
}`;

/** Red to orange heat along a nozzle, drawn just over its surface. y: 1 at the throat, 0 at the lip. */
const HEAT = {
  vertexShader: `varying float vY; varying vec3 vN, vV; void main(){ vY = uv.y; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
  // Colour of a glowing solid (Planck's law, fitted between 800 and 1800 K), strongest where the wall is not cooled.
  fragmentShader: `varying float vY; varying vec3 vN, vV; uniform float uHeat; uniform vec3 uZone; uniform float uGain;
    void main(){ float wall = smoothstep(uZone.x, uZone.x - .14, vY) * mix(1., uZone.y, smoothstep(.45, 0., vY)); float k = (620. + 980. * uZone.z * wall) * pow(max(0., uHeat), .28); float x = clamp((k - 800.) / 1000., 0., 1.);
      vec3 c = vec3(1., .055 + .50 * x * x + .12 * x, .004 + .16 * x * x * x) * pow(x, 3.2) * 9.; gl_FragColor = vec4(c * wall * uGain * (.75 + .25 * abs(dot(vN, vV))), 1.); }`,
};
/** Radius of the throat, as a share of the exit's. */
const THROAT = 0.11;
/** Uncooled part of each nozzle: where it starts (1 = throat), how much heat is left at the lip, how hot it runs. */
const ZONE = {
  hydrolox: [0.72, 0.55, 0.86],
  hydrogen: [0.66, 0.6, 0.95],
  methalox: [0.5, 0.75, 0.66],
  kerolox: [0.55, 0.7, 0.88],
};

export class Plume {
  /**
   * @param {Array<{position:THREE.Vector3, radius:number, length?:number}>} engines In the ship's frame; exhaust leaves towards −Y.
   *   length: from the throat to the exit, for nozzles that glow.
   * @param {keyof typeof EXHAUST} kind
   * @param {{plumeSteps:number}} tier
   * @param {{throat?:number}} [opts] Throat radius as a fraction of the exit radius.
   */
  constructor(engines, kind, tier, { throat = 0.13 } = {}) {
    const x = EXHAUST[kind] ?? EXHAUST.hydrolox;
    this.engines = engines;
    this.gain = x.glow;
    this.throat = throat;
    const g = new THREE.CylinderGeometry(1, 1, 1, 20, 1, false);
    g.translate(0, -0.5, 0);
    this.uniforms = {
      uCore: { value: new THREE.Color(...x.core) },
      uOuter: { value: new THREE.Color(...x.outer) },
      uThrottle: { value: 0 },
      uTime: { value: 0 },
      uLen: { value: 40 },
      uFan: { value: 0.62 },
      uDisk: { value: 0 },
      uGain: { value: x.glow },
    };
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      defines: { STEPS: tier.plumeSteps },
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.mesh = new THREE.InstancedMesh(g, this.material, engines.length);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 30;
    // The throat, white hot inside the bell.
    this.hot = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 16, 10),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(...x.core).multiplyScalar(60),
        toneMapped: false,
      }),
      engines.length,
    );
    const m = new THREE.Matrix4();
    engines.forEach((e, i) => {
      this.mesh.setMatrixAt(i, m.makeScale(e.radius, e.radius, e.radius).setPosition(e.position));
      this.hot.setMatrixAt(
        i,
        m
          .makeScale(e.radius * 0.3, e.radius * 0.2, e.radius * 0.3)
          .setPosition(e.position.x, e.position.y + e.radius * 2.05, e.position.z),
      );
    });
    if (engines[0].length) {
      const { length, radius } = engines[0];
      const wall = [];
      const r0 = radius * THROAT;
      for (let i = 0; i <= 20; i++) {
        const t = i / 20; // the same curve as the modelled nozzles
        const r = r0 + (radius - r0) * (1 - (1 - t) ** 1.75) ** 0.62;
        wall.push(new THREE.Vector2(r + 0.012 + 0.012 * radius, length * (1 - t)));
      }
      const bell = new THREE.LatheGeometry(wall, 40);
      const { uv } = bell.attributes;
      for (let i = 0; i < uv.count; i++) uv.setY(i, bell.attributes.position.getY(i) / length);
      this.heat = {
        uHeat: { value: 0 },
        uGain: { value: 1 },
        uZone: { value: new THREE.Vector3(...(ZONE[kind] ?? ZONE.hydrolox)) },
      };
      this.bells = new THREE.InstancedMesh(
        bell,
        new THREE.ShaderMaterial({
          ...HEAT,
          uniforms: this.heat,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
        engines.length,
      );
      engines.forEach((e, i) => this.bells.setMatrixAt(i, m.identity().setPosition(e.position)));
      this.bells.renderOrder = 20;
    }
    const mid = engines
      .reduce((a, e) => a.add(e.position), new THREE.Vector3())
      .divideScalar(engines.length);
    // It reaches the engine bay and the tanks, not the cabin: there is a whole ship in between.
    this.light = new THREE.PointLight(x.light, 0, 12 + 14 * engines[0].radius, 2);
    this.light.position.copy(mid).y -= engines[0].radius * 2.2;
    this.power = 420 * engines.length * engines[0].radius ** 2 * Math.max(0.5, x.glow);
    this.group = new THREE.Group();
    this.group.add(this.mesh, this.hot, this.light);
    if (this.bells) this.group.add(this.bells);
    this.set(0);
  }

  /**
   * @param {number} throttle 0–1
   * @param {{pressure?:number, chamber?:number, time?:number, clearance?:number}} [o]
   *   pressure: outside air [Pa]; clearance: metres to the ground along the exhaust; jump: not the next moment in the film.
   */
  set(
    throttle,
    { pressure = 0, chamber = 9e6, time = 0, clearance = Infinity, jump = false } = {},
  ) {
    const u = this.uniforms;
    const on = throttle > 0.004;
    this.mesh.visible = this.hot.visible = on;
    u.uThrottle.value = throttle;
    u.uTime.value = time % 1000;
    const re = this.engines[0].radius;
    if (pressure > 5) {
      const disk = (0.67 * 2 * this.throat * re * Math.sqrt(chamber / pressure)) / re;
      u.uDisk.value = disk;
      u.uFan.value = 0.08;
      u.uLen.value = Math.min(disk * 2.6, clearance / re);
    } else {
      u.uDisk.value = 0;
      u.uFan.value = 1.05;
      u.uLen.value = Math.min(36, clearance / re);
    }
    if (this.bells) {
      // Metal heats up within seconds and cools slowly. After a jump in the film it is simply hot or cold.
      const dt = time - (this.before ?? -9);
      this.before = time;
      const h = this.heat.uHeat;
      h.value =
        dt >= 0 && dt < 0.5 && !jump
          ? h.value + (throttle - h.value) * (1 - Math.exp(-dt / (throttle > h.value ? 1.6 : 4.5)))
          : throttle;
      this.bells.visible = h.value > 0.02;
    }
    this.light.intensity = on
      ? this.power * throttle * (0.92 + 0.08 * Math.sin(time * 61) * Math.sin(time * 37))
      : 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.hot.geometry.dispose();
    this.hot.material.dispose();
    this.mesh.dispose();
    this.hot.dispose();
    this.bells?.geometry.dispose();
    this.bells?.material.dispose();
    this.bells?.dispose();
  }
}
