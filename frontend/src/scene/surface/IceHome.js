/**
 * A home with walls of ice: a concept, not flown hardware.
 *
 * NASA Langley's "Mars Ice Home" study (2016) proposed it because water ice
 * stops radiation well, can be made from local ice and still lets daylight
 * through. The building here is our own design. Light spreads inside the ice
 * (subsurface scattering), ripples through its meltwater layer (caustics) and
 * the deeper it travels the bluer it gets, because ice absorbs red first.
 */
import * as THREE from 'three';
import { NOISE } from '../core/glsl.js';
import { Assembly, lathe, strut, torus } from '../ships/parts.js';

export const CAUSTICS = /* glsl */ `
/** Bright moving lines where ripples focus light. */
float caustic(vec2 p, float t){
  vec2 q = p; float c = 0.;
  for (int i = 0; i < 3; i++) { float a = t * (1. - .22 * float(i)); q = p + vec2(cos(a - q.x) + sin(a + q.y), sin(a - q.y) + cos(a + q.x)); c += 1. / length(vec2(p.x / (sin(q.x + a) + 1e-3), p.y / (cos(q.y + a) + 1e-3)) * .16 + 1e-3); }
  return pow(clamp(1.17 - pow(max(1e-4, c / 3.), -.55) , 0., 1.6), 3.);
}
float ripples(vec2 p, float t){ // the same idea on a repeating domain, cheap and seamless
  mat2 m = mat2(.8, .6, -.6, .8); float v = 0.; vec2 q = p;
  for (int i = 0; i < 3; i++) { q = m * q * 1.13 + vec2(1.7, 4.1); v += abs(sin(q.x + 1.7 * sin(q.y * .9 + t * (.8 + .2 * float(i))) + t * .6)); }
  return pow(1. - v / 3., 3.) * 3.2;
}
`;

const RADIUS = 7.2;
const HEIGHT = 6.4;
/** What stands around the house: x is towards the door, z to its right [m]. */
const YARD = [
  { part: 'plant', x: 0.4, z: -(RADIUS + 3.7), turn: 0 },
  { part: 'mast', x: -(RADIUS + 2.4), z: 3.4, turn: 0.4 },
  { part: 'crates', x: RADIUS + 1.9, z: -4.6, turn: 1.9 },
];
/** Two rows of solar panels behind the house, seen from the ship. */
const FIELD = Array.from({ length: 12 }, (_, i) => [(i % 6) * 3.7 - 9.25, Math.floor(i / 6) * 4.2]);

/** Where the panels stand: rows run east to west, so all of them face the Sun at noon. */
export function fieldOf([hx, hy]) {
  const d = Math.hypot(hx, hy);
  const [cx, cy] = [hx + (hx / d) * 17 - 3, hy + (hy / d) * 17];
  return FIELD.map(([x, y]) => [cx + x, cy + y]);
}

export class IceHome {
  /** @param {import('../ships/materials.js').MaterialLibrary} lib @param {import('../ships/kit.js').Kit} kit */
  constructor(lib, kit) {
    this.group = new THREE.Group(); // local frame: y up
    this.uniforms = {
      uTime: { value: 0 },
      uInside: { value: 1 },
      uSunDirW: { value: new THREE.Vector3(0, 1, 0) },
      uSunLit: { value: new THREE.Vector3(1, 1, 1) },
      uR: { value: RADIUS },
      uH: { value: HEIGHT },
    };
    const steel = lib.get('frame');
    const panel = lib.get('panel', { side: THREE.DoubleSide });
    const lamp = lib.glow('#ffe2b8', 7);
    // Shell: a squat dome of ice in twelve inflated bays.
    const g = new THREE.SphereGeometry(1, 192, 72, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const lat = Math.asin(Math.min(1, y));
      const flat = Math.pow(Math.cos(lat), 0.55); // steep sides, flatter roof
      const bay = 1 + 0.035 * Math.abs(Math.cos(a * 6)) ** 0.5 * Math.cos(lat);
      const r = RADIUS * flat * bay;
      p.setXYZ(i, Math.cos(a) * r, HEIGHT * Math.pow(Math.sin(lat), 0.86), Math.sin(a) * r);
    }
    g.computeVertexNormals();
    // Close the seam that computeVertexNormals leaves at the wrap-around column.
    const nrm = g.attributes.normal;
    for (let j = 0; j <= 72; j++) {
      const a = j * 193;
      const b = a + 192;
      const v = new THREE.Vector3()
        .fromBufferAttribute(nrm, a)
        .add(new THREE.Vector3().fromBufferAttribute(nrm, b))
        .normalize();
      nrm.setXYZ(a, v.x, v.y, v.z);
      nrm.setXYZ(b, v.x, v.y, v.z);
    }
    this.ice = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0,
      clearcoat: 0.6,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.9,
    });
    this.ice.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, lib.rim);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vL, vWn;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvL = position; vWn = normalize(mat3(modelMatrix) * normal);',
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vL, vWn; uniform float uTime, uInside, uR, uH; uniform vec3 uSunDirW, uSunLit; ${NOISE} ${CAUSTICS}
          float iceNoise(vec3 q){ return fbm3(q * 1.6, 4); }`,
        )
        .replace(
          '#include <color_fragment>',
          `
          float ang = atan(vL.z, vL.x), hh = vL.y / uH; float n = iceNoise(vL), fr = fbm3(vL * 7., 4);
          float bubbles = smoothstep(.60, .78, fbm3(vL * 3.1 + 9., 4));
          float dusty = smoothstep(1.5, .0, vL.y + (fr - .5) * 1.8) * .8 + smoothstep(.8, 1., vWn.y) * .22 * n;
          diffuseColor.rgb = mix(vec3(.46, .60, .68) * (.75 + .5 * fr), vec3(.30, .18, .11), clamp(dusty, 0., .9));`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = clamp(.16 + .5 * fr + .5 * dusty, .05, 1.);',
        )
        .replace(
          '#include <normal_fragment_maps>',
          'normal = normalize(normal + (fr - .5) * .16 + vec3(iceNoise(vL + .05) - n, iceNoise(vL + vec3(0., .05, 0.)) - n, 0.) * 1.3); ',
        )
        .replace(
          '#include <opaque_fragment>',
          `{
          vec3 V = normalize(vViewPosition); float nv = max(.12, dot(normal, V));
          // Thickness: about 0.55 m of ice, more between the bays, crossed at a slant.
          float rib = smoothstep(.16, .0, abs(sin(ang * 6.))) ; float path = (.5 + .45 * n + 1.2 * rib) / mix(1., nv, .75);
          vec3 through = exp(-path * vec3(.92, .66, .52));
          // What glows inside: two floors, people-height windows of light, plants on the lower deck, blurred by the ice.
          vec3 vd = normalize((vec4(-vViewPosition, 0.) * viewMatrix).xyz);
          float floor2 = smoothstep(.0, .22, abs(vL.y - 3.15) - .12), roof = smoothstep(uH, uH * .72, vL.y);
          float room = .55 + .45 * sin(ang * 3. + 1.3) * sin(ang * 5. - .7); float upper = step(3.15, vL.y);
          vec3 warm = vec3(1.25, .70, .34), plant = vec3(.72, 1., .40), cool = vec3(.70, .84, 1.);
          vec3 inside = mix(mix(warm, plant, smoothstep(.45, .85, sin(ang * 2. + .5)) * .6), mix(warm, cool, .35), upper) * (.35 + .85 * room) * floor2 * roof;
          float wave = ripples(vec2(ang * uR * 1.15, vL.y * 1.35), uTime * .9);
          inside *= .72 + .75 * wave * (1. - .5 * upper);
          vec3 glow = inside * through * uInside * 2.3;
          // Sunlight entering the far side and coming out towards you, and light wrapping round inside the wall.
          float back = pow(max(0., dot(-vd, uSunDirW) * -1.), 2.) ; float wrap = max(0., (dot(normalize(vWn), uSunDirW) + .65) / 1.65);
          vec3 sss = uSunLit * (pow(through, vec3(1.35)) * back * .55 + vec3(.30, .52, .66) * wrap * .10);
          outgoingLight = outgoingLight * (1. - .25 * through.b * uInside * .4) + (glow + sss) * (1. - dusty * .85) * (1. - .35 * bubbles);
          outgoingLight += uSunLit * .04 * wave * wrap * (1. - dusty);
        }
        #include <opaque_fragment>`,
        );
    };
    this.shell = new THREE.Mesh(g, this.ice);
    this.shell.castShadow = this.shell.receiveShadow = true;
    this.group.add(this.shell);
    const a = new Assembly('ice-home');
    // Ribs, crown ring and ground ring.
    const rib = [];
    for (let i = 0; i <= 14; i++) {
      const lat = (i / 14) * (Math.PI / 2);
      rib.push([RADIUS * Math.cos(lat) ** 0.55 + 0.06, HEIGHT * Math.sin(lat) ** 0.86 + 0.02]);
    }
    for (let k = 0; k < 12; k++) {
      const t = ((k + 0.5) / 12) * Math.PI * 2;
      for (let i = 0; i < 13; i++)
        a.add(
          strut(
            [Math.cos(t) * rib[i][0], rib[i][1], Math.sin(t) * rib[i][0]],
            [Math.cos(t) * rib[i + 1][0], rib[i + 1][1], Math.sin(t) * rib[i + 1][0]],
            0.045,
            8,
          ),
          steel,
        );
    }
    a.add(torus(RADIUS + 0.08, 0.13), steel, { p: [0, 0.1, 0] });
    a.add(
      lathe(
        [
          [0, 0.12],
          [1.35, 0.1],
          [1.5, 0],
          [1.5, -0.35],
        ],
        { segments: 48, tile: 2 },
      ),
      panel,
      { p: [0, HEIGHT + 0.05, 0] },
    );
    a.add(torus(1.5, 0.08), steel, { p: [0, HEIGHT - 0.02, 0] });
    // Door lamps, and the red light on the mast.
    for (const z of [-1, 1])
      a.add(new THREE.SphereGeometry(0.085, 14, 10), lamp, { p: [RADIUS + 3.79, 2.6, z * 0.8] });
    kit.add(this.group, [['lock']]);
    this.group.add(a.build());
    // Everything around it stands on its own patch of ground (see arrange).
    this.yard = YARD.map(({ part, x, z, turn }) => {
      const item = kit.add(new THREE.Group(), [[part]]);
      item.position.set(x, 0, z);
      item.rotation.y = turn;
      if (part === 'mast')
        item.add(
          new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), lib.glow('#ff3020', 6)),
        ).children[1].position.y = 7.86;
      this.group.add(item);
      return item;
    });
    this.field = kit.instances('array', FIELD.length);
    this.group.add(this.field);
  }

  /**
   * Puts the house at a place: door towards `door`, solar field facing south, and
   * everything at the height of the ground under it.
   * @param {[number, number]} at East and north [m] @param {number} door Angle from east
   * @param {(x:number, y:number) => number} ground Height at a point
   */
  arrange([hx, hy], door, ground) {
    const base = ground(hx, hy);
    const [c, s] = [Math.cos(door), Math.sin(door)];
    for (const item of this.yard) {
      const { x, z } = item.position;
      item.position.y = ground(hx + x * c + z * s, hy + x * s - z * c) - base; // local +z points away from the door's left
    }
    const m = new THREE.Matrix4();
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -door);
    fieldOf([hx, hy]).forEach(([x, y], i) => {
      const [dx, dy] = [x - hx, y - hy];
      m.compose(
        new THREE.Vector3(dx * c + dy * s, ground(x, y) - base, dx * s - dy * c),
        turn,
        new THREE.Vector3(1, 1, 1),
      );
      this.field.setMatrixAt(i, m);
    });
    this.field.instanceMatrix.needsUpdate = true;
    this.field.computeBoundingSphere();
  }

  /** @param {THREE.Vector3} sun World direction @param {number[]} light Sunlight colour reaching the house */
  update(time, sun, light, inside) {
    const u = this.uniforms;
    u.uTime.value = time;
    u.uSunDirW.value.copy(sun);
    u.uSunLit.value.set(...light);
    u.uInside.value = inside;
  }

  dispose() {
    this.group.traverse((o) => o.geometry?.dispose());
    this.ice.dispose();
  }
}

export { RADIUS as ICE_HOME_RADIUS };
