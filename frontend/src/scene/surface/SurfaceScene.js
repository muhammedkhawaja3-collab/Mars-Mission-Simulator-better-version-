/**
 * Everything at the landing site: sky, terrain, rocks, sunlight and air.
 *
 * Three layers share one camera: sky and planet [km], distant terrain [m], then
 * whatever is within a few hundred metres [m]. Axes: x east, y north, z up.
 */
import * as THREE from 'three';
import { Planet } from '../bodies/Planet.js';
import { sunThroughAir } from '../bodies/air.js';
import { sunSoftness } from '../core/shadows.js';
import { Terrain } from './Terrain.js';
import { Rocks } from './Rocks.js';

/** Dust in the air on a typical day at Jezero: optical depth straight up. */
export const DUST = 0.45;
/** From high up the maps already contain the haze they were photographed through, so less is added. */
const dustSeenFrom = (km) => DUST + (0.13 - DUST) * THREE.MathUtils.smoothstep(km, 0.25, 14);
const SUN_POWER = 3.6;

export class SurfaceScene {
  /** @param {import('../core/Stage.js').Stage} stage @param {import('../bodies/Sky.js').Sky} sky */
  constructor(stage, sky, planet) {
    this.stage = stage;
    this.sky = sky;
    const { tier, renderer } = stage;
    /** Camera position [m]. The near layer is drawn relative to `origin`, which follows the ship high up so small numbers stay precise. */
    this.eye = new THREE.Vector3(0, 0, 2);
    this.origin = new THREE.Vector3();
    this.back = new THREE.Scene();
    this.distant = new THREE.Scene();
    this.near = new THREE.Scene();
    this.backCamera = new THREE.PerspectiveCamera(40, 1.6, 1, 1e7);
    this.distantCamera = new THREE.PerspectiveCamera(40, 1.6, 60, 420e3);
    this.camera = new THREE.PerspectiveCamera(40, 1.6, 0.12, 1500);
    [this.backCamera, this.distantCamera, this.camera].forEach((c) => c.up.set(0, 0, 1));
    this.planet = planet ?? new Planet('mars', tier);
    this.ownsPlanet = !planet;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.sunDir = new THREE.Vector3(0, 0, 1);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1);
    this.sunLight.castShadow = true;
    const s = this.sunLight.shadow;
    s.mapSize.setScalar(tier.shadow);
    s.bias = -0.0006;
    s.normalBias = 0.03;
    this.near.add(this.sunLight, this.sunLight.target);
    this.distantSun = new THREE.DirectionalLight(0xffffff, 1);
    this.distant.add(this.distantSun, this.distantSun.target);
    this.envAge = Infinity;
    this.envSun = new THREE.Vector3();
    this.layers = [
      { scene: this.back, camera: this.backCamera },
      { scene: this.distant, camera: this.distantCamera },
      { scene: this.near, camera: this.camera },
    ];
  }

  /** @param {{clear?: Array<[number, number, number]>}} [opts] */
  async load(opts = {}) {
    await Promise.all([
      this.ownsPlanet ? this.planet.load(this.stage.textures) : null,
      (async () => {
        this.terrain = new Terrain(this.stage.renderer, this.stage.tier, this.planet.uniforms);
        await this.terrain.load(this.stage.textures);
      })(),
    ]);
    this.near.add(this.terrain.near);
    this.distant.add(this.terrain.far);
    this.rocks = await Rocks.load(this.stage, this.terrain, opts);
    this.near.add(this.rocks.group);
    return this;
  }

  setShadowArea(center, halfWidth, depth = 260) {
    const c = this.sunLight.shadow.camera;
    if (c.right !== halfWidth || c.far !== depth) {
      c.left = c.bottom = -halfWidth;
      c.right = c.top = halfWidth;
      c.near = 1;
      c.far = depth;
      c.updateProjectionMatrix();
      this.sunLight.shadow.normalBias = (halfWidth / this.stage.tier.shadow) * 3;
    }
    this.shadowCenter = center;
    this.shadowDepth = depth;
  }

  /**
   * @param {object} f
   * @param {THREE.Vector3} f.sun Direction to the Sun (east, north, up)
   * @param {number} f.sunDistance AU
   * @param {THREE.Matrix3} f.toBody Site axes → Mars axes
   * @param {number} f.stars 0–1
   */
  update({ sun, sunDistance, toBody, stars }, dt) {
    const cam = this.camera;
    const eye = this.eye;
    cam.position.copy(eye).sub(this.origin);
    cam.updateMatrixWorld();
    this.sunDir.copy(sun);
    for (const c of [this.backCamera, this.distantCamera]) {
      c.quaternion.copy(cam.quaternion);
      if (c.fov !== cam.fov || c.aspect !== cam.aspect) {
        c.fov = cam.fov;
        c.aspect = cam.aspect;
        c.updateProjectionMatrix();
      }
    }
    this.distantCamera.position.copy(eye);
    const above = Math.max(2, eye.z - this.terrain.heightAt(eye.x, eye.y));
    const near = above > 260 ? Math.min(3000, above * 0.35) : 60;
    if (Math.abs(this.distantCamera.near - near) > 1) {
      this.distantCamera.near = near;
      this.distantCamera.updateProjectionMatrix();
    }
    this.distantCamera.updateMatrixWorld();
    this.backCamera.position.set(0, 0, 0);
    this.backCamera.updateMatrixWorld();

    const R = this.planet.radius;
    const light = 1 / sunDistance ** 2;
    // The planet's centre is straight below the site; the camera sits at the origin of the back layer.
    this.planet.setPose(
      new THREE.Vector3(-eye.x / 1000, -eye.y / 1000, -R - eye.z / 1000),
      this.altitudeKm(eye),
      toBody,
      sun,
      light,
    );
    const alt = Math.max(0, eye.z / 1000);
    this.planet.setDust(dustSeenFrom(alt));
    const T = sunThroughAir('mars', alt, sun.z, DUST);
    const white = sunThroughAir('mars', alt, 1, 0);
    this.sunColor = T.map((t, i) => t * white[i]);
    this.sky.setSun(
      sun,
      sunDistance,
      this.backCamera,
      light * Math.max(...this.sunColor),
      this.sunColor,
    );
    this.sky.setVisibility(stars, this.stage.pixelRatio, 0.6);

    this.terrain.update(eye, sun);
    const peak = Math.max(...this.sunColor, 1e-5);
    for (const l of [this.sunLight, this.distantSun]) {
      l.color.setRGB(this.sunColor[0] / peak, this.sunColor[1] / peak, this.sunColor[2] / peak);
      l.intensity = SUN_POWER * light * peak;
    }
    const c = (this.shadowCenter ?? eye).clone().sub(this.origin);
    this.sunLight.target.position.copy(c);
    this.sunLight.position.copy(c).addScaledVector(sun, (this.shadowDepth ?? 260) * 0.5);
    this.sunLight.shadow.radius = sunSoftness(this.sunLight.shadow.camera, sunDistance);
    this.distantSun.position.copy(eye).addScaledVector(sun, 1000);
    this.distantSun.target.position.copy(eye);

    // Light from the sky: photograph the back layer into a small environment map now and then.
    this.envAge += dt;
    if (
      this.envSun.angleTo(sun) > 0.006 ||
      Math.abs((this.envAlt ?? 1e9) - alt) > 2 + alt * 0.15 ||
      this.envAge > 20
    )
      this.captureSky(alt);
  }

  /** Height above the shader's sphere [km], kept accurate near the ground. */
  altitudeKm(eye) {
    const h = (eye.x * eye.x + eye.y * eye.y) / 1e6;
    const up = this.planet.radius + eye.z / 1000;
    return Math.max(0.001, Math.sqrt(h + up * up) - this.planet.radius);
  }

  captureSky(alt) {
    this.envAge = 0;
    this.envAlt = alt;
    this.envSun.copy(this.sunDir);
    const hide = this.back.children.filter((o) => o !== this.planet.mesh);
    const v = hide.map((o) => o.visible);
    hide.forEach((o) => {
      o.visible = false;
    });
    const old = this.env;
    this.env = this.pmrem.fromScene(this.back, 0, 1, 1e7, { size: 64 });
    hide.forEach((o, i) => {
      o.visible = v[i];
    });
    this.near.environment = this.distant.environment = this.env.texture;
    old?.dispose();
  }

  resize(w, h, aspect) {
    for (const c of [this.backCamera, this.distantCamera, this.camera]) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
    }
  }

  /** Shows this scene's bodies (the sky is shared with the space scenes). */
  enter() {
    this.back.add(this.sky.group, this.sky.sun, this.planet.mesh);
    this.planet.mesh.visible = true; // hidden while the ship is near Earth
    this.envAge = 1e9;
  }

  dispose() {
    this.terrain?.dispose();
    this.rocks?.dispose();
    if (this.ownsPlanet) this.planet.dispose();
    this.env?.dispose();
    this.pmrem.dispose();
  }
}
