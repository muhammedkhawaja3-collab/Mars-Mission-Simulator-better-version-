/**
 * The crew ships, sized from the engine's own numbers.
 *
 * Tank lengths come from propellant mass ÷ density, so the hydrogen-fuelled
 * nuclear ship really is that much longer than the others. Crew modules, engines
 * and thrusters are the hardware in kit.js at true size; tanks, skirts and trusses
 * are built here to fit. The ships as a whole are our own designs, not copies of
 * any company's or agency's vehicle.
 */
import * as THREE from 'three';
import {
  Assembly,
  box,
  cylinder,
  lathe,
  pane,
  strut,
  tankHeight,
  tankProfile,
  torus,
  truss,
} from './parts.js';
import { STACK, WING_Y, at } from './kit.js';

/** Liquid densities [kg/m³] and oxidiser-to-fuel mass ratios (textbook values). */
const FLUID = { lh2: 70.8, lox: 1141, ch4: 423, rp1: 810 };
const MIX = { hydrolox: ['lh2', 5.9], methalox: ['ch4', 3.6], kerolox: ['rp1', 2.6] };
/** Engines in kit.js: bell length below the throat, exit radius [m]. */
const ENGINE = {
  rl10: { length: 2.9, exit: 1.07 },
  ntr: { length: 4.4, exit: 1.35 },
  methv: { length: 2.9, exit: 1.18 },
  meths: { length: 1.6, exit: 0.62 },
};

/** Shared material set. */
export function shipMaterials(lib, accent = '#c9d1db') {
  return {
    steel: lib.get('steel', { normalScale: 0.6 }),
    foil: lib.get('foil', { normalScale: 0.6 }),
    gold: lib.get('gold', { normalScale: 0.7 }),
    panel: lib.get('panel', { side: THREE.DoubleSide }),
    grey: lib.get('panel', { tint: 0x7d828a }),
    skirt: lib.get('panel', { tint: 0xc9ccce, side: THREE.DoubleSide }),
    insulation: lib.get('quilt', { side: THREE.DoubleSide }),
    tile: lib.get('tile'),
    radiator: lib.get('radiator', { side: THREE.DoubleSide }),
    fabric: lib.get('fabric'),
    whiteFabric: lib.get('fabric', { tint: 0xfff6ea }),
    frame: lib.get('frame'),
    dark: lib.get('dark'),
    accent: lib.get('panel', { tint: accent }),
    window: lib.glass(),
    lamp: lib.glow('#fff4e0', 14),
    red: lib.glow('#ff3020', 5),
    green: lib.glow('#30ff70', 4),
  };
}

const volumes = (propellant, mix) => {
  if (mix === 'hydrogen') return { fuel: propellant / FLUID.lh2 };
  const [fuel, ratio] = MIX[mix];
  return {
    fuel: propellant / (1 + ratio) / FLUID[fuel],
    oxidiser: (propellant * ratio) / (1 + ratio) / FLUID.lox,
  };
};
const { lerp } = THREE.MathUtils;
const around = (n, fn, turn = 0) => {
  for (let i = 0; i < n; i++) fn((i / n) * Math.PI * 2 + turn, i);
};
/** A box that stands on a round hull at angle `a`, facing outwards. */
const onHull = (asm, material, a, y, r, [w, h, d], tile = 2) =>
  asm.add(box(w, h, d, tile), material, {
    p: [Math.sin(a) * (r + d / 2), y, Math.cos(a) * (r + d / 2)],
    r: [0, a, 0],
  });

/** Two roll-out solar wings; userData.track lets the scene turn them to the Sun. */
function solarWings(kit, group, y) {
  for (const side of [1, -1]) {
    const wing = kit.add(new THREE.Group(), [['wing']]);
    wing.rotation.z = side < 0 ? Math.PI : 0;
    const pivot = new THREE.Group();
    pivot.add(wing);
    pivot.position.y = y;
    pivot.userData.track = side;
    group.add(pivot);
  }
}

/**
 * Crew section: power unit with its wings and dishes, living modules by type, and
 * the crew capsule docked nose first. Returns the height of its far end.
 */
function crewSection({ asm, group, kit, list, mats }, y, hab) {
  list.push(['bus', at(0, y, 0)]);
  solarWings(kit, group, y + WING_Y);
  const halo = y + STACK.halo;
  let top;
  if (hab === 'capsule') {
    list.push(['port', at(0, halo, 0)]);
    top = halo + 0.65;
  } else {
    list.push(['halo', at(0, halo, 0)], ['arm', at(0, halo, 0)]);
    const live = y + STACK.ihab;
    if (hab === 'bigelow') {
      // Inflatable: fabric bulging between straps around a rigid core.
      const h = 9.5;
      const R = 3.9;
      const fold = (u) => Math.pow(Math.sin(Math.PI * u), 0.32);
      const pts = Array.from({ length: 81 }, (_, i) => {
        const u = i / 80;
        const lobe = 0.045 * Math.sqrt(Math.abs(Math.sin(u * Math.PI * 12)));
        return [1.6 + (R - 1.6 + lobe) * fold(u), live + 0.7 + h * u];
      });
      asm.add(lathe(pts, { segments: 96, tile: 3 }), mats.insulation);
      around(12, (a) => {
        const line = Array.from({ length: 25 }, (_, i) => {
          const u = 0.02 + (0.96 * i) / 24;
          const r = 1.6 + (R - 1.6 + 0.05) * fold(u);
          return new THREE.Vector3(Math.sin(a) * r, live + 0.7 + h * u, Math.cos(a) * r);
        });
        const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 40, 0.035, 5);
        asm.add(g, mats.dark);
      });
      asm.add(cylinder(1.9, 1.9, 0.9, { tile: 2 }), mats.skirt, { p: [0, live + 0.3, 0] });
      asm.add(cylinder(1.9, 1.9, 0.9, { tile: 2 }), mats.skirt, { p: [0, live + h + 1.1, 0] });
      list.push(['port', at(0, live + h + 1.55, 0)]);
      top = live + h + 2.2;
    } else {
      list.push(
        ['ihab', at(0, live, 0)],
        ['fins', at(0, live, 0)],
        ['erm', at(0, y + STACK.erm, 0)],
      );
      top = y + STACK.top;
      if (hab === 'centrifuge') {
        const R = 9.4; // 0.38 g at ≈ 6 rpm
        const wheel = new Assembly('centrifuge');
        wheel.add(torus(R, 1.35, { radial: 28, tubular: 140 }), mats.insulation);
        for (const s of [-1, 1])
          wheel.add(torus(R + 0.9, 0.05), mats.frame, { p: [0, s * 1.02, 0] });
        around(4, (a) => {
          wheel.add(cylinder(0.55, 0.55, R - 3.2, { tile: 2 }), mats.skirt, {
            p: [Math.cos(a) * (R / 2 + 1), 0, -Math.sin(a) * (R / 2 + 1)],
            r: [0, a, Math.PI / 2],
          });
          for (const s of [-1, 1])
            wheel.add(
              strut(
                [Math.cos(a + 0.35) * 2.6, s * 0.5, -Math.sin(a + 0.35) * 2.6],
                [Math.cos(a + 0.75) * (R - 1.2), s * 0.3, -Math.sin(a + 0.75) * (R - 1.2)],
                0.05,
              ),
              mats.frame,
            );
        });
        around(28, (a) =>
          wheel.add(pane(0.28), mats.window, {
            p: [Math.cos(a) * (R - 0.62), 1.21, Math.sin(a) * (R - 0.62)],
            r: [-Math.PI / 2, 0, 0],
          }),
        );
        wheel.add(cylinder(2.7, 2.7, 1.5, { tile: 3 }), mats.skirt);
        const w = wheel.build();
        w.position.y = live + 3;
        w.userData.spin = 0.636; // rad/s
        group.add(w);
      }
    }
  }
  list.push(['capsule', at(0, top, 0)]);
  return top + 6.5;
}

/** Radiation-shield hardware, drawn where the crew is: from height y up to y + h, around radius r. */
function shield({ asm, lib, mats }, kind, y, h, r) {
  const band = (radius, at_) =>
    asm.add(cylinder(radius, radius, 0.12, { tile: 1, open: true, segments: 72 }), mats.frame, {
      p: [0, at_, 0],
    });
  if (kind === 'poly' || kind === 'borated') {
    const m = lib.get('panel', { tint: kind === 'poly' ? 0xe9ebea : 0x5c6b63 });
    const n = 14;
    const thick = kind === 'poly' ? 0.14 : 0.24;
    const w = ((r + 0.45) * 2 * Math.PI) / n - 0.09;
    const rows = Math.max(1, Math.round(h / 2.4));
    const tall = h / rows;
    for (let k = 0; k < rows; k++)
      around(n, (a) =>
        onHull(asm, m, a, y + (k + 0.5) * tall, r + 0.35, [w, tall - 0.07, thick], 2.4),
      );
    for (let k = 0; k <= rows; k++) {
      band(r + 0.33, y + k * tall);
      around(n, (a) => onHull(asm, mats.dark, a, y + k * tall, r, [0.08, 0.08, 0.36], 1), 0.2);
    }
  } else if (kind === 'water') {
    // Water stored in bags of glass cloth, strapped round the hull.
    const m = lib.get('fabric', { tint: 0xc4d6de, normalScale: 0.9 });
    around(20, (a) =>
      asm.add(new THREE.CapsuleGeometry(0.42, h - 0.9, 8, 18), m, {
        p: [Math.sin(a) * (r + 0.42), y + h / 2, Math.cos(a) * (r + 0.42)],
      }),
    );
    for (const u of [0.12, 0.5, 0.88]) band(r + 0.86, y + h * u);
    for (const u of [0.02, 0.98])
      asm.add(torus(r + 0.42, 0.06), mats.foil, { p: [0, y + h * u, 0] });
  } else if (kind === 'lh2') {
    // A jacket of liquid hydrogen under blankets, with a feed line to the main tank.
    const R = r + 1.05;
    const top = Math.min(h, 8);
    const pts = [[r + 0.12, y]];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      pts.push([R - 0.5 + 0.5 * Math.sin(a), y + 0.5 - 0.5 * Math.cos(a)]);
    }
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * (Math.PI / 2);
      pts.push([R - 0.5 + 0.5 * Math.cos(a), y + top - 0.5 + 0.5 * Math.sin(a)]);
    }
    pts.push([r + 0.12, y + top]);
    asm.add(lathe(pts, { tile: 4, segments: 96 }), mats.insulation);
    for (const u of [0.12, 0.5, 0.88]) band(R + 0.03, y + top * u);
    asm.add(
      strut([R + 0.16, y - STACK.ihab, 0], [R + 0.16, y + top * 0.7, 0], 0.11, 16),
      mats.foil,
    );
  } else if (kind === 'mag') {
    // Superconducting coils: a cage of rings around the living modules, on struts.
    const coil = lib.get('foil', { tint: 0xd9a06a });
    const R = Math.max(h * 0.5, 2.9);
    around(6, (a) => {
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const mid = r + R + 0.35;
      asm.add(new THREE.TorusGeometry(R, 0.2, 16, 72), coil, {
        p: [s * mid, y + h / 2, c * mid],
        r: [0, a + Math.PI / 2, 0],
      });
      for (const u of [-0.45, 0.45]) {
        const reach = mid - R * Math.sqrt(1 - u * u);
        const yy = y + h / 2 + u * R;
        asm.add(strut([s * r, yy, c * r], [s * reach, yy, c * reach], 0.06), mats.frame);
      }
    });
  }
}

/** A stiffened skirt: skin, end rings and stringers. */
function skirt(asm, mats, y0, y1, r, { ribs = 56, material = mats.skirt } = {}) {
  asm.add(cylinder(r, r, y1 - y0, { tile: 3, open: true, segments: 96 }), material, {
    p: [0, (y0 + y1) / 2, 0],
  });
  around(ribs, (a) => onHull(asm, material, a, (y0 + y1) / 2, r, [0.07, y1 - y0 - 0.16, 0.055], 1));
  for (const y of [y0 + 0.05, y1 - 0.05])
    asm.add(cylinder(r + 0.07, r + 0.07, 0.1, { tile: 1, segments: 96 }), mats.frame, {
      p: [0, y, 0],
    });
}

/** One tank under blankets, with bands, a cable tunnel, a feed line and coolers. */
function tank({ asm, mats }, y, h, r, wrap, { from = y, coolers = true } = {}) {
  asm.add(lathe(tankProfile(r, h), { tile: 4, segments: 96 }), wrap, { p: [0, y, 0] });
  const lo = y + r * 0.5;
  const hi = y + h - r * 0.5;
  const n = Math.max(1, Math.round((hi - lo) / 4));
  for (let i = 0; i <= n; i++) {
    const at_ = lo + ((hi - lo) * i) / n;
    asm.add(cylinder(r + 0.03, r + 0.03, 0.09, { tile: 1, open: true, segments: 96 }), mats.frame, {
      p: [0, at_, 0],
    });
  }
  // Feed line past the tank, on brackets.
  const x = r + 0.36;
  asm.add(strut([x, from, 0], [x, hi, 0], 0.17, 18), mats.foil);
  asm.add(strut([x, hi, 0], [r * 0.72, hi + r * 0.32, 0], 0.17, 18), mats.foil);
  asm.add(new THREE.SphereGeometry(0.18, 16, 12), mats.foil, { p: [x, hi, 0] });
  for (let i = 0; i <= n * 2; i++) {
    const at_ = lo + ((hi - lo) * (i + 0.25)) / (n * 2 + 0.5);
    asm.add(box(0.42, 0.06, 0.42, 1), mats.frame, { p: [r + 0.24, at_, 0] });
    asm.add(torus(0.185, 0.02, { radial: 6, tubular: 20 }), mats.frame, { p: [x, at_, 0] });
  }
  for (const [a, w] of [
    [Math.PI, 0.46],
    [Math.PI + 0.16, 0.16],
  ])
    for (let u = lo + 0.1; u < hi - 0.4; u += 1.24)
      onHull(
        asm,
        w > 0.3 ? mats.skirt : mats.dark,
        a,
        u + 0.6,
        r,
        [w, 1.2, w > 0.3 ? 0.2 : 0.1],
        1,
      );
  // Cryocooler radiators keep the propellant from boiling off.
  if (coolers)
    for (const a of [Math.PI * 0.62, Math.PI * 1.38]) {
      const hh = Math.min(6, (hi - lo) * 0.7);
      if (hh < 1.2) continue;
      asm.add(box(2.4, hh, 0.05, 2), mats.radiator, {
        p: [Math.sin(a) * (r + 0.42), (lo + hi) / 2, Math.cos(a) * (r + 0.42)],
        r: [0, a, 0],
      });
      for (const s of [-0.4, 0, 0.4])
        for (const w of [-0.75, 0.75])
          onHull(asm, mats.frame, a + w / r, (lo + hi) / 2 + s * hh, r, [0.06, 0.06, 0.4], 1);
    }
  return y + h;
}

/** The stack of tanks for a propellant load. Returns its top. */
function tanks(ctx, y, propellant, mix, r) {
  const { asm, mats } = ctx;
  const v = volumes(propellant, mix);
  const wrap = mix === 'methalox' || mix === 'kerolox' ? mats.panel : mats.insulation;
  let from = y - 0.6;
  if (v.oxidiser) {
    const h = tankHeight(v.oxidiser, r);
    y = tank(ctx, y, h, r, wrap, { from, coolers: false }) + 0.05;
    skirt(asm, mats, y - r * 0.5, y + r * 0.5, r + 0.02);
    from = y - r * 0.5;
  }
  return tank(ctx, y, tankHeight(v.fuel, r), r, wrap, { from });
}

/** Places engines in a ring, one in the middle for odd counts. */
function engineRing(list, part, count, spread, y) {
  const { length, exit } = ENGINE[part];
  const middle = count % 2 === 1 && count > 3;
  const n = middle ? count - 1 : count;
  return Array.from({ length: count }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.4;
    const ring = count === 1 || (middle && i === count - 1) ? 0 : spread;
    const p = [Math.cos(a) * ring, y, -Math.sin(a) * ring];
    list.push([part, at(...p, 0, a, 0)]);
    return { position: new THREE.Vector3(p[0], y - length, p[2]), radius: exit, length };
  });
}

/** From the top tank to the crew section: skirt, open truss, bottles, thrusters. */
function forward({ asm, list, pods, mats }, top, r) {
  const ring = top - r * 0.5;
  skirt(asm, mats, ring, ring + 0.95, r + 0.02);
  const y0 = ring + 0.9;
  const y1 = top + 0.95;
  around(16, (a, i) => {
    const b = a + (Math.PI / 16) * (i % 2 ? -1 : 1);
    const p = [Math.sin(a) * r * 0.97, y0, Math.cos(a) * r * 0.97];
    const q = [Math.sin(b) * 1.62, y1, Math.cos(b) * 1.62];
    asm.add(strut(p, q, 0.075, 14), mats.frame);
    for (const e of [p, q]) asm.add(new THREE.SphereGeometry(0.11, 12, 8), mats.dark, { p: e });
  });
  asm.add(torus(1.62, 0.1), mats.frame, { p: [0, y1, 0] });
  asm.add(cylinder(1.5, 1.5, 0.08, { tile: 2 }), mats.skirt, { p: [0, y1, 0] });
  const mid = (y0 + y1) / 2 + 0.25;
  const rm = (r * 0.97 + 1.62) / 2 - 0.55;
  around(5, (a) => {
    const p = [Math.sin(a) * rm, mid, Math.cos(a) * rm];
    asm.add(new THREE.SphereGeometry(0.52, 28, 18), mats.dark, { p });
    asm.add(torus(0.525, 0.02, { radial: 6, tubular: 36 }), mats.frame, { p });
    asm.add(strut([p[0], mid - 0.52, p[2]], [p[0], mid - 0.9, p[2]], 0.03), mats.frame);
  });
  around(4, (a) => {
    const [x, z] = [Math.cos(a) * (r + 0.3), -Math.sin(a) * (r + 0.3)];
    list.push(['pod', at(x, ring + 0.45, z, 0, a, 0)]);
    pods.push({ position: new THREE.Vector3(x, ring + 0.45, z), out: new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)) });
  }, Math.PI / 4); // prettier-ignore
  for (const [s, m] of [
    [-1, mats.red],
    [1, mats.green],
  ])
    asm.add(new THREE.SphereGeometry(0.09, 10, 8), m, { p: [s * (r + 0.16), ring + 0.5, 0] });
  return y1 + 0.04;
}

/**
 * @typedef {object} ShipSpec
 * @property {'chemical'|'nuclear'|'starship'|'custom'} type
 * @property {number} propellant        Loaded propellant [kg].
 * @property {'hydrolox'|'methalox'|'kerolox'|'hydrogen'} [mix]
 * @property {'chemical'|'nuclear'|'electric'} [drive]
 * @property {number} [engines]
 * @property {string} [hab] @property {string} [shield] @property {string} [accent]
 */

/**
 * Builds a ship. The group's userData carries what the scenes animate:
 *   engines [{position, radius}], length, plume ('hydrolox'…), solar wings, spinning parts.
 * @param {import('./materials.js').MaterialLibrary} lib
 * @param {import('./kit.js').Kit} kit
 * @param {ShipSpec} spec
 */
export function buildShip(lib, kit, spec) {
  if (spec.type === 'starship') return buildSteelShip(lib, kit, spec);
  const mats = shipMaterials(lib, spec.accent);
  const group = new THREE.Group();
  const asm = new Assembly(spec.type);
  const list = [];
  const pods = []; // attitude thrusters
  const ctx = { asm, group, kit, list, pods, mats, lib };
  const drive = spec.drive ?? (spec.type === 'nuclear' ? 'nuclear' : 'chemical');
  const mix = spec.mix ?? (drive === 'nuclear' ? 'hydrogen' : 'hydrolox');
  let engines;
  let y;
  let r;
  let from; // where the hull starts
  if (drive === 'nuclear') {
    r = 5;
    engines = engineRing(list, 'ntr', spec.engines ?? 3, 2.3, 0);
    // Thrust frame, then a boom: distance is the cheapest shielding there is.
    asm.add(torus(2.3, 0.16), mats.frame, { p: [0, 3.34, 0] });
    engines.forEach(({ position: p }) => {
      asm.add(cylinder(0.72, 0.72, 0.16, { tile: 1 }), mats.frame, { p: [p.x, 3.28, p.z] });
      asm.add(strut([0, 3.4, 0], [p.x, 3.4, p.z], 0.13, 12), mats.frame);
      asm.add(strut([p.x * 0.9, 3.4, p.z * 0.9], [p.x * 0.3, 7.6, p.z * 0.3], 0.11, 18), mats.foil);
    });
    around(12, (a, i) => {
      const b = a + (Math.PI / 12) * (i % 2 ? -1 : 1);
      const [p, q] = [
        [Math.sin(a) * 2.3, 3.4, Math.cos(a) * 2.3],
        [Math.sin(b) * r * 0.95, 8.7, Math.cos(b) * r * 0.95],
      ];
      asm.add(strut(p, q, 0.11, 14), mats.frame);
    });
    y = 7.1;
    from = y + 1.5;
    skirt(asm, mats, y + 1.5, y + r * 0.5 + 0.1, r + 0.02);
    // Two hydrogen tanks: a core tank and one carried in an open truss.
    y = tanks(ctx, y, spec.propellant * 0.55, 'hydrogen', r);
    const h = tankHeight((spec.propellant * 0.45) / FLUID.lh2, r * 0.9);
    skirt(asm, mats, y - r * 0.5, y - r * 0.5 + 0.9, r + 0.02);
    truss(asm, mats.frame, {
      length: h + 3.4,
      width: r * 1.3,
      bays: Math.max(4, Math.round(h / 4)),
      y0: y - r * 0.5 + 0.9,
      sides: 6,
      r: 0.1,
    });
    asm.add(lathe(tankProfile(r * 0.9, h), { tile: 4, segments: 96 }), mats.insulation, {
      p: [0, y + 0.8, 0],
    });
    for (let i = 0; i <= 3; i++)
      asm.add(
        cylinder(r * 0.9 + 0.03, r * 0.9 + 0.03, 0.1, { tile: 1, open: true, segments: 96 }),
        mats.frame,
        { p: [0, y + 0.8 + r * 0.45 + ((h - r * 0.9) * i) / 3, 0] },
      );
    // Waste-heat radiators on their coolant headers.
    const low = 7.1 + r * 0.5 + 1;
    for (const s of [-1, 1]) {
      asm.add(strut([0, low - 0.6, s * (r + 0.34)], [0, low + 11.4, s * (r + 0.34)], 0.09, 14), mats.foil); // prettier-ignore
      for (let i = 0; i < 3; i++) {
        const yy = low + 1.4 + i * 4;
        asm.add(box(0.05, 3.5, 5, 2), mats.radiator, { p: [0, yy, s * (r + 3.1)] });
        for (const e of [-1.72, 1.72])
          asm.add(
            strut([0, yy + e, s * (r + 0.3)], [0, yy + e, s * (r + 5.65)], 0.055),
            mats.frame,
          );
        asm.add(strut([0, yy, s * r], [0, yy, s * (r + 0.7)], 0.08), mats.frame);
      }
    }
    y += h + 0.8;
    r *= 0.9;
  } else {
    const cold = mix === 'hydrolox';
    r = cold ? 4.2 : 3.7;
    const count = spec.engines ?? 5;
    engines = engineRing(
      list,
      cold ? 'rl10' : 'methv',
      count,
      count > 6 ? 3 : cold ? 2.35 : 2.1,
      0,
    );
    // A blanket-covered base keeps the heat of the bells off the tanks.
    const base = cold ? 1.02 : 2.3;
    asm.add(
      lathe(
        [
          [0, base - 0.02],
          [r * 0.9, base],
          [r + 0.02, base + 0.1],
        ],
        { tile: 4, segments: 96 },
      ),
      mats.insulation,
    );
    engines.forEach(({ position: p }) =>
      asm.add(
        lathe(
          [
            [0.24, base - 0.34],
            [0.34, base - 0.22],
            [0.46, base - 0.04],
            [0.62, base],
          ],
          { segments: 32, tile: 1.4 },
        ),
        mats.gold,
        { p: [p.x, 0, p.z] },
      ),
    );
    y = base + 1.5;
    from = base;
    skirt(asm, mats, base + 0.08, y + r * 0.5 + 0.1, r + 0.02);
    y = tanks(ctx, y, spec.propellant, mix, r);
  }
  const hull = drive === 'nuclear' ? 5 : r;
  const crew = forward(ctx, y, r);
  const hab = spec.hab ?? 'standard';
  const top = crewSection(ctx, crew, hab);
  // Where stands can carry it on the ground: the tanks near both ends, and the crew modules.
  const hold = [
    [lerp(from, y, 0.14), hull],
    [lerp(from, y, drive === 'nuclear' ? 0.42 : 0.84), hull],
  ];
  if (hab === 'standard' || hab === 'centrifuge') hold.push([crew + STACK.halo + 3.9, 1.62]);
  if (hab === 'standard') hold.push([crew + STACK.ihab + 3.3, 2.05]);
  if (spec.shield && spec.shield !== 'none') {
    const [at_, h, rr] =
      hab === 'capsule'
        ? [crew + STACK.halo + 1.2, 2.4, 2.4]
        : hab === 'bigelow'
          ? [crew + STACK.ihab + 0.9, 9.2, 3.9]
          : hab === 'centrifuge'
            ? [crew + STACK.erm - 0.2, 6, 2.1]
            : [crew + STACK.ihab + 0.4, 13.4, 2.4];
    shield(ctx, spec.shield, at_, h, rr);
  }
  kit.add(group, list);
  group.add(asm.build());
  return finish(group, {
    engines,
    length: top,
    base: engines[0].position.y,
    plume: mix,
    radius: r,
    hold,
    pods,
  });
}

/** A methane-fuelled steel ship that also lands: our own shape, tail-fin landing legs, no forward flaps. */
function buildSteelShip(lib, kit, spec) {
  const mats = shipMaterials(lib, spec.accent);
  const group = new THREE.Group();
  const asm = new Assembly('steel-ship');
  const list = [];
  const pods = [];
  const R = 4.5;
  const H = 34;
  const nose = 13;
  const prof = [
    [R * 0.98, 0],
    [R, 0.6],
  ];
  for (let i = 1; i <= 17; i++) prof.push([R, (H * i) / 17]);
  for (let i = 1; i <= 22; i++) {
    const u = i / 22;
    prof.push([R * Math.pow(1 - u ** 2.15, 0.62), H + nose * u]);
  }
  const smooth = (pts, start, sweep, grow) =>
    lathe(
      pts.map(([r, y]) => [r + (r > 0.05 ? grow : 0), y]),
      { segments: 96, tile: 3.6, start, sweep },
    );
  asm.add(smooth(prof, 0, Math.PI * 2, 0), mats.steel);
  // Windward side: heat-shield tiles over a little more than half the body.
  asm.add(
    smooth(prof, -Math.PI * 0.54, Math.PI * 1.08, 0.055),
    lib.get('tile', { side: THREE.DoubleSide }),
  );
  for (let i = 1; i <= 8; i++)
    asm.add(torus(R + 0.015, 0.035, { tubular: 96 }), mats.steel, { p: [0, (H * i) / 8.4, 0] });
  // Skirt and engines: three large vacuum bells, three small ones for landing.
  asm.add(cylinder(R * 0.985, R * 0.985, 0.1, { tile: 3 }), mats.dark, { p: [0, 5, 0] });
  asm.add(cylinder(R * 0.97, R * 0.97, 5, { tile: 3.6, open: true, segments: 96 }), lib.get('steel', { side: THREE.BackSide }), { p: [0, 2.5, 0] }); // prettier-ignore
  around(36, (a) =>
    asm.add(box(0.08, 4.8, 0.1, 1), mats.frame, {
      p: [Math.sin(a) * (R - 0.2), 2.5, Math.cos(a) * (R - 0.2)],
      r: [0, a, 0],
    }),
  );
  const big = engineRing(list, 'methv', 3, 2.62, 2.75);
  const small = engineRing(list, 'meths', 3, 0.95, 2.45);
  // Three tail fins that carry the landing legs.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(3.4, -2.4);
    shape.lineTo(3.7, -2.2);
    shape.lineTo(3.2, 2.8);
    shape.lineTo(0, 9.4);
    shape.closePath();
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.46,
      bevelEnabled: true,
      bevelSize: 0.14,
      bevelThickness: 0.14,
      bevelSegments: 3,
    });
    g.translate(R - 0.25, 1.6, -0.23);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 4, uv.getY(k) / 4);
    asm.add(g, i === 0 ? mats.steel : mats.tile, { r: [0, a, 0] }); // two of them meet the wind
    const foot = new THREE.Vector3(R + 3.2, -1.2, 0)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), a)
      .toArray();
    asm.add(cylinder(0.24, 0.24, 1.6, { tile: 1, segments: 16 }), mats.frame, {
      p: [foot[0], -0.9, foot[2]],
    });
    asm.add(cylinder(0.95, 0.7, 0.3, { tile: 1, segments: 28 }), mats.dark, {
      p: [foot[0], -1.75, foot[2]],
    });
  }
  // Observation deck: two rows of windows on the lee side, set in dark frames.
  for (const [yy, n, w] of [
    [H + 1.2, 11, 0.62],
    [H + 3.5, 9, 0.56],
  ]) {
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (i - (n - 1) / 2) * 0.2;
      const u = Math.max(0, (yy - H) / nose);
      const rr = R * Math.pow(1 - u ** 2.15, 0.62) + 0.02;
      const lean = Math.atan2(R * Math.pow(1 - ((yy - H - 0.6) / nose) ** 2.15, 0.62) - rr, 0.6) * (yy > H + 2 ? 0.9 : 0.35); // prettier-ignore
      const glass = new THREE.PlaneGeometry(w * 0.78, 1.12);
      const uv = glass.attributes.uv;
      for (let k = 0; k < uv.count; k++)
        uv.setXY(k, 0.5 + (uv.getX(k) - 0.5) * w * 0.78, 0.5 + (uv.getY(k) - 0.5) * 1.12);
      const set = (g, m, out) => {
        g.rotateX(-lean);
        asm.add(g, m, {
          p: [Math.sin(a) * (rr + out), yy, Math.cos(a) * (rr + out)],
          r: [0, a, 0],
        });
      };
      for (const [x, y, ww, hh] of [
        [0, 0.61, w, 0.11],
        [0, -0.61, w, 0.11],
        [-w * 0.44, 0, 0.09, 1.2],
        [w * 0.44, 0, 0.09, 1.2],
      ]) {
        const bar = box(ww, hh, 0.12, 1);
        bar.translate(x, y, 0);
        set(bar, mats.dark, 0.02);
      }
      set(glass, mats.window, 0.03);
    }
  }
  // Cargo door on the lee side: a seam all round, hinges and latches.
  const door = [Math.PI * 0.86, Math.PI * 1.14];
  for (const yy of [23.2, 29.6])
    asm.add(torus(R + 0.02, 0.03, { arc: Math.PI * 0.28, tubular: 40 }), mats.dark, {
      p: [0, yy, 0],
      r: [0, Math.PI * 0.36, 0],
    });
  for (const a of door) {
    onHull(asm, mats.dark, a, 26.4, R, [0.05, 6.4, 0.03], 1);
    for (let k = 0; k < 6; k++)
      onHull(asm, mats.frame, a, 23.8 + k * 1.05, R, [0.3, 0.16, 0.07], 1);
  }
  // Grid of lifting points and vents, and small thrusters low and high.
  around(12, (a) => onHull(asm, mats.frame, a, 31.4, R, [0.14, 0.14, 0.05], 1));
  for (const yy of [6.4, 32.6])
    around(4, (a) => {
      const [x, z] = [Math.cos(a) * (R + 0.2), -Math.sin(a) * (R + 0.2)];
      list.push(['pod', at(x, yy, z, 0, a, 0)]);
      pods.push({ position: new THREE.Vector3(x, yy, z), out: new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)) });
    }, Math.PI / 4 + 0.3); // prettier-ignore
  // Roll-out arrays, folded away for entry.
  solarWings(kit, group, 27.5);
  group.children.forEach((w) => {
    w.children[0].position.x = w.userData.track * (R - 1.2);
    w.userData.stowable = true;
  });
  asm.add(new THREE.SphereGeometry(0.13, 10, 8), mats.red, { p: [-R - 0.08, 20, 0] });
  asm.add(new THREE.SphereGeometry(0.13, 10, 8), mats.green, { p: [R + 0.08, 20, 0] });
  kit.add(group, list);
  group.add(asm.build());
  return finish(group, {
    engines: big,
    landingEngines: small,
    length: H + nose,
    base: -1.9,
    plume: 'methalox',
    pods,
    radius: R,
    lamps: [new THREE.Vector3(3.6, 7, -4.2), new THREE.Vector3(-3.6, 7, -4.2)], // on the side of the cargo door
    hold: [
      [9, R],
      [29, R],
    ],
  });
}

function finish(group, data) {
  Object.assign(group.userData, data);
  group.userData.wings = [];
  group.userData.spinners = [];
  group.traverse((o) => {
    if (o.userData.track) group.userData.wings.push(o);
    if (o.userData.spin) group.userData.spinners.push(o);
  });
  group.userData.center = (data.length + data.base) / 2;
  group.userData.reach = group.userData.spinners.length ? 11 : data.radius;
  return group;
}

/** Works out what to draw from a display rocket (model/fleet.js). */
export function specFor(rocket) {
  const propellant = rocket.propellant || rocket.propellantCapacity || 200_000;
  if (rocket.key !== 'player') {
    return rocket.key === 'starship'
      ? { type: 'starship', propellant, accent: '#c9d1db' }
      : {
          type: rocket.key,
          propellant,
          drive: rocket.key === 'nuclear' ? 'nuclear' : 'chemical',
          mix: rocket.key === 'nuclear' ? 'hydrogen' : 'hydrolox',
          accent: rocket.color,
        };
  }
  const family = rocket.engineFamily ?? rocket.engineType ?? '';
  const drive = /NTR/.test(family) ? 'nuclear' : /Electric/.test(family) ? 'electric' : 'chemical';
  const mix =
    drive === 'nuclear'
      ? 'hydrogen'
      : /CH₄/.test(family)
        ? 'methalox'
        : /RP-1/.test(family)
          ? 'kerolox'
          : 'hydrolox';
  return {
    type: 'custom',
    propellant: rocket.propellant || rocket.propellantCapacity,
    drive: drive === 'electric' ? 'chemical' : drive,
    mix,
    engines: rocket.engineCount,
    hab: rocket.parts?.hab,
    shield: rocket.parts?.shield,
    accent: rocket.color,
  };
}
