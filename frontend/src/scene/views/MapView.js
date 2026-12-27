/**
 * The trip, drawn to scale: real orbits of Earth and Mars and each ship's path
 * between them on its own dates. Distances and positions are true; the planets
 * and the Sun are drawn larger, or they would be too small to see.
 * Axes: x to the March equinox, z out of the ecliptic, 1 unit = 1 AU.
 */
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { OrbitRig } from '../core/OrbitRig.js';
import { Sky } from '../bodies/Sky.js';
import { AU, DAY, MU_SUN, planetVectors, propagateKepler } from '../../physics/index.js';

const toUnits = (r) => new THREE.Vector3(r[0] / AU, r[1] / AU, r[2] / AU);
const PERIOD = { mercury: 88, venus: 224.7, earth: 365.25, mars: 687 };

export class MapView {
  /** @param {{trips: Array<object>, reduced?: boolean, onLabels?: (labels: object[]) => void}} o */
  constructor({ trips, reduced = false, onLabels }) {
    this.trips = trips;
    this.reduced = reduced;
    this.onLabels = onLabels;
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
      min: 0.6,
      max: 12,
      minElevation: 0.04,
      maxElevation: 1.55,
      basis: {
        x: new THREE.Vector3(1, 0, 0),
        up: new THREE.Vector3(0, 0, 1),
        z: new THREE.Vector3(0, -1, 0),
      },
    });
    this.rig.wheelNeedsFocus = true;
    this.sky = new Sky(stage.tier);
    const [, earthMap, marsMap] = await Promise.all([
      this.sky.load(stage.textures),
      stage.textures.load('earth_day_2048.webp', { srgb: true }),
      stage.textures.load('mars_color_2048.webp', { srgb: true }),
    ]);
    // Stars are stored in equatorial axes; tilt them into the ecliptic.
    this.sky.group.quaternion.setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      -23.4393 * (Math.PI / 180),
    );
    this.scene.add(this.sky.group, this.sky.sun);
    this.sunLight = new THREE.PointLight(0xfff4e4, 11, 0, 1);
    this.scene.add(this.sunLight, new THREE.AmbientLight(0x8fa4c8, 0.12));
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
    this.ghosts = { earth: this.ring(0x6fa8ff), mars: this.ring(0xff9a62) };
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
  }

  ring(color) {
    return new THREE.Mesh(
      new THREE.TorusGeometry(0.052, 0.0032, 8, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 }),
    );
  }

  line(points, color, width, opacity, { dash, parent } = {}) {
    const g = new LineGeometry();
    g.setPositions(points.flatMap((p) => [p.x, p.y, p.z]));
    const m = new LineMaterial({
      color,
      linewidth: width,
      transparent: true,
      opacity,
      dashed: Boolean(dash),
      dashSize: dash?.[0] ?? 1,
      gapSize: dash?.[1] ?? 1,
      depthWrite: false,
    });
    m.resolution.set(this.stage.pw || 800, this.stage.ph || 500);
    const l = new Line2(g, m);
    if (dash) l.computeLineDistances();
    this.lines.push(l);
    l.userData.width = width;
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
   * @param {Array<{key:string, label:string, color:string, departureMs:number, arrivalMs:number, r0:number[], v0:number[], dash:?number[]}>} trips
   * @param {string} [selected]
   */
  setTrips(trips, selected) {
    this.trips = trips;
    this.selected = selected ?? trips[0]?.key;
    if (!this.arcs) return;
    this.lines = this.lines.filter((l) => {
      if (l.parent !== this.arcs) return true;
      l.geometry.dispose();
      l.material.dispose();
      return false;
    });
    this.arcs.clear();
    this.ships = {};
    for (const t of trips) {
      const tof = (t.arrivalMs - t.departureMs) / 1000;
      const at = (sec) => toUnits(propagateKepler(t.r0, t.v0, sec, MU_SUN).r);
      const main = t.key === this.selected;
      const color = new THREE.Color(t.color);
      this.line(
        Array.from({ length: 141 }, (_, i) => at((i / 140) * tof)),
        color.clone().multiplyScalar(main ? 1.5 : 1),
        main ? 3.4 : 2,
        main ? 1 : 0.62,
        { parent: this.arcs, dash: t.dash },
      );
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.015, 16, 12),
        new THREE.MeshBasicMaterial({ color: color.multiplyScalar(main ? 5 : 2.4) }),
      );
      this.arcs.add(dot);
      this.ships[t.key] = { dot, at, trip: t };
    }
    this.setDate(this.date);
  }

  /** @param {number} ms Date to show the planets and ships at. */
  setDate(ms) {
    this.date = ms;
    if (!this.balls) return;
    for (const id of ['earth', 'mars'])
      this.balls[id].position.copy(toUnits(planetVectors(id, ms).r));
    for (const { dot, at, trip } of Object.values(this.ships ?? {}))
      dot.position.copy(
        at(
          THREE.MathUtils.clamp(
            (ms - trip.departureMs) / 1000,
            0,
            (trip.arrivalMs - trip.departureMs) / 1000,
          ),
        ),
      );
    const main = this.trips.find((t) => t.key === this.selected) ?? this.trips[0];
    if (main) {
      this.ghosts.earth.position.copy(toUnits(planetVectors('earth', main.departureMs).r));
      this.ghosts.mars.position.copy(toUnits(planetVectors('mars', main.arrivalMs).r));
    }
  }

  resize(w, h, aspect) {
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1.1 ? 44 : 34;
    this.camera.updateProjectionMatrix();
    const k = this.stage.pw / Math.max(1, w);
    this.lines.forEach((l) => {
      l.material.resolution.set(this.stage.pw, this.stage.ph);
      l.material.linewidth = l.userData.width * k;
    });
  }

  update(dt) {
    this.rig.update(dt);
    this.balls.earth.rotation.y += dt * 0.15;
    this.balls.mars.rotation.y += dt * 0.15;
    const k = this.rig.distance / 5.2; // keep symbols a steady size on screen
    const s = THREE.MathUtils.clamp(k, 0.22, 1.5);
    Object.values(this.balls).forEach((b) => b.scale.setScalar(s));
    for (const g of Object.values(this.ghosts)) {
      g.scale.setScalar(s * 1.25);
      g.quaternion.copy(this.camera.quaternion);
    }
    Object.values(this.ships ?? {}).forEach(({ dot }) => dot.scale.setScalar(s));
    this.sky.sun.visible = false;
    this.sky.setVisibility(0.16, this.stage.pixelRatio, 0.5);
    this.labels = [];
    const main = this.trips.find((t) => t.key === this.selected) ?? this.trips[0];
    this.name('sun', 'Sun', new THREE.Vector3());
    this.name('earth', 'Earth', this.balls.earth.position);
    this.name('mars', 'Mars', this.balls.mars.position);
    if (main) {
      this.name('dep', 'Earth at departure', this.ghosts.earth.position, 'ghost');
      this.name('arr', 'Mars at arrival', this.ghosts.mars.position, 'ghost');
    }
    this.onLabels?.(this.labels);
  }

  name(id, text, p, kind) {
    const q = p.clone().project(this.camera);
    if (q.z > 1 || Math.abs(q.x) > 0.98 || Math.abs(q.y) > 0.98) return;
    const near =
      kind === 'ghost' &&
      this.labels.some((l) => Math.hypot(l.x - (q.x * 50 + 50), l.y - (50 - q.y * 50)) < 7);
    if (!near) this.labels.push({ id, text, kind, x: q.x * 50 + 50, y: 50 - q.y * 50 });
  }

  dispose() {
    this.rig?.dispose();
    this.sky?.dispose();
    this.scene?.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
  }
}
