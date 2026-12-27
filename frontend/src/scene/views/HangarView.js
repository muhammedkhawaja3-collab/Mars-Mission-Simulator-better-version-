/**
 * The hangar: inspect a ship at full size on a polished floor.
 *
 * Planar reflections, soft shadows, haze-filled spotlights and softbox image-
 * based lighting. Drag to orbit, scroll or pinch to zoom.
 */
import * as THREE from 'three';
import { MaterialLibrary } from '../ships/materials.js';
import { buildShip } from '../ships/buildShip.js';
import { buildAstronaut } from '../ships/astronaut.js';
import { Crew, idle } from '../ships/crew.js';
import { ReflectiveFloor } from '../fx/reflection.js';
import { lightCone } from '../fx/lightCone.js';
import { OrbitRig } from '../core/OrbitRig.js';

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
    this.scene.fog = new THREE.FogExp2(0x07090c, 0.0042);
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
    this.lib = new MaterialLibrary(renderer, tier.name === 'low' ? 256 : 512);
    this.lib.setRim([0.5, 0.62, 0.8], new THREE.Vector3(-0.4, 0.5, -1));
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
    back.position.set(-52, 46, -58);
    this.scene.add(back, back.target);
    this.beams = [];
    for (const [x, z, c, s] of [
      [-34, -30, [0.8, 0.88, 1], 0.17],
      [2, -36, [0.86, 0.92, 1], 0.14],
      [38, -30, [1, 0.92, 0.82], 0.17],
    ]) {
      const b = lightCone({ length: 66, radius0: 0.7, radius1: 15, color: c, strength: s });
      b.position.set(x, 62, z);
      b.rotation.set(0.24, 0, x * -0.004);
      this.scene.add(b);
      this.beams.push(b);
      const lamp = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 0.9, 0.2, 24),
        this.lib.glow('#ffffff', 26),
      );
      lamp.position.copy(b.position);
      this.scene.add(lamp);
    }
    this.structure();
    this.crew = await Crew.load(stage, this.lib, { dust: 0.06 }).catch(() => null);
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

  /** Dim hall in the distance: portal frames and light strips, enough to give scale. */
  structure() {
    const frame = this.lib.get('dark');
    const strip = this.lib.glow('#cfe0ff', 3.2);
    const col = new THREE.BoxGeometry(1.6, 70, 1.6);
    const beam = new THREE.BoxGeometry(190, 2, 1.6);
    const lamp = new THREE.BoxGeometry(26, 0.18, 0.5);
    const at = [];
    for (let i = 0; i < 8; i++) at.push(-70 - i * 26);
    const cols = new THREE.InstancedMesh(col, frame, at.length * 2);
    const beams = new THREE.InstancedMesh(beam, frame, at.length);
    const lamps = new THREE.InstancedMesh(lamp, strip, at.length * 3);
    const m = new THREE.Matrix4();
    at.forEach((z, i) => {
      cols.setMatrixAt(i * 2, m.makeTranslation(-95, 35, z));
      cols.setMatrixAt(i * 2 + 1, m.makeTranslation(95, 35, z));
      beams.setMatrixAt(i, m.makeTranslation(0, 69, z));
      [-55, 0, 55].forEach((x, k) => lamps.setMatrixAt(i * 3 + k, m.makeTranslation(x, 67.4, z)));
    });
    this.scene.add(cols, beams, lamps);
    this.hall = [cols, beams, lamps];
  }

  setShip(spec) {
    if (this.table) {
      this.scene.remove(this.table);
      this.table.traverse((o) => o.geometry?.dispose());
    }
    this.spec = spec;
    const ship = buildShip(this.lib, spec);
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
    // Cradles.
    const cradle = this.lib.get('frame', { tint: 0xd8812f, metalness: 0.3, roughness: 1.3 });
    for (const f of [-0.3, 0.02, 0.3]) {
      const c = new THREE.Mesh(
        new THREE.TorusGeometry(radius + 0.5, 0.32, 12, 40, Math.PI),
        cradle,
      );
      c.rotation.set(0, Math.PI / 2, Math.PI);
      c.rotation.order = 'YXZ';
      c.position.set(size * f, lift, 0);
      c.castShadow = c.receiveShadow = true;
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, lift - radius - 0.5, radius * 1.1),
        cradle,
      );
      leg.position.set(size * f, (lift - radius - 0.5) / 2, 0);
      leg.castShadow = leg.receiveShadow = true;
      this.table.add(c, leg);
    }
    this.scene.add(this.table);
    ship.userData.wings.forEach((w) => {
      if (w.userData.stowable) w.visible = false;
      w.rotation.x = 0.5;
    });
    this.size = size;
    this.high = lift + Math.max(radius + 5, reach);
    this.rig.target.set(0, (lift + Math.max(radius, reach * 0.6)) * 0.52, 0);
    // Two people in suits, so the size is readable at a glance.
    this.people ??= [0, 1].map(() => this.crew?.person() ?? buildAstronaut(this.lib));
    [
      [size * 0.16, radius + 5.5, 2.6],
      [size * 0.16 + 1.7, radius + 6.3, -1.9],
    ].forEach(([x, z, a], i) => {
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
    this.beams.forEach((b) => {
      b.userData.uniforms.uTime.value = this.reduced ? 0 : time;
    });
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
    this.env?.dispose();
    this.hall?.forEach((m) => {
      m.geometry.dispose();
      m.dispose();
    });
    this.scene.traverse((o) => o.geometry?.dispose());
    this.lib.dispose();
  }
}
