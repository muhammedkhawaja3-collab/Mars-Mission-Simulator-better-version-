/**
 * The crew ships, sized from the engine's own numbers.
 *
 * Tank lengths come from propellant mass ÷ density, so the hydrogen-fuelled
 * nuclear ship really is that much longer than the others. The designs are our
 * own, generic to each type of propulsion; they are not copies of any
 * company's or agency's vehicle.
 */
import * as THREE from 'three';
import {
  Assembly,
  bell,
  box,
  cylinder,
  dish,
  lathe,
  rcsPod,
  strut,
  tankHeight,
  tankProfile,
  torus,
  truss,
  windows,
} from './parts.js';

/** Liquid densities [kg/m³] and oxidiser-to-fuel mass ratios (textbook values). */
const FLUID = { lh2: 70.8, lox: 1141, ch4: 423, rp1: 810 };
const MIX = { hydrolox: ['lh2', 5.9], methalox: ['ch4', 3.6], kerolox: ['rp1', 2.6] };

/** Shared material set. */
export function shipMaterials(lib, accent = '#c9d1db') {
  return {
    steel: lib.get('steel', { normalScale: 0.55 }),
    foil: lib.get('foil', { normalScale: 0.32 }),
    gold: lib.get('gold', { normalScale: 0.38 }),
    panel: lib.get('panel', { side: THREE.DoubleSide }),
    panelTwo: lib.get('panel', { side: THREE.DoubleSide, tint: 0xe4e7ea, normalScale: 0.7 }),
    grey: lib.get('panel', { tint: 0x7d828a }),
    capsule: lib.get('panel', { tint: 0xb9bdc2, metalness: 1, normalScale: 0.6 }),
    insulation: lib.get('quilt'),
    tile: lib.get('tile'),
    solar: lib.get('solar', { clearcoat: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.5 }),
    radiator: lib.get('radiator', { side: THREE.DoubleSide }),
    fabric: lib.get('fabric'),
    whiteFabric: lib.get('fabric', { tint: 0xfff6ea }),
    frame: lib.get('frame'),
    nozzle: lib.get('nozzle', { side: THREE.DoubleSide }),
    dark: lib.get('dark'),
    accent: lib.get('panel', { tint: accent }),
    window: lib.glow('#ffd9a0', 2.6),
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

/** Solar wing on a rotating boom; userData.track lets the scene turn it to the Sun. */
function solarWing(mats, side, { panels = 5, w = 4.2, h = 4.4, gap = 0.25, boom = 3 }) {
  const asm = new Assembly('solar');
  const len = boom + panels * (h + gap);
  asm.add(strut([0, 0, 0], [len, 0, 0], 0.11), mats.frame);
  for (let i = 0; i < panels; i++) {
    const x = boom + (h + gap) * (i + 0.5);
    asm.add(box(h, w, 0.05, 2), mats.frame, { p: [x, 0, -0.03], s: [1.015, 1.01, 1] });
    const g = new THREE.PlaneGeometry(h, w);
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2, uv.getY(k) * 2);
    asm.add(g, mats.solar, { p: [x, 0, 0.012] });
    asm.add(
      strut([x - h / 2 - gap / 2, -w / 2, 0], [x - h / 2 - gap / 2, w / 2, 0], 0.05),
      mats.frame,
    );
  }
  const g = asm.build();
  g.rotation.z = side < 0 ? Math.PI : 0;
  const pivot = new THREE.Group();
  pivot.add(g);
  pivot.userData.track = side;
  return pivot;
}

/** Crew section: habitat module (by type), docking node and return capsule. Returns its height. */
function crewSection(asm, group, mats, y, hab, r = 3.4) {
  let top = y;
  if (hab === 'capsule') {
    asm.add(cylinder(2.2, 2.2, 2.4, { tile: 3 }), mats.panel, { p: [0, y + 1.2, 0] });
    top = y + 2.4;
  } else if (hab === 'bigelow') {
    // Inflatable: fabric bulging between straps around a rigid core.
    const h = 9.5;
    const R = 3.9;
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const u = i / 40;
      const bulge = Math.pow(Math.sin(Math.PI * u), 0.32);
      pts.push([
        1.6 + (R - 1.6) * bulge * (1 + 0.012 * Math.sin(u * Math.PI * 22)),
        y + 0.8 + h * u,
      ]);
    }
    asm.add(lathe(pts, { segments: 72, tile: 3 }), mats.whiteFabric);
    for (let i = 1; i < 6; i++)
      asm.add(torus(R * Math.pow(Math.sin((Math.PI * i) / 6), 0.32) + 0.03, 0.05), mats.dark, {
        p: [0, y + 0.8 + (h * i) / 6, 0],
      });
    asm.add(cylinder(1.9, 1.9, 0.9, { tile: 2 }), mats.grey, { p: [0, y + 0.4, 0] });
    asm.add(cylinder(1.9, 1.9, 0.9, { tile: 2 }), mats.grey, { p: [0, y + h + 1.2, 0] });
    windows(asm, mats, { y: y + h * 0.52, r: R, count: 4, size: 0.34 });
    top = y + h + 1.6;
  } else {
    const h = hab === 'centrifuge' ? 7 : 8.4;
    asm.add(cylinder(r, r, h, { tile: 4 }), mats.panel, { p: [0, y + h / 2 + 0.5, 0] });
    asm.add(cylinder(r * 0.72, r, 0.8, { tile: 3 }), mats.grey, {
      p: [0, y + 0.3, 0],
      r: [Math.PI, 0, 0],
    });
    asm.add(cylinder(r, r * 0.6, 1.1, { tile: 3 }), mats.grey, { p: [0, y + h + 1.05, 0] });
    for (const f of [0.02, 0.36, 0.98])
      asm.add(torus(r + 0.03, 0.07), mats.frame, { p: [0, y + 0.5 + h * f, 0] });
    asm.add(cylinder(r + 0.025, r + 0.025, 0.5, { tile: 3, open: true }), mats.accent, {
      p: [0, y + h * 0.88 + 0.5, 0],
    });
    windows(asm, mats, { y: y + h * 0.66 + 0.5, r, count: 9, size: 0.33 });
    windows(asm, mats, { y: y + h * 0.24 + 0.5, r, count: 5, size: 0.26, from: 0.5 });
    // Bay window.
    asm.add(new THREE.SphereGeometry(1.15, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), mats.frame, {
      p: [0, y + h * 0.45 + 0.5, r - 0.15],
      r: [Math.PI / 2, 0, 0],
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      asm.add(new THREE.CircleGeometry(0.34, 20), mats.window, {
        p: [Math.cos(a) * 0.66, y + h * 0.45 + 0.5 + Math.sin(a) * 0.66, r + 0.8],
        r: [-Math.sin(a) * 0.62, Math.cos(a) * 0.62, 0],
      });
    }
    // Body-mounted radiators and handrails.
    for (const a of [0.9, 2.2, 4.1, 5.4])
      asm.add(box(1.7, h * 0.5, 0.06, 2), mats.radiator, {
        p: [Math.sin(a) * (r + 0.16), y + h * 0.42, Math.cos(a) * (r + 0.16)],
        r: [0, a, 0],
      });
    if (hab === 'centrifuge') {
      const R = 9.4; // 0.38 g at ≈ 6 rpm
      const wheel = new Assembly('centrifuge');
      wheel.add(torus(R, 1.35, { radial: 22, tubular: 110 }), mats.panelTwo);
      wheel.add(torus(R + 1.32, 0.09), mats.accent);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        wheel.add(cylinder(0.55, 0.55, R - 1.2, { tile: 2 }), mats.grey, {
          p: [Math.cos(a) * (R / 2), 0, Math.sin(a) * (R / 2)],
          r: [0, -a, Math.PI / 2],
        });
      }
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        wheel.add(new THREE.CircleGeometry(0.28, 16), mats.window, {
          p: [Math.cos(a) * (R - 0.62), 1.24, Math.sin(a) * (R - 0.62)],
          r: [-Math.PI / 2, 0, 0],
        });
      }
      wheel.add(cylinder(r + 0.35, r + 0.35, 1.5, { tile: 3 }), mats.grey);
      const w = wheel.build();
      w.position.y = y + h * 0.5 + 0.5;
      w.userData.spin = 0.636; // rad/s
      group.add(w);
    }
    top = y + h + 1.6;
  }
  // Docking node and return capsule.
  asm.add(cylinder(1.5, 1.5, 1.6, { tile: 2 }), mats.grey, { p: [0, top + 0.8, 0] });
  asm.add(torus(1.55, 0.1), mats.frame, { p: [0, top + 1.6, 0] });
  asm.add(
    lathe(
      [
        [0, 0],
        [2.3, 0.35],
        [2.5, 0.7],
        [2.44, 0.95],
        [1.05, 3.3],
        [0.95, 3.6],
        [0, 3.65],
      ],
      { segments: 56, tile: 2.4 },
    ),
    mats.capsule,
    { p: [0, top + 1.5, 0] },
  );
  asm.add(
    lathe(
      [
        [0, 0],
        [2.3, 0.35],
        [2.52, 0.7],
      ],
      { segments: 56, tile: 1.6 },
    ),
    mats.tile,
    { p: [0, top + 1.47, 0] },
  );
  asm.add(cylinder(0.75, 0.62, 0.5, { tile: 1 }), mats.frame, { p: [0, top + 5.3, 0] });
  for (const a of [0.35, 1.9])
    asm.add(new THREE.CircleGeometry(0.24, 18), mats.window, {
      p: [Math.sin(a) * 1.86, top + 3.35, Math.cos(a) * 1.86],
      r: [0, a, 0, 'YXZ'],
    });
  return top + 5.6;
}

/** Radiation-shield hardware, drawn where the crew is. */
function shield(asm, group, mats, lib, kind, y, h, r) {
  if (kind === 'poly' || kind === 'borated') {
    const n = 14;
    const m =
      kind === 'poly' ? lib.get('panel', { tint: 0xf2f4f5 }) : lib.get('panel', { tint: 0x5c6b63 });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      asm.add(box(((r + 0.45) * 2 * Math.PI) / n - 0.12, h, kind === 'poly' ? 0.14 : 0.24, 2), m, {
        p: [Math.sin(a) * (r + 0.42), y + h / 2, Math.cos(a) * (r + 0.42)],
        r: [0, a, 0],
      });
    }
  } else if (kind === 'water') {
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      asm.add(
        new THREE.CapsuleGeometry(0.42, h - 0.9, 6, 14),
        lib.get('radiator', { tint: 0x9fc9e8, roughness: 0.5 }),
        { p: [Math.sin(a) * (r + 0.42), y + h / 2, Math.cos(a) * (r + 0.42)] },
      );
    }
  } else if (kind === 'lh2') {
    asm.add(lathe(tankProfile(r + 0.6, 2.6, 0.35), { tile: 3 }), mats.foil, { p: [0, y - 3, 0] });
  } else if (kind === 'mag') {
    // Superconducting coils: a cage of rings around the habitat.
    const coil = lib.get('foil', { tint: 0xd9a06a });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      asm.add(new THREE.TorusGeometry(h * 0.55, 0.22, 14, 64), coil, {
        p: [Math.sin(a) * (r + h * 0.42), y + h / 2, Math.cos(a) * (r + h * 0.42)],
        r: [0, a + Math.PI / 2, 0],
      });
    }
  }
}

/** Tank stack from a propellant load. Returns the new height. */
function tanks(asm, mats, y, propellant, mix, r) {
  const v = volumes(propellant, mix);
  const band = (at) => asm.add(torus(r + 0.03, 0.08), mats.frame, { p: [0, at, 0] });
  const wrap = mix === 'methalox' || mix === 'kerolox' ? mats.panelTwo : mats.insulation;
  if (v.oxidiser) {
    const h = tankHeight(v.oxidiser, r);
    asm.add(lathe(tankProfile(r, h), { tile: 4 }), wrap, { p: [0, y, 0] });
    band(y + r * 0.5);
    band(y + h - r * 0.5);
    asm.add(cylinder(r + 0.02, r + 0.02, r * 1.02, { tile: 3, open: true }), mats.grey, {
      p: [0, y + h, 0],
    });
    y += h + 0.05;
  }
  const h = tankHeight(v.fuel, r);
  asm.add(lathe(tankProfile(r, h), { tile: 4 }), wrap, { p: [0, y, 0] });
  const n = Math.max(2, Math.round(h / 5));
  for (let i = 0; i <= n; i++) band(y + r * 0.5 + ((h - r) * i) / n);
  // Feed line and cable tray down the side.
  asm.add(strut([r + 0.28, y + 0.5, 0], [r + 0.28, y + h - 0.5, 0], 0.16, 12), mats.foil);
  asm.add(box(0.45, h - r, 0.18, 1.5), mats.grey, { p: [0, y + h / 2, -r - 0.08] });
  // Cryocooler radiators keep the propellant from boiling off.
  for (const a of [Math.PI * 0.75, Math.PI * 1.25])
    asm.add(box(2.4, Math.min(6, h * 0.4), 0.08, 2), mats.radiator, {
      p: [Math.sin(a) * (r + 0.35), y + h * 0.5, Math.cos(a) * (r + 0.35)],
      r: [0, a, 0],
    });
  return y + h;
}

function engineRing(asm, mats, { count, exit, length, throat, spread, y, gimbal = 0.35 }) {
  const engines = [];
  for (let i = 0; i < count; i++) {
    const center =
      count === 1 ||
      (count === 5 && i === 4) ||
      (count === 7 && i === 6) ||
      (count === 9 && i === 8);
    const ring = center ? 0 : spread;
    const n = count === 5 ? 4 : count === 7 ? 6 : count === 9 ? 8 : count;
    const a = (i / n) * Math.PI * 2 + 0.4;
    const p = [Math.cos(a) * ring, y, Math.sin(a) * ring];
    asm.add(bell(throat, exit, length), mats.nozzle, { p });
    asm.add(
      cylinder(throat * 1.5, throat * 1.25, length * gimbal, { segments: 20, tile: 1 }),
      mats.frame,
      { p: [p[0], y + (length * gimbal) / 2, p[2]] },
    );
    asm.add(new THREE.SphereGeometry(throat * 1.5, 16, 10), mats.foil, {
      p: [p[0] + throat * 1.5, y + length * 0.3, p[2]],
    });
    engines.push({ position: new THREE.Vector3(p[0], y - length, p[2]), radius: exit });
  }
  return engines;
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
 * @param {ShipSpec} spec
 */
export function buildShip(lib, spec) {
  if (spec.type === 'starship') return buildSteelShip(lib, spec);
  const mats = shipMaterials(lib, spec.accent);
  const group = new THREE.Group();
  const asm = new Assembly(spec.type);
  const drive = spec.drive ?? (spec.type === 'nuclear' ? 'nuclear' : 'chemical');
  const mix = spec.mix ?? (drive === 'nuclear' ? 'hydrogen' : 'hydrolox');
  let engines;
  let y = 0;
  let r = 4.2;
  if (drive === 'nuclear') {
    r = 5;
    // Reactors, shadow shields and a boom: distance is the cheapest shielding there is.
    engines = engineRing(asm, mats, {
      count: spec.engines ?? 3,
      exit: 1.35,
      length: 4.4,
      throat: 0.24,
      spread: 2.3,
      y: 0,
      gimbal: 0.2,
    });
    for (const e of engines) {
      asm.add(cylinder(0.62, 0.62, 1.7, { tile: 1.5 }), mats.dark, {
        p: [e.position.x, 1.55, e.position.z],
      });
      asm.add(cylinder(0.62, 1.0, 0.75, { tile: 1.5 }), mats.steel, {
        p: [e.position.x, 2.75, e.position.z],
      });
    }
    asm.add(cylinder(3.9, 3.9, 0.35, { tile: 3 }), mats.steel, { p: [0, 3.35, 0] });
    truss(asm, mats.frame, { length: 3.6, width: 3.4, bays: 2, y0: 3.5, r: 0.13 });
    y = 7.1;
    // Two hydrogen tanks: a core tank and one carried in an open truss.
    y = tanks(asm, mats, y, spec.propellant * 0.55, 'hydrogen', r);
    const len = tankHeight((spec.propellant * 0.45) / FLUID.lh2, r * 0.92) + 1.6;
    truss(asm, mats.frame, {
      length: len + 1.5,
      width: r * 1.42,
      bays: Math.max(4, Math.round(len / 4)),
      y0: y - 0.4,
      sides: 4,
      r: 0.12,
    });
    asm.add(lathe(tankProfile(r * 0.92, len - 1.6), { tile: 4 }), mats.gold, {
      p: [0, y + 0.8, 0],
    });
    y += len + 1.1;
    // Waste-heat radiators.
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++)
        asm.add(box(0.1, 3.6, 5.2, 2), mats.radiator, { p: [0, 12 + i * 4, s * (r + 3)] });
  } else {
    r = mix === 'hydrolox' ? 4.2 : 3.7;
    const count = spec.engines ?? 5;
    engines = engineRing(
      asm,
      mats,
      mix === 'hydrolox'
        ? { count, exit: 1.07, length: 2.9, throat: 0.15, spread: count > 6 ? 3 : 2.35, y: 0 }
        : { count, exit: 1.2, length: 3, throat: 0.2, spread: count > 6 ? 2.8 : 2.1, y: 0 },
    );
    asm.add(cylinder(r * 0.86, r * 0.95, 0.5, { tile: 3 }), mats.dark, { p: [0, 1.15, 0] });
    asm.add(
      lathe(
        [
          [r * 0.95, 1.4],
          [r, 2],
          [r, 3.4],
        ],
        { tile: 3 },
      ),
      mats.grey,
    );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      asm.add(
        strut(
          [Math.cos(a) * 1.2, 0.9, Math.sin(a) * 1.2],
          [Math.cos(a) * r * 0.9, 1.5, Math.sin(a) * r * 0.9],
          0.09,
        ),
        mats.frame,
      );
    }
    y = tanks(asm, mats, 2.6, spec.propellant, mix, r);
  }
  // Forward truss, thrusters, arrays, antenna.
  const tl = 4.6;
  truss(asm, mats.frame, { length: tl, width: 2.9, bays: 3, y0: y - 0.5, sides: 6, r: 0.1 });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.785;
    rcsPod(asm, mats, [Math.sin(a) * 3.2, y + 0.8, Math.cos(a) * 3.2], a);
  }
  for (let i = 0; i < 5; i++)
    asm.add(new THREE.SphereGeometry(0.62, 20, 14), mats.gold, {
      p: [Math.cos(i * 1.257) * 1.5, y + 1.4, Math.sin(i * 1.257) * 1.5],
    });
  const wingY = y + tl * 0.62;
  for (const s of [-1, 1]) {
    const wing = solarWing(mats, s, { panels: 5 });
    wing.position.set(0, wingY, 0);
    group.add(wing);
  }
  asm.add(strut([0, y + 2.4, -2.4], [0, y + 3.4, -6.2], 0.09), mats.frame);
  dish(asm, mats, [0, y + 3.6, -6.4], 1.7, [-0.9, 0, 0]);
  y += tl - 0.6;
  const habBase = y;
  const hab = spec.hab ?? 'standard';
  y = crewSection(asm, group, mats, y, hab);
  const habH = hab === 'capsule' ? 2.4 : hab === 'bigelow' ? 9.4 : hab === 'centrifuge' ? 6 : 8;
  if (spec.shield && spec.shield !== 'none')
    shield(
      asm,
      group,
      mats,
      lib,
      spec.shield,
      habBase + 0.6,
      habH,
      hab === 'capsule' ? 2.2 : hab === 'bigelow' ? 3.9 : 3.4,
    );
  asm.add(new THREE.SphereGeometry(0.13, 10, 8), mats.red, { p: [-r - 0.1, habBase - 4, 0] });
  asm.add(new THREE.SphereGeometry(0.13, 10, 8), mats.green, { p: [r + 0.1, habBase - 4, 0] });
  group.add(asm.build());
  return finish(group, { engines, length: y + 3, base: -3, plume: mix, radius: r });
}

/** A methane-fuelled steel ship that also lands: our own shape, tail-fin landing legs, no forward flaps. */
function buildSteelShip(lib, spec) {
  const mats = shipMaterials(lib, spec.accent);
  const group = new THREE.Group();
  const asm = new Assembly('steel-ship');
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
  asm.add(cylinder(R * 0.985, R * 0.985, 0.1, { tile: 3 }), mats.dark, { p: [0, 2.9, 0] });
  asm.add(
    lathe(
      [
        [R * 0.97, 0],
        [R * 0.97, 2.9],
      ],
      { tile: 3 },
    ),
    lib.get('steel', { side: THREE.BackSide }),
  );
  const big = engineRing(asm, mats, {
    count: 3,
    exit: 1.18,
    length: 2.9,
    throat: 0.17,
    spread: 2.55,
    y: 2.9,
  });
  const small = engineRing(asm, mats, {
    count: 3,
    exit: 0.62,
    length: 1.6,
    throat: 0.15,
    spread: 0.92,
    y: 2.5,
  });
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
    asm.add(g, i === 0 ? mats.tile : mats.steel, { r: [0, a, 0] });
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
  // Observation deck: a tall window band on the lee side, and a cargo door outline.
  for (const [yy, n, w] of [
    [H + 1.2, 11, 0.62],
    [H + 3.5, 9, 0.56],
  ]) {
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (i - (n - 1) / 2) * 0.2;
      const u = Math.max(0, (yy - H) / nose);
      const rr = R * Math.pow(1 - u ** 2.15, 0.62) + 0.05;
      const p = [Math.sin(a) * rr, yy, Math.cos(a) * rr];
      asm.add(box(w, 1.35, 0.1, 1), mats.dark, { p, r: [0, a, 0] });
      asm.add(new THREE.PlaneGeometry(w * 0.78, 1.12), mats.window, {
        p: [Math.sin(a) * (rr + 0.06), yy, Math.cos(a) * (rr + 0.06)],
        r: [0, a, 0],
      });
    }
  }
  asm.add(
    lathe(
      [
        [R + 0.03, 23.2],
        [R + 0.03, 29.6],
      ],
      { start: Math.PI * 0.86, sweep: Math.PI * 0.28, segments: 20, tile: 6 },
    ),
    lib.get('steel', { tint: 0xd5d8dc }),
  );
  asm.add(cylinder(R + 0.03, R + 0.03, 0.35, { tile: 3, open: true, segments: 96 }), mats.accent, {
    p: [0, 31.4, 0],
  });
  for (const s of [-1, 1]) {
    // Roll-out arrays stowed low on the lee side.
    const wing = solarWing(mats, s, { panels: 4, w: 5, h: 4.2, boom: R + 1.2 });
    wing.position.set(0, 26, 0);
    wing.userData.stowable = true;
    group.add(wing);
  }
  asm.add(new THREE.SphereGeometry(0.13, 10, 8), mats.red, { p: [-R - 0.08, 20, 0] });
  asm.add(new THREE.SphereGeometry(0.13, 10, 8), mats.green, { p: [R + 0.08, 20, 0] });
  group.add(asm.build());
  return finish(group, {
    engines: big,
    landingEngines: small,
    length: H + nose,
    base: -1.9,
    plume: 'methalox',
    radius: R,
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
