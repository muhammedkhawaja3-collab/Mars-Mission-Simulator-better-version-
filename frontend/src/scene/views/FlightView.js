/**
 * The flight film: turns flight plans (flight/plan.js) into pictures.
 *
 * A plan says where a ship is, how it is moving and what time it is. This file
 * places the ship, planets, Sun and stars to match, points the camera and
 * drives flames, dust and light. Attitude is handled with quaternions, so turns
 * are smooth and never lock up.
 *
 * All ships of a race fly at once. The picture is always centred on the one you
 * ride in; the others are placed around it where they really are at that moment
 * of the calendar, and `ride()` moves you to another one.
 */
import * as THREE from 'three';
import '../core/shadows.js';
import { OrbitRig } from '../core/OrbitRig.js';
import { Planet } from '../bodies/Planet.js';
import { Sky } from '../bodies/Sky.js';
import { MaterialLibrary } from '../ships/materials.js';
import { buildShip, specFor } from '../ships/buildShip.js';
import { buildLander } from '../ships/lander.js';
import { Kit } from '../ships/kit.js';
import { Puffs } from '../fx/puffs.js';
import { Crew } from '../ships/crew.js';
import { cabinWindow } from '../ships/window.js';
import { Plume } from '../fx/plume.js';
import { entryPlasma } from '../fx/plasma.js';
import { debris } from '../fx/debris.js';
import { Volume } from '../fx/Volume.js';
import { SpaceScene } from '../space/SpaceScene.js';
import { SurfaceScene } from '../surface/SurfaceScene.js';
import { IceHome, ICE_HOME_RADIUS, fieldOf } from '../surface/IceHome.js';
import { Outside, pathFor } from '../surface/Outside.js';
import { onProgress } from '../core/assets.js';
import { noteLoading } from '../core/quality.js';
import { spread } from '../core/spread.js';
import { LANDING_SITE, LEAVE_SHOT, MAP_SHOT } from '../../flight/plan.js';
import { leadOver, sayDistance, sayLead } from '../../flight/race.js';
import { tripsOf } from '../../model/trips.js';
import {
  AU,
  altAz,
  earthAxes,
  eclipticToEquatorial,
  landingStateAt,
  localFrame,
  marsAxes,
  moonVector,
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
const R_PLANET = { earth: 6371e3, mars: 3389.5e3 };
/** Which map belongs to a phase: around Earth, around Mars, or the whole way with the Sun in the middle. */
const MAPS = { departure: 'earth', cruise: 'sun', arrival: 'mars', landing: 'sun', surface: 'sun' };
/** The part of a phase that the film shows on its map. */
const MAP_SHOTS = { departure: LEAVE_SHOT, cruise: MAP_SHOT };

/** Space between ships parked side by side [m]. Real ones would keep kilometres apart. */
const GAP = 125;
/** Nearer than this a ship is drawn; further away it is a point with a name [m]. */
const IN_SIGHT = 9000;
/**
 * Where the landers of other crews stand, as [towards the camera, to its right] in metres from the
 * lander you came with: beside it in the evening shots, clear of the ice house.
 */
const PADS = {
  small: [
    [-78, -79],
    [-80, 5],
    [-98, 32],
  ],
  big: [
    [2, -47],
    [-44, 22],
    [-60, -75],
  ],
};

/**
 * Camera moves. az: 0 = ahead of the ship looking back, 180 = behind looking
 * forward. el: degrees above the flight plane. d: distance in ship lengths.
 * Each row runs from its u to the next; `cut` jumps instead of gliding.
 * lit: how far to lean towards the sunlit side; anti: lean the other way, for silhouettes.
 * all: how far to step back for a picture of every ship; watch: stand where the others can be seen leaving.
 */
const MOVES = {
  departure: [
    { u: 0, az: 214, el: 13, d: 1.75, fov: 38, all: 1, watch: 0.6 },
    { u: 0.14, az: 200, el: 19, d: 1.7, fov: 38, all: 0.95, watch: 0.8 },
    { u: 0.24, az: 184, el: 15, d: 1.7, fov: 42, all: 0.6, watch: 1 },
    { u: 0.37, az: 178, el: 13, d: 1.7, fov: 44, all: 0.5, watch: 1 },
    { u: 0.46, az: 172, el: 20, d: 1.6, fov: 44, watch: 0.6 },
    { u: 0.56, az: 160, el: 31, d: 1.55, fov: 44 },
    { u: 0.66, az: 206, el: 9, d: 1.5, fov: 42 },
    { u: 0.75, az: 150, el: 13, d: 1.6, fov: 38 },
    { u: 0.76, az: 44, el: 16, d: 1.7, fov: 40, cut: true },
    { u: 1, az: 6, el: 7, d: 2.3, fov: 33 },
  ],
  cruise: [
    { u: 0, az: 168, el: 14, d: 1.9, fov: 36, lit: 0.4 },
    { u: MAP_SHOT.from, az: 120, el: 20, d: 1.45, fov: 36, lit: 0.6 },
    { u: MAP_SHOT.to, az: 70, el: 6, d: 0.66, fov: 38, at: 0.33, lit: 0.9, cut: true },
    { u: 0.86, az: 42, el: 12, d: 0.74, fov: 38, at: 0.33, lit: 0.8 },
    { u: 0.87, az: 250, el: -6, d: 2.3, fov: 30, anti: 1, cut: true },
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
/** Which way the door of the ice house faces: towards the ship, a little aside. */
const doorOf = ([hx, hy]) => Math.atan2(-hy, -hx) + 0.55;
/** How far a big ship rolls before it lands, so that windows and cargo door face the camp and not the wind. */
const SHIP_ROLL = -140 * DEG;
const about = (angle) => new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), angle);
/** A big ship on its fins: nose up, rolled into place. */
const standing = () =>
  new THREE.Quaternion()
    .setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(new V3(0, 1, 0), new V3(0, 0, 1), new V3(1, 0, 0)),
    )
    .multiply(about(SHIP_ROLL));
const walkOf = (c) => pathFor(c.homeAt, c.plan.isShip, doorOf(c.homeAt), ICE_HOME_RADIUS);

function sampleMoves(rows, u) {
  let i = rows.length - 1;
  while (i > 0 && rows[i].u > u) i -= 1;
  const a = rows[i];
  const b = rows[i + 1];
  const k = b && !b.cut ? ease(clamp((u - a.u) / (b.u - a.u), 0, 1)) : 0;
  const m = (key, d = 0) => lerp(a[key] ?? d, (b && !b.cut ? b[key] : a[key]) ?? d, k);
  return {
    az: m('az') * DEG,
    el: m('el') * DEG,
    d: m('d'),
    fov: m('fov'),
    at: m('at'),
    all: m('all'),
  };
}

/** How hard a ship pushes when its engines light, m/s². */
const pushOf = ({ plan }) => (plan.engines.count * plan.engines.thrust) / plan.earthState(-1).mass;

/** What `take()` copies from a ship to the view, so the rest of the file can just say `this.ship`. */
const PARTS = [
  'plan',
  'moves',
  'ship',
  'shipBody',
  'plume',
  'length',
  'aeroGlow',
  'lander',
  'landerBody',
  'landerPlume',
  'landingGlow',
  'maxThrust',
  'homeAt',
  'sunAzimuth',
];

export class FlightView {
  /**
   * @param {object} o
   * @param {ReturnType<import('../../flight/race.js').buildRace>} o.race Every ship that flies.
   * @param {string} o.key The ship you ride in at first.
   * @param {boolean} [o.reduced] Reduced motion: no camera drift or shake.
   * @param {(state: object, view: FlightView) => void} [o.onFrame] Called after every update.
   * @param {(key: string) => void} [o.onPick] Someone clicked another ship in the picture.
   */
  constructor({ race, key, reduced = false, onFrame, onPick }) {
    this.race = race;
    this.reduced = reduced;
    this.onFrame = onFrame;
    this.onPick = onPick;
    this.clock = 0;
    this.rate = 1;
    this.playing = true;
    this.mode = 'auto';
    this.labels = [];
    this.throttle = 0;
    this.exposure = null;
    /** Parts of the picture that panels cover, as shares of its width and height. `low`: up to the caption, however narrow. */
    this.margins = { left: 0, right: 0, top: 0, bottom: 0, low: 0 };
    this.clear = { ...this.margins };
    const n = race.plans.length;
    /** Every ship, with its models. `me` is the one you ride in. */
    this.crafts = race.plans.map((plan, i) => ({
      key: plan.rocket.key,
      plan,
      slot: [(i - (n - 1) / 2) * GAP, n > 1 ? (i % 2 ? 8 : -8) : 0],
      throttle: 0,
      maxThrust: plan.landing.samples.reduce((a, q) => Math.max(a, q.thrust), 1),
      homeAt: plan.isShip ? [-34, 62] : [-12, 34],
      sunAzimuth: sunAt(plan.touchdownMs + 1.2 * 3600e3, LANDING_SITE.lat, LANDING_SITE.lon)
        .azimuth,
    }));
    this.take(this.crafts.find((c) => c.key === key) ?? this.crafts[0]);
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
    const { tier } = stage;
    this.sky = new Sky(tier);
    this.earth = new Planet('earth', tier);
    this.mars = new Planet('mars', tier);
    this.off = onProgress((p) => {
      this.progress = p.total ? p.loaded / p.total : 0;
    });
    const hardware = async () => {
      this.lib = await MaterialLibrary.create(stage);
      this.kit = await Kit.load(stage, this.lib);
    };
    this.space = new SpaceScene(stage, this.sky);
    await Promise.all([
      hardware(),
      this.space.moon.load(stage.textures).catch(() => {}), // the flight can do without it
      this.sky.load(stage.textures),
      this.earth.load(stage.textures, { best: false }),
    ]);
    this.space.camera.far = 1.4 * IN_SIGHT;
    this.space.camera.updateProjectionMatrix();
    this.crafts.forEach((c) => this.buildCraft(c));
    this.take(this.me);
    this.window = cabinWindow(this.lib);
    this.window.visible = false;
    this.rig = new OrbitRig(this.space.camera, stage.canvas, {
      distance: this.length * 2,
      min: this.length * 0.35,
      max: this.length * 9,
    });
    this.watchClicks(stage.canvas);
    this.layers = this.space.layers;
    this.space.enter([this.earth, this.mars]);
    this.current = 'space';
    this.loadMap().catch((err) => console.error('The map could not be loaded', err));
    // Sharper Earth, then Mars and the landing site, while the flight is already running.
    this.earth.load(stage.textures).catch(() => {});
    this.marsReady = false;
    this.loadMars();
  }

  /** One ship's model for the flight, with its flame. */
  buildCraft(c) {
    const { tier } = this.stage;
    c.ship = buildShip(this.lib, this.kit, specFor(c.plan.rocket));
    c.length = c.ship.userData.length - c.ship.userData.base;
    c.shipBody = new THREE.Group(); // turns about the ship's middle
    c.ship.position.y = -c.ship.userData.center;
    c.shipBody.add(c.ship);
    c.plume = new Plume(c.ship.userData.engines, c.ship.userData.plume, tier);
    c.ship.add(c.plume.group);
    // Turning pushes against the middle of the ship, which is where its frame has to start.
    const { center } = c.ship.userData;
    c.puffs = new Puffs(
      c.ship.userData.pods.map((p) => ({
        ...p,
        position: p.position.clone().setY(p.position.y - center),
      })),
    );
    c.shipBody.add(c.puffs.mesh);
    this.space.near.add(c.shipBody);
    if (c.plan.isShip) {
      c.aeroGlow = entryPlasma(5.4, 70, { long: true });
      c.aeroGlow.visible = false;
      this.space.near.add(c.aeroGlow);
    }
    c.flame = this.space.addPoint(c.plan.isShip ? [7, 7, 11] : [5, 7, 12]);
    c.moves = this.prepareMoves(c);
  }

  /** Rides in another ship from here on. Its models and plan take the places the camera and light follow. */
  take(craft) {
    this.me = craft;
    for (const k of PARTS) this[k] = craft[k];
    if (!craft.ship) return; // not built yet
    for (const c of this.crafts) {
      // One flame lights the scene: yours. (A changing number of lights would rebuild every material.)
      c.plume.light.visible = c === craft;
      if (c.landerPlume) c.landerPlume.light.visible = c === craft;
      if (c !== craft && c.aeroGlow) c.aeroGlow.visible = false;
    }
    Object.values(this.maps ?? {}).forEach((m) => m.select(craft.key));
    if (this.surface) this.arrangeSite();
  }

  /**
   * Switches to another ship at the same moment of the calendar. In sight of each
   * other the camera glides across; otherwise it is a cut.
   */
  ride(key) {
    const next = this.crafts.find((c) => c.key === key);
    if (!next || next === this.me || !this.state) return;
    const s = this.state;
    const sight =
      this.current === 'space' && this.mode !== 'window' && !this.waiting
        ? this.sightOf(next, s, this.frameOf(s))
        : null;
    const cam = this.space.camera;
    this.glide =
      sight && sight.distance < 1500 && !this.reduced
        ? { t: 0, from: cam.position.clone().sub(sight.offset), turn: cam.quaternion.clone() }
        : null;
    if (!this.glide && !this.map) this.sinceCut = 0;
    this.me.throttle = this.throttle;
    this.take(next);
    this.throttle = next.throttle;
    this.clock = next.plan.clockAt(s.utc);
    this.landedAt = this.clock;
    this.jump = !this.glide;
  }

  /** The maps with every ship on its real path: around Earth, to Mars, and around Mars. */
  async loadMap() {
    const [{ MapView }, { NearMap }] = await Promise.all([
      import('./MapView.js'),
      import('./NearMap.js'),
    ]);
    const { plans } = this.race;
    const { sky } = this;
    const { key } = this.me;
    const maps = {
      sun: new MapView({
        trips: tripsOf(plans.map((p) => p.rocket)),
        reduced: this.reduced,
        race: true,
        sky,
      }),
      earth: new NearMap({ about: 'earth', plans, key, planet: this.earth, sky }),
      mars: new NearMap({ about: 'mars', plans, key, planet: this.mars, sky }),
    };
    await Promise.all(Object.values(maps).map((m) => m.init(this.stage)));
    if (this.disposed) {
      Object.values(maps).forEach((m) => m.dispose());
      return;
    }
    for (const m of Object.values(maps)) {
      m.rig.enabled = false;
      if (this.css) m.resize(...this.css, this.aspect);
      m.select(this.me.key);
    }
    this.maps = maps;
  }

  /** The map on screen, if there is one. */
  get map() {
    return this.maps?.[this.current] ?? null;
  }

  /** The map for this moment, or null: the film shows it for part of the way, the Map button any time. */
  mapFor(s) {
    if (!this.maps || (this.mode !== 'auto' && this.mode !== 'map')) return null;
    const shot = MAP_SHOTS[s.phase];
    if (this.mode === 'auto' && !(shot && s.u >= shot.from && s.u < shot.to + 1e-9)) return null;
    return MAPS[s.phase];
  }

  /** A click (not a drag) on another ship, or on its point far away, rides over to it. */
  watchClicks(canvas) {
    let down = null;
    this.clicks = {
      pointerdown: (e) => {
        down = [e.clientX, e.clientY, e.timeStamp];
      },
      pointerup: (e) => {
        if (!down || !this.css) return;
        const [x, y, t] = down;
        down = null;
        if (Math.hypot(e.clientX - x, e.clientY - y) > 7 || e.timeStamp - t > 500) return;
        const box = canvas.getBoundingClientRect();
        const hit = this.targets
          .map((q) => ({ ...q, off: Math.hypot(q.x - e.clientX + box.x, q.y - e.clientY + box.y) }))
          .filter((q) => q.off < q.size)
          .sort((a, b) => a.off - b.off)[0];
        if (hit) this.onPick?.(hit.key);
      },
    };
    this.canvas = canvas;
    for (const [k, fn] of Object.entries(this.clicks)) canvas.addEventListener(k, fn);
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
    const { stage, lib, kit } = this;
    const surface = new SurfaceScene(stage, this.sky, this.mars);
    // Whichever ship you ride in, its lander is at the origin: keep all of those layouts free of rocks.
    const clear = this.crafts.flatMap((c) => [
      [0, 0, c.plan.isShip ? 16 : 9],
      [...c.homeAt, ICE_HOME_RADIUS + 6],
      ...fieldOf(c.homeAt).map(([x, y]) => [x, y, 2.2]),
      ...this.padsFor(c).map(({ craft, at }) => [at.x, at.y, craft.plan.isShip ? 16 : 9]),
      ...walkOf(c).points.map((p) => [p.x, p.y, 1.5]),
    ]);
    const [, crew] = await Promise.all([
      surface.load({ clear }),
      Crew.load(stage, lib).catch(() => null), // without suits nobody goes outside
    ]);
    if (this.disposed) {
      surface.dispose();
      return;
    }
    for (const c of this.crafts) {
      const big = c.plan.isShip;
      c.lander = big ? buildShip(lib, kit, specFor(c.plan.rocket)) : buildLander(lib, kit);
      c.landerBody = new THREE.Group();
      c.landerBody.add(c.lander);
      c.lander.position.y = -c.lander.userData.base;
      c.lander.userData.wings.forEach((w) => {
        w.visible = false;
      });
      c.landerPlume = new Plume(
        big ? c.lander.userData.landingEngines : c.lander.userData.engines,
        'methalox',
        stage.tier,
      );
      c.lander.add(c.landerPlume.group);
      c.landingGlow = entryPlasma(big ? 5.6 : c.lander.userData.shieldRadius, big ? 80 : 74, {
        long: big,
      });
      surface.near.add(c.landerBody, c.landingGlow);
    }
    // The ice house, already built by robots before the crew arrives.
    this.home = new IceHome(lib, kit);
    this.home.group.rotation.x = Math.PI / 2;
    this.place = new THREE.Group();
    this.place.add(this.home.group);
    surface.near.add(this.place);
    this.outside = new Outside(crew, (x, y) => surface.terrain.heightAt(x, y));
    surface.near.add(this.outside.group);
    /** The two lamps over the door of the house, as one light on porch, steps and people. */
    this.porch = new THREE.SpotLight(0xffd9a0, 0, 24, 1.22, 0.85, 2);
    surface.near.add(this.porch, this.porch.target);
    this.surface = surface;
    this.take(this.me);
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
    this.moonPoint = this.earthPoint.clone();
    this.moonPoint.material = this.earthPoint.material.clone();
    this.moonPoint.material.uniforms.uColor.value.setRGB(0.42, 0.4, 0.38);
    surface.back.add(this.earthPoint, this.moonPoint);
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

  /** Where the landers of the other ships stand when `c` is the one you came with [m, east and north]. */
  padsFor(c) {
    const toCamera = new V3(-Math.sin(c.sunAzimuth), -Math.cos(c.sunAzimuth), 0);
    const right = new V3(-toCamera.y, toCamera.x, 0);
    const pads = c.plan.isShip ? PADS.big : PADS.small;
    return this.crafts
      .filter((o) => o !== c)
      .sort((a, b) => b.plan.isShip - a.plan.isShip) // the tall one gets the most room
      .map((craft, i) => ({
        craft,
        at: toCamera.clone().multiplyScalar(pads[i][0]).addScaledVector(right, pads[i][1]),
      }));
  }

  /** Lays out house, people and the other landers around the lander you came with. */
  arrangeSite() {
    const { terrain } = this.surface;
    const ground = (x, y) => terrain.heightAt(x, y);
    const big = this.plan.isShip;
    const [hx, hy] = this.homeAt;
    this.place.position.set(hx, hy, ground(hx, hy) - 0.12);
    this.place.rotation.z = doorOf(this.homeAt);
    this.home.arrange(this.homeAt, doorOf(this.homeAt), ground);
    this.place.updateMatrixWorld(true);
    this.porch.position.copy(this.home.group.localToWorld(new V3(ICE_HOME_RADIUS + 4.1, 2.75, 0)));
    this.porch.target.position.copy(
      this.home.group.localToWorld(new V3(ICE_HOME_RADIUS + 6.2, 0, 0)),
    );
    terrain.home.value.set(hx, hy, ICE_HOME_RADIUS, terrain.home.value.w);
    const k = big ? 1.7 : 1;
    const path = walkOf(this.me);
    this.outside.arrange({
      path,
      spot: [8.6 * k, -4.4 * k, -0.7],
      start: big ? path.length * 0.42 : path.length * 0.2,
      west: this.sunAzimuth,
    });
    this.neighbours = this.padsFor(this.me);
    for (const { craft, at } of this.neighbours) {
      at.z = ground(at.x, at.y);
      craft.landerPlume.set(0);
      craft.landingGlow.visible = false;
      if (craft.lander.userData.shield) craft.lander.userData.shield.visible = false;
      if (craft.lander.userData.skin) craft.lander.userData.skin.emissiveIntensity = 0;
      const q = craft.landerBody.quaternion;
      if (craft.plan.isShip) q.copy(standing());
      else q.setFromUnitVectors(new V3(0, 1, 0), new V3(0, 0, 1)).multiply(about(at.x * 0.7));
    }
  }

  /** Crews that landed earlier are standing there already. Returns the area their shadows need. */
  placeNeighbours(s, local, origin) {
    const here = this.neighbours.filter(({ craft, at }) => {
      craft.landerBody.visible = local && s.utc >= craft.plan.touchdownMs;
      craft.landerBody.position.copy(at).sub(origin);
      return craft.landerBody.visible;
    });
    if (!here.length) return null;
    const spots = [new V3(), ...here.map((n) => n.at)];
    const center = spots.reduce((a, p) => a.add(p), new V3()).multiplyScalar(1 / spots.length);
    return {
      center,
      half: Math.max(...spots.map((p) => Math.hypot(p.x - center.x, p.y - center.y))) + 34,
    };
  }

  nameNeighbours(s, cam) {
    const room = (this.aspect ?? 1.6) > 0.8; // on an upright phone a long label would cover your own lander
    for (const { craft } of this.neighbours) {
      if (!craft.landerBody.visible) continue;
      const { plan, lander, landerBody } = craft;
      const top = lander.userData.length * (plan.isShip ? 1.08 : 1.2);
      const days = Math.floor((s.utc - plan.touchdownMs) / 86.4e6);
      this.labelShip(
        craft,
        `${plan.rocket.brief}${days && room ? `, here for ${days} day${days > 1 ? 's' : ''}` : ''}`,
        landerBody.position.clone().add(new V3(0, 0, top)),
        cam,
        lander.userData.length / 2,
      );
    }
  }

  /**
   * Leans each camera position towards (or away from) the Sun, worked out from this mission's real
   * geometry, and turns the ones that watch the other ships to where those will be.
   */
  prepareMoves(craft) {
    const { plan } = craft;
    const outside = -Math.sign(
      this.crafts.reduce((a, c) => a + (c === craft ? 0 : c.slot[0] - craft.slot[0]), 0),
    ); // which side of the group is free, seen along the path
    const quickest =
      this.crafts.length > 1 && this.crafts.every((c) => c === craft || pushOf(c) < pushOf(craft));
    // The quickest ship looks back at the others; the rest look ahead, past their own ship.
    const watchFrom = quickest ? 32 * (outside || 1) : 180 - 30 * outside - (outside ? 0 : 14);
    const turn = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
    return Object.fromEntries(
      Object.entries(MOVES).map(([id, rows]) => {
        const phase = plan.phases.find((p) => p.id === id);
        let last = null;
        return [
          id,
          rows.map((row) => {
            const out = { ...row };
            if (row.watch && this.crafts.length > 1) {
              out.az = row.az + turn(watchFrom - row.az) * row.watch;
              if (!outside) out.all = Math.min(1, row.all * 1.7); // neighbours on both sides need more room
            }
            if (row.lit || row.anti) {
              const s = plan.at(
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
    this.landedAt = this.clock;
    this.glide = null;
    this.jump = true;
  }

  /** @param {'auto'|'free'|'window'|'map'} mode */
  setCamera(mode) {
    this.mode = mode;
    this.rig.touched = 0;
    this.lookYaw = this.lookPitch = 0;
    this.glide = null;
    this.jump = true;
  }

  resize(w, h, aspect) {
    this.aspect = aspect;
    this.css = [w, h];
    this.space.resize(aspect);
    this.surface?.resize(w, h, aspect);
    Object.values(this.maps ?? {}).forEach((m) => m.resize(w, h, aspect));
    this.volume?.resize(this.stage.pw, this.stage.ph);
  }

  /** Tells the camera which edges are covered by panels, so it can aim between them. */
  setMargins(margins) {
    this.margins = margins;
  }

  /** Turns the camera so that what it looks at sits in the middle of the free part of the picture. */
  center(cam, { left, right, top, bottom } = this.clear) {
    const tall = Math.tan((cam.fov * DEG) / 2);
    cam.rotateY(Math.atan((right - left) * tall * cam.aspect) * -1);
    cam.rotateX(Math.atan((top - bottom) * tall));
    cam.updateMatrixWorld();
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
    const next =
      this.mapFor(s) ?? (s.phase === 'landing' || s.phase === 'surface' ? 'surface' : 'space');
    if (next !== this.current) this.enter(next);
    this.labels = [];
    this.targets = [];
    this.time = time;
    for (const k of Object.keys(this.clear))
      this.clear[k] = this.follow(this.clear[k], this.margins[k], dt, 2);
    if (next === 'space') this.updateSpace(s, dt, time);
    else if (next === 'surface') this.updateSurface(s, dt, time);
    else this.updateMap(s, dt);
    if (this.css) spread(this.labels, ...this.css);
    // Dip to black between phases, and where the film cuts to the map and back.
    const p = plan.phases.find((q) => q.id === s.phase);
    const cuts = [p.start ? p.start : -0.25, p.id === 'surface' ? 1e9 : p.end];
    if (this.mode === 'auto' && this.maps && MAP_SHOTS[s.phase]) {
      const { from, to } = MAP_SHOTS[s.phase];
      cuts.push(p.start + p.seconds * from, p.start + p.seconds * to);
    }
    // Not while the film stands still, and not right after someone jumped to the start of a phase.
    const near = cuts.filter((c) => Math.abs((this.landedAt ?? -9) - c) > 0.5 || s.clock < c);
    const edge = this.playing
      ? Math.min(1e9, ...near.map((c) => Math.abs(s.clock - c))) / Math.max(1, this.rate)
      : 1e9;
    this.sinceCut = (this.sinceCut ?? 9) + dt;
    this.look.fade = this.waiting ? 1 : ease(clamp(Math.min(edge, this.sinceCut) / 0.45, 0, 1));
    if (this.stage.manual) this.look.fade = 1;
    this.jump = false;
    this.onFrame?.(s, this);
  }

  enter(name) {
    this.sky.sun.visible = true;
    this.current = name;
    this.exposure = null;
    this.glide = null;
    this.rig.enabled = !this.map;
    for (const m of Object.values(this.maps ?? {})) m.rig.enabled = m === this.map;
    this.look.ao = null;
    this.look.volumetric = null;
    Object.assign(this.look, { vignette: 0.26, grain: 0.014 });
    if (name === 'surface') {
      this.surface.enter();
      this.layers = this.surface.layers;
      this.rig.camera = this.surface.camera;
      this.look.ao = { radius: 1.1, far: 170, strength: 0.85 };
    } else if (this.map) {
      this.map.enter();
      this.map.setDate(this.state.utc);
      this.map.startRace();
      this.layers = this.map.layers;
    } else {
      this.space.enter([this.earth, this.mars]);
      this.layers = this.space.layers;
      this.rig.camera = this.space.camera;
      this.look.ao = { radius: 1.2, far: 240, strength: 0.8 };
    }
    this.jump = true;
  }

  /** The race from above: every ship on its real path, on the day the film has reached. */
  updateMap(s, dt) {
    const { map } = this;
    map.setDate(s.utc);
    // Around a planet the ships can be anywhere in the picture, so nothing may lie over it.
    const { left, right, top, bottom, low } = this.clear;
    const clear = { left, right, top, bottom: this.current === 'sun' ? bottom : low };
    map.free = { x: 1 - left - right, y: 1 - top - clear.bottom };
    map.aimed = () => this.center(map.camera, clear);
    map.update(dt);
    // Someone turned the map while the film was showing it: stay on it.
    if (map.rig.active && this.mode === 'auto') this.mode = 'map';
    Object.assign(this.look, map.look, {
      lift: [0, 0, 0],
      gain: [1, 1, 1],
      gamma: [1, 1, 1],
    });
    this.throttle = 0;
    this.labels = map.labels;
    const [w, h] = this.css ?? [1, 1];
    for (const l of map.labels)
      if (l.ship) this.aimable(l.ship, (l.x / 100) * w, (l.y / 100) * h, 26);
  }

  /** Remembers where another ship is on screen [px], so a click there can find it. */
  aimable(key, x, y, size) {
    if (key !== this.me.key) this.targets.push({ key, x, y, size });
  }

  /** Nose along `nose`, solar wings able to face the Sun. */
  attitude(nose, sun, spare, { isShip } = this.plan) {
    const x = nose.clone().cross(sun);
    if (x.lengthSq() < 1e-4) x.copy(spare);
    x.normalize();
    if (isShip) x.negate(); // bare steel towards the Sun, tiles away from it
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

  /**
   * Another ship as seen from yours: which way, how far, and whether its engines
   * run. Null when there is nothing to point at (it has landed, or is at Mars
   * while you are still between the planets).
   *
   * Near Earth every ship is drawn as if it left from the same point of the same
   * orbit as yours, side by side; how far they then get apart comes from flying
   * each one's own burn.
   */
  sightOf(craft, s, { side, up }) {
    const { plan } = craft;
    const t = (s.utc - plan.departureMs) / 1000;
    const out = { offset: new V3(), distance: 0, burning: false, hidden: false };
    if (s.phase === 'departure') {
      const a = this.plan.planar(s.met);
      const b = plan.planar(t);
      out.offset
        .copy(v(this.plan.place(b.x - a.x, b.y - a.y, s.met)))
        .addScaledVector(side, craft.slot[0] - this.me.slot[0])
        .addScaledVector(up, craft.slot[1] - this.me.slot[1]);
      out.burning = t > 0 && t < plan.burn.burnTime;
    } else if (s.phase === 'cruise') {
      if (s.utc >= plan.arrivalMs) return null;
      out.offset.copy(v(eclipticToEquatorial(sub(plan.helio(t).r, s.ecliptic))));
    } else {
      const since = (s.utc - plan.arrivalMs) / 1000;
      if (plan.isShip && s.utc > plan.touchdownMs - 9e5) return null; // the whole ship has gone down
      const r =
        since > -8 * 3600
          ? plan.marsState(since).r
          : eclipticToEquatorial(sub(plan.helio(t).r, planetVectors('mars', s.utc).r));
      out.offset.copy(v(sub(r, s.position)));
    }
    out.distance = out.offset.length();
    if (s.about !== 'sun' && out.distance > IN_SIGHT) {
      // Behind the planet?
      const dir = out.offset.clone().divideScalar(out.distance);
      const center = v(s.position).negate();
      const along = center.dot(dir);
      out.hidden =
        along > 0 &&
        along < out.distance &&
        center.addScaledVector(dir, -along).length() < R_PLANET[s.about];
    }
    return out;
  }

  /** The hardest-pushing other ship nearby, or null. */
  quickestInSight(s, frame) {
    if (s.phase !== 'departure') return null;
    const [mate] = this.crafts.filter((c) => c !== this.me).sort((a, b) => pushOf(b) - pushOf(a));
    const sight = mate && this.sightOf(mate, s, frame);
    return sight && sight.distance < 1800 ? sight : null;
  }

  /** Puts every other ship in the picture: the ship itself when it is in sight, then a flame, then only a name. */
  placeOthers(s, dt, time, frame) {
    const { space } = this;
    const { vel, side, sun } = frame;
    const cam = space.camera;
    let near = 0;
    for (const c of this.crafts) {
      if (c === this.me) {
        c.flame.visible = false;
        continue;
      }
      const sight = this.sightOf(c, s, frame);
      const close = Boolean(sight) && sight.distance < IN_SIGHT;
      c.shipBody.visible = close;
      c.throttle = this.follow(c.throttle, sight?.burning ? 1 : 0, dt * this.rate, 5);
      c.plume.set(close ? c.throttle : 0, { time, jump: this.jump });
      c.flame.visible = false;
      if (!sight || sight.hidden) continue;
      if (close) {
        near = Math.max(near, sight.distance < 420 ? sight.distance : 0);
        c.shipBody.position.copy(sight.offset);
        c.shipBody.quaternion.copy(this.attitude(vel, sun, side, c.plan));
        this.trackSun(c.ship, c.shipBody, sun);
        if (!this.reduced)
          c.ship.userData.spinners.forEach((m) => {
            m.rotation.y = time * m.userData.spin;
          });
      }
      const from = sight.offset.clone().sub(cam.position);
      const d = from.length();
      if (c.throttle > 0.05 && d > 900 && d < 4e6) {
        // Too far to see the flame's shape: a bright point that fades with distance.
        const far = Math.log10(d / 900);
        c.flame.visible = true;
        c.flame.position.copy(from).multiplyScalar(5000 / d);
        c.flame.material.uniforms.uSize.value =
          lerp(20, 8, clamp(far / 2.5, 0, 1)) * this.stage.pixelRatio;
        c.flame.material.uniforms.uGain.value =
          c.throttle * lerp(1.1, 0.35, clamp(far / 3.5, 0, 1));
      }
      const lead = leadOver(this.plan, c.plan, s.utc, s.phase);
      const { brief } = c.plan.rocket;
      const apart =
        s.phase === 'departure'
          ? s.met > 0 && sight.distance > 1.6 * GAP * this.crafts.length
            ? sayLead(lead, s.phase)
            : null
          : s.phase === 'cruise'
            ? sayLead(lead, s.phase)
            : sayDistance(sight.distance);
      const above = close ? new V3(0, 17, 0).applyQuaternion(cam.quaternion) : new V3();
      const at = close ? sight.offset.clone().add(above) : from.clone().add(cam.position);
      this.labelShip(c, apart ? `${brief}, ${apart}` : brief, at, cam, c.length / 2);
    }
    // One shadow map for all while they fly side by side, a sharp one for your ship afterwards.
    const half = near ? near + 60 : this.length * 0.72;
    if (Math.abs(half - (space.shadowHalf ?? 0)) > 1) space.setShadowSize(half);
    if (this.crafts.length > 1 && s.phase === 'departure' && s.met < 0 && this.mode !== 'window')
      this.labelShip(
        this.me,
        `${this.me.plan.rocket.brief}, you`,
        new V3(0, 17, 0).applyQuaternion(cam.quaternion),
        cam,
      );
  }

  /** A ship's name on screen; a click on it, or on the ship, rides over. */
  labelShip(craft, text, point, cam, radius = 0) {
    const before = this.labels.length;
    this.label(`ship-${craft.key}`, text, point, cam, true);
    const l = this.labels[before];
    if (!l) return;
    Object.assign(l, { kind: 'ship', color: craft.plan.rocket.color, ship: craft.key });
    if (craft === this.me) l.ship = undefined;
    const [w, h] = this.css ?? [1, 1];
    const d = Math.max(1, point.distanceTo(cam.position));
    const perMetre = h / (2 * d * Math.tan((cam.fov * DEG) / 2));
    this.aimable(craft.key, (l.x / 100) * w, (l.y / 100) * h, Math.max(26, radius * perMetre));
  }

  updateSpace(s, dt, time) {
    const { plan, space } = this;
    const frame = this.frameOf(s);
    const { pos, vel, side, up, sun, sunDistance } = frame;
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
    this.shipBody.position.set(0, 0, 0);
    this.shipBody.quaternion.copy(q);
    this.me.puffs.update(q, dt * this.rate, time, this.jump);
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
    this.plume.set(this.throttle, { time, jump: this.jump });
    if (this.aeroGlow) {
      const heat = s.aerobraking
        ? Math.sqrt(clamp(1 - ((2 * s.toBraking) / plan.captureTime) ** 2, 0, 1))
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
    // The Moon, for as long as Earth is near.
    let moon = null;
    const home = bodies.find((b) => b.planet === this.earth);
    if (home) {
      const out = v(eclipticToEquatorial(moonVector(ms))).multiplyScalar(km); // from Earth
      moon = { center: home.center.clone().add(out), toEarth: out.negate() };
    }
    this.earth.uniforms.uTime.value = (ms / 1000) % 1e6;
    this.earth.uniforms.uClock.value = this.reduced ? 0 : time % 3600;

    // Camera.
    const basis = { x: side, up, z: vel };
    const cam = space.camera;
    const move = sampleMoves(this.moves[s.phase], s.u);
    const narrow = clamp(1.25 / Math.max(0.3, this.aspect ?? 1.6), 1, 2.1); // step back on tall screens
    const span = Math.min(this.length, 70);
    const nose = new V3(0, 1, 0).applyQuaternion(q);
    const target = nose.multiplyScalar(move.at * this.length);
    let distance = move.d * span * narrow;
    if (move.all && this.crafts.length > 1) {
      // Step back until the whole group fits.
      const middle = this.crafts.reduce(
        (a, c) => a + (c.slot[0] - this.me.slot[0]) / this.crafts.length,
        0,
      );
      const reach =
        Math.max(...this.crafts.map((c) => Math.abs(c.slot[0] - this.me.slot[0] - middle))) + 34;
      const free = 1 - this.clear.left - this.clear.right;
      const wide = Math.tan((move.fov * DEG) / 2) * (this.aspect ?? 1.6) * free;
      distance = lerp(distance, (reach / wide) * 1.12, move.all);
      target.addScaledVector(side, middle * move.all);
    }
    this.aim(
      cam,
      { basis, target, az: move.az, el: move.el, distance, fov: move.fov },
      dt,
      () => {
        // From the cabin: towards the planet's horizon, or ahead when there is none near.
        const down = s.about === 'sun' ? null : pos.clone().normalize().negate();
        const R = s.about === 'earth' ? 6371e3 : 3389.5e3;
        const dip = down ? Math.asin(Math.min(1, R / pos.length())) : 0;
        const dir = down
          ? down
              .clone()
              .multiplyScalar(Math.cos(dip * 0.86))
              .addScaledVector(vel, Math.sin(dip * 0.86))
          : vel.clone().addScaledVector(side, 0.35).normalize();
        // While another ship is close enough to see, look out at that one.
        const mate = this.quickestInSight(s, frame);
        if (mate)
          dir
            .lerp(
              mate.offset.clone().normalize().addScaledVector(down, 0.1),
              smoothstep(-mate.distance, -1800, -900),
            )
            .normalize();
        return { position: new V3(), direction: dir, up };
      },
      this.shipBody,
      space.near,
    );

    this.placeOthers(s, dt, time, frame);

    // Exposure, like a camera left on automatic: brighter over the night side.
    const day = 1.02 * sunDistance ** 2;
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
    for (const { plume } of this.crafts)
      plume.uniforms.uGain.value = plume.gain * (1.15 / Math.max(1.15, this.exposure)) ** 0.75; // the lens closes down for bright flames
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
        moon,
      },
      this.jump ? 99 : dt,
    );

    // Names for the planets, and for the Moon while Earth does not hide it.
    if (moon && space.moon.mesh.visible) {
      const dir = moon.center.clone().normalize();
      const { center, planet } = home;
      const clear = center.angleTo(dir) > Math.asin(Math.min(1, (planet.radius + 60) / center.length())); // prettier-ignore
      if (clear) this.label('moon', 'Moon', dir.multiplyScalar(1e5), cam);
    }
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
        const rolled = (s.sinceEntry - ign - 6) / (plan.landing.summary.duration - ign - 10);
        q = quat(n1)
          .slerp(quat(n2), flip)
          .multiply(about(SHIP_ROLL * ease(clamp(rolled, 0, 1))));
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
    if (big && !q) this.landerBody.quaternion.copy(standing());
    const local = height < 1500;
    [this.place, this.surface.rocks.group].forEach((o) => {
      o.visible = local;
    });
    this.outside.visible = local && !landing;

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
      jump: this.jump,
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
    const settle = landing
      ? s.landed
        ? 1
        : kick
      : Math.exp(-Math.max(0, s.sinceLanding - 6) / 22);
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
    // The exhaust sweeps the ground bare; so it did where other crews have landed.
    const swept = landing ? smoothstep(-(s.altitude ?? 0), big ? -70 : -38, -1) : 1;
    terrain.blast.value.forEach((b, i) => {
      const n = i ? this.neighbours[i - 1] : null;
      if (!i) b.set(0, 0, big ? 30 : 17, local ? swept : 0);
      else if (n)
        b.set(n.at.x, n.at.y, n.craft.plan.isShip ? 30 : 17, n.craft.landerBody.visible ? 1 : 0);
      else b.w = 0;
    });
    vu.uTime.value = time % 500;
    this.pebbles.visible = kick > 0.02 && local;
    const pu = this.pebbles.userData.uniforms;
    pu.uTime.value = time % 1000;
    pu.uPower.value = kick;
    pu.uFloor.value = site;

    // Sunlight and shadow.
    const wide = this.placeNeighbours(s, local, O);
    if (height > 260) surface.setShadowArea(P, big ? 34 : 14, 150);
    else if (wide)
      surface.setShadowArea(new V3(wide.center.x, wide.center.y, site), wide.half, 560);
    else
      surface.setShadowArea(
        new V3(P.x * 0.5, P.y * 0.5 + (big ? 14 : 8), site),
        big ? 74 : 52,
        420,
      );

    // Camera.
    this.surfaceCamera(s, dt, {
      P,
      site,
      height,
      sun,
      velocity,
      ground: (x, y) => terrain.heightAt(x, y),
    });

    if (landing ? height < 900 : s.u < 0.2 || this.mode !== 'auto')
      this.nameNeighbours(s, surface.camera);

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
    if (!landing)
      this.outside.update(
        since,
        s.sinceLanding,
        sun,
        vis * smoothstep(sunInfo.altitude, -0.01, 0.06),
      );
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
    this.porch.intensity = local ? 13 * power : 0;
    const fire = world(new V3(0, exit - base - 1.5, 0));
    vu.uFire.value.set(fire.x, fire.y, fire.z, local ? (big ? 2600 : 700) * this.throttle : 0);
    const inside = lerp(0.05, 0.62, dusk ** 1.3);
    this.lib.cabin.value = lerp(0.05, 0.5, dusk ** 1.3); // windows, too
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
        : lerp(3.25, 4.1, smoothstep(height, 250, 2500));
    const a = sunInfo.altitude / DEG;
    if (a < 22) ev = lerp(5.2, ev, smoothstep(a, 6, 22));
    if (a < 6) ev = lerp(15, 5.2, smoothstep(a, -2.5, 6));
    if (a < -2.5) ev = lerp(34, 15, smoothstep(a, -14, -2.5));
    this.exposure = this.follow(this.exposure, ev, dt, 1.6);
    this.look.exposure = this.exposure;
    Object.assign(this.look, {
      saturation: lerp(1.02, 1, dusk) - 0.1 * smoothstep(height, 300, 3000),
      contrast: lerp(1.03, 1.07, dusk),
      bloom: lerp(0.09, 0.055, dusk),
      vignette: 0.2,
      lift: [0.002, 0.002, lerp(0.007, 0.002, dusk)],
      gamma: [1, 1, 1],
      gain: [lerp(0.98, 1.03, dusk), 1, lerp(1.06, 0.98, dusk)],
    });

    // Earth in the sky.
    const e = altAz(vectorBetween('mars', 'earth', ms), f);
    this.earthPoint.visible = nightness > 0.25 && e.altitude > 0.02;
    this.moonPoint.visible = this.earthPoint.visible;
    if (this.earthPoint.visible) {
      // Through a camera Earth is a double star: the Moon sits right beside it.
      const toEarth = vectorBetween('mars', 'earth', ms);
      const luna = eclipticToEquatorial(moonVector(ms));
      const m = altAz(
        toEarth.map((q, i) => q + luna[i]),
        f,
      );
      this.moonPoint.position.copy(dirOf(m)).multiplyScalar(5000);
      this.moonPoint.material.uniforms.uSize.value = 7 * this.stage.pixelRatio;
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
      this.center(cam);
      this.glideOver(cam, dt);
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
    this.center(cam);
    if (!this.reduced && this.throttle > 0.05) {
      // engines shake the camera, a little
      const a = this.throttle * 0.0011;
      const t = this.time * 31;
      cam.rotateX(a * Math.sin(t * 1.7) * Math.sin(t * 0.61));
      cam.rotateY(a * Math.sin(t * 1.3 + 1) * Math.cos(t * 0.53));
    }
    this.glideOver(cam, dt);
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
      rig.max = Math.max(this.length * 9, 6 * GAP * this.crafts.length); // far enough to see them all
      rig.minElevation = -1.5;
    }
  }

  /** While switching between two ships in sight: from where the camera was to where it belongs now. */
  glideOver(cam, dt) {
    const g = this.glide;
    if (!g) return;
    g.t += dt / 1.5;
    if (g.t >= 1) {
      this.glide = null;
      return;
    }
    const k = ease(g.t);
    cam.position.lerpVectors(g.from, cam.position.clone(), k);
    cam.quaternion.slerpQuaternions(g.turn, cam.quaternion.clone(), k);
    cam.updateMatrixWorld();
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
    for (const [k, fn] of Object.entries(this.clicks ?? {})) this.canvas.removeEventListener(k, fn);
    this.rig?.dispose();
    Object.values(this.maps ?? {}).forEach((m) => m.dispose());
    for (const c of this.crafts) {
      c.plume?.dispose();
      c.puffs?.dispose();
      c.landerPlume?.dispose();
    }
    this.volume?.dispose();
    this.earthPoint?.material.dispose();
    this.moonPoint?.material.dispose();
    this.home?.dispose();
    this.outside?.dispose();
    this.surface?.dispose();
    this.space?.dispose();
    this.sky?.dispose();
    this.earth?.dispose();
    this.mars?.dispose();
    this.lib?.dispose();
    this.kit?.dispose();
    [this.window, ...this.crafts.flatMap((c) => [c.shipBody, c.landerBody])].forEach((g) =>
      g?.traverse((o) => o.geometry?.dispose()),
    );
  }
}

export { landingStateAt };
