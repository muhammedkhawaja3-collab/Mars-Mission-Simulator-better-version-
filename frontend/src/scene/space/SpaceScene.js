/**
 * The ship in space, near Earth, between planets or near Mars.
 *
 * Far layer [km, camera at the origin]: stars, Sun, planets. Near layer [m, ship
 * at the origin]: the ship itself, lit by the Sun and by an environment map
 * photographed from the far layer, so Earth and Mars light the ship from below.
 * Axes: J2000 equatorial.
 */
import * as THREE from 'three';
import { sunThroughAir } from '../bodies/air.js';
import { sunSoftness } from '../core/shadows.js';
import { Moon } from '../bodies/Moon.js';

const SUN_POWER = 3.6;
const V = () => new THREE.Vector3();

/** A planet too far away to show a disc: one bright point. */
function pointOfLight(color) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
  const uniforms = {
    uColor: { value: new THREE.Color(...color) },
    uSize: { value: 6 },
    uGain: { value: 1 },
  };
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      vertexShader:
        'uniform float uSize; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = uSize; }',
      fragmentShader:
        'uniform vec3 uColor; uniform float uGain; void main(){ vec2 q = gl_PointCoord - .5; gl_FragColor = vec4(uColor * uGain * exp(-dot(q, q) * 22.), 1.); }',
    }),
  );
  p.frustumCulled = false;
  p.renderOrder = 3;
  return p;
}

export class SpaceScene {
  constructor(stage, sky) {
    this.stage = stage;
    this.sky = sky;
    this.back = new THREE.Scene();
    this.near = new THREE.Scene();
    this.backCamera = new THREE.PerspectiveCamera(40, 1.6, 1, 1e9);
    this.camera = new THREE.PerspectiveCamera(40, 1.6, 0.4, 6000);
    this.pmrem = new THREE.PMREMGenerator(stage.renderer);
    this.sun = new THREE.DirectionalLight(0xffffff, SUN_POWER);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(stage.tier.shadow);
    this.sun.shadow.bias = -0.0008;
    this.near.add(this.sun, this.sun.target);
    // A faint light from the camera's side, so the dark side of the ship can still be read.
    this.fill = new THREE.DirectionalLight(0xdfe8ff, 0);
    this.near.add(this.fill, this.fill.target);
    this.points = { earth: pointOfLight([5, 8, 14]), mars: pointOfLight([12, 6, 2.6]) };
    this.moon = new Moon();
    this.back.add(this.points.earth, this.points.mars, this.moon.mesh);
    this.layers = [
      { scene: this.back, camera: this.backCamera },
      { scene: this.near, camera: this.camera },
    ];
    this.envAge = 1e9;
    this.sunDir = V();
  }

  /** One more point of light at infinity, such as a ship's flame far away. */
  addPoint(color) {
    const p = pointOfLight(color);
    p.visible = false;
    this.back.add(p);
    (this.extra ??= []).push(p);
    return p;
  }

  enter(planets) {
    this.back.add(this.sky.group, this.sky.sun, ...planets.map((p) => p.mesh));
    this.sky.group.quaternion.identity();
    this.envAge = 1e9;
  }

  /** Fits the shadow map around an object [m]. */
  setShadowSize(half) {
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -half;
    c.right = c.top = half;
    c.near = 1;
    c.far = half * 4;
    c.updateProjectionMatrix();
    this.shadowHalf = half;
    this.sun.shadow.normalBias = (half / this.stage.tier.shadow) * 4;
  }

  /**
   * @param {object} f
   * @param {THREE.Vector3} f.sun Direction to the Sun.
   * @param {number} f.sunDistance AU
   * @param {number} f.stars 0–1
   * @param {Array<{planet: import('../bodies/Planet.js').Planet, center: THREE.Vector3, toBody: THREE.Matrix3}>} f.bodies
   *   Planets drawn as discs; `center` is relative to the ship [km].
   * @param {Record<'earth'|'mars', THREE.Vector3|null>} f.distant Directions of planets drawn as points.
   * @param {'earth'|'mars'|null} f.about The planet whose air and shadow matter.
   * @param {{center: THREE.Vector3, toEarth: THREE.Vector3}|null} [f.moon] Where the Moon is [km from the ship].
   */
  update({ sun, sunDistance, stars, bodies, distant, about, moon }, dt) {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const back = this.backCamera;
    back.quaternion.copy(cam.quaternion);
    if (back.fov !== cam.fov || back.aspect !== cam.aspect) {
      back.fov = cam.fov;
      back.aspect = cam.aspect;
      back.updateProjectionMatrix();
    }
    back.updateMatrixWorld();
    this.sunDir.copy(sun);
    const light = 1 / sunDistance ** 2;
    let T = [1, 1, 1];
    let nearest = Infinity;
    for (const { planet, center, toBody } of bodies) {
      const c = center.clone().addScaledVector(cam.position, -0.001);
      const d = c.length();
      planet.mesh.visible = d < 2.5e6;
      if (!planet.mesh.visible) continue;
      planet.setPose(c, d - planet.radius, toBody, sun, light);
      nearest = Math.min(nearest, d / planet.radius);
      if (planet.id === about)
        T = sunThroughAir(
          about,
          Math.max(0.1, center.length() - planet.radius),
          -center.dot(sun) / center.length(),
        );
    }
    this.moon.mesh.visible = false;
    if (moon)
      this.moon.setPose(
        moon.center.clone().addScaledVector(cam.position, -0.001),
        moon.toEarth,
        sun,
        light,
      );
    this.sunSeen = Math.max(...T);
    this.sky.setSun(sun, sunDistance, back, Math.max(light * this.sunSeen, 0), T);
    this.sky.setVisibility(stars, this.stage.pixelRatio);
    for (const id of ['earth', 'mars']) {
      const p = this.points[id];
      p.visible = Boolean(distant[id]);
      if (p.visible) {
        p.position.copy(distant[id]).multiplyScalar(5000);
        p.material.uniforms.uSize.value = 11 * this.stage.pixelRatio;
      }
    }
    const peak = Math.max(this.sunSeen, 1e-4);
    this.sun.color.setRGB(T[0] / peak, T[1] / peak, T[2] / peak);
    this.sun.intensity = SUN_POWER * light * this.sunSeen;
    this.sun.position.copy(sun).multiplyScalar((this.shadowHalf ?? 60) * 2);
    this.sun.shadow.radius = sunSoftness(this.sun.shadow.camera, sunDistance);
    this.fill.position
      .copy(cam.position)
      .normalize()
      .multiplyScalar(100)
      .add(new THREE.Vector3(0, 40, 30).applyQuaternion(cam.quaternion));
    this.fill.intensity = SUN_POWER * light * 0.06;
    this.envAge += dt;
    if (this.envAge > (nearest < 4 ? (this.stage.tier.name === 'low' ? 2.5 : 1.1) : 4))
      this.capture();
  }

  capture() {
    this.envAge = 0;
    const hide = [
      this.sky.sun,
      this.sky.group,
      this.points.earth,
      this.points.mars,
      this.moon.mesh,
      ...(this.extra ?? []),
    ];
    const keep = hide.map((o) => o.visible);
    hide.forEach((o) => {
      o.visible = false;
    });
    const old = this.env;
    this.env = this.pmrem.fromScene(this.back, 0, 1, 1e9, { size: 64 });
    hide.forEach((o, i) => {
      o.visible = keep[i];
    });
    this.near.environment = this.env.texture;
    old?.dispose();
  }

  resize(aspect) {
    for (const c of [this.backCamera, this.camera]) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
    }
  }

  dispose() {
    this.env?.dispose();
    this.pmrem.dispose();
    this.moon.dispose();
    [...Object.values(this.points), ...(this.extra ?? [])].forEach((p) => {
      p.geometry.dispose();
      p.material.dispose();
    });
  }
}
