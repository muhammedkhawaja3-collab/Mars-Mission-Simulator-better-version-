/**
 * The trip, drawn to scale: real orbits of Earth and Mars and each ship's path
 * between them on its own dates. Distances and positions are true; the planets
 * and the Sun are drawn larger, or they would be too small to see.
 *
 * On the plan page it stands still around the Sun. In the flight (`race`) the
 * camera rides along and keeps every ship and Mars in the picture.
 * Axes: x to the March equinox, z out of the ecliptic, 1 unit = 1 AU.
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
import { spread } from '../core/spread.js';
import { Sky } from '../bodies/Sky.js';
import { AU, DAY, planetVectors } from '../../physics/index.js';
import { norm } from '../../physics/ephemeris3d.js';
import { DOTS } from '../../flight/plan.js';
import { shipOn } from '../../model/trips.js';

const toUnits = (r) => new THREE.Vector3(r[0] / AU, r[1] / AU, r[2] / AU);
const PERIOD = { mercury: 88, venus: 224.7, earth: 365.25, mars: 687 };
const { clamp } = THREE.MathUtils;
const STEPS = 280; // pieces per path

export class MapView {
  /**
   * @param {object} o
   * @param {Array<object>} o.trips From model/trips.js.
   * @param {boolean} [o.reduced] Reduced motion.
   * @param {boolean} [o.race] Follow the ships instead of standing still.
   * @param {Sky} [o.sky] Share the stars of another view.
   * @param {(labels: object[]) => void} [o.onLabels]
   */
  constructor({ trips, reduced = false, race = false, sky, onLabels }) {
    this.trips = trips;
    this.reduced = reduced;
    this.race = race;
    this.sharedSky = sky;
    this.onLabels = onLabels;
    this.labels = [];
    this.look = {
      exposure: 1.1,
      bloom: 0.09,
      saturation: 1.05,
      contrast: 1.03,
      vignette: 0.18,
      grain: 0.008,
    };
    this.lines = [];
    this.date = trips[0]?.departureMs ?? Date.now();
  }

  async init(stage) {
    this.stage = stage;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1.6, 0.01, 100);
    this.rig = new OrbitRig(this.camera, stage.canvas, {
      azimuth: -0.5,
      elevation: 0.86,
      distance: 5.6,
      min: this.race ? 0.16 : 0.35,
      max: 12,
      minElevation: 0.04,
      maxElevation: 1.55,
      basis: {
        x: new THREE.Vector3(1, 0, 0),
        up: new THREE.Vector3(0, 0, 1),
        z: new THREE.Vector3(0, -1, 0),
      },
    });
    this.rig.wheelNeedsFocus = !this.race;
    this.sky = this.sharedSky ?? new Sky(stage.tier);
    const [, earthMap, marsMap] = await Promise.all([
      this.sharedSky ? null : this.sky.load(stage.textures),
      stage.textures.load('earth_day_2048.webp', { srgb: true }),
      stage.textures.load('mars_color_2048.webp', { srgb: true }),
    ]);
    if (!this.sharedSky) this.enter();
    this.sunLight = new THREE.PointLight(0xfff4e4, 11, 0, 1);
    this.scene.add(this.sunLight, new THREE.AmbientLight(0x8fa4c8, this.race ? 3.4 : 0.12));
    const sunBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 32, 20),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 11, 7) }),
    );
    this.scene.add(sunBall);
    this.balls = {};
    for (const [id, map, r] of [
      ['earth', earthMap, 0.05],
      ['mars', marsMap, 0.038],
    ]) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(r, 48, 32),
        new THREE.MeshStandardMaterial({ map, roughness: 0.9 }),
      );
      m.rotation.x = Math.PI / 2;
      this.balls[id] = m;
      this.scene.add(m);
    }
    this.ghosts = { earth: ring(0x6fa8ff), mars: ring(0xff9a62) };
    this.scene.add(this.ghosts.earth, this.ghosts.mars);
    for (const [id, color, width, a] of [
      ['venus', 0x30363f, 1, 0.55],
      ['mercury', 0x30363f, 1, 0.5],
      ['earth', 0x5d8fe0, 1.6, 0.95],
      ['mars', 0xd07848, 1.6, 0.95],
    ])
      this.orbit(id, color, width, a);
    // Faint rings every half AU, to read distances by.
    for (const r of [0.5, 1, 1.5])
      this.line(
        Array.from(
          { length: 129 },
          (_, i) =>
            new THREE.Vector3(
              Math.cos((i / 128) * 6.28319) * r,
              Math.sin((i / 128) * 6.28319) * r,
              0,
            ),
        ),
        0x1b222c,
        1,
        0.55,
        { dash: [0.02, 0.03] },
      );
    this.arcs = new THREE.Group();
    this.scene.add(this.arcs);
    this.layers = [{ scene: this.scene, camera: this.camera }];
    this.setTrips(this.trips, this.selected);
    if (this.race) this.startRace();
  }

  /** Takes the stars in (they may be shared) and tilts them from equatorial axes into the ecliptic. */
  enter() {
    this.scene.add(this.sky.group, this.sky.sun);
    this.sky.group.quaternion.setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -23.4393 * (Math.PI / 180),
    );
  }

  /** Starts the race view: straight to where the camera belongs, forgetting how someone turned it. */
  startRace() {
    this.turned = false;
    this.rig.fit(null);
    this.rig.want.elevation = this.rig.elevation = 0.8;
    this.frameRace(0);
  }

  /**
   * Keeps every ship on its way and Mars in the picture, ships on the left and
   * Mars on the right, and moves in as they get closer. Once someone has turned
   * the picture it stays turned that way.
   */
  frameRace(dt) {
    const { rig } = this;
    const mars = this.balls.mars.position;
    const flying = Object.values(this.ships)
      .filter((s) => s.share < 1)
      .map((s) => s.dot.position);
    const pts = [...flying, mars];
    const box = new THREE.Box3().setFromPoints(pts);
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(0.075, ...pts.map((p) => p.distanceTo(center))) * 1.12;
    const wide = Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect;
    const free = this.free?.x ?? 1;
    // Narrow pictures need more space around the ships for their names.
    const room = 1.12 + 0.3 * Math.max(0, 1 - this.camera.aspect) + Math.max(0, 0.6 - free);
    const fit = clamp(((radius / wide) * room) / free, rig.min, rig.max);
    const k = dt ? 1 - Math.exp(-dt * 1.8) : 1;
    rig.target.lerp(center, k);
    rig.fit(fit);
    if (rig.active) this.turned = true;
    if (flying.length && !this.turned) {
      const way = mars
        .clone()
        .sub(flying.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(flying.length));
      const az = Math.atan2(way.y, way.x);
      const turn = Math.atan2(Math.sin(az - rig.want.azimuth), Math.cos(az - rig.want.azimuth));
      if (way.length() > 0.02) rig.want.azimuth += turn * k;
    }
    if (!dt) {
      rig.azimuth = rig.want.azimuth;
      rig.distance = rig.want.distance;
    }
  }

  line(points, color, width, opacity, { dash, parent } = {}) {
    const l = line(points, { color, width, opacity, dash });
    this.lines.push(l);
    sizeLines([l], this.stage, this.size?.[0] ?? this.stage.pw);
    (parent ?? this.scene).add(l);
    return l;
  }

  orbit(id, color, width, opacity) {
    const n = 260;
    const t0 = this.date;
    this.line(
      Array.from({ length: n + 1 }, (_, i) =>
        toUnits(planetVectors(id, t0 + (i / n) * PERIOD[id] * DAY * 1000).r),
      ),
      color,
      width,
      opacity,
    );
  }

  /**
   * @param {ReturnType<import('../../model/trips.js').tripsOf>} trips
   * @param {string} [selected]
   */
  setTrips(trips, selected) {
    this.trips = trips;
    this.selected = selected ?? trips[0]?.key;
    if (!this.arcs) return;
    this.lines = this.lines.filter((l) => l.parent !== this.arcs);
    disposeMarks(this.arcs);
    this.arcs.clear();
    this.ships = {};
    for (const t of trips) {
      const tof = (t.arrivalMs - t.departureMs) / 1000;
      const path = Array.from({ length: STEPS + 1 }, (_, i) => toUnits(t.at((i / STEPS) * tof).r));
      const main = t.key === this.selected;
      const color = new THREE.Color(t.color);
      const draw = (glow, width, opacity, dash = t.dash) =>
        this.line(path, color.clone().multiplyScalar(glow), width, opacity, {
          parent: this.arcs,
          dash,
        });
      draw(main ? 0.9 : 0.75, main ? 2.4 : 1.8, main ? 0.6 : 0.5); // the whole way, faint
      const flown = draw(main ? 1.7 : 1.4, main ? 4 : 3.2, 1, this.race ? null : t.dash); // the part behind the ship
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(main ? 0.0165 : 0.0145, 20, 14),
        new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(main ? 5 : 3.4) }),
      );
      const halo = ring(color.clone().multiplyScalar(1.6));
      halo.visible = main;
      this.arcs.add(dot, halo);
      this.ships[t.key] = { dot, halo, flown, trip: t };
      if (this.race) {
        const step = DOTS.toMars;
        const steps = Array.from({ length: Math.floor(tof / step) }, (_, i) =>
          toUnits(t.at((i + 1) * step).r),
        );
        const dots = ticks(steps, {
          color: color.clone().lerp(new THREE.Color(1, 1, 1), 0.7),
        });
        dots.renderOrder = 2;
        this.ships[t.key].ticks = dots;
        this.arcs.add(dots);
      }
    }
    this.setDate(this.date);
  }

  /** Marks the ship you ride in. */
  select(key) {
    this.setTrips(this.trips, key);
  }

  /** @param {number} ms Date to show the planets and ships at. */
  setDate(ms) {
    this.date = ms;
    if (!this.balls) return;
    for (const id of ['earth', 'mars'])
      this.balls[id].position.copy(toUnits(planetVectors(id, ms).r));
    for (const s of Object.values(this.ships ?? {})) {
      const { departureMs, arrivalMs } = s.trip;
      s.share = clamp((ms - departureMs) / (arrivalMs - departureMs), 0, 1);
      s.dot.position.copy(toUnits(shipOn(s.trip, ms)));
      drawUpTo(s.flown, s.share * STEPS, s.dot.position);
      s.ticks?.geometry.setDrawRange(
        0,
        Math.floor(Math.max(0, ms - departureMs) / (DOTS.toMars * 1000)),
      );
    }
    const main = this.trips.find((t) => t.key === this.selected) ?? this.trips[0];
    if (main) {
      this.ghosts.earth.position.copy(toUnits(planetVectors('earth', main.departureMs).r));
      this.ghosts.mars.position.copy(toUnits(planetVectors('mars', main.arrivalMs).r));
    }
  }

  resize(w, h, aspect) {
    this.size = [w, h];
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1.1 ? 44 : 34;
    this.camera.updateProjectionMatrix();
    sizeLines(this.lines, this.stage, w);
  }

  update(dt) {
    if (this.race) this.frameRace(dt);
    this.rig.update(dt);
    this.aimed?.(); // the flight turns the camera a little, to keep clear of its panels
    this.balls.earth.rotation.y += dt * 0.15;
    this.balls.mars.rotation.y += dt * 0.15;
    const k = this.rig.distance / 5.2; // keep symbols a steady size on screen
    const s = clamp(k, this.race ? 0.05 : 0.22, 1.5);
    Object.values(this.balls).forEach((b) => b.scale.setScalar(this.race ? s * 1.9 : s));
    this.lines.forEach((l) => {
      l.material.dashScale = 1 / clamp(k, 0.05, 1); // dashes keep their size on screen too
    });
    const face = (ring, size) => {
      ring.scale.setScalar(s * size);
      ring.quaternion.copy(this.camera.quaternion);
    };
    for (const g of Object.values(this.ghosts)) face(g, 1.25);
    const { fov } = this.camera;
    const px = (this.rig.distance * 2 * Math.tan((fov * Math.PI) / 360)) / (this.size?.[1] ?? 500);
    const gap = (DOTS.toMars * 26e3) / AU / px; // at some 26 km/s
    for (const { dot, halo, ticks: dots } of Object.values(this.ships ?? {})) {
      dot.scale.setScalar(s);
      if (dots) sizeTicks(dots, gap, this.stage.pixelRatio);
      halo.position.copy(dot.position);
      face(halo, 0.66);
    }
    this.sky.sun.visible = false;
    this.sky.setVisibility(0.16, this.stage.pixelRatio, 0.5);
    this.nameThings();
    this.onLabels?.(this.labels);
  }

  nameThings() {
    this.labels = [];
    const main = this.trips.find((t) => t.key === this.selected) ?? this.trips[0];
    const ships = Object.values(this.ships ?? {});
    const there = ships.filter((s) => s.share >= 1).map((s) => s.trip.brief);
    this.name('sun', 'Sun', new THREE.Vector3());
    this.name('earth', 'Earth', this.balls.earth.position);
    this.name('mars', ['Mars', ...there].join(' · '), this.balls.mars.position);
    for (const { dot, trip, share } of ships) {
      if (share <= 0 || share >= 1) continue;
      const { v } = trip.at((this.date - trip.departureMs) / 1000);
      this.name(
        `ship-${trip.key}`,
        `${trip.brief} ${(norm(v) / 1000).toFixed(1)} km/s`,
        dot.position,
        'ship',
        { color: trip.color, ship: trip.key },
      );
    }
    if (main) {
      this.name('dep', 'Earth at departure', this.ghosts.earth.position, 'ghost');
      this.name('arr', 'Mars at arrival', this.ghosts.mars.position, 'ghost');
    }
    if (this.size) spread(this.labels, ...this.size);
  }

  name(id, text, p, kind, more) {
    const l = nameAt(this.labels, this.camera, p, { id, text, kind, ...more });
    // The rings where a planet was or will be go without a name when something else is there.
    if (
      l &&
      kind === 'ghost' &&
      this.labels.some((o) => o !== l && Math.hypot(o.x - l.x, o.y - l.y) < 7)
    )
      this.labels.pop();
  }

  dispose() {
    this.rig?.dispose();
    if (!this.sharedSky) this.sky?.dispose();
    else this.scene?.remove(this.sky.group, this.sky.sun);
    disposeMarks(this.scene);
  }
}
