/**
 * The crew, in the Mars suit NASA designed: the Z-2 prototype, from NASA's own
 * 3D model, with fabric folds and contact shading baked in. The third texture says
 * how much dust clings to each spot; `dust` turns it up on Mars and down indoors.
 *
 * Bones move it. Walking is worked out from the feet up: each boot stays put
 * while it carries weight, and the leg above it follows, so nobody slides. The
 * step suits Mars, where people weigh 38 % as much: long, slow and a little bouncy.
 */
import * as THREE from 'three';
import { loadBinary, loadJson } from '../core/assets.js';

const V3 = THREE.Vector3;
const { clamp, lerp } = THREE.MathUtils;
const X = new V3(1, 0, 0);
const Y = new V3(0, 1, 0);
const Z = new V3(0, 0, 1);

/** One step cycle: seconds, metres per step cycle on the ground, share of it with the foot down. */
export const GAIT = { seconds: 1.42, reach: 0.66, down: 0.62 };
/** Walking speed that fits the steps [m/s]. */
export const WALK_SPEED = GAIT.reach / (GAIT.down * GAIT.seconds);

function geometry(meta, buf) {
  const g = new THREE.BufferGeometry();
  const p = new Uint16Array(buf, ...meta.pos);
  const pos = new Float32Array(meta.verts * 3);
  for (let i = 0; i < meta.verts; i++)
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = meta.lo[k] + p[i * 4 + k] * meta.step[k];
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const n = new Int8Array(buf, ...meta.nor);
  g.setAttribute(
    'normal',
    new THREE.BufferAttribute(
      new Float32Array(meta.verts * 3).map((_, i) => n[Math.floor(i / 3) * 4 + (i % 3)] / 127),
      3,
    ),
  );
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, ...meta.uv), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, ...meta.joint), 4));
  g.setAttribute(
    'skinWeight',
    new THREE.BufferAttribute(new Uint8Array(buf, ...meta.weight), 4, true),
  );
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, ...meta.index), 1));
  return g;
}

export class Crew {
  /**
   * @param {import('../core/Stage.js').Stage} stage
   * @param {import('./materials.js').MaterialLibrary} lib
   */
  static async load(stage, lib, { dust = 1 } = {}) {
    const { textures, tier } = stage;
    const [meta, buf, map, normalMap, orm] = await Promise.all([
      loadJson('crew.json'),
      loadBinary('crew_mesh.png'),
      textures.load('crew_color.webp', { srgb: true }),
      textures.load('crew_normal.webp'),
      textures.load('crew_orm.webp'),
    ]);
    const crew = new Crew();
    /** 0 a clean suit, 1 after weeks of work outside. */
    crew.dust = { value: dust };
    /** 0 nobody there, 1 there: in between they dissolve into view. */
    crew.shown = { value: 1 };
    crew.bones = meta.bones;
    crew.geometry = geometry(meta.lods[tier.name === 'low' ? 1 : 0], buf);
    crew.material = lib.addRim(
      new THREE.MeshStandardMaterial({
        map,
        normalMap,
        aoMap: orm,
        roughnessMap: orm,
        roughness: 1,
        metalness: 0,
      }),
    );
    const rim = crew.material.onBeforeCompile;
    crew.material.onBeforeCompile = (s) => {
      s.uniforms.uDust = crew.dust;
      s.uniforms.uShown = crew.shown;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uDust, uShown;')
        .replace(
          '#include <clipping_planes_fragment>',
          `if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) >= uShown) discard;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `vec3 worn = texture2D(roughnessMap, vRoughnessMapUv).rgb; float cover = clamp(worn.b * uDust, 0., 1.);
          float visor = smoothstep(.3, .14, worn.g), roughnessFactor = mix(worn.g, .96, cover * mix(1., .35, visor));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.31, .172, .094) * (.74 + .4 * worn.b), cover);`,
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = visor;');
      rim(s);
    };
    crew.material.customProgramCacheKey = () => 'crew';
    return crew;
  }

  /** One person, feet at y = 0, facing +Z. */
  person() {
    const bones = this.bones.map(({ name }) => Object.assign(new THREE.Bone(), { name }));
    const by = {};
    this.bones.forEach(({ name, parent, at }, i) => {
      by[name] = bones[i];
      const from = parent < 0 ? [0, 0, 0] : this.bones[parent].at;
      bones[i].position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
      if (parent >= 0) bones[parent].add(bones[i]);
    });
    const mesh = new THREE.SkinnedMesh(this.geometry, this.material);
    mesh.add(bones[0]);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.userData.bones = by;
    mesh.userData.rest = Object.fromEntries(this.bones.map((b) => [b.name, b.at]));
    return mesh;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** Angle of a line from the joint above, seen from the side: 0 = straight down, positive = forward. */
const lean = (from, to) => Math.atan2(to[1] - from[1], from[0] - to[0]);

/** Bends one leg so that its ankle is at a point in the plane of walking. @param {[number, number]} ankle [y, z] */
function bendLeg(bones, rest, side, hip, ankle, pitch) {
  const [H, K, A] = ['thigh', 'shin', 'foot'].map((n) => {
    const q = rest[n + side];
    return [q[1], q[2]];
  });
  const l1 = Math.hypot(H[0] - K[0], H[1] - K[1]);
  const l2 = Math.hypot(K[0] - A[0], K[1] - A[1]);
  const d = clamp(Math.hypot(hip[0] - ankle[0], hip[1] - ankle[1]), 0.2, (l1 + l2) * 0.9995);
  const aim = lean(hip, ankle);
  const a1 = aim + Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)); // the knee points forward
  const knee = [hip[0] - Math.cos(a1) * l1, hip[1] + Math.sin(a1) * l1];
  const a2 = lean(knee, ankle);
  const t = a1 - lean(H, K);
  const s = a2 - lean(K, A);
  bones[`thigh${side}`].quaternion.setFromAxisAngle(X, -t);
  bones[`shin${side}`].quaternion.setFromAxisAngle(X, -(s - t));
  bones[`foot${side}`].quaternion.setFromAxisAngle(X, s + pitch);
}

const Q = new THREE.Quaternion();
const turn = (bone, ...pairs) => {
  bone.quaternion.identity();
  for (const [axis, angle] of pairs) bone.quaternion.multiply(Q.setFromAxisAngle(axis, angle));
};

/**
 * @param {THREE.SkinnedMesh} person From Crew.person().
 * @param {number} time Seconds. @param {number} [effort] 1 walking, 0 standing still.
 */
export function walk(person, time, effort = 1) {
  const { bones, rest } = person.userData;
  const cycle = (((time / GAIT.seconds) % 1) + 1) % 1;
  const two = cycle * Math.PI * 2;
  const bob = 0.02 * Math.cos(two * 2 - 0.5) * effort;
  const hipY = rest.root[1] - lerp(0.012, 0.042, effort) + bob;
  bones.root.position.set(0.014 * Math.sin(two) * effort, hipY, 0);
  for (const [side, offset] of [
    ['L', 0],
    ['R', 0.5],
  ]) {
    const u = (cycle + offset) % 1;
    const [ay, az] = [rest[`foot${side}`][1], rest[`foot${side}`][2]];
    let z;
    let y = ay;
    let pitch;
    if (u < GAIT.down) {
      const k = u / GAIT.down;
      z = GAIT.reach * (0.5 - k);
      const off = clamp((k - 0.72) / 0.28, 0, 1); // the heel comes up before the boot leaves
      y += 0.055 * off * off;
      pitch = 0.5 * off * off - 0.24 * (1 - clamp(k / 0.14, 0, 1));
    } else {
      const k = (u - GAIT.down) / (1 - GAIT.down);
      const e = k * k * (3 - 2 * k);
      z = GAIT.reach * (e - 0.5);
      y += lerp(0.055, 0, k) + 0.1 * Math.sin(Math.PI * k);
      pitch = lerp(0.5, -0.24, e);
    }
    const hip = [rest[`thigh${side}`][1] - rest.root[1] + hipY, rest[`thigh${side}`][2]];
    bendLeg(bones, rest, side, hip, [lerp(ay, y, effort), az + z * effort], pitch * effort);
    // Arms swing against the legs, as far as a pressurised suit lets them.
    const swing = -Math.cos(two + offset * Math.PI * 2) * effort;
    const out = side === 'L' ? 1 : -1;
    turn(bones[`arm${side}`], [Z, 0.05 * out], [X, lerp(0.5, 0.56, effort) - 0.2 * swing]);
    turn(bones[`fore${side}`], [X, lerp(-0.1, -0.34, effort) - 0.12 * swing]);
    turn(bones[`hand${side}`], [X, 0.12]);
  }
  turn(bones.root, [Y, 0.05 * Math.sin(two + 1.57) * effort]);
  turn(
    bones.torso,
    [X, 0.09 * effort],
    [Y, -0.09 * Math.sin(two + 1.57) * effort],
    [Z, 0.018 * Math.sin(two) * effort],
  );
}

/** Someone who stops to look around: weight on one leg, a slow turn, one hand up now and then. */
export function idle(person, time, { wave = 0 } = {}) {
  walk(person, 0, 0);
  const { bones } = person.userData;
  const s = Math.sin(time * 0.55);
  turn(bones.torso, [Y, 0.16 * Math.sin(time * 0.31)], [X, 0.035 + 0.012 * s]);
  turn(bones.armR, [Z, -0.06], [X, lerp(0.42, -0.55, wave) + 0.03 * s]);
  turn(bones.foreR, [X, lerp(-0.2, -0.85, wave)]);
  turn(bones.foreL, [X, -0.16 - 0.04 * Math.sin(time * 0.43)]);
}
