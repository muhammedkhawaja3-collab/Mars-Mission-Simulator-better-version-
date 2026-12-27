/** Mars as it looks from a passing ship: the opening picture. */
import * as THREE from 'three';
import { Planet } from '../bodies/Planet.js';
import { Sky } from '../bodies/Sky.js';
import {
  AU,
  eclipticToEquatorial,
  localFrame,
  marsAxes,
  planetVectors,
} from '../../physics/index.js';
import { norm } from '../../physics/ephemeris3d.js';

const DEG = Math.PI / 180;

export class HeroView {
  /** @param {{reduced?: boolean, date?: number}} [o] */
  constructor({ reduced = false, date = Date.now() } = {}) {
    this.reduced = reduced;
    this.date = date;
    this.look = {
      exposure: 1,
      bloom: 0.055,
      saturation: 1.1,
      contrast: 1.07,
      vignette: 0.2,
      grain: 0.012,
      gain: [1.02, 1, 0.98],
      fade: 0,
    };
  }

  async init(stage) {
    this.stage = stage;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1.6, 1, 1e8);
    this.sky = new Sky(stage.tier);
    this.mars = new Planet('mars', stage.tier);
    await Promise.all([
      this.sky.load(stage.textures),
      this.mars.load(stage.textures, { best: false }),
    ]);
    this.mars.load(stage.textures).catch(() => {});
    this.mars.setDust(0.07);
    this.mars.uniforms.uMulti.value.set(0.5, 0.4, 0.25);
    this.scene.add(this.sky.group, this.sky.sun, this.mars.mesh);
    this.layers = [{ scene: this.scene, camera: this.camera }];
  }

  resize(w, h, aspect) {
    this.aspect = aspect;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt, time) {
    const { camera } = this;
    const t = this.reduced ? 0 : time;
    // The real Sun direction and tilt for today, turning faster than life (one turn in ≈ 20 min).
    const axes = marsAxes(this.date);
    const s = eclipticToEquatorial(planetVectors('mars', this.date).r).map((q) => -q);
    const sun = new THREE.Vector3(...s).normalize();
    const spin = t * 0.3 * DEG;
    const c = Math.cos(spin);
    const n = Math.sin(spin);
    const x = axes.x.map((q, i) => q * c + axes.y[i] * n);
    const y = axes.y.map((q, i) => q * c - axes.x[i] * n);
    // Start over Valles Marineris in the morning light.
    const start =
      Math.atan2(sun.dot(new THREE.Vector3(...axes.y)), sun.dot(new THREE.Vector3(...axes.x))) /
      DEG;
    const roll = (-62 - (start - 38)) * DEG;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const bx = x.map((q, i) => q * cr + y[i] * sr);
    const by = y.map((q, i) => q * cr - x[i] * sr);
    const body = { x: bx, y: by, z: axes.z };
    const f = localFrame({ x: axes.x, y: axes.y, z: axes.z }, 6, start - 38);
    const up = new THREE.Vector3(...f.up);
    const north = new THREE.Vector3(...f.north);
    const R = this.mars.radius;
    const wide = this.aspect > 1.05;
    const distance = R * (wide ? 3.7 : 5.6);
    const center = up.clone().multiplyScalar(-distance);
    camera.up.copy(north).applyAxisAngle(up, -0.2);
    camera.lookAt(center);
    // Slide the planet aside so the words have room.
    const tan = Math.tan((camera.fov * DEG) / 2);
    camera.setViewOffset(
      1000 * this.aspect,
      1000,
      wide ? -190 * Math.min(1.6, this.aspect) : 0,
      wide ? 10 : 250,
      1000 * this.aspect,
      1000,
    );
    camera.updateMatrixWorld();
    this.tan = tan;
    this.mars.setPose(
      center,
      distance - R,
      new THREE.Matrix3().set(...body.x, ...body.y, ...body.z),
      sun,
      0.43,
    );
    this.sky.setSun(sun, norm(s) / AU, camera, 0.4);
    this.sky.setVisibility(0.3, this.stage.pixelRatio);
    this.look.exposure = 2.5;
    this.look.fade =
      this.stage.manual || this.reduced ? 1 : Math.min(1, (this.look.fade ?? 0) + dt * 0.9);
  }

  dispose() {
    this.sky?.dispose();
    this.mars?.dispose();
  }
}
