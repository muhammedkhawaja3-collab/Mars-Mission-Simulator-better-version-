/** Development harness: builds a scene by name and renders single frames on demand (not part of the app). */
import * as THREE from 'three';
import { Stage } from './core/Stage.js';
import './core/shadows.js';
import { Planet } from './bodies/Planet.js';
import { Sky } from './bodies/Sky.js';
import * as P from '../physics/index.js';
import { HangarView } from './views/HangarView.js';
import { Plume } from './fx/plume.js';
import { entryPlasma } from './fx/plasma.js';
import { buildLander } from './ships/lander.js';
import { buildShip } from './ships/buildShip.js';
import { MaterialLibrary } from './ships/materials.js';
import { OrbitRig } from './core/OrbitRig.js';
import { SurfaceScene } from './surface/SurfaceScene.js';
import { IceHome, ICE_HOME_RADIUS } from './surface/IceHome.js';
import { Volume } from './fx/Volume.js';
import { Kit } from './ships/kit.js';
import { Crew, idle, walk } from './ships/crew.js';

const q = new URLSearchParams(location.search);
const stage = new Stage(document.getElementById('c'), {
  tier: q.get('tier') ?? 'medium',
  manual: true,
});
const V = (a) => new THREE.Vector3(...a);
const bodyMatrix = (ax) => new THREE.Matrix3().set(...ax.x, ...ax.y, ...ax.z);

class PlanetView {
  constructor(id, opts) {
    this.id = id;
    this.o = opts;
  }
  async init(s) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.o.fov ?? 35, 1.6, 0.1, 1e9);
    this.sky = new Sky(s.tier);
    await this.sky.load(s.textures);
    this.planet = new Planet(this.id, s.tier);
    await this.planet.load(s.textures);
    this.scene.add(this.sky.group, this.sky.sun, this.planet.mesh);
    this.layers = [{ scene: this.scene, camera: this.camera }];
    this.look = { exposure: this.o.exposure ?? 1, bloom: 0.05 };
  }
  resize(w, h, a) {
    this.camera.aspect = a;
    this.camera.updateProjectionMatrix();
  }
  update() {
    const {
      lat = 0,
      lon = 0,
      alt = 9000,
      sunLat = 0,
      sunLon = 40,
      look = null,
      stars = 0.2,
    } = this.o;
    const ax = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
    const n = V(P.surfaceNormal(ax, lat, lon));
    const R = this.planet.radius;
    const f = P.localFrame(ax, lat, lon);
    const sun = V(P.surfaceNormal(ax, sunLat, sunLon));
    this.camera.up.set(0, 0, 1);
    if (look) {
      // {az, el}: look along a local direction
      const a = (look.az * Math.PI) / 180,
        e = (look.el * Math.PI) / 180;
      const d = V(f.north)
        .multiplyScalar(Math.cos(a) * Math.cos(e))
        .addScaledVector(V(f.east), Math.sin(a) * Math.cos(e))
        .addScaledVector(V(f.up), Math.sin(e));
      this.camera.up.copy(V(f.up));
      this.camera.lookAt(d);
    } else this.camera.lookAt(n.clone().negate());
    this.camera.updateMatrixWorld();
    this.planet.setPose(
      n.clone().multiplyScalar(-(R + alt)),
      alt,
      bodyMatrix(ax),
      sun,
      this.o.sun ?? 1,
    );
    this.sky.setSun(sun, this.o.au ?? 1.4, this.camera);
    this.sky.setVisibility(stars);
    if (this.o.clock !== undefined) this.planet.uniforms.uClock.value = this.o.clock;
    if (this.o.dust !== undefined) this.planet.setDust(this.o.dust);
    if (this.o.multi !== undefined) this.planet.uniforms.uMulti.value.fromArray(this.o.multi);
    if (this.o.grade) Object.assign(this.look, this.o.grade);
  }
  dispose() {}
}
class FxView {
  constructor(o) {
    this.o = o;
  }
  async init(s) {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1.6, 0.3, 3000);
    this.lib = await MaterialLibrary.create(s);
    this.kit = await Kit.load(s, this.lib);
    const e = new THREE.Scene();
    e.background = new THREE.Color(0.05, 0.06, 0.08).multiplyScalar(this.o.env ?? 1);
    const g = new THREE.PMREMGenerator(s.renderer);
    this.scene.environment = g.fromScene(e).texture;
    const l = new THREE.DirectionalLight(0xffffff, 3.6);
    l.position.set(3, 5, 4);
    this.scene.add(l);
    this.ship = this.o.lander
      ? buildLander(this.lib, this.kit)
      : buildShip(this.lib, this.kit, this.o.spec);
    this.scene.add(this.ship);
    const u = this.ship.userData;
    this.plume = new Plume(u.engines, this.o.kind ?? u.plume, s.tier);
    this.ship.add(this.plume.group);
    if (this.o.heat) {
      this.pl = entryPlasma(u.shieldRadius ?? u.radius, 60);
      this.pl.rotation.x = Math.PI;
      this.scene.add(this.pl);
      this.pl.userData.uniforms.uHeat.value = this.o.heat;
      this.pl.userData.uniforms.uTime.value = 3;
    }
    if (this.o.noShield && u.shield) u.shield.visible = false;
    this.rig = new OrbitRig(this.camera, s.canvas, {
      azimuth: this.o.az ?? 0.8,
      elevation: this.o.el ?? 0.1,
      distance: this.o.dist ?? 60,
      min: 1,
      max: 1e4,
    });
    this.rig.target.y = this.o.ty ?? 0;
    this.layers = [{ scene: this.scene, camera: this.camera }];
    this.look = { exposure: this.o.exposure ?? 1, bloom: 0.06 };
  }
  resize(w, h, a) {
    this.camera.aspect = a;
    this.camera.updateProjectionMatrix();
  }
  update() {
    this.rig.update(0);
    this.plume.set(this.o.throttle ?? 1, {
      pressure: this.o.p ?? 0,
      time: 3.3,
      clearance: this.o.clear ?? Infinity,
    });
  }
  dispose() {}
}
class CrewView {
  constructor(o) {
    this.o = o;
  }
  async init(s) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0.23, 0.17, 0.12);
    this.camera = new THREE.PerspectiveCamera(30, 1.6, 0.05, 300);
    this.lib = await MaterialLibrary.create(s);
    const e = new THREE.Scene();
    e.background = new THREE.Color(0.34, 0.25, 0.18);
    this.scene.environment = new THREE.PMREMGenerator(s.renderer).fromScene(e).texture;
    const l = new THREE.DirectionalLight(0xfff0e0, 3.4);
    l.position.set(3, 4, 3.5);
    l.castShadow = true;
    l.shadow.mapSize.setScalar(2048);
    Object.assign(l.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.1, far: 20 });
    this.scene.add(l);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.MeshStandardMaterial({ color: 0x8a5a3c, roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const crew = await Crew.load(s, this.lib);
    (
      this.o.show ?? [
        ['walk', 0],
        ['walk', 0.25],
        ['walk', 0.5],
        ['idle', 2],
        ['idle', 5, 1],
      ]
    ).forEach(([k, t, w], i, a) => {
      const p = crew.person();
      p.position.x = (i - (a.length - 1) / 2) * 1.05;
      p.rotation.y = this.o.turn ?? 0.7;
      if (k === 'walk') walk(p, t);
      else idle(p, t, { wave: w ?? 0 });
      this.scene.add(p);
    });
    this.layers = [{ scene: this.scene, camera: this.camera }];
    this.look = { exposure: this.o.exposure ?? 1, bloom: 0.04 };
    const [x, y, z] = this.o.eye ?? [0, 1.5, 7.4];
    this.camera.position.set(x, y, z);
    this.camera.lookAt(new THREE.Vector3(...(this.o.look ?? [0, 0.95, 0])));
  }
  resize(w, h, a) {
    this.camera.aspect = a;
    this.camera.updateProjectionMatrix();
  }
  update() {}
  dispose() {}
}
class GroundView {
  constructor(o) {
    this.o = o;
  }
  async init(s) {
    this.sky = new Sky(s.tier);
    await this.sky.load(s.textures);
    this.surface = new SurfaceScene(s, this.sky);
    await this.surface.load({ clear: [[0, 0, 9]] });
    this.surface.enter();
    this.layers = this.surface.layers;
    this.look = { exposure: 1.7, bloom: 0.05 };
    if (this.o.lander) {
      this.lib = await MaterialLibrary.create(s);
      this.kit = await Kit.load(s, this.lib);
      const l = buildLander(this.lib, this.kit);
      l.userData.shield.visible = false;
      l.rotation.x = Math.PI / 2;
      l.position.z = this.surface.terrain.heightAt(0, 0);
      this.surface.near.add(l);
      this.home = new IceHome(this.lib, this.kit);
      const hx = -12,
        hy = 34;
      this.home.group.rotation.set(Math.PI / 2, 0, 0);
      const w = new THREE.Group();
      w.add(this.home.group);
      w.rotation.z = -0.9;
      w.position.set(hx, hy, this.surface.terrain.heightAt(hx, hy) - 0.15);
      this.surface.near.add(w);
      this.surface.terrain.home.value.set(hx, hy, ICE_HOME_RADIUS, 0);
      this.vol = new Volume(s.renderer, s.tier);
      this.look.volumetric = this.vol.render;
    }
  }
  resize(w, h, a) {
    this.surface.resize(w, h, a);
    this.vol?.resize(stage.pw, stage.ph);
  }
  update() {
    const {
      ms = Date.parse('2029-07-05T00:00Z'),
      hour = 16.5,
      eye = [30, -20, 1.8],
      look = [0, 0, 4],
      fov = 45,
      exposure,
      stars = 0,
      abs = false,
    } = this.o;
    const t = P.nextLocalTime(ms, 77.426, hour);
    const sun = P.sunAt(t, 18.4556, 77.426);
    const ce = Math.cos(sun.altitude);
    const dir = new THREE.Vector3(
      Math.sin(sun.azimuth) * ce,
      Math.cos(sun.azimuth) * ce,
      Math.sin(sun.altitude),
    );
    this.sunInfo = [sun.altitude * 57.3, sun.azimuth * 57.3];
    const f = P.localFrame({ x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, 18.4556, 77.426);
    const toBody = new THREE.Matrix3().set(
      f.east[0],
      f.north[0],
      f.up[0],
      f.east[1],
      f.north[1],
      f.up[1],
      f.east[2],
      f.north[2],
      f.up[2],
    );
    const c = this.surface.camera;
    c.fov = fov;
    this.surface.eye.set(
      eye[0],
      eye[1],
      eye[2] + (abs ? 0 : this.surface.terrain.heightAt(eye[0], eye[1])),
    );
    c.position.copy(this.surface.eye);
    c.lookAt(
      new THREE.Vector3(
        look[0],
        look[1],
        look[2] + (abs ? 0 : this.surface.terrain.heightAt(look[0], look[1])),
      ),
    );
    c.updateProjectionMatrix();
    this.surface.setShadowArea(new THREE.Vector3(0, 0, 0), 60);
    this.surface.update({ sun: dir, sunDistance: 1.55, toBody, stars }, 0.1);
    if (this.vol) {
      const S = this.surface,
        sc = S.sunColor.map((c) => (c * S.sunLight.intensity) / Math.max(...S.sunColor, 1e-5));
      const vis = S.terrain.sunSeenFrom(0, 0, S.terrain.heightAt(0, 0) + 3, dir);
      this.lib.rim.uSunVis.value = vis;
      this.vol.setSun(S.sunLight, dir, sc, this.o.sky ?? [0.3, 0.2, 0.13], vis);
      this.vol.uniforms.uHaze.value = this.o.haze ?? 0.0012;
      this.vol.uniforms.uDust.value.set(...(this.o.dust ?? [0, 1, 1, 0]));
      this.vol.uniforms.uTime.value = 5;
      this.home.update(
        this.o.t ?? 4,
        dir,
        sc.map((c) => c * vis),
        this.o.inside ?? 1,
      );
      S.terrain.home.value.w = (this.o.inside ?? 1) * 0.6;
    }
    if (exposure) this.look.exposure = exposure;
    if (this.o.ao !== 0) this.look.ao = { radius: 0.9, far: 160, strength: 0.9 };
  }
  dispose() {}
}
import { FlightView } from './views/FlightView.js';
import { MarsMapView } from './views/MarsMapView.js';
import { buildRace } from '../flight/race.js';
import { buildMissionResults } from '../model/fleet.js';
import { tripsOf } from '../model/trips.js';
import { initialState } from '../state/missionReducer.js';
const wait = (f, ms = 60000) =>
  new Promise((ok, no) => {
    const t = performance.now();
    const i = setInterval(() => {
      if (f()) {
        clearInterval(i);
        ok();
      } else if (performance.now() - t > ms) {
        clearInterval(i);
        no(new Error('timeout'));
      }
    }, 50);
  });
import { HeroView } from './views/HeroView.js';
import { MapView } from './views/MapView.js';
window.lab = {
  async hero() {
    await stage.setView(new HeroView({ reduced: true }));
    return 'ok';
  },
  async map(o = {}) {
    const { fleet } = buildMissionResults({ ...initialState.config, ...(o.config ?? {}) });
    const v = new MapView({ trips: tripsOf(fleet), reduced: true, race: o.race });
    await stage.setView(v);
    v.setDate(v.trips[0].departureMs + (o.day ?? 70) * 864e5);
    window.mv = v;
    return v.trips.length;
  },
  /** The map of Mars. `mars(o)` opens it, `look(o)` goes somewhere at once. */
  async mars(o = {}) {
    const v = new MarsMapView({ reduced: true, start: o });
    await stage.setView(v);
    window.mm = v;
    return 'ok';
  },
  async look(o = {}, ink = {}) {
    const { mm } = window;
    Object.assign(mm.want, o);
    Object.assign(mm.at, o);
    Object.assign(mm.ink, ink);
    mm.groundKm = undefined;
    stage.frame(0);
    if (mm.ground === 'loading') await wait(() => mm.ground !== 'loading');
    stage.frame(0);
    const t = performance.now();
    stage.frame(0);
    stage.renderer.getContext().finish();
    return Math.round(performance.now() - t) + ' ms, ground ' + mm.ground;
  },
  async flight(key = 'chemical', o = {}) {
    const config = { ...initialState.config, customRocket: o.parts ?? null, ...(o.config ?? {}) };
    const race = buildRace(buildMissionResults(config).rockets.filter((r) => !r.failed));
    const view = new FlightView({ race, key, reduced: false });
    view.playing = false;
    await stage.setView(view);
    window.fv = view;
    if (o.mars !== false) await wait(() => view.marsReady || view.marsFailed);
    await wait(() => view.maps);
    return { total: view.plan.total, ready: view.marsReady, starts: view.plan.starts };
  },
  /** Film seconds into a phase ("departure", 12) instead of a share of it. */
  sec(phase, seconds, o) {
    const p = window.fv.plan.phases.find((q) => q.id === phase);
    return window.lab.at(phase, seconds / p.seconds, o);
  },
  ride(key) {
    const { fv } = window;
    fv.ride(key);
    stage.frame(0);
    stage.frame(0);
    return JSON.stringify({ clock: fv.clock, phase: fv.state.phase, current: fv.current });
  },
  at(phase, u, o = {}) {
    const { fv } = window;
    const p = fv.plan.phases.find((q) => q.id === phase);
    if (o.mode) fv.setCamera(o.mode);
    fv.seek(p.start + p.seconds * u - (u >= 1 ? 0.01 : 0));
    const t = performance.now();
    stage.frame(0);
    stage.frame(0);
    stage.renderer.getContext().finish();
    return (
      Math.round(performance.now() - t) +
      ' ' +
      JSON.stringify({
        ev: +fv.look.exposure.toFixed(2),
        labels: fv.labels.map((l) => `${l.text} @${l.x.toFixed(0)},${l.y.toFixed(0)}`),
      })
    );
  },
  async ground(o) {
    const t = performance.now();
    const v = new GroundView(o);
    await stage.setView(v);
    return Math.round(performance.now() - t) + ' ms rocks ' + v.surface.rocks.count;
  },
  async crew(o = {}) {
    await stage.setView(new CrewView(o));
    return 'ok';
  },
  async fx(o) {
    await stage.setView(new FxView(o));
    return 'ok';
  },
  P,
  THREE,
  stage,
  async planet(id, o) {
    await stage.setView(new PlanetView(id, o));
    return 'ok';
  },
  async hangar(spec, o = {}) {
    const v = new HangarView({ spec, reduced: true });
    await stage.setView(v);
    Object.assign(v.rig.want, o);
    return v.size;
  },
  rig(o) {
    Object.assign(stage.view.rig.want, o);
  },
  /** Puts the camera of a ship view in place at once. */
  eye({ x = 0, y = 0, z = 0, ...o }) {
    const { rig } = stage.view;
    rig.target.set(x, y, z);
    Object.assign(rig.want, o);
    rig.update(100);
  },
  set(o) {
    Object.assign(stage.view.o, o);
    if (o.exposure) stage.view.look.exposure = o.exposure;
    if (o.fov && stage.view.camera) {
      stage.view.camera.fov = o.fov;
      stage.view.camera.updateProjectionMatrix();
    }
  },
  shot() {
    const t = performance.now();
    stage.frame(0);
    stage.renderer.getContext().finish();
    return Math.round(performance.now() - t);
  },
};
window.labReady = true;
