/**
 * The flight film: turns a flight plan (flight/plan.js) into pictures.
 *
 * The plan says where the ship is, how it is moving and what time it is. This
 * file places the ship, planets, Sun and stars to match, points the camera and
 * drives flames, dust and light. Attitude is handled with quaternions, so turns
 * are smooth and never lock up.
 */
import * as THREE from 'three';
import '../core/shadows.js';
import { OrbitRig } from '../core/OrbitRig.js';
import { Planet } from '../bodies/Planet.js';
import { Sky } from '../bodies/Sky.js';
import { MaterialLibrary } from '../ships/materials.js';
import { buildShip, specFor } from '../ships/buildShip.js';
import { buildLander } from '../ships/lander.js';
import { buildAstronaut } from '../ships/astronaut.js';
import { cabinWindow } from '../ships/window.js';
import { Plume } from '../fx/plume.js';
import { entryPlasma } from '../fx/plasma.js';
import { debris } from '../fx/debris.js';
import { Volume } from '../fx/Volume.js';
import { SpaceScene } from '../space/SpaceScene.js';
import { SurfaceScene } from '../surface/SurfaceScene.js';
import { IceHome, ICE_HOME_RADIUS } from '../surface/IceHome.js';
import { onProgress } from '../core/assets.js';
import { noteLoading } from '../core/quality.js';
import { LANDING_SITE } from '../../flight/plan.js';
import {
  AU,
  altAz,
  earthAxes,
  eclipticToEquatorial,
  landingStateAt,
  localFrame,
  marsAxes,
  planetVectors,
  sunAt,
  vectorBetween,
} from '../../physics/index.js';
import { norm, sub } from '../../physics/ephemeris3d.js';

const V3 = THREE.Vector3;
const v = (a) => new V3(a[0], a[1], a[2]);
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const DEG = Math.PI / 180;
const R_SITE = 3389.5e3;

/**
 * Camera moves. az: 0 = ahead of the ship looking back, 180 = behind looking
 * forward. el: degrees above the flight plane. d: distance in ship lengths.
 * Each row runs from its u to the next; `cut` jumps instead of gliding.
 * lit: how far to lean towards the sunlit side; anti: lean the other way, for silhouettes.
 */
const MOVES = {
  departure: [
    { u: 0, az: 208, el: 15, d: 1.75, fov: 38, lit: 0.5 },
    { u: 0.2, az: 192, el: 24, d: 1.6, fov: 38, lit: 0.3 },
    { u: 0.29, az: 178, el: 23, d: 1.5, fov: 40 },
    { u: 0.46, az: 160, el: 31, d: 1.55, fov: 44 },
    { u: 0.64, az: 206, el: 9, d: 1.5, fov: 42 },
    { u: 0.74, az: 150, el: 13, d: 1.6, fov: 38 },
    { u: 0.75, az: 44, el: 16, d: 1.7, fov: 40, cut: true },
    { u: 1, az: 6, el: 7, d: 2.3, fov: 33 },
  ],
  cruise: [
    { u: 0, az: 168, el: 14, d: 1.9, fov: 36, lit: 0.4 },
    { u: 0.36, az: 96, el: 22, d: 1.25, fov: 36, lit: 0.8 },
    { u: 0.4, az: 70, el: 6, d: 0.66, fov: 38, at: 0.33, lit: 0.9, cut: true },
    { u: 0.66, az: 42, el: 12, d: 0.74, fov: 38, at: 0.33, lit: 0.8 },
    { u: 0.67, az: 250, el: -6, d: 2.3, fov: 30, anti: 1, cut: true },
    { u: 1, az: 190, el: 7, d: 1.9, fov: 34, anti: 0.3 },
  ],
  arrival: [
    { u: 0, az: 188, el: 7, d: 1.9, fov: 32 },
    { u: 0.4, az: 162, el: 10, d: 1.7, fov: 42 },
    { u: 0.56, az: 124, el: 17, d: 1.55, fov: 46 },
    { u: 0.68, az: 56, el: 15, d: 1.6, fov: 46 },
    { u: 0.75, az: 38, el: 12, d: 1.6, fov: 44 },
    { u: 0.76, az: 20, el: 5, d: 1.9, fov: 42, anti: 1, cut: true },
    { u: 1, az: 10, el: 4, d: 2.3, fov: 38, anti: 1 },
  ],
  landing: [
    { u: 0, az: 140, el: 12, d: 62, fov: 38 },
    { u: 0.14, az: 76, el: 7, d: 56, fov: 40 },
    { u: 0.27, az: 48, el: 16, d: 54, fov: 42 },
    { u: 0.36, az: 152, el: 24, d: 60, fov: 46 },
    { u: 0.5, az: 206, el: 31, d: 56, fov: 48 },
    { u: 0.62, az: 158, el: 20, d: 50, fov: 48 },
    { u: 0.735, az: 52, el: 13, d: 52, fov: 46 },
  ],
};

const ease = (x) => x * x * (3 - 2 * x);

function sampleMoves(rows, u) {
  let i = rows.length - 1;
  while (i > 0 && rows[i].u > u) i -= 1;
  const a = rows[i];
  const b = rows[i + 1];
  const k = b && !b.cut ? ease(clamp((u - a.u) / (b.u - a.u), 0, 1)) : 0;
  const m = (key, d = 0) => lerp(a[key] ?? d, (b && !b.cut ? b[key] : a[key]) ?? d, k);
  return { az: m('az') * DEG, el: m('el') * DEG, d: m('d'), fov: m('fov'), at: m('at') };
}

export class FlightView {
  /**
   * @param {object} o
   * @param {ReturnType<import('../../flight/plan.js').buildFlightPlan>} o.plan
   * @param {boolean} [o.reduced] Reduced motion: no camera drift or shake.
   * @param {(state: object, view: FlightView) => void} [o.onFrame] Called after every update.
   */
  constructor({ plan, reduced = false, onFrame }) {
    this.plan = plan;
    this.reduced = reduced;
    this.onFrame = onFrame;
    this.clock = 0;
    this.rate = 1;
    this.playing = true;
    this.mode = 'auto';
    this.labels = [];
    this.throttle = 0;
    this.exposure = null;
    this.maxThrust = plan.landing.samples.reduce((a, q) => Math.max(a, q.thrust), 1);
    this.look = {
      exposure: 1,
      bloom: 0.06,
      saturation: 1.04,
      contrast: 1.05,
      vignette: 0.26,
      grain: 0.014,
      fade: 0,
    };
  }

  async init(stage) {
    this.stage = stage;
    const { renderer, tier } = stage;
    this.lib = new MaterialLibrary(renderer, tier.name === 'low' ? 256 : 512);
    this.sky = new Sky(tier);
    this.earth = new Planet('earth', tier);
    this.mars = new Planet('mars', tier);
    this.off = onProgress((p) => {
      this.progress = p.total ? p.loaded / p.total : 0;
    });
    await Promise.all([
      this.sky.load(stage.textures),
      this.earth.load(stage.textures, { best: false }),
    ]);
    this.space = new SpaceScene(stage, this.sky);

    const spec = specFor(this.plan.rocket);
    this.ship = buildShip(this.lib, spec);
    this.length = this.ship.userData.length - this.ship.userData.base;
    this.shipBody = new THREE.Group(); // turns about the ship's middle
    this.ship.position.y = -this.ship.userData.center;
    this.shipBody.add(this.ship);
    this.plume = new Plume(this.ship.userData.engines, this.ship.userData.plume, tier);
    this.ship.add(this.plume.group);
    this.space.near.add(this.shipBody);
    this.space.setShadowSize(this.length * 0.72);
    if (this.plan.isShip) {
      this.aeroGlow = entryPlasma(5.4, 70, { long: true });
      this.space.near.add(this.aeroGlow);
    }
    this.window = cabinWindow(this.lib);
    this.window.visible = false;
    this.rig = new OrbitRig(this.space.camera, stage.canvas, {
      distance: this.length * 2,
      min: this.length * 0.35,
      max: this.length * 9,
    });
    this.prepareMoves();
    this.layers = this.space.layers;
    this.space.enter([this.earth, this.mars]);
    this.current = 'space';
    this.sunAzimuth = sunAt(
      this.plan.touchdownMs + 1.2 * 3600e3,
      LANDING_SITE.lat,
      LANDING_SITE.lon,
    ).azimuth;
    // Sharper Earth, then Mars and the landing site, while the flight is already running.
    this.earth.load(stage.textures).catch(() => {});
    this.marsReady = false;
    this.loadMars();
  }

  async loadMars() {
    this.marsFailed = false;
    noteLoading(true);
    window.addEventListener('pagehide', (this.done = () => noteLoading(false)), { once: true });
    try {
      await this.mars.load(this.stage.textures);
      await this.buildSite();
      this.marsReady = true;
    } catch (err) {
      if (!this.disposed) {
        this.marsFailed = true;
        console.error('Mars could not be loaded', err);
      }
    } finally {
      this.done();
      window.removeEventListener('pagehide', this.done);
    }
  }

  async buildSite() {
    const { stage, lib, plan } = this;
    const big = plan.isShip;
    this.homeAt = big ? [-34, 62] : [-12, 34];
    const [hx, hy] = this.homeAt;
    const surface = new SurfaceScene(stage, this.sky, this.mars);
    await surface.load({
      clear: [
        [0, 0, big ? 16 : 9],
        [hx, hy, ICE_HOME_RADIUS + 5],
      ],
    });
    if (this.disposed) {
      surface.dispose();
      return;
    }
    this.surface = surface;
    const ground = (x, y) => surface.terrain.heightAt(x, y);
    this.lander = big ? buildShip(lib, specFor(plan.rocket)) : buildLander(lib, plan.rocket.color);
    this.landerBody = new THREE.Group();
    this.landerBody.add(this.lander);
    this.lander.userData.wings.forEach((w) => {
      w.visible = false;
    });
    this.landerPlume = new Plume(
      big ? this.lander.userData.landingEngines : this.lander.userData.engines,
      'methalox',
      stage.tier,
    );
    this.lander.add(this.landerPlume.group);
    surface.near.add(this.landerBody);
    this.landingGlow = entryPlasma(big ? 5.6 : this.lander.userData.shieldRadius, big ? 80 : 74, {
      long: big,
    });
    surface.near.add(this.landingGlow);
    // The ice house, already built by robots before the crew arrives.
    this.home = new IceHome(lib);
    this.home.group.rotation.x = Math.PI / 2;
    const place = new THREE.Group();
    place.add(this.home.group);
    place.position.set(hx, hy, ground(hx, hy) - 0.12);
    place.rotation.z = Math.atan2(-hy, -hx) + 0.55;
    surface.near.add(place);
    surface.terrain.home.value.set(hx, hy, ICE_HOME_RADIUS, 0);
    this.place = place;
    this.people = [];
    const k = big ? 1.7 : 1;
    for (const [x, y, a, pose] of [
      [hx * 0.1 - 3.6, hy * 0.6, 2.75, 'walk'],
      [hx * 0.1 - 5.1, hy * 0.56, 2.6, 'walk'],
      [8.6 * k, -4.4 * k, -0.7, 'stand'],
    ]) {
      const m = buildAstronaut(lib, {
        pose,
        stripe: this.people.length === 1 ? '#3f7fd0' : '#e2572b',
      });
      m.rotation.set(Math.PI / 2, a, 0, 'XYZ');
      m.position.set(x, y, ground(x, y));
      surface.near.add(m);
      this.people.push(m);
    }
    this.pebbles = debris(stage.tier.name === 'low' ? 160 : 520);
    surface.near.add(this.pebbles);
    this.flood = new THREE.SpotLight(0xfff0d8, 0, 90, 0.75, 0.6, 2);
    surface.near.add(this.flood, this.flood.target);
    this.volume = new Volume(stage.renderer, stage.tier);
    this.volume.resize(stage.pw, stage.ph);
    surface.resize(1, 1, stage.canvas.clientWidth / Math.max(1, stage.canvas.clientHeight));
    this.earthPoint = this.space.points.earth.clone();
    this.earthPoint.material = this.space.points.earth.material.clone();
    this.earthPoint.material.uniforms.uColor.value.setRGB(1.6, 2.2, 3.4);
    surface.back.add(this.earthPoint);
    // Build the shaders before they are needed, so the change of scene does not stutter.
    // The sky light must be in place first: materials with and without it are different shaders.
    surface.near.environment = surface.distant.environment = this.space.near.environment;
    if (stage.renderer.compileAsync && !stage.manual) {
      const all = [
        [surface.near, surface.camera],
        [surface.distant, surface.distantCamera],
        [this.volume.scene, this.volume.camera],
      ];
      const late = new Promise((r) => {
        setTimeout(r, 8000);
      });
      await Promise.race([
        Promise.all(all.map(([scene, camera]) => stage.renderer.compileAsync(scene, camera))),
        late,
      ]).catch(() => {});
    }
  }

  /** Leans each camera position towards (or away from) the Sun, worked out from this mission's real geometry. */
  prepareMoves() {
    const turn = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
    this.moves = Object.fromEntries(
      Object.entries(MOVES).map(([id, rows]) => {
        const phase = this.plan.phases.find((p) => p.id === id);
        let last = null;
        return [
          id,
          rows.map((row) => {
            const out = { ...row };
            if (row.lit || row.anti) {
              const s = this.plan.at(
                phase.start + phase.seconds * Math.min(0.999, row.u + (row.cut ? 0.05 : 0)),
              );
              const { side, vel, sun } = this.frameOf(s);
              const sunAz = Math.atan2(sun.dot(side), sun.dot(vel)) / DEG;
              out.az =
                row.az + turn(sunAz + (row.anti ? 180 : 0) - row.az) * (row.anti ?? row.lit * 0.7);
            }
            if (last !== null) out.az = last + turn(out.az - last); // go the short way round
            last = out.az;
            return out;
          }),
        ];
      }),
    );
  }

  /** Directions that matter to a ship in space: along the path, up, sideways, to the Sun. */
  frameOf(s) {
    const pos = v(s.position);
    const vel = v(s.velocity).normalize();
    let sunVec; // to the Sun, equatorial [m]
    if (s.phase === 'departure')
      sunVec = eclipticToEquatorial(planetVectors('earth', s.utc).r).map((q) => -q);
    else if (s.phase === 'arrival')
      sunVec = eclipticToEquatorial(planetVectors('mars', s.utc).r).map((q) => -q);
    else sunVec = s.position.map((q) => -q);
    // "Up" is away from the planet, or north of the ecliptic between planets.
    const side = (s.about === 'sun' ? new V3(0, -0.3978, 0.9175) : pos.clone().normalize())
      .cross(vel)
      .normalize();
    return {
      pos,
      vel,
      side,
      up: vel.clone().cross(side).normalize(),
      sun: v(sunVec).normalize(),
      sunDistance: norm(sunVec) / AU,
    };
  }

  seek(clock) {
    this.clock = clamp(clock, 0, this.plan.total);
    this.jump = true;
  }

  /** @param {'auto'|'free'|'window'} mode */
  setCamera(mode) {
    this.mode = mode;
    this.rig.touched = 0;
    this.lookYaw = this.lookPitch = 0;
    this.jump = true;
  }

  resize(w, h, aspect) {
    this.aspect = aspect;
    this.css = [w, h];
    this.space.resize(aspect);
    this.surface?.resize(w, h, aspect);
    this.volume?.resize(this.stage.pw, this.stage.ph);
  }

  /** Eases a number towards a target; jumps after a seek or when frames are drawn one by one. */
  follow(now, target, dt, speed) {
    return now === null || this.jump || !dt
      ? target
      : now + (target - now) * (1 - Math.exp(-dt * speed));
  }

  update(dt, time) {
    const { plan } = this;
    const marsAt = plan.starts.arrival;
    if (this.playing && !this.waiting)
      this.clock = Math.min(plan.total, this.clock + dt * this.rate);
    this.waiting = this.clock >= marsAt && !this.marsReady;
    const s = plan.at(this.waiting ? marsAt - 0.02 : this.clock);
    this.state = s;
    const next = s.phase === 'landing' || s.phase === 'surface' ? 'surface' : 'space';
    if (next !== this.current) this.enter(next);
    this.labels = [];
    this.time = time;
    if (next === 'space') this.updateSpace(s, dt, time);
    else this.updateSurface(s, dt, time);
    // Dip to black between phases.
    const p = plan.phases.find((q) => q.id === s.phase);
    const edge =
      Math.min(
        s.clock - p.start + (p.start === 0 ? 0.25 : 0),
        p.id === 'surface' ? 99 : p.end - s.clock,
      ) / Math.max(1, this.rate);
    this.look.fade = this.waiting ? 1 : ease(clamp(edge / 0.45, 0, 1));
    if (this.stage.manual) this.look.fade = 1;
    this.jump = false;
    this.onFrame?.(s, this);
  }

  enter(name) {
    this.current = name;
    this.exposure = null;
    if (name === 'surface') {
      this.surface.enter();
      this.layers = this.surface.layers;
      this.rig.camera = this.surface.camera;
      this.look.ao = { radius: 1.1, far: 170, strength: 0.85 };
    } else {
      this.space.enter([this.earth, this.mars]);
      this.layers = this.space.layers;
      this.rig.camera = this.space.camera;
      this.look.ao = null;
      this.look.volumetric = null;
    }
    this.jump = true;
  }

  /** Nose along `nose`, solar wings able to face the Sun. */
  attitude(nose, sun, spare) {
    const x = nose.clone().cross(sun);
    if (x.lengthSq() < 1e-4) x.copy(spare);
    x.normalize();
    if (this.plan.isShip) x.negate(); // bare steel towards the Sun, tiles away from it
    const z = x.clone().cross(nose).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, nose, z));
  }

  trackSun(ship, body, sun) {
    const s = sun.clone().applyQuaternion(body.quaternion.clone().invert());
    const a = Math.atan2(-s.y, s.z);
    ship.userData.wings.forEach((w) => {
      w.rotation.x = a;
    });
  }

  /** Lays the glow of entry along a long ship's belly: stretched along the hull, streaming back with the wind. */
  wrap(glow, wind, hull, center) {
    const x = wind.clone().cross(hull).normalize();
    glow.matrixAutoUpdate = false;
    glow.matrix
      .makeBasis(x, wind, hull)
      .scale(new V3(1, 1, 4.1))
      .setPosition(center.clone().addScaledVector(wind, 4.4));
    glow.matrixWorldNeedsUpdate = true;
  }

  updateSpace(s, dt, time) {
    const { plan, space } = this;
    const { pos, vel, side, up, sun, sunDistance } = this.frameOf(s);
    const ms = s.utc;

    // Attitude.
    const prograde = this.attitude(vel, sun, side);
    let q = prograde;
    if (s.phase === 'arrival') {
      let other;
      if (plan.isShip) {
        // belly to the wind, nose high
        const a = 66 * DEG;
        const nose = vel.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        const belly = vel.clone().multiplyScalar(Math.sin(a)).addScaledVector(up, -Math.cos(a));
        other = new THREE.Quaternion().setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(nose.clone().cross(belly), nose, belly),
        );
      } else other = this.attitude(vel.clone().negate(), sun, side); // engines first
      const k =
        ease(clamp((s.u - 0.3) / 0.14, 0, 1)) *
        (plan.isShip ? 1 - ease(clamp((s.u - 0.8) / 0.14, 0, 1)) : 1);
      q = prograde.clone().slerp(other, k);
    }
    this.shipBody.quaternion.copy(q);
    this.trackSun(this.ship, this.shipBody, sun);
    this.ship.userData.wings.forEach((w) => {
      if (w.userData.stowable) w.visible = !(s.phase === 'arrival' && s.u > 0.36);
    });
    if (!this.reduced)
      this.ship.userData.spinners.forEach((m) => {
        m.rotation.y = time * m.userData.spin;
      });

    // Engines.
    this.throttle = this.follow(this.throttle, s.burning ? 1 : 0, dt * this.rate, 5);
    this.plume.set(this.throttle, { time });
    if (this.aeroGlow) {
      const heat = s.aerobraking
        ? Math.sqrt(clamp(1 - ((2 * s.toPeriapsis) / plan.captureTime) ** 2, 0, 1))
        : 0;
      this.aeroGlow.visible = heat > 0.01;
      this.aeroGlow.userData.uniforms.uHeat.value = heat * 0.72;
      this.aeroGlow.userData.uniforms.uTime.value = time;
      this.lib.setHeat(heat * 0.85, vel);
      if (heat) {
        this.wrap(this.aeroGlow, vel, new V3(0, 1, 0).applyQuaternion(q), new V3());
      }
    }

    // Planets.
    const km = 1e-3;
    const bodies = [];
    const distant = { earth: null, mars: null };
    const matrix = (a) => new THREE.Matrix3().set(...a.x, ...a.y, ...a.z);
    if (s.phase === 'departure') {
      bodies.push({
        planet: this.earth,
        center: pos.clone().multiplyScalar(-km),
        toBody: matrix(earthAxes(ms)),
      });
      this.mars.mesh.visible = false;
    } else if (s.phase === 'arrival') {
      bodies.push({
        planet: this.mars,
        center: pos.clone().multiplyScalar(-km),
        toBody: matrix(marsAxes(ms)),
      });
      this.mars.setDust(0.075);
      this.earth.mesh.visible = false;
      distant.earth = v(vectorBetween('mars', 'earth', ms)).normalize();
    } else {
      for (const id of ['earth', 'mars']) {
        const to = v(eclipticToEquatorial(sub(planetVectors(id, ms).r, s.ecliptic)));
        const planet = this[id];
        if (to.length() * km < 1.2e6 && (id === 'earth' || this.marsReady))
          bodies.push({
            planet,
            center: to.multiplyScalar(km),
            toBody: matrix(id === 'earth' ? earthAxes(ms) : marsAxes(ms)),
          });
        else {
          planet.mesh.visible = false;
          distant[id] = to.normalize();
        }
      }
      this.mars.setDust(0.075);
    }
    this.earth.uniforms.uTime.value = (ms / 1000) % 1e6;

    // Camera.
    const basis = { x: side, up, z: vel };
    const cam = space.camera;
    const move = sampleMoves(this.moves[s.phase], s.u);
    const narrow = clamp(1.25 / Math.max(0.3, this.aspect ?? 1.6), 1, 2.1); // step back on tall screens
    const span = Math.min(this.length, 70);
    const nose = new V3(0, 1, 0).applyQuaternion(q);
    const target = nose.multiplyScalar(move.at * this.length);
    this.aim(
      cam,
      { basis, target, az: move.az, el: move.el, distance: move.d * span * narrow, fov: move.fov },
      dt,
      () => {
        // From the cabin: towards the planet's horizon, or ahead when there is none near.
        const down = s.about === 'sun' ? null : pos.clone().normalize().negate();
        const R = s.about === 'earth' ? 6371e3 : 3389.5e3;
        const dip = down ? Math.asin(Math.min(1, R / pos.length())) : 0;
        const dir = down
          ? down.multiplyScalar(Math.cos(dip * 0.86)).addScaledVector(vel, Math.sin(dip * 0.86))
          : vel.clone().addScaledVector(side, 0.35).normalize();
        return { position: new V3(), direction: dir, up };
      },
      this.shipBody,
      space.near,
    );

    // Exposure, like a camera left on automatic: brighter over the night side.
    const day = 1.12 * sunDistance ** 2;
    const below = s.about === 'sun' ? 1 : smoothstep(pos.clone().normalize().dot(sun), -0.26, 0.12); // is the ground under the ship in daylight?
    const far =
      s.about === 'sun'
        ? 1
        : smoothstep(pos.length() / (s.about === 'earth' ? 6371e3 : 3389.5e3), 1.7, 3.2);
    const target2 = lerp(
      s.phase === 'departure' ? 2.5 : day * 2,
      day * (s.phase === 'arrival' ? 1.2 : 1.05),
      Math.max(below, far),
    );
    this.exposure = this.follow(this.exposure, target2, dt, 1.4);
    this.look.exposure = this.exposure;
    this.plume.uniforms.uGain.value =
      this.plume.gain * (1.15 / Math.max(1.15, this.exposure)) ** 0.75; // the lens closes down for bright flames
    const stars =
      s.phase === 'cruise' ? 0.6 : lerp(0.42, 0.05, Math.max(below, clamp(far * 1.6, 0, 0.8)));
    this.stars = this.follow(this.stars ?? null, stars, dt, 1.2);
    Object.assign(this.look, {
      saturation: 1.05,
      contrast: 1.06,
      bloom: 0.062,
      lift: [0, 0.001, 0.003],
      gain: [1.01, 1, 1],
      gamma: [1, 1, 1],
    });
    if (s.phase === 'arrival') Object.assign(this.look, { saturation: 1.1, gain: [1.02, 1, 0.98] });
    // Planet light on the ship's edges.
    const near = bodies[0];
    if (near) {
      const d = near.center.length() / near.planet.radius;
      const lit =
        clamp(-near.center.clone().normalize().dot(sun) * 0.5 + 0.6, 0.04, 1) *
        smoothstep(1 / d, 0.05, 0.8);
      this.lib.setRim(
        s.about === 'earth'
          ? [0.35 * lit, 0.55 * lit, 0.95 * lit]
          : [0.42 * lit, 0.25 * lit, 0.14 * lit],
        near.center.clone().normalize(),
      );
    } else this.lib.setRim([0.05, 0.06, 0.08], sun);
    this.lib.rim.uSunVis.value = 1;

    space.update(
      {
        sun,
        sunDistance,
        stars: this.stars,
        bodies,
        distant,
        about: s.about === 'sun' ? null : s.about,
      },
      this.jump ? 99 : dt,
    );

    // Names for the planets.
    for (const id of ['earth', 'mars']) {
      const body = bodies.find((b) => b.planet.id === id);
      const dir =
        distant[id] ??
        (body && body.center.length() > body.planet.radius * 14
          ? body.center.clone().normalize()
          : null);
      if (dir)
        this.label(id, id === 'earth' ? 'Earth' : 'Mars', dir.clone().multiplyScalar(1e5), cam);
    }
  }

  updateSurface(s, dt, time) {
    const { plan, surface } = this;
    const { terrain } = surface;
    const ms = s.utc;
    const big = plan.isShip;
    const sunInfo = sunAt(ms, LANDING_SITE.lat, LANDING_SITE.lon);
    const dirOf = ({ altitude, azimuth }) =>
      new V3(
        Math.sin(azimuth) * Math.cos(altitude),
        Math.cos(azimuth) * Math.cos(altitude),
        Math.sin(altitude),
      );
    const sun = dirOf(sunInfo);
    const axes = marsAxes(ms);
    const f = localFrame(axes, LANDING_SITE.lat, LANDING_SITE.lon);
    const row = (a) => [a, f.east, a, f.north, a, f.up];
    const d3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const toBody = new THREE.Matrix3().set(
      ...['x', 'y', 'z'].flatMap((k) => {
        const r = row(axes[k]);
        return [d3(r[0], r[1]), d3(r[2], r[3]), d3(r[4], r[5])];
      }),
    );
    this.sky.group.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().set(...f.east, 0, ...f.north, 0, ...f.up, 0, 0, 0, 0, 1),
    );
    const sunDistance = norm(planetVectors('mars', ms).r) / AU;
    const site = terrain.heightAt(0, 0);
    const base = -this.lander.userData.base;

    // Where the lander is.
    const P = new V3(0, 0, site);
    let nose = new V3(0, 0, 1);
    let velocity = new V3(0, 0, -1);
    let heat = 0;
    let q = null;
    const landing = s.phase === 'landing';
    if (landing && !s.landed) {
      const a = s.toGo / R_SITE;
      const upL = new V3(-Math.sin(a), 0, Math.cos(a));
      const east = new V3(Math.cos(a), 0, Math.sin(a));
      P.copy(upL).multiplyScalar(R_SITE + s.altitude + site);
      P.z -= R_SITE;
      velocity = east
        .clone()
        .multiplyScalar(Math.cos(s.angle))
        .addScaledVector(upL, Math.sin(s.angle));
      const along = velocity.clone().negate();
      const upright = 1 - smoothstep(s.speed, 6, 70);
      const ign = plan.landing.events.find((e) => e.id === 'ignition').t;
      const flip = ease(clamp((s.sinceEntry - ign + 4) / 9, 0, 1));
      if (big) {
        const alpha = 64 * DEG;
        const n1 = velocity
          .clone()
          .multiplyScalar(Math.cos(alpha))
          .addScaledVector(
            upL.clone().addScaledVector(velocity, -upL.dot(velocity)).normalize(),
            Math.sin(alpha),
          )
          .normalize();
        const side = new V3(0, 1, 0);
        const quat = (n) => {
          const x = n.clone().cross(side).cross(n).normalize();
          const belly = x.clone().cross(n).normalize();
          if (belly.dot(velocity) < 0 && flip < 0.5) {
            belly.negate();
            x.negate();
          }
          return new THREE.Quaternion().setFromRotationMatrix(
            new THREE.Matrix4().makeBasis(x, n, belly),
          );
        };
        const n2 = along.clone().lerp(upL, upright).normalize();
        q = quat(n1).slerp(quat(n2), flip);
      } else
        nose = along
          .addScaledVector(upL, 0.16 * (1 - flip))
          .lerp(upL, upright)
          .normalize();
      heat = Math.sqrt(clamp(s.heating / plan.landing.summary.peakHeating, 0, 1));
      // The shield falls away once the engines have it.
      if (this.lander.userData.shield) {
        const t = s.sinceEntry - ign - 1.2;
        const sh = this.lander.userData.shield;
        const drop = t > 0 ? 6 * t + 4.5 * t * t : 0;
        sh.visible = drop < 900;
        sh.position.set(drop * 0.12, -1.05 - drop, 0);
        sh.rotation.set(t > 0 ? t * 0.12 : 0, 0, t > 0 ? t * 0.09 : 0);
      }
    } else if (this.lander.userData.shield) this.lander.userData.shield.visible = false;

    // Keep numbers small high up: draw the near layer around the lander.
    const height = P.z - site;
    if (height > 1500) surface.origin.set(Math.round(P.x), Math.round(P.y), Math.round(P.z));
    else surface.origin.set(0, 0, 0);
    const O = surface.origin;
    this.landerBody.position.copy(P).sub(O);
    this.lander.position.y = base;
    this.landerBody.quaternion.copy(
      q ?? new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), nose),
    );
    if (!q && !big)
      this.landerBody.quaternion.multiply(
        new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), 0.62),
      ); // ladder towards the house
    if (big && !q)
      this.landerBody.quaternion.setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(new V3(0, 1, 0), new V3(0, 0, 1), new V3(1, 0, 0)),
      );
    const local = height < 1500;
    [this.place, ...this.people, this.surface.rocks.group].forEach((o) => {
      o.visible = local;
    });
    if (landing)
      this.people.forEach((o) => {
        o.visible = false;
      });

    // Flames, plasma, dust.
    const burn = landing && s.burning ? clamp(s.thrust / this.maxThrust, 0.28, 1) : 0;
    this.throttle = this.follow(this.throttle, burn, dt * this.rate, 7);
    const air = 700 * Math.exp(-Math.max(0, s.altitude ?? 0) / 11100);
    const exit = this.lander.userData.engines[0].position.y + base;
    const clearance = landing ? Math.max(0.6, (s.altitude ?? 0) + exit + 0.4) : 2;
    this.landerPlume.set(this.throttle, {
      pressure: air,
      time,
      clearance: Math.max(0.6, clearance),
    });
    if (this.lander.userData.skin)
      this.lander.userData.skin.emissiveIntensity = heat ** 3 * 1.5; // the fabric itself glows
    else this.lib.setHeat(heat, velocity); // and so do a ship's tiles
    this.landingGlow.visible = heat > 0.05;
    this.landingGlow.userData.uniforms.uHeat.value = heat * (big ? 0.66 : 0.86);
    this.landingGlow.userData.uniforms.uTime.value = time;
    if (heat > 0.05) {
      const axis = new V3(0, 1, 0).applyQuaternion(this.landerBody.quaternion);
      if (big)
        this.wrap(
          this.landingGlow,
          velocity,
          axis,
          this.landerBody.position
            .clone()
            .addScaledVector(axis, this.lander.userData.center + base),
        );
      else {
        const z = new V3(0, 0, 1).addScaledVector(velocity, -velocity.z).normalize();
        this.landingGlow.quaternion.setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(velocity.clone().cross(z), velocity, z),
        );
        this.landingGlow.position
          .copy(this.landerBody.position)
          .addScaledVector(axis, -0.2)
          .addScaledVector(velocity, 0.8);
      }
    }
    const since = this.clock - plan.starts.surface;
    const T = plan.landing.summary.duration;
    const kick = landing ? smoothstep(-(s.altitude ?? 0), big ? -120 : -58, -3) * this.throttle : 0;
    const settle = landing ? (s.landed ? 1 : kick) : Math.exp(-Math.max(0, since) / 5.5);
    const age = landing ? Math.max(0, s.sinceEntry - (T - 13)) : 13 + Math.max(0, since) * 2.2;
    this.settle = settle;
    const dustOn = settle > 0.012 && local;
    const reach = (big ? 95 : 58) * (1 - Math.exp(-age / 5));
    const vu = this.volume.uniforms;
    vu.uDust.value.set(
      dustOn ? 0.3 * settle : 0,
      Math.max(2, reach),
      1 + age * 0.1,
      landing ? 0 : Math.max(0, since),
    );
    vu.uCloud.value.set(0, 0, site);
    vu.uTime.value = time % 500;
    this.pebbles.visible = kick > 0.02 && local;
    const pu = this.pebbles.userData.uniforms;
    pu.uTime.value = time % 1000;
    pu.uPower.value = kick;
    pu.uFloor.value = site;

    // Sunlight and shadow.
    const R = big ? 74 : 52;
    const shadowAt = height > 260 ? P : new V3(P.x * 0.5, P.y * 0.5 + (big ? 14 : 8), site);
    surface.setShadowArea(shadowAt, height > 260 ? (big ? 34 : 14) : R, height > 260 ? 150 : 420);

    // Camera.
    this.surfaceCamera(s, dt, {
      P,
      site,
      height,
      sun,
      velocity,
      ground: (x, y) => terrain.heightAt(x, y),
    });

    const nightness = smoothstep(-sunInfo.altitude, 0.02, 0.2);
    surface.update({ sun, sunDistance, toBody, stars: nightness * 0.55 }, this.jump ? 99 : dt);
    const vis = height > 260 ? 1 : terrain.sunSeenFrom(P.x, P.y, P.z + 4, sun);
    this.lib.rim.uSunVis.value = vis;
    this.landerPlume.uniforms.uGain.value =
      this.landerPlume.gain * (1.15 / Math.max(1.15, this.exposure ?? 1.15)) ** 0.6;
    const light = surface.sunColor.map(
      (c) => (c / Math.max(...surface.sunColor, 1e-5)) * surface.sunLight.intensity,
    );
    const dusk = smoothstep(sunInfo.altitude, -0.13, 0.32); // 1 in the afternoon, 0 when dark
    const skyLight = [0.62 * dusk ** 1.6, 0.4 * dusk ** 1.6, 0.27 * dusk ** 1.5].map(
      (c) => c + 0.0006,
    );
    this.volume.setSun(surface.sunLight, sun, light, skyLight, vis);
    vu.uHaze.value = local ? 0.0009 + 0.0035 * settle : 0;
    pu.uSunD.value.copy(sun);
    pu.uLit.value.set(light[0] * vis + 1.2, light[1] * vis + 0.9, light[2] * vis + 0.7);
    this.lib.setRim([0.16 * dusk, 0.12 * dusk, 0.1 * dusk], sun);

    // Lamps and the house: a fixed real brightness, so they take over as the Sun goes.
    const lampsOn = (landing && height < 400) || dusk < 0.75 ? 1 : 0;
    this.lamps = this.follow(this.lamps ?? null, lampsOn, dt, 1.2);
    const power = this.lamps * lerp(0.35, 1.6, dusk);
    const world = (p) =>
      new V3(p.x, p.y + base, p.z)
        .applyQuaternion(this.landerBody.quaternion)
        .add(this.landerBody.position);
    const spots = this.lander.userData.lamps ?? [new V3(3.6, 7, 4.2), new V3(-3.6, 7, 4.2)];
    vu.uLamp.value.forEach((l, i) => {
      if (!spots[i]) {
        l.w = 0;
        return;
      }
      const w = world(spots[i]);
      l.set(w.x, w.y, w.z, local ? 46 * power : 0);
      const out = new V3(spots[i].x, 0, spots[i].z).normalize().multiplyScalar(0.75);
      vu.uLampDir.value[i]
        .set(out.x, -1, out.z)
        .applyQuaternion(this.landerBody.quaternion)
        .normalize();
    });
    const lampAt = world(spots[0]);
    this.flood.position.copy(lampAt);
    this.flood.target.position.set(lampAt.x + 9, lampAt.y - 4, site);
    this.flood.intensity = local ? (big ? 420 : 150) * power : 0;
    const fire = world(new V3(0, exit - base - 1.5, 0));
    vu.uFire.value.set(fire.x, fire.y, fire.z, local ? (big ? 2600 : 700) * this.throttle : 0);
    const inside = lerp(0.05, 0.62, dusk ** 1.3);
    this.home.update(
      time,
      sun,
      light.map((c) => c * vis),
      inside,
    );
    terrain.home.value.w = inside * lerp(1.5, 0.5, dusk);
    terrain.clock.value = time;
    this.look.volumetric =
      local && (this.stage.tier.volumetric || dustOn) ? this.volume.render : null;

    // Exposure and grade: afternoon gold, blue sunset, dark night.
    let ev =
      height > 5000
        ? lerp(4.1, 2.45, smoothstep(height, 5000, 32000))
        : lerp(2.8, 4.1, smoothstep(height, 250, 2500));
    const a = sunInfo.altitude / DEG;
    if (a < 22) ev = lerp(4.4, ev, smoothstep(a, 6, 22));
    if (a < 6) ev = lerp(15, 4.4, smoothstep(a, -2.5, 6));
    if (a < -2.5) ev = lerp(34, 15, smoothstep(a, -14, -2.5));
    this.exposure = this.follow(this.exposure, ev, dt, 1.6);
    this.look.exposure = this.exposure;
    Object.assign(this.look, {
      saturation: lerp(1.02, 1, dusk) - 0.1 * smoothstep(height, 300, 3000),
      contrast: lerp(1.03, 1.07, dusk),
      bloom: lerp(0.09, 0.055, dusk),
      vignette: 0.3,
      lift: [0.002, 0.002, lerp(0.007, 0.002, dusk)],
      gamma: [1, 1, 1],
      gain: [lerp(0.98, 1.03, dusk), 1, lerp(1.06, 0.98, dusk)],
    });

    // Earth in the sky.
    const e = altAz(vectorBetween('mars', 'earth', ms), f);
    this.earthPoint.visible = nightness > 0.25 && e.altitude > 0.02;
    if (this.earthPoint.visible) {
      const dir = dirOf(e);
      this.earthPoint.position.copy(dir).multiplyScalar(5000);
      this.earthPoint.material.uniforms.uSize.value = 13 * this.stage.pixelRatio;
      if (
        terrain.sunSeenFrom(this.surface.eye.x, this.surface.eye.y, this.surface.eye.z, dir) > 0.5
      )
        this.label('earth', 'Earth', dir.multiplyScalar(1e5), surface.camera);
    }
    if (!landing && s.u > 0.2 && s.u < 0.62)
      this.label(
        'home',
        'Ice house · concept',
        new V3(this.homeAt[0], this.homeAt[1], site + 8.4),
        surface.camera,
        true,
      );
    if (landing && height < 60e3 && height > 700)
      this.label('site', LANDING_SITE.name, new V3(0, 0, site).sub(O), surface.camera, true);
  }

  /** Ground-level and chase cameras for the landing and the evening after it. */
  surfaceCamera(s, dt, { P, site, height, ground }) {
    const { plan, surface } = this;
    const big = plan.isShip;
    const k = big ? 2.35 : 1;
    const cam = surface.camera;
    const O = surface.origin;
    const narrow = clamp(1.25 / Math.max(0.3, this.aspect ?? 1.6), 1, 2);
    const sunSide = new V3(-Math.sin(this.sunAzimuth), -Math.cos(this.sunAzimuth), 0); // away from the sunset
    const across = new V3(-sunSide.y, sunSide.x, 0);
    const stand = (away, over, up) => {
      const p = sunSide
        .clone()
        .multiplyScalar(away * k * Math.sqrt(narrow))
        .addScaledVector(across, over * k);
      p.z = ground(p.x, p.y) + up;
      return p;
    };
    const [hx, hy] = this.homeAt;
    let pose; // {position, target, fov} in site coordinates
    const g0 = stand(40, 13, 1.75);
    if (s.phase === 'landing' && s.u < 0.735) {
      const m = sampleMoves(this.moves.landing, s.u);
      const basis = { x: new V3(0, 1, 0), up: new V3(0, 0, 1), z: new V3(1, 0, 0) };
      const target = P.clone()
        .sub(O)
        .add(new V3(0, 0, big ? 18 : 3));
      this.aim(
        cam,
        { basis, target, az: m.az, el: m.el, distance: m.d * (big ? 1.9 : 1) * narrow, fov: m.fov },
        dt,
        () => this.cabin(s, P, O),
        this.landerBody,
        surface.near,
      );
      this.keepAbove(cam, O, ground);
      return;
    }
    if (s.phase === 'landing') {
      const w = ease(clamp((s.u - 0.735) / 0.2, 0, 1));
      const top = P.clone().add(new V3(0, 0, big ? 22 : 4.4));
      pose = {
        position: g0,
        target: top.lerp(new V3(0, 0, site + (big ? 20 : 4)), s.landed ? 1 : 0),
        fov: lerp(34, 46, w) * (height > 600 ? 0.7 : 1),
      };
    } else if (s.u < 0.22) {
      const w = ease(s.u / 0.22);
      pose = {
        position: g0.clone().lerp(stand(31, 9, 1.7), w),
        target: new V3(0, 0, site + (big ? 20 : 4)),
        fov: 46,
      };
    } else if (s.u < 0.42) {
      const w = ease((s.u - 0.22) / 0.2);
      const from = new V3(hx * 0.1 + 14, hy * 0.42 - 3, 0).lerp(
        new V3(hx * 0.1 + 7, hy * 0.5, 0),
        w,
      );
      from.z = ground(from.x, from.y) + 1.75;
      pose = { position: from, target: new V3(hx, hy, ground(hx, hy) + 2.9), fov: 48 };
    } else if (s.u < 0.64) {
      const w = ease((s.u - 0.42) / 0.22);
      const p = stand(46, 7, 1.7).lerp(stand(40, 3, 1.65), w);
      const look = sunSide
        .clone()
        .multiplyScalar(-60)
        .addScaledVector(across, big ? -14 : -7);
      pose = { position: p, target: new V3(look.x, look.y, site + (big ? 15 : 8.5)), fov: 42 };
    } else {
      // Night: the house in front, Earth (if it is up) above it.
      const w = ease(clamp((s.u - 0.64) / 0.36, 0, 1));
      const e = plan.earthRise;
      const az = e.altitude > 0.06 ? e.azimuth : this.sunAzimuth;
      const d = new V3(Math.sin(az), Math.cos(az), 0);
      const off = new V3(-d.y, d.x, 0);
      const p = new V3(hx, hy, 0).addScaledVector(d, -lerp(33, 29, w)).addScaledVector(off, 5.5);
      p.z = ground(p.x, p.y) + 1.7;
      const el = clamp(e.altitude > 0.06 ? e.altitude * 0.62 : 0.2, 0.14, 0.3);
      pose = {
        position: p,
        target: p.clone().add(d.multiplyScalar(40).add(new V3(0, 0, Math.tan(el) * 40))),
        fov: 56,
      };
    }
    if (narrow > 1.05) pose.fov = Math.min(74, pose.fov * Math.sqrt(narrow) * 1.08);
    const focus = pose.target.clone().sub(O);
    const eye = pose.position.clone().sub(O);
    this.aim(
      cam,
      {
        basis: { x: new V3(0, 1, 0), up: new V3(0, 0, 1), z: new V3(1, 0, 0) },
        target: focus,
        position: eye,
        fov: pose.fov,
        orbit:
          s.phase === 'surface' && s.u >= 0.22 && s.u < 0.42
            ? null
            : new V3(0, 0, site + (big ? 18 : 4)).sub(O),
      },
      dt,
      () => this.cabin(s, P, O),
      this.landerBody,
      surface.near,
    );
    this.keepAbove(cam, O, ground);
  }

  /** The view from the lander's window: down along the flight path, then out over the site. */
  cabin(s, P, O) {
    const up = new V3(0, 0, 1);
    const high = this.lander.userData.length * 0.62;
    const position = P.clone().sub(O).addScaledVector(up, high);
    const down =
      s.phase === 'landing' && !s.landed
        ? lerp(0.35, 0.95, smoothstep(s.altitude, 300, 30e3)) * (s.altitude < 400 ? 1.2 : 1)
        : 0.06;
    const [hx, hy] = this.homeAt;
    const flat =
      s.phase === 'landing' && !s.landed ? new V3(1, 0.12, 0) : new V3(hx, hy, 0).normalize();
    return {
      position,
      direction: flat
        .multiplyScalar(Math.cos(down))
        .add(new V3(0, 0, -Math.sin(down)))
        .normalize(),
      up,
    };
  }

  keepAbove(cam, O, ground) {
    const e = cam.position.clone().add(O);
    const low = ground(e.x, e.y) - (e.x * e.x + e.y * e.y) / 6.779e6 + 1.1;
    if (e.z < low) {
      cam.position.z += low - e.z;
      e.z = low;
    }
    this.surface.eye.copy(e);
  }

  /**
   * Points the camera: scripted, steered by hand, or out of a window.
   * @param {{basis, target:THREE.Vector3, az?:number, el?:number, distance?:number, position?:THREE.Vector3, fov:number, orbit?:THREE.Vector3|null}} shot
   */
  aim(cam, shot, dt, cabin, body, scene) {
    const { rig } = this;
    const center = shot.orbit ?? shot.target;
    if (this.mode !== 'window' && rig.active && this.mode !== 'free') this.mode = 'free';
    rig.basis = shot.basis;
    if (this.mode === 'window') {
      const c = cabin();
      if (rig.active) {
        this.lookYaw = clamp(
          (this.lookYaw ?? 0) + (rig.want.azimuth - this.seenAz) * 0.6,
          -1.2,
          1.2,
        );
        this.lookPitch = clamp(
          (this.lookPitch ?? 0) + (rig.want.elevation - this.seenEl) * 0.6,
          -0.8,
          0.8,
        );
      }
      this.seenAz = rig.want.azimuth;
      this.seenEl = rig.want.elevation;
      cam.up.copy(c.up);
      cam.position.copy(c.position);
      const right = c.direction.clone().cross(c.up).normalize();
      const d = c.direction
        .clone()
        .applyAxisAngle(c.up, this.lookYaw ?? 0)
        .applyAxisAngle(right, -(this.lookPitch ?? 0));
      cam.lookAt(c.position.clone().add(d));
      this.setFov(cam, 58);
      cam.updateMatrixWorld();
      if (this.window.parent !== scene) scene.add(this.window);
      this.window.visible = true;
      this.window.position.copy(cam.position);
      this.window.quaternion.copy(cam.quaternion);
      const s = this.aspect < 1 ? 0.62 : 1;
      this.window.scale.set(s, s, 1);
      body.visible = false;
      return;
    }
    this.window.visible = false;
    body.visible = true;
    if (this.mode === 'free') {
      rig.target.copy(center);
      rig.update(dt);
      this.setFov(cam, 42);
      return;
    }
    // Scripted: glide, and keep the hand controls in step so a drag starts from here.
    cam.up.copy(shot.basis.up);
    if (shot.position) cam.position.copy(shot.position);
    else {
      const { x, up, z } = shot.basis;
      const ce = Math.cos(shot.el);
      cam.position
        .copy(shot.target)
        .addScaledVector(z, Math.cos(shot.az) * ce * shot.distance)
        .addScaledVector(x, Math.sin(shot.az) * ce * shot.distance)
        .addScaledVector(up, Math.sin(shot.el) * shot.distance);
    }
    cam.lookAt(shot.target);
    this.setFov(cam, shot.fov);
    if (!this.reduced && this.throttle > 0.05) {
      // engines shake the camera, a little
      const a = this.throttle * 0.0011;
      const t = this.time * 31;
      cam.rotateX(a * Math.sin(t * 1.7) * Math.sin(t * 0.61));
      cam.rotateY(a * Math.sin(t * 1.3 + 1) * Math.cos(t * 0.53));
    }
    cam.updateMatrixWorld();
    const off = cam.position.clone().sub(center);
    const dist = Math.max(1, off.length());
    const el = Math.asin(clamp(off.dot(shot.basis.up) / dist, -1, 1));
    const az = Math.atan2(off.dot(shot.basis.x), off.dot(shot.basis.z));
    Object.assign(rig, { azimuth: az, elevation: el, distance: dist });
    Object.assign(rig.want, {
      azimuth: az,
      elevation: el,
      distance: clamp(dist, rig.min, rig.max),
    });
    this.seenAz = az;
    this.seenEl = el;
    if (this.current === 'surface') {
      rig.min = this.plan.isShip ? 26 : 12;
      rig.max = 900;
      rig.minElevation = -0.12;
    } else {
      rig.min = this.length * 0.35;
      rig.max = this.length * 9;
      rig.minElevation = -1.5;
    }
  }

  setFov(cam, fov) {
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  /** Adds an on-screen name at a direction or point (scene axes of the near camera). */
  label(id, text, point, cam, isPoint = false) {
    const p = isPoint ? point.clone() : point.clone().add(cam.position);
    p.project(cam);
    if (p.z > 1 && !isPoint) p.z = 0.5;
    const inFront =
      (isPoint ? point.clone().sub(cam.position) : point.clone()).dot(
        new V3(0, 0, -1).applyQuaternion(cam.quaternion),
      ) > 0;
    if (!inFront || Math.abs(p.x) > 0.96 || Math.abs(p.y) > 0.9) return;
    this.labels.push({ id, text, x: (p.x * 0.5 + 0.5) * 100, y: (0.5 - p.y * 0.5) * 100 });
  }

  dispose() {
    this.disposed = true;
    this.off?.();
    this.rig?.dispose();
    this.plume?.dispose();
    this.landerPlume?.dispose();
    this.volume?.dispose();
    this.home?.dispose();
    this.surface?.dispose();
    this.space?.dispose();
    this.sky?.dispose();
    this.earth?.dispose();
    this.mars?.dispose();
    this.lib?.dispose();
    [this.shipBody, this.landerBody, this.window].forEach((g) =>
      g?.traverse((o) => o.geometry?.dispose()),
    );
  }
}

export { landingStateAt };
