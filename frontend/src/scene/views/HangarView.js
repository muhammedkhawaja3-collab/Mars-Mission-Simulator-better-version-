/**
 * The assembly hall: inspect a ship at full size on a polished floor.
 *
 * The ship lies on wheeled stands, as rocket stages do, with stairs and people
 * beside it for scale. Planar reflections, soft shadows and softbox lighting.
 * Drag to orbit, scroll or pinch to zoom.
 */
import * as THREE from 'three';
import { MaterialLibrary } from '../ships/materials.js';
import { buildShip } from '../ships/buildShip.js';
import { Kit, at } from '../ships/kit.js';
import { Assembly, box, cylinder, strut } from '../ships/parts.js';
import { Crew, idle } from '../ships/crew.js';
import { ReflectiveFloor } from '../fx/reflection.js';
import { OrbitRig } from '../core/OrbitRig.js';

/** The hall [m]: half its length, the back wall, the height of the roof beams. */
const HALL = { x: 96, back: -40, top: 44 };
/** The stand is modelled for a hull this wide [m, radius]; its frame ends this far below the middle. */
const STAND = { r: 4.4, foot: 5.7 };

export class HangarView {
  /** @param {{spec: object, reduced?: boolean}} opts */
  constructor({ spec, reduced = false }) {
    this.spec = spec;
    this.reduced = reduced;
  }

  async init(stage) {
    this.stage = stage;
    const { renderer, tier } = stage;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x0b0e12, 0.0036);
    this.camera = new THREE.PerspectiveCamera(30, 1.6, 0.5, 900);
    this.rig = new OrbitRig(this.camera, stage.canvas, {
      azimuth: 0.62,
      elevation: 0.13,
      distance: 90,
      min: 18,
      max: 210,
      minElevation: 0.02,
      maxElevation: 1.2,
      spin: this.reduced ? 0 : 0.035,
    });
    this.lib = await MaterialLibrary.create(stage);
    this.lib.setRim([0.3, 0.37, 0.48], new THREE.Vector3(-0.4, 0.5, -1));
    this.lib.cabin.value = 0.42;
    this.scene.environment = this.softboxes(renderer);
    this.scene.environmentIntensity = 0.75;

    this.floor = new ReflectiveFloor({ size: 900, resolution: tier.name === 'high' ? 0.75 : 0.5 });
    this.scene.add(this.floor.mesh);

    // Key light with soft shadows, a cool fill, and three visible beams.
    const key = new THREE.SpotLight(0xfff1de, 47000, 0, 0.62, 0.7, 2);
    key.position.set(38, 74, 46);
    key.castShadow = true;
    key.shadow.mapSize.setScalar(tier.shadow);
    key.shadow.camera.near = 20;
    key.shadow.camera.far = 220;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.12;
    key.shadow.radius = 7;
    this.scene.add(key, key.target);
    const back = new THREE.SpotLight(0xb4cdf5, 24000, 0, 0.7, 0.8, 2);
    back.position.set(-52, 46, -30);
    this.scene.add(back, back.target);
    const wash = new THREE.HemisphereLight(0xdfe8f4, 0x30343a, 0.42);
    this.scene.add(wash);
    this.structure();
    [this.kit, this.crew] = await Promise.all([
      Kit.load(stage, this.lib),
      Crew.load(stage, this.lib, { dust: 0.06 }).catch(() => null),
    ]);
    this.setShip(this.spec);
    this.layers = [{ scene: this.scene, camera: this.camera }];
    this.look = {
      exposure: 1.15,
      bloom: 0.07,
      saturation: 1.04,
      contrast: 1.06,
      vignette: 0.34,
      grain: 0.012,
      lift: [0.004, 0.007, 0.012],
      gamma: [1, 1, 1.01],
      gain: [1.02, 1, 0.98],
      ao: { radius: 2.4, far: 260, strength: 0.9 },
    };
  }

  /** Reflections in metal need something to reflect: long softboxes in a dark room. */
  softboxes(renderer) {
    const s = new THREE.Scene();
    s.background = new THREE.Color(0.012, 0.014, 0.018);
    const add = (w, h, p, look, c) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), side: THREE.DoubleSide }),
      );
      m.position.set(...p);
      m.lookAt(...look);
      s.add(m);
    };
    add(16, 1.6, [0, 9, 5], [0, 0, 0], [9, 8.4, 7.6]);
    add(16, 0.9, [0, 9, -4], [0, 0, 0], [5, 6, 7.4]);
    add(3, 9, [-11, 3, 2], [0, 1, 0], [1.6, 2, 2.6]);
    add(1.2, 10, [11, 3, -3], [0, 1, 0], [2.6, 2.2, 1.8]);
    add(40, 40, [0, -6, 0], [0, 0, 0.01], [0.03, 0.032, 0.036]);
    const gen = new THREE.PMREMGenerator(renderer);
    this.env = gen.fromScene(s, 0.02);
    gen.dispose();
    s.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    return this.env.texture;
  }

  /** The hall itself: clad walls, sliding door, control room windows, roof beams, lamps and a crane. */
  structure() {
    const a = new Assembly('hall');
    const { lib } = this;
    const wall = lib.get('panel', { tint: 0x8d949c });
    const door = lib.get('radiator', { tint: 0x8a97a6, roughness: 1.5 });
    const steel = lib.get('panel', { tint: 0x565d66 });
    const yellow = lib.get('panel', { tint: 0xc98a1c });
    const dark = lib.get('dark');
    const { x: X, back: Z, top: H } = HALL;
    a.add(box(2 * X, H + 4, 0.4, 9), wall, { p: [0, (H + 4) / 2, Z - 0.6] });
    for (const s of [-1, 1])
      a.add(box(0.4, H + 4, 190, 9), wall, { p: [s * (X + 0.4), (H + 4) / 2, 54] });
    // Columns, girts and crane rail.
    for (let x = -X; x <= X; x += 12) {
      a.add(box(0.7, H, 0.12, 2), steel, { p: [x, H / 2, Z + 0.62] });
      a.add(box(0.12, H, 0.9, 2), steel, { p: [x, H / 2, Z + 0.12] });
      a.add(box(1.1, 0.5, 1.6, 2), steel, { p: [x, 32.4, Z + 0.9] });
    }
    for (const y of [0.5, 7.4, 15, 22.6, 31])
      a.add(box(2 * X, 0.24, 0.3, 2), steel, { p: [0, y, Z - 0.2] });
    for (const z of [Z + 1.2, 62]) a.add(box(2 * X, 1.2, 0.6, 2), yellow, { p: [0, 33.2, z] });
    // Sliding door: six tall leaves on a rail.
    for (let i = 0; i < 6; i++) {
      const x = 27 + i * 8.2;
      a.add(box(8.0, 27, 0.35, 5), door, { p: [x, 13.6, Z + 0.35 + (i % 2) * 0.42] });
      a.add(box(8.0, 0.5, 0.5, 2), dark, { p: [x, 0.3, Z + 0.4 + (i % 2) * 0.42] });
    }
    a.add(box(52, 1.1, 1.3, 2), steel, { p: [47.5, 27.9, Z + 0.7] });
    // Control room behind glass, and a small door with its sign.
    const [cx, cy] = [-38, 11.4];
    a.add(box(31, 0.35, 1.5, 2), steel, { p: [cx, cy - 2.2, Z + 0.9] });
    a.add(box(31, 0.35, 1.5, 2), steel, { p: [cx, cy + 2.2, Z + 0.9] });
    for (let i = 0; i <= 10; i++)
      a.add(box(0.16, 4.2, 0.3, 1), dark, { p: [cx - 15 + i * 3, cy, Z + 0.6] });
    for (let i = 0; i < 10; i++) {
      const g = new THREE.PlaneGeometry(2.9, 3.9);
      const { uv } = g.attributes;
      for (let k = 0; k < uv.count; k++)
        uv.setXY(k, 0.5 + (uv.getX(k) - 0.5) * 2.1, 0.5 + (uv.getY(k) - 0.5) * 1.9);
      a.add(g, lib.glass(), { p: [cx - 13.5 + i * 3, cy, Z + 0.6] });
    }
    a.add(box(1.2, 2.3, 0.12, 1), door, { p: [-12, 1.2, Z - 0.3] });
    a.add(box(1, 0.34, 0.1, 1), lib.glow('#3dff8c', 1.6), { p: [-12, 2.8, Z - 0.25] });
    // Roof beams with rows of lamps between them.
    const lamp = lib.glow('#eaf2ff', 5.5);
    for (let x = -X; x <= X; x += 12) {
      for (const y of [H, H - 3.2]) a.add(box(0.35, 0.35, 104, 2), steel, { p: [x, y, 12] });
      for (let i = 0; i < 26; i++) {
        const z = Z + i * 4;
        a.add(strut([x, H - 3.2, z], [x, H, z + 2], 0.09, 6), steel);
        a.add(strut([x, H, z + 2], [x, H - 3.2, z + 4], 0.09, 6), steel);
      }
    }
    for (let x = -X + 6; x < X; x += 12)
      for (let i = 0; i < 6; i++) {
        const z = Z + 8 + i * 15;
        a.add(cylinder(0.75, 0.45, 0.5, { tile: 2, segments: 20 }), dark, { p: [x, H - 3.4, z] });
        a.add(cylinder(0.62, 0.62, 0.05, { tile: 2, segments: 20 }), lamp, { p: [x, H - 3.68, z] });
      }
    // Overhead crane: two girders, a trolley, a hook on its cables.
    const bx = -20;
    for (const s of [-1, 1]) {
      a.add(box(1, 1.9, 104, 3), yellow, { p: [bx + s * 2.1, 34.6, 11] });
      a.add(box(1.6, 1, 2.4, 2), dark, { p: [bx + s * 2.1, 33.9, Z + 1.3] });
    }
    a.add(box(6, 1.3, 4.4, 2), steel, { p: [bx, 36.1, -16] });
    a.add(cylinder(0.7, 0.7, 3, { tile: 2 }), dark, { p: [bx, 37, -16], r: [0, 0, Math.PI / 2] });
    for (const [x, z] of [
      [-0.4, -0.3],
      [0.4, -0.3],
      [-0.4, 0.3],
      [0.4, 0.3],
    ])
      a.add(strut([bx + x, 35.6, -16 + z], [bx + x * 0.7, 24.6, -16 + z], 0.03, 6), dark);
    a.add(box(1.3, 1.1, 0.7, 1), yellow, { p: [bx, 24.2, -16] });
    a.add(new THREE.TorusGeometry(0.42, 0.11, 12, 28, 4.4), steel, {
      p: [bx, 23.1, -16],
      r: [0, 0, 2.3],
    });
    this.hall = a.build({ shadows: false });
    this.scene.add(this.hall);
  }

  setShip(spec) {
    if (this.table) {
      this.scene.remove(this.table);
      this.table.traverse((o) => o.geometry?.dispose());
      this.kit.forget();
    }
    this.spec = spec;
    const ship = buildShip(this.lib, this.kit, spec);
    const { length, base, radius, center, reach } = ship.userData;
    const lift = Math.max(radius + 4.2, reach + 1.6);
    const size = length - base;
    this.ship = ship;
    this.table = new THREE.Group();
    const lay = new THREE.Group();
    lay.rotation.z = -Math.PI / 2; // nose to +X
    ship.position.y = -center;
    ship.rotation.y = Math.PI * 0.5;
    lay.add(ship);
    lay.position.y = lift;
    this.table.add(lay);
    // Wheeled stands under the hull, taller where the ship is slimmer.
    const stands = [];
    for (const [y, r] of ship.userData.hold) {
      const k = r / STAND.r;
      const x = y - center;
      const rest = lift - STAND.foot * k - 0.56 * k;
      const n = Math.max(1, Math.round(rest / 2));
      stands.push(['saddle', at(x, lift, 0).scale(new THREE.Vector3(k, k, k))]);
      for (let i = 0; i < n; i++)
        stands.push([
          'tower',
          at(x, 0.56 * k + (rest * i) / n, 0).scale(new THREE.Vector3(k, rest / n / 2, k)),
        ]);
      stands.push(['casters', at(x, 0, 0).scale(new THREE.Vector3(k, k, k))]);
    }
    const [tail, bow] = [-size / 2, size / 2];
    stands.push(
      ['platform', at(bow - size * 0.2, 0, -(radius + 3.4), 0, Math.PI)],
      ['platform', at(tail - 3.6, 0, 1.5, 0, -Math.PI / 2)],
      ['platform', at(-size * 0.12, 0, -(radius + 3.6), 0, Math.PI)],
    );
    this.kit.add(this.table, stands);
    this.floor.uniforms.uLane.value.set(size / 2 + 9, radius + 9.5);
    this.scene.add(this.table);
    ship.userData.wings.forEach((w) => {
      if (w.userData.stowable) w.visible = false;
      w.rotation.x = 0.5;
    });
    this.size = size;
    this.high = lift + Math.max(radius + 5, reach);
    this.rig.target.set(0, (lift + Math.max(radius, reach * 0.6)) * 0.52, 0);
    // Two people in suits, so the size is readable at a glance.
    this.people ??= this.crew ? [0, 1].map(() => this.crew.person()) : [];
    [
      [size * 0.16, radius + 5.5, 2.6],
      [size * 0.16 + 1.7, radius + 6.3, -1.9],
    ].forEach(([x, z, a], i) => {
      if (!this.people[i]) return;
      this.people[i].position.set(x, 0, z);
      this.people[i].rotation.y = a;
      this.table.add(this.people[i]);
    });
    this.fit();
  }

  fit() {
    const fov = (this.camera.fov * Math.PI) / 180;
    // Far enough back for the length and for the height, whatever the shape of the picture.
    const wide = (this.size * 0.53) / Math.tan(fov / 2) / Math.max(0.6, this.camera.aspect);
    const tall = (this.high * 0.72) / Math.tan(fov / 2);
    this.rig.setDistance(Math.max(34, wide, tall) + this.size * 0.1);
    this.rig.max = Math.max(210, this.rig.distance * 1.7);
  }

  resize(w, h, aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.floor.resize(this.stage.pw, this.stage.ph);
    if (this.size) this.fit();
  }

  update(dt, time) {
    this.rig.update(dt);
    if (!this.reduced)
      this.ship.userData.spinners.forEach((s) => {
        s.rotation.y += s.userData.spin * dt;
      });
    if (this.crew)
      this.people.forEach((p, i) =>
        idle(p, this.reduced ? 3 : time + i * 9, { wave: i ? 0 : 0.35 }),
      );
    this.stage.renderer.shadowMap.needsUpdate = true;
    this.floor.update(this.stage.renderer, this.scene, this.camera);
  }

  dispose() {
    this.rig.dispose();
    this.floor.dispose();
    this.people?.forEach((p) => p.skeleton?.dispose());
    this.crew?.dispose();
    this.kit?.dispose();
    this.env?.dispose();
    this.scene.traverse((o) => o.geometry?.dispose());
    this.lib.dispose();
  }
}
