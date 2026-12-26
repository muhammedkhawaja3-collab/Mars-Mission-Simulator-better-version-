/** Development harness: builds a scene by name and renders single frames on demand (not part of the app). */
import * as THREE from 'three';
import { Stage } from './core/Stage.js';
import { Planet } from './bodies/Planet.js';
import { Sky } from './bodies/Sky.js';
import * as P from '../physics/index.js';
import { HangarView } from './views/HangarView.js';

const q = new URLSearchParams(location.search);
const stage = new Stage(document.getElementById('c'), { tier: q.get('tier') ?? 'medium', manual: true });
const V = (a) => new THREE.Vector3(...a);
const bodyMatrix = (ax) => new THREE.Matrix3().set(...ax.x, ...ax.y, ...ax.z);

class PlanetView {
  constructor(id, opts) { this.id = id; this.o = opts; }
  async init(s) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.o.fov ?? 35, 1.6, 0.1, 1e9);
    this.sky = new Sky(s.tier); await this.sky.load();
    this.planet = new Planet(this.id, s.tier); await this.planet.load();
    this.scene.add(this.sky.group, this.sky.sun, this.planet.mesh);
    this.layers = [{ scene: this.scene, camera: this.camera }];
    this.look = { exposure: this.o.exposure ?? 1, bloom: 0.05 };
  }
  resize(w, h, a) { this.camera.aspect = a; this.camera.updateProjectionMatrix(); }
  update() {
    const { lat = 0, lon = 0, alt = 9000, sunLat = 0, sunLon = 40, look = null, stars = 0.2 } = this.o;
    const ax = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    const n = V(P.surfaceNormal(ax, lat, lon)); const R = this.planet.radius;
    const f = P.localFrame(ax, lat, lon);
    const sun = V(P.surfaceNormal(ax, sunLat, sunLon));
    this.camera.up.set(0, 0, 1);
    if (look) { // {az, el}: look along a local direction
      const a = look.az * Math.PI / 180, e = look.el * Math.PI / 180;
      const d = V(f.north).multiplyScalar(Math.cos(a) * Math.cos(e)).addScaledVector(V(f.east), Math.sin(a) * Math.cos(e)).addScaledVector(V(f.up), Math.sin(e));
      this.camera.up.copy(V(f.up)); this.camera.lookAt(d);
    } else this.camera.lookAt(n.clone().negate());
    this.camera.updateMatrixWorld();
    this.planet.setPose(n.clone().multiplyScalar(-(R + alt)), alt, bodyMatrix(ax), sun, this.o.sun ?? 1);
    this.sky.setSun(sun, this.o.au ?? 1.4, this.camera); this.sky.setVisibility(stars); if (this.o.dust !== undefined) this.planet.setDust(this.o.dust); if (this.o.multi !== undefined) this.planet.uniforms.uMulti.value.fromArray(this.o.multi); if (this.o.grade) Object.assign(this.look, this.o.grade);
  }
  dispose() {}
}
window.lab = {
  P, THREE, stage,
  async planet(id, o) { await stage.setView(new PlanetView(id, o)); return 'ok'; },
  async hangar(spec, o = {}) { const v = new HangarView({ spec, reduced: true }); await stage.setView(v); Object.assign(v.rig.want, o); return v.size; },
  rig(o) { Object.assign(stage.view.rig.want, o); },
  set(o) { Object.assign(stage.view.o, o); if (o.exposure) stage.view.look.exposure = o.exposure; if (o.fov) { stage.view.camera.fov = o.fov; stage.view.camera.updateProjectionMatrix(); } },
  shot() { const t = performance.now(); stage.frame(0); stage.renderer.getContext().finish(); return Math.round(performance.now() - t); },
};
window.labReady = true;
