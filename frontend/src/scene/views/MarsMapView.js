/**
 * The map of Mars: the whole globe, and close up at Jezero Crater the real
 * ground, down to a few hundred metres above the crew's landing place.
 *
 * The scene stands on the landing site like the flight does (x east, y north,
 * z up), so the globe and the surveyed ground are one picture and zooming from
 * one to the other needs no cut. All camera positions are worked out in planet
 * coordinates with full precision first.
 */
import * as THREE from 'three';
import { Planet } from '../bodies/Planet.js';
import { sunThroughAir } from '../bodies/air.js';
import { Sky } from '../bodies/Sky.js';
import { loadHeights } from '../core/assets.js';
import { CLOSE_UP, RAMP, rampGradient } from '../core/mapInk.js';
import { Terrain } from '../surface/Terrain.js';
import { DUST } from '../surface/SurfaceScene.js';
import { sunAt } from '../../physics/index.js';
import { LANDING_SITE } from '../../flight/plan.js';
import {
  RADIUS,
  axesAt,
  cameraAt,
  contourStep,
  distanceKm,
  east,
  gridStep,
  hitGlobe,
  smoothPath,
  upAt,
} from '../../model/marsMap.js';

const DEG = Math.PI / 180;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const FOV = 32;
/** Height of the view when the whole globe fits. */
const FAR = 13800;
/** Closest view where only the global maps are available, and over the surveyed ground [km]. */
const CLOSEST = { globe: 90, wide: 9, crater: 0.45 };
const SITE = Object.freeze({ lat: LANDING_SITE.lat, lon: LANDING_SITE.lon });
/** Sunlight for reading a map: from the upper left, as mapmakers have always drawn it. */
const READING_LIGHT = { azimuth: 305 * DEG, altitude: 31 * DEG };

const V3 = THREE.Vector3;
const ease = (t) => t * t * (3 - 2 * t);
/** Shortest way round from one longitude to another [°]. */
const turn = (from, to) => ((((to - from) % 360) + 540) % 360) - 180;

export class MarsMapView {
  /** @param {{reduced?: boolean, start?: object, onFrame?: (view: MarsMapView) => void}} [o] */
  constructor({ reduced = false, start = {}, onFrame } = {}) {
    this.reduced = reduced;
    this.onFrame = onFrame;
    this.at = { lat: 6, lon: 92, distance: FAR, tilt: 0, heading: 0, ...start };
    this.want = { ...this.at };
    this.flight = null;
    this.ink = { heights: 0, contours: 0, grid: 0 };
    this.shown = { ...this.ink };
    this.light = 'reading';
    this.ground = 'none'; // the surveyed ground at Jezero: 'none', 'loading', 'ready', 'failed'
    this.look = {
      exposure: 2.4,
      bloom: 0.03,
      saturation: 1.08,
      contrast: 1.06,
      vignette: 0.12,
      grain: 0.006,
      fade: 0,
    };
    this.size = [800, 500];
    this.sun = new V3(0, 0, 1);
    /** Heights [km] from the first to the second number get the colours from the third to the fourth. */
    this.span = [RAMP[0][0], RAMP[RAMP.length - 1][0], RAMP[0][0], RAMP[RAMP.length - 1][0]];
    this.wantSpan = [...this.span];
    this.rampCss = rampGradient;
    this.clear = { left: 0, right: 0, top: 0, bottom: 0 };
  }

  async init(stage) {
    this.stage = stage;
    const { tier, textures } = stage;
    this.back = new THREE.Scene();
    this.front = new THREE.Scene();
    this.backCamera = new THREE.PerspectiveCamera(FOV, 1.6, 1, 1e7);
    this.camera = new THREE.PerspectiveCamera(FOV, 1.6, 60, 900e3);
    this.sky = new Sky(tier);
    this.planet = new Planet('mars', tier, { map: true });
    const [heights] = await Promise.all([
      loadHeights('mars_height_2048.webp', -8500, 8),
      this.sky.load(textures),
      this.planet.load(textures, { best: false }),
    ]);
    this.setHeights(heights);
    this.planet.load(textures).catch(() => {});
    this.back.add(this.sky.group, this.sky.sun, this.planet.mesh);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1);
    // A little light from everywhere: on a map no slope may drown in shadow.
    this.front.add(this.sunLight, this.sunLight.target);
    this.front.add(new THREE.HemisphereLight(0xffe6d0, 0x8a6348, 0.42));
    this.pmrem = new THREE.PMREMGenerator(stage.renderer);
    this.layers = [
      { scene: this.back, camera: this.backCamera },
      { scene: this.front, camera: this.camera },
    ];
    // Site axes in planet coordinates.
    const f = axesAt(SITE.lat, SITE.lon);
    this.site = f;
    this.toBody = new THREE.Matrix3().set(
      ...[0, 1, 2].flatMap((i) => [f.east[i], f.north[i], f.up[i]]),
    );
    this.listen(stage.canvas);
  }

  setHeights(h) {
    this.heights = h;
    const half = new Uint16Array(h.data.length);
    // Rows go from north to south in the file and from south to north in the texture.
    for (let j = 0; j < h.height; j++)
      for (let i = 0; i < h.width; i++)
        half[(h.height - 1 - j) * h.width + i] = THREE.DataUtils.toHalfFloat(
          h.data[j * h.width + i] / 1000,
        );
    const t = new THREE.DataTexture(half, h.width, h.height, THREE.RedFormat, THREE.HalfFloatType);
    t.wrapS = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    this.heightTexture = t;
    this.planet.uniforms.tHeight.value = t;
  }

  /** Height of the ground against the reference level [m]. */
  heightAt(lat, lon) {
    const near = this.local(lat, lon);
    if (this.ground === 'ready' && Math.max(Math.abs(near.x), Math.abs(near.y)) < 140e3)
      return this.terrain.heightAt(near.x, near.y) + this.terrain.meta.site.elevation;
    const { data, width: W, height: H } = this.heights;
    const u = ((lon + 180) / 360 - Math.floor((lon + 180) / 360)) * W - 0.5;
    const v = clamp(((90 - lat) / 180) * H - 0.5, 0, H - 1.001);
    const i = Math.floor(u);
    const j = Math.floor(v);
    const at = (a, b) => data[b * W + ((a + W) % W)];
    const f = u - i;
    const g = v - j;
    return (
      (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) +
      (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g
    );
  }

  /** Metres east and north of the landing site, as the terrain counts them. */
  local(lat, lon) {
    const m = (RADIUS * 1000 * Math.PI) / 180;
    return { x: turn(SITE.lon, lon) * m * Math.cos(SITE.lat * DEG), y: (lat - SITE.lat) * m };
  }

  /* ── Steering ─────────────────────────────────────────────────────────── */

  /** Kilometres that one pixel in the middle of the picture covers. */
  get kmPerPixel() {
    return (2 * this.at.distance * Math.tan((FOV * DEG) / 2)) / this.size[1];
  }

  /** How close you may get here. */
  closest(lat, lon) {
    const d = distanceKm({ lat, lon }, SITE);
    if (this.ground !== 'ready') return d < 160 ? 60 : CLOSEST.globe;
    if (d < 13) return CLOSEST.crater;
    if (d < 120) return lerp(CLOSEST.crater, CLOSEST.wide, smoothstep(d, 13, 30));
    return lerp(CLOSEST.wide, CLOSEST.globe, smoothstep(d, 120, 260));
  }

  /** The steepest view that still makes sense: from far away the globe is looked at straight on. */
  get maxTilt() {
    return (
      lerp(74, 0, smoothstep(Math.log(this.want.distance), Math.log(1200), Math.log(9000))) * DEG
    );
  }

  zoom(k, at = null) {
    this.stop();
    const w = this.want;
    const before = w.distance;
    w.distance = clamp(before * k, this.closest(w.lat, w.lon), FAR * 1.35);
    // Keep the place under the pointer where it is.
    if (at && w.distance !== before) {
      const share = 1 - w.distance / before;
      const dLon = turn(w.lon, at.lon);
      if (Math.abs(dLon) < 90) {
        w.lon = east(w.lon + dLon * share);
        w.lat = clamp(w.lat + (at.lat - w.lat) * share, -89.5, 89.5);
      }
    }
    w.tilt = Math.min(w.tilt, this.maxTilt);
  }

  /** Moves the map by pixels: what you grab stays under your finger. */
  pan(dx, dy) {
    this.stop();
    const w = this.want;
    const km = (2 * w.distance * Math.tan((FOV * DEG) / 2)) / this.size[1];
    // From far away the globe turns a little slower than its nearest point would.
    const k = km / RADIUS / DEG / (1 + 0.35 * smoothstep(w.distance, 3000, FAR));
    const c = Math.cos(w.heading);
    const s = Math.sin(w.heading);
    const up = dy / Math.max(0.35, Math.cos(w.tilt));
    const north = up * c + dx * s;
    const eastward = -dx * c + up * s;
    w.lat = clamp(w.lat + north * k, -89.5, 89.5);
    w.lon = east(w.lon + (eastward * k) / Math.max(0.12, Math.cos(w.lat * DEG)));
    w.distance = Math.max(w.distance, this.closest(w.lat, w.lon));
  }

  /** Turns and tilts the view. @param {number} dHeading @param {number} dTilt [rad] */
  turn(dHeading, dTilt = 0) {
    this.stop();
    this.want.heading += dHeading;
    this.want.tilt = clamp(this.want.tilt + dTilt, 0, this.maxTilt);
  }

  stop() {
    if (!this.flight) return;
    this.flight = null;
    this.want = { ...this.at };
  }

  /**
   * Flies to a place: up, across and down again.
   * @param {{lat:number, lon:number, distance?:number, tilt?:number, heading?:number}} to
   */
  flyTo(to) {
    const from = { ...this.at };
    const goal = {
      lat: to.lat,
      lon: east(to.lon),
      distance: to.distance ?? this.want.distance,
      tilt: to.tilt ?? 0,
      heading: to.heading ?? 0,
    };
    // Turn back to the new heading the short way round.
    goal.heading += Math.round((from.heading - goal.heading) / (2 * Math.PI)) * 2 * Math.PI;
    const far = distanceKm(from, goal);
    if (distanceKm(goal, SITE) < 60 && goal.distance < 200) this.loadGround();
    if (this.reduced) {
      this.want = goal;
      this.at = { ...goal };
      this.flight = null;
      return;
    }
    const path = smoothPath(from.distance, goal.distance, far);
    this.flight = { from, goal, path, t: 0, seconds: clamp(0.7 + path.length * 0.62, 1.2, 6.5) };
    this.want = goal;
  }

  step(dt) {
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.seconds);
      const k = ease(f.t);
      const { from, goal } = f;
      const way = f.path.at(k);
      const m = way.share;
      // Follow the great circle on the ground.
      const a = new V3(...upAt(from.lat, from.lon));
      const b = new V3(...upAt(goal.lat, goal.lon));
      const w = a.angleTo(b);
      const s = Math.sin(w);
      if (w > 1e-9 && s > 1e-6)
        a.multiplyScalar(Math.sin((1 - m) * w) / s).addScaledVector(b, Math.sin(m * w) / s);
      this.at.lat = Math.atan2(a.z, Math.hypot(a.x, a.y)) / DEG;
      this.at.lon = east(Math.atan2(a.y, a.x) / DEG);
      this.at.distance = Math.min(FAR * 1.35, way.distance);
      // The survey may still be on its way: wait above it.
      if (this.ground !== 'ready')
        this.at.distance = Math.max(this.at.distance, this.closest(this.at.lat, this.at.lon));
      this.at.tilt = lerp(from.tilt, goal.tilt, k ** 2);
      this.at.heading = lerp(from.heading, goal.heading, k);
      if (f.t >= 1 && (this.ground !== 'loading' || goal.distance >= this.at.distance * 0.999)) {
        this.flight = null;
        this.want = { ...goal };
      }
      return;
    }
    const k = dt && !this.reduced ? 1 - Math.exp(-dt * 11) : 1;
    const { at, want } = this;
    at.lat += (want.lat - at.lat) * k;
    at.lon = east(at.lon + turn(at.lon, want.lon) * k);
    at.distance = Math.exp(lerp(Math.log(at.distance), Math.log(want.distance), k));
    at.tilt += (want.tilt - at.tilt) * k;
    at.heading += (want.heading - at.heading) * k;
  }

  /** Drag to move, right drag or two fingers to turn and tilt, wheel or pinch to zoom, arrow keys for all of it. */
  listen(canvas) {
    const pointers = new Map();
    const local = (e) => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const two = () => {
      const [a, b] = [...pointers.values()];
      return {
        x: (a[0] + b[0]) / 2,
        y: (a[1] + b[1]) / 2,
        gap: Math.hypot(a[0] - b[0], a[1] - b[1]),
        angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
      };
    };
    this.on = {
      pointerdown: (e) => {
        pointers.set(e.pointerId, local(e));
        canvas.setPointerCapture?.(e.pointerId);
        this.moved = 0;
        this.pointer = local(e);
      },
      pointermove: (e) => {
        const now = local(e);
        const was = pointers.get(e.pointerId);
        if (e.pointerType === 'mouse' || was) this.pointer = now;
        if (!was) return;
        const dx = now[0] - was[0];
        const dy = now[1] - was[1];
        this.moved = (this.moved ?? 0) + Math.abs(dx) + Math.abs(dy);
        if (pointers.size === 1) {
          pointers.set(e.pointerId, now);
          if (e.buttons & 2 || e.ctrlKey || e.shiftKey) this.turn(dx * 0.006, -dy * 0.005);
          else this.pan(dx, dy);
          return;
        }
        const a = two();
        pointers.set(e.pointerId, now);
        const b = two();
        this.zoom(a.gap / Math.max(10, b.gap), this.placeAt(b.x, b.y));
        const spin = ((b.angle - a.angle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        this.turn(-spin, -(b.y - a.y) * 0.006);
      },
      pointerup: (e) => {
        pointers.delete(e.pointerId);
        if ((this.moved ?? 0) < 7) this.onTap?.(...local(e));
      },
      pointercancel: (e) => pointers.delete(e.pointerId),
      pointerleave: (e) => {
        if (e.pointerType === 'mouse' && !pointers.size) this.pointer = null;
      },
      wheel: (e) => {
        e.preventDefault();
        this.zoom(
          Math.exp(Math.sign(e.deltaY) * Math.min(0.32, Math.abs(e.deltaY) * 0.002)),
          this.placeAt(...local(e)),
        );
      },
      contextmenu: (e) => e.preventDefault(),
      keydown: (e) => {
        const far = this.size[1] * 0.14;
        const act = e.shiftKey
          ? {
              ArrowLeft: () => this.turn(-0.16),
              ArrowRight: () => this.turn(0.16),
              ArrowUp: () => this.turn(0, 0.12),
              ArrowDown: () => this.turn(0, -0.12),
            }[e.key]
          : {
              ArrowLeft: () => this.pan(far, 0),
              ArrowRight: () => this.pan(-far, 0),
              ArrowUp: () => this.pan(0, far),
              ArrowDown: () => this.pan(0, -far),
              '+': () => this.zoom(0.72),
              '=': () => this.zoom(0.72),
              '-': () => this.zoom(1.39),
              n: () => this.north(),
              N: () => this.north(),
            }[e.key];
        if (!act) return;
        act();
        e.preventDefault();
      },
    };
    this.canvas = canvas;
    for (const [k, fn] of Object.entries(this.on))
      canvas.addEventListener(k, fn, k === 'wheel' ? { passive: false } : undefined);
  }

  /** North up, seen from straight above. */
  north() {
    this.stop();
    this.want.heading = Math.round(this.want.heading / (2 * Math.PI)) * 2 * Math.PI;
    this.want.tilt = 0;
  }

  /* ── Between the picture and the planet ───────────────────────────────── */

  /** The place under a pixel, or null in the sky. */
  placeAt(x, y) {
    if (!this.view) return null;
    const [w, h] = this.size;
    const tan = Math.tan((FOV * DEG) / 2);
    const a = ((x / w) * 2 - 1) * tan * (w / h) + this.shift[0];
    const b = (1 - (y / h) * 2) * tan + this.shift[1];
    const { eye, forward, right, up } = this.view;
    const d = forward.map((q, i) => q + right[i] * a + up[i] * b);
    const n = Math.hypot(...d);
    const dir = d.map((q) => q / n);
    let place = hitGlobe(eye, dir);
    // Over the surveyed ground the height matters: step towards it.
    if (place && this.at.distance < 300 && this.ground === 'ready')
      for (let i = 0; i < 4 && place; i++)
        place = hitGlobe(
          eye,
          dir,
          RADIUS + (this.heightAt(place.lat, place.lon) - this.terrain.meta.site.elevation) / 1000,
        );
    return place;
  }

  /** Where a place appears [px], or null when it is behind the horizon or the camera. */
  pixelOf(lat, lon) {
    const { eye, forward, right, up } = this.view;
    const n = upAt(lat, lon);
    const near = this.ground === 'ready' && distanceKm({ lat, lon }, SITE) < 140;
    const r =
      RADIUS + (near ? (this.heightAt(lat, lon) - this.terrain.meta.site.elevation) / 1000 : 0);
    const d = n.map((q, i) => q * r - eye[i]);
    // Seen from outside: the ground there must face the camera.
    if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] > -0.035 * Math.hypot(...d)) return null;
    const dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
    const z = dot(forward);
    if (z <= 0) return null;
    const tan = Math.tan((FOV * DEG) / 2);
    const [w, h] = this.size;
    const a = dot(right) / z - this.shift[0];
    const b = dot(up) / z - this.shift[1];
    return [((a / (tan * (w / h)) + 1) / 2) * w, ((1 - b / tan) / 2) * h];
  }

  /* ── The surveyed ground ──────────────────────────────────────────────── */

  loadGround() {
    if (this.ground === 'loading' || this.ground === 'ready') return;
    this.ground = 'loading';
    const t = new Terrain(this.stage.renderer, this.stage.tier, this.planet.uniforms, {
      map: true,
    });
    t.load(this.stage.textures)
      .then(() => {
        if (this.gone) {
          t.dispose();
          return;
        }
        this.terrain = t;
        this.front.add(t.near, t.far);
        this.ground = 'ready';
        this.since = 0;
      })
      .catch((err) => {
        console.error('The ground at Jezero did not load', err);
        this.ground = 'failed';
      });
  }

  resize(w, h, aspect) {
    this.size = [w, h];
    for (const c of [this.backCamera, this.camera]) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
    }
  }

  update(dt, time) {
    if (this.at.distance < 700 && distanceKm(this.at, SITE) < 260) this.loadGround();
    this.step(dt);
    const { at } = this;
    const near = distanceKm(at, SITE) < 140 && this.ground === 'ready';
    const groundKm = near
      ? (this.heightAt(at.lat, at.lon) - this.terrain.meta.site.elevation) / 1000
      : 0;
    this.groundKm =
      this.groundKm === undefined || !dt
        ? groundKm
        : this.groundKm + (groundKm - this.groundKm) * (1 - Math.exp(-dt * 5));
    const v = cameraAt({ ...at, ground: this.groundKm });
    // Never through a hill.
    if (near) {
      const under = { lat: Math.asin(v.eye[2] / Math.hypot(...v.eye)) / DEG };
      under.lon = Math.atan2(v.eye[1], v.eye[0]) / DEG;
      const floor =
        RADIUS +
        (this.heightAt(under.lat, under.lon) - this.terrain.meta.site.elevation) / 1000 +
        0.12;
      const r = Math.hypot(...v.eye);
      if (r < floor) v.eye = v.eye.map((q) => (q * floor) / r);
    }
    this.view = v;
    const { site } = this;
    const into = (a) =>
      new V3(
        ...[site.east, site.north, site.up].map((b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]),
      );
    const eyeKm = into(v.eye);
    eyeKm.z -= RADIUS;
    const forward = into(v.forward);
    const up = into(v.up);
    // Room for panels: look a little beside the middle.
    const tan = Math.tan((FOV * DEG) / 2);
    const aspect = this.size[0] / this.size[1];
    const c = this.clear;
    this.shift = [(c.right - c.left) * tan * aspect, (c.top - c.bottom) * tan];
    for (const cam of [this.backCamera, this.camera]) {
      cam.position.set(0, 0, 0);
      cam.up.copy(up);
      cam.lookAt(forward);
      const [w, h] = this.size;
      cam.setViewOffset(w, h, ((c.right - c.left) / 2) * w, ((c.bottom - c.top) / 2) * h, w, h);
    }
    const eye = eyeKm.clone().multiplyScalar(1000);
    this.camera.position.copy(eye);
    const altitude = Math.hypot(...v.eye) - RADIUS;
    const showGround = this.ground === 'ready' && altitude < 420 && distanceKm(at, SITE) < 400;
    if (this.terrain) this.front.visible = showGround;
    const floor = near ? Math.max(0.1, altitude - this.groundKm) : altitude;
    this.camera.near = clamp(floor * 300, 25, 30000);
    this.camera.updateProjectionMatrix();
    this.backCamera.updateMatrixWorld();
    this.camera.updateMatrixWorld();

    // Sunlight.
    const wanted = this.light === 'now' ? this.sunNow() : this.readingSun();
    if (!dt || this.reduced || this.sun.angleTo(wanted) > 1.2) this.sun.copy(wanted);
    else this.sun.lerp(wanted, 1 - Math.exp(-dt * 5)).normalize();
    this.planet.setPose(
      new V3(-eyeKm.x, -eyeKm.y, -RADIUS - eyeKm.z),
      Math.max(0.001, altitude),
      this.toBody,
      this.sun,
      0.43,
    );
    // Clear air, so the ground reads well; the photos already hold some haze.
    this.planet.setDust(lerp(0.05, 0.07, smoothstep(altitude, 100, 2000)));
    this.sky.setSun(this.sun, 1.52, this.backCamera, 0.4);
    this.sky.setVisibility(0.3, this.stage.pixelRatio, 0.12);
    if (showGround) this.lightGround(eye, dt);

    // Lines and colours fade in and out.
    const px = this.kmPerPixel;
    for (const k of Object.keys(this.shown))
      this.shown[k] += (this.ink[k] - this.shown[k]) * (dt ? 1 - Math.exp(-dt * 7) : 1);
    const { heights, contours, grid } = this.shown;
    this.steps = { contour: contourStep(px), grid: gridStep(px) };
    this.planet.uniforms.uInk.value.set(
      heights,
      contours > 0.02 ? this.steps.contour : 0,
      grid > 0.02 ? this.steps.grid : 0,
      Math.max(contours, grid),
    );
    if (this.shown.heights > 0.01 || !dt) this.fitSpan(dt);
    this.planet.uniforms.uSpan.value.fromArray(this.span);
    this.look.exposure = lerp(5.2, 2.95, smoothstep(altitude, 90, 1500));
    this.look.fade = this.stage.manual ? 1 : Math.min(1, this.look.fade + dt * 1.2);
    this.look.saturation = lerp(1.08, 1.0, heights);
    this.time = time;
    this.onFrame?.(this);
  }

  /** From far away the colours span the whole planet; close up they span the heights in the picture. */
  fitSpan(dt) {
    this.spanAge = (this.spanAge ?? 9) + dt;
    if (this.spanAge > 0.3 || !dt) {
      this.spanAge = 0;
      const all = [RAMP[0][0], RAMP[RAMP.length - 1][0]];
      const close = 1 - smoothstep(Math.log(this.at.distance), Math.log(1100), Math.log(4200));
      let [lo, hi] = all;
      if (close > 0) {
        const [w, h] = this.size;
        const seen = [];
        for (let j = 0; j < 7; j++)
          for (let i = 0; i < 11; i++) {
            const p = this.placeAt(((i + 0.5) / 11) * w, ((j + 0.5) / 7) * h);
            if (p) seen.push(this.heightAt(p.lat, p.lon) / 1000);
          }
        if (seen.length > 8) {
          seen.sort((a, b) => a - b);
          lo = seen[Math.floor(seen.length * 0.02)];
          hi = seen[Math.ceil(seen.length * 0.98) - 1];
          const room = Math.max(0.05, (hi - lo) * 0.08);
          lo -= room;
          hi += room;
        }
      }
      this.wantSpan = [
        lerp(all[0], lo, close),
        lerp(all[1], hi, close),
        lerp(all[0], CLOSE_UP[0], close),
        lerp(all[1], CLOSE_UP[1], close),
      ];
    }
    const k = dt ? 1 - Math.exp(-dt * 4) : 1;
    this.span = this.span.map((q, i) => q + (this.wantSpan[i] - q) * k);
  }

  readingSun() {
    // Near the site the light stands still, so hill shadows need no redrawing; elsewhere it follows the map.
    const near = distanceKm(this.at, SITE) < 420 && this.at.distance < 900;
    const f = near ? this.site : axesAt(this.at.lat, this.at.lon);
    const high = lerp(READING_LIGHT.altitude, 0.9, smoothstep(this.at.distance, 1500, 9000));
    const az = READING_LIGHT.azimuth + (near ? 0 : this.at.heading);
    return this.fromFrame(f, az, near ? READING_LIGHT.altitude : high);
  }

  /** The Sun as it stands over Mars at this moment. */
  sunNow() {
    if (!this.nowAt || Date.now() - this.nowAt.t > 20000) {
      const s = sunAt(Date.now(), SITE.lat, SITE.lon);
      this.nowAt = { t: Date.now(), dir: this.fromFrame(this.site, s.azimuth, s.altitude) };
    }
    return this.nowAt.dir;
  }

  /** A direction given by azimuth and altitude at a place, in scene axes. */
  fromFrame(f, azimuth, altitude) {
    const e = Math.sin(azimuth) * Math.cos(altitude);
    const n = Math.cos(azimuth) * Math.cos(altitude);
    const u = Math.sin(altitude);
    const b = [0, 1, 2].map((i) => f.east[i] * e + f.north[i] * n + f.up[i] * u);
    const s = this.site;
    return new V3(
      ...[s.east, s.north, s.up].map((a) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]),
    ).normalize();
  }

  lightGround(eye, dt) {
    const { sun } = this;
    this.terrain.update(eye, sun);
    const T = sunThroughAir('mars', Math.max(0, eye.z / 1000), Math.max(0.02, sun.z), DUST * 0.3);
    const peak = Math.max(...T, 1e-4);
    this.sunLight.color.setRGB(...T.map((q) => q / peak));
    this.sunLight.intensity = 3.6 * 0.43 * peak * smoothstep(sun.z, -0.02, 0.06);
    this.sunLight.position.copy(eye).addScaledVector(sun, 1000);
    this.sunLight.target.position.copy(eye);
    // Light from the sky, redone when the Sun or the height has changed.
    const key = `${sun.x.toFixed(2)},${sun.z.toFixed(2)},${Math.round(Math.log2(1 + Math.max(0, eye.z) / 4000))}`;
    if (key !== this.envKey) {
      this.envKey = key;
      const hide = [this.sky.group, this.sky.sun].filter((o) => o.visible);
      hide.forEach((o) => {
        o.visible = false;
      });
      const ink = this.planet.uniforms.uInk.value.clone();
      this.planet.uniforms.uInk.value.set(0, 0, 0, 0);
      const old = this.env;
      this.env = this.pmrem.fromScene(this.back, 0, 1, 1e7, { size: 64 });
      this.planet.uniforms.uInk.value.copy(ink);
      hide.forEach((o) => {
        o.visible = true;
      });
      this.front.environment = this.env.texture;
      old?.dispose();
    }
    this.since = (this.since ?? 0) + dt;
  }

  dispose() {
    this.gone = true;
    for (const [k, fn] of Object.entries(this.on ?? {})) this.canvas.removeEventListener(k, fn);
    this.terrain?.dispose();
    this.sky?.dispose();
    this.planet?.dispose();
    this.heightTexture?.dispose();
    this.env?.dispose();
    this.pmrem?.dispose();
  }
}
