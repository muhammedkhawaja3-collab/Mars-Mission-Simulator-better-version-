/**
 * Getting away from Earth, or into orbit around Mars, seen from above: the
 * planet at its true size, lit as it is at that moment, and the real path of
 * every ship around it. Its counterpart for the way in between is MapView.
 *
 * Axes: J2000 equatorial, planet at the centre, lengths in km. The planet's
 * shader wants the camera at the origin, so the camera only turns and the world
 * is moved past it.
 */
import * as THREE from 'three';
import { OrbitRig } from '../core/OrbitRig.js';
import {
  disposeMarks,
  drawUpTo,
  line,
  nameAt,
  ring,
  sizeLines,
  sizeTicks,
  ticks,
} from '../core/marks.js';
import {
  AU,
  earthAxes,
  eclipticToEquatorial,
  marsAxes,
  planetVectors,
} from '../../physics/index.js';
import { norm } from '../../physics/ephemeris3d.js';
import { DOTS } from '../../flight/plan.js';

const V3 = THREE.Vector3;
const HOUR = 3600;
const LAP = 92.4 * 60; // once around Earth, 400 km up
const TILT = 1; // how steeply the camera looks down on the orbit, in radians
const { clamp } = THREE.MathUtils;
const km = (r) => new V3(r[0] / 1e3, r[1] / 1e3, r[2] / 1e3);

/** Moments between two times, closest together around t = 0, where ships turn the most. */
function spacedOut(from, to, n = 600, beat = 300) {
  const [a, b] = [Math.asinh(from / beat), Math.asinh(to / beat)];
  return Array.from({ length: n + 1 }, (_, i) => beat * Math.sinh(a + ((b - a) * i) / n));
}

/** Where a moment falls in a list of rising times, in pieces (2.5: halfway between the third and fourth). */
function pieceAt(times, t) {
  if (t <= times[0]) return 0;
  let lo = 0;
  let hi = times.length - 1;
  if (t >= times[hi]) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - times[lo]) / (times[hi] - times[lo]);
}

/**
 * What to draw around each planet. t: seconds since ignition, or since the
 * closest point to Mars.
 */
const ABOUT = {
  earth: {
    name: 'Earth',
    zero: (plan) => plan.departureMs,
    at: (plan, t) => plan.earthState(t),
    axes: earthAxes,
    times: () => spacedOut(0, 7 * HOUR),
    tick: DOTS.nearEarth,
    exposure: 1.2,
  },
  mars: {
    name: 'Mars',
    zero: (plan) => plan.arrivalMs,
    at: (plan, t) => plan.marsState(t),
    axes: marsAxes,
    // In from far away, once around, and back to the lowest point.
    times: ({ marsLap }) => [
      ...spacedOut(-9 * HOUR, marsLap / 2),
      ...spacedOut(-marsLap / 2, 0)
        .slice(1)
        .map((t) => t + marsLap),
    ],
    tick: HOUR,
    exposure: 2.6,
  },
};

export class NearMap {
  /**
   * @param {object} o
   * @param {'earth'|'mars'} o.about
   * @param {object[]} o.plans Flight plans (flight/plan.js) of every ship.
   * @param {string} o.key The ship you ride in.
   * @param {import('../bodies/Planet.js').Planet} o.planet Shared with the flight view.
   * @param {import('../bodies/Sky.js').Sky} o.sky Shared too.
   */
  constructor({ about, plans, key, planet, sky }) {
    Object.assign(this, { about, plans, planet, sky, selected: key });
    this.site = ABOUT[about];
    this.labels = [];
    this.free = { x: 1, y: 1 };
    this.look = {
      exposure: this.site.exposure,
      bloom: 0.07,
      saturation: 1.05,
      contrast: 1.05,
      vignette: 0.18,
      grain: 0.008,
    };
  }

  init(stage) {
    this.stage = stage;
    this.scene = new THREE.Scene();
    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.camera = new THREE.PerspectiveCamera(34, 1.6, 10, 1e9); // draws, and stays at the origin
    this.eye = new THREE.PerspectiveCamera(34, 1.6, 10, 1e9); // where the camera really is
    this.layers = [{ scene: this.scene, camera: this.camera }];
    this.ball = { value: new THREE.Vector4() };
    const { site, plans, planet } = this;
    this.rig = new OrbitRig(this.eye, stage.canvas, {
      elevation: TILT,
      azimuth: 0,
      distance: 3e4,
      min: planet.radius * 1.6,
      max: planet.radius * 90,
    });

    this.lines = [];
    this.ships = plans.map((plan) => this.track(plan));
    if (this.about === 'earth')
      // The orbit they all wait in.
      this.add(
        line(
          Array.from({ length: 181 }, (_, i) => km(site.at(plans[0], (-LAP * i) / 180).r)),
          { color: 0x9fb2c8, width: 1.4, opacity: 0.55, dash: [240, 200], ball: this.ball },
        ),
      );
    this.select(this.selected);
  }

  /**
   * Looks down on the orbit with the way out (or the way in) running left to
   * right, from the side where more of the planet is in daylight.
   */
  face(plan) {
    const { site } = this;
    const here = site.at(plan, 0);
    const pole = v(here.r).cross(v(here.v)).normalize();
    const way = v(site.at(plan, this.about === 'earth' ? 5 * HOUR : -8 * HOUR).v);
    const right = way.addScaledVector(pole, -way.dot(pole)).normalize();
    const sun = v(eclipticToEquatorial(planetVectors(this.about, site.zero(plan)).r)).negate();
    const [above, below] = [1, -1].map((side) => {
      const up = pole.clone().multiplyScalar(side);
      const z = right.clone().cross(up);
      const eye = z.clone().multiplyScalar(Math.cos(TILT)).addScaledVector(up, Math.sin(TILT));
      return { x: right, up, z, daylight: eye.dot(sun) / sun.length() };
    });
    const { x, up, z } = below.daylight > above.daylight + 0.2 ? below : above;
    this.basis = { x, up, z };
    this.rig.basis = this.basis;
  }

  /** @param {number} [order] Later ones are drawn over earlier ones; all over the planet, and hidden behind it in their shader. */
  add(o, order = 20) {
    o.renderOrder = order;
    this.world.add(o);
    if (o.isLine2) this.lines.push(o);
    return o;
  }

  /** One ship's path, the bright part it has flown, dots at equal times, and the ship. */
  track(plan) {
    const { site, ball } = this;
    const times = site.times(plan);
    const [from, to] = [times[0], times.at(-1)];
    const points = times.map((t) => km(site.at(plan, t).r));
    const color = new THREE.Color(plan.rocket.color);
    const steps = [];
    for (let t = Math.floor(from / site.tick + 1) * site.tick; t < to; t += site.tick)
      steps.push(t);
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(1, 20, 14),
      new THREE.MeshBasicMaterial({ transparent: true, depthTest: false }),
    );
    return {
      plan,
      times,
      steps,
      color,
      ahead: this.add(line(points, { color, width: 1.8, opacity: 0.42, ball })),
      flown: this.add(line(points, { color, width: 3.4, opacity: 1, ball }), 21),
      dots: this.add(
        ticks(
          steps.map((t) => km(site.at(plan, t).r)),
          { color: color.clone().lerp(new THREE.Color(1, 1, 1), 0.7), ball },
        ),
        23,
      ),
      dot: this.add(dot, 24),
      halo: this.add(ring(color.clone().multiplyScalar(1.6)), 25),
    };
  }

  /** Marks the ship you ride in. */
  select(key) {
    this.selected = key;
    for (const s of this.ships ?? []) {
      const main = s.plan.rocket.key === key;
      s.main = main;
      s.halo.visible = main;
      s.dot.material.color.copy(s.color).multiplyScalar(main ? 5 : 3.4);
      s.flown.material.color.copy(s.color).multiplyScalar(main ? 1.7 : 1.4);
      s.flown.userData.width = main ? 4 : 3.2;
      s.flown.renderOrder = main ? 22 : 21;
    }
    // They all leave from one orbit, but each arrives at Mars its own way.
    const about = this.about === 'mars' && this.plans.find((p) => p.rocket.key === key);
    if (this.rig) this.face(about || this.plans[0]);
    if (this.width) sizeLines(this.lines, this.stage, this.width);
  }

  enter() {
    this.scene.add(this.sky.group, this.sky.sun, this.planet.mesh);
    this.sky.group.quaternion.identity();
    this.planet.mesh.visible = true;
  }

  /** Starts the picture where it belongs, forgetting how someone turned it. */
  startRace() {
    this.rig.fit(null);
    this.rig.want.azimuth = this.rig.azimuth = 0;
    this.rig.want.elevation = this.rig.elevation = TILT;
    this.frame(0);
  }

  /** @param {number} ms Moment to show. */
  setDate(ms) {
    this.date = ms;
    const { site } = this;
    for (const s of this.ships) {
      const t = (ms - site.zero(s.plan)) / 1000;
      const state = site.at(s.plan, t);
      s.t = t;
      s.at = km(state.r);
      s.speed = norm(state.v);
      s.here = this.about === 'earth' || (t > s.times[0] && ms < s.plan.touchdownMs);
      s.gone = this.about === 'mars' && ms >= s.plan.touchdownMs;
      for (const o of [s.ahead, s.flown, s.dots, s.dot]) o.visible = s.here;
      s.halo.visible = s.here && s.main;
      if (!s.here) continue;
      s.dot.position.copy(s.at);
      s.halo.position.copy(s.at);
      drawUpTo(s.flown, pieceAt(s.times, t), s.at);
      s.dots.geometry.setDrawRange(0, s.steps.filter((q) => q <= t).length);
    }
  }

  /**
   * Fits the planet and every ship into the free part of the picture, with room
   * for their names on the right, however someone has turned it.
   */
  frame(dt) {
    const { rig, planet, eye } = this;
    const { azimuth: az, elevation: el } = rig.want;
    const { x, up, z } = this.basis;
    const back = z
      .clone()
      .multiplyScalar(Math.cos(az) * Math.cos(el))
      .addScaledVector(x, Math.sin(az) * Math.cos(el))
      .addScaledVector(up, Math.sin(el));
    const right = up.clone().cross(back).normalize();
    const top = back.clone().cross(right);
    const shown = this.ships.filter((s) => s.here && (this.about === 'earth' || s.main));
    const balls = [[new V3(), planet.radius * 1.08], ...shown.map((s) => [s.at, 0])];
    const tall = Math.tan((eye.fov * Math.PI) / 360);
    const wide = tall * eye.aspect;
    const names = clamp(185 / ((this.width ?? 1200) * this.free.x), 0, 0.5); // share of the width
    const room = { x: this.free.x * (1 - names) * 0.94, y: this.free.y * 0.86 };
    // Where everything lands in the picture, then move and step back until it fits: a few rounds settle it.
    const target = new V3();
    let distance = this.fitted ?? planet.radius * 5;
    for (let i = 0; i < 8; i++) {
      const box = [Infinity, -Infinity, Infinity, -Infinity];
      for (const [p, r] of balls) {
        const q = p.clone().sub(target);
        const depth = Math.max(distance * 0.1, distance - q.dot(back));
        const [px, py] = [q.dot(right) / (depth * wide), q.dot(top) / (depth * tall)];
        const [rx, ry] = [r / (depth * wide), r / (depth * tall)];
        box[0] = Math.min(box[0], px - rx);
        box[1] = Math.max(box[1], px + rx);
        box[2] = Math.min(box[2], py - ry);
        box[3] = Math.max(box[3], py + ry);
      }
      target
        .addScaledVector(right, ((box[0] + box[1]) / 2) * distance * wide)
        .addScaledVector(top, ((box[2] + box[3]) / 2) * distance * tall);
      const k = Math.max((box[1] - box[0]) / 2 / room.x, (box[3] - box[2]) / 2 / room.y);
      distance = clamp(distance * k, rig.min, rig.max);
    }
    this.fitted = distance;
    // The names stand to the right of the ships.
    rig.target.copy(target).addScaledVector(right, distance * wide * this.free.x * names);
    rig.fit(distance);
    if (!dt) rig.distance = rig.want.distance;
  }

  resize(w, h, aspect) {
    this.width = w;
    for (const c of [this.camera, this.eye]) {
      c.aspect = aspect;
      c.fov = aspect < 1.1 ? 44 : 34;
      c.updateProjectionMatrix();
    }
    sizeLines(this.lines, this.stage, w);
  }

  update(dt) {
    const { rig, eye, camera, planet, date, stage } = this;
    this.frame(dt);
    rig.update(dt);
    // From outside the planet, whatever someone does with the zoom.
    const low = planet.radius * 1.15;
    if (eye.position.length() < low) eye.position.setLength(low);
    camera.position.set(0, 0, 0);
    camera.quaternion.copy(eye.quaternion);
    camera.updateMatrixWorld();
    this.aimed?.(); // the flight turns the camera a little, to keep clear of its panels
    this.world.position.copy(eye.position).negate();
    this.world.updateMatrixWorld(true);

    const toSun = v(eclipticToEquatorial(planetVectors(this.about, date).r)).negate();
    const sunDistance = toSun.length() / AU;
    const sun = toSun.normalize();
    const axes = this.site.axes(date);
    const center = this.world.position;
    this.ball.value.set(...center.clone().applyMatrix4(camera.matrixWorldInverse), planet.radius);
    if (this.about === 'mars') planet.setDust(0.075);
    planet.uniforms.uTime.value = (date / 1000) % 1e6;
    planet.setPose(
      center,
      eye.position.length() - planet.radius,
      new THREE.Matrix3().set(...axes.x, ...axes.y, ...axes.z),
      sun,
      1 / sunDistance ** 2,
    );
    this.sky.setSun(sun, sunDistance, camera, 1 / sunDistance ** 2);
    this.sky.setVisibility(0.12, stage.pixelRatio, 0.4);

    // Ships keep their size on screen.
    const px =
      (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, stage.ph / stage.pixelRatio);
    this.labels = [];
    const there = this.ships.filter((s) => s.gone).map((s) => s.plan.rocket.brief);
    const edge = new V3(0.72, -0.72, 0)
      .multiplyScalar(planet.radius)
      .applyQuaternion(camera.quaternion)
      .add(center);
    nameAt(this.labels, camera, edge, {
      id: this.about,
      text: [this.site.name, ...there].join(' · '),
    });
    for (const s of this.ships) {
      if (!s.here) continue;
      const p = s.at.clone().add(center);
      const d = p.length();
      s.dot.scale.setScalar(d * px * (s.main ? 6 : 5));
      s.dot.material.opacity = this.hides(p) ? 0.3 : 1;
      s.halo.scale.setScalar((d * px * 13) / 0.052);
      s.halo.quaternion.copy(camera.quaternion);
      sizeTicks(s.dots, (8 * this.site.tick) / (d * px), stage.pixelRatio); // at some 8 km/s
      const { rocket } = s.plan;
      const name = nameAt(this.labels, camera, p, {
        id: `ship-${rocket.key}`,
        text: `${rocket.brief} ${(s.speed / 1000).toFixed(1)} km/s`,
        kind: 'ship',
        color: rocket.color,
        ship: rocket.key,
      });
      if (name) name.y -= (1700 * stage.pixelRatio) / Math.max(1, stage.ph); // above the path, which runs to the right
    }
  }

  /** Is a point (seen from the camera) behind the planet? */
  hides(p) {
    const d = p.clone().normalize();
    const along = this.world.position.dot(d);
    const off = this.world.position.lengthSq() - along * along;
    const h = this.planet.radius ** 2 - off;
    return h > 0 && along > 0 && along - Math.sqrt(h) < p.length();
  }

  dispose() {
    this.rig?.dispose();
    this.scene?.remove(this.sky.group, this.sky.sun, this.planet.mesh); // not ours
    disposeMarks(this.scene);
  }
}

function v(a) {
  return new V3(a[0], a[1], a[2]);
}
