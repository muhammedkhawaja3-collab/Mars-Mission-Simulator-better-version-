/**
 * People on the ground: two walk from the ship to the ice house and stop there to
 * watch the evening, one stays by the lander. Boots leave prints in the dust.
 *
 * Everything follows from the time since landing, so jumping around in the film
 * always finds them, and their tracks, in the right place. They come out some
 * twenty minutes after landing, while the film races ahead.
 */
import * as THREE from 'three';
import { GAIT, WALK_SPEED, idle, walk } from '../ships/crew.js';

const V2 = THREE.Vector2;
const { clamp, smoothstep } = THREE.MathUtils;
/** Metres walked in one step cycle (two steps). */
const STRIDE = WALK_SPEED * GAIT.seconds;
/** The two walkers: [metres to the side of the path, metres behind, seconds out of step]. */
const PAIR = [
  [-0.7, 0, 0],
  [0.75, 1.1, 0.53],
];
const BEND = 48;

/** The way from the ship to the door: a curve cut into short straight pieces. */
export class Path {
  constructor(a, b, c) {
    this.points = Array.from({ length: BEND + 1 }, (_, i) => {
      const t = i / BEND;
      return new V2()
        .addScaledVector(a, (1 - t) ** 2)
        .addScaledVector(b, 2 * t * (1 - t))
        .addScaledVector(c, t * t);
    });
    this.sums = [0];
    for (let i = 1; i <= BEND; i++)
      this.sums.push(this.sums[i - 1] + this.points[i].distanceTo(this.points[i - 1]));
    this.length = this.sums[BEND];
  }

  /** Point and heading after `d` metres, `side` metres to the left of the line. */
  at(d, side = 0) {
    const s = clamp(d, 0, this.length);
    let i = 1;
    while (i < BEND && this.sums[i] < s) i++;
    const [p, q] = [this.points[i - 1], this.points[i]];
    const k = (s - this.sums[i - 1]) / Math.max(1e-6, this.sums[i] - this.sums[i - 1]);
    const heading = q.clone().sub(p).normalize();
    return {
      heading,
      point: p.clone().lerp(q, k).add(new V2(-heading.y, heading.x).multiplyScalar(side)),
    };
  }
}

/** Where people walk at a site: from beside the ship to the door of the house. */
export function pathFor([hx, hy], big, doorAngle, radius) {
  const door = new V2(hx, hy).add(
    new V2(Math.cos(doorAngle), Math.sin(doorAngle)).multiplyScalar(radius + 8.2),
  );
  return big
    ? new Path(new V2(5, 12), new V2(1, 40), door)
    : new Path(new V2(2.6, 5), new V2(0.4, 19), door);
}

/**
 * Boot prints, drawn over the ground: pressed-in soles are darker, and their rims
 * catch the light on the side away from the Sun.
 */
function prints(max) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending, // 2 × ground × print: half grey changes nothing
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.SrcColorFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    uniforms: {
      uSun: { value: new THREE.Vector3(0, 0, 1) },
      uLit: { value: 1 },
      uShown: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vP; varying vec3 vS; varying float vMirror, vFar; uniform vec3 uSun;
      void main(){
        vMirror = instanceColor.r * 2. - 1.; vP = position.xy; mat3 m = mat3(instanceMatrix); vS = uSun * m;
        vec4 e = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); vFar = -e.z; gl_Position = projectionMatrix * e;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP; varying vec3 vS; varying float vMirror, vFar; uniform float uLit, uShown;
      float cap(vec2 p, vec2 c, vec2 r){ vec2 q = (p - c) / r; return (length(q) - 1.) * min(r.x, r.y); }
      float sole(vec2 p){ // metres to the edge of the sole, negative inside; toes towards +y
        p.x *= vMirror; float a = cap(p, vec2(.004, .062), vec2(.066, .108)), b = cap(p, vec2(-.004, -.098), vec2(.052, .062)), c = max(abs(p.x) - .041, abs(p.y + .03) - .07);
        float k = .03, h = clamp(.5 + .5 * (b - a) / k, 0., 1.), d = mix(b, a, h) - k * h * (1. - h); h = clamp(.5 + .5 * (c - d) / k, 0., 1.); return mix(c, d, h) - k * h * (1. - h);
      }
      float deep(vec2 p){
        float d = sole(p), dent = -smoothstep(.007, -.007, d), rim = .30 * exp(-pow((d - .014) / .010, 2.));
        float bars = smoothstep(.25, .75, .5 + .5 * sin(p.y * 330. + 9. * p.x * p.x * 40.)) * smoothstep(-.006, -.016, d) * smoothstep(.012, .02, abs(p.y + .035));
        return dent + rim + bars * .38;
      }
      void main(){
        float e = max(.0022, fwidth(vP.x)); float h = deep(vP); vec2 g = vec2(deep(vP + vec2(e, 0.)) - h, deep(vP + vec2(0., e)) - h) / e * .017;
        vec3 n = normalize(vec3(-g, 1.)), s = normalize(vS); float flatLit = max(.06, s.z), lit = max(0., dot(n, s)) / flatLit;
        float shade = mix(1., clamp(lit, .35, 1.28), uLit) * mix(1., .70, smoothstep(.004, -.02, sole(vP)));
        float edge = smoothstep(.055, .03, sole(vP)); shade = mix(1., shade, edge * smoothstep(60., 25., vFar) * uShown);
        gl_FragColor = vec4(vec3(shade * .5), 1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 0.42), material, max);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.count = 0;
  return mesh;
}

export class Outside {
  /**
   * @param {import('../ships/crew.js').Crew|null} crew Without it (failed download) nobody is outside.
   * @param {(x:number, y:number) => number} ground
   */
  constructor(crew, ground) {
    this.crew = crew;
    this.ground = ground;
    this.group = new THREE.Group();
    this.people = crew ? [0, 1, 2].map(() => crew.person()) : [];
    this.people.forEach((p) => {
      p.rotation.order = 'XYZ';
      this.group.add(p);
    });
    this.tracks = PAIR.map(() => prints(170));
    this.group.add(...this.tracks);
  }

  /** @param {{path: Path, spot: [number, number, number], start: number, west: number}} site west: heading of the sunset */
  arrange({ path, spot, start, west }) {
    Object.assign(this, { path, spot, start, west });
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const n = new THREE.Vector3();
    const up = new THREE.Vector3(0, 0, 1);
    const one = new THREE.Vector3(1, 1, 1);
    const e = 0.25;
    this.tracks.forEach((t, k) => {
      const [side] = PAIR[k];
      const steps = Math.min(170, Math.floor((path.length - Math.abs(PAIR[k][1])) / (STRIDE / 2)));
      for (let i = 0; i < steps; i++) {
        const left = i % 2 ? -1 : 1;
        const { point, heading } = path.at((i * STRIDE) / 2 + GAIT.reach / 2, side + left * 0.125);
        const [x, y] = [point.x, point.y];
        const z = this.ground(x, y);
        n.set(this.ground(x - e, y) - this.ground(x + e, y), this.ground(x, y - e) - this.ground(x, y + e), 2 * e); // prettier-ignore
        q.setFromUnitVectors(up, n.normalize()).multiply(
          new THREE.Quaternion().setFromAxisAngle(
            up,
            Math.atan2(-heading.x, heading.y) - left * 0.1,
          ),
        );
        m.compose(new THREE.Vector3(x, y, z + 0.012), q, one);
        t.setMatrixAt(i, m);
        t.instanceColor.setXYZ(i, left > 0 ? 0 : 1, 0, 0);
      }
      t.userData.steps = steps;
      t.instanceMatrix.needsUpdate = t.instanceColor.needsUpdate = true;
    });
  }

  place(person, x, y, heading) {
    person.position.set(x, y, this.ground(x, y));
    person.rotation.set(Math.PI / 2, heading, 0);
  }

  /**
   * @param {number} since Seconds after landing (film time).
   * @param {number} after Seconds after landing (real time).
   * @param {THREE.Vector3} sun @param {number} lit 0–1
   */
  update(since, after, sun, lit) {
    if (!this.crew) return;
    const shown = smoothstep(after, 12 * 60, 20 * 60);
    this.crew.shown.value = shown;
    this.people.forEach((p) => {
      p.visible = shown > 0;
      p.castShadow = shown > 0.5;
    });
    this.tracks.forEach((t) => (t.visible = shown > 0));
    const t = Math.max(0, since);
    const facing = (x, y) => Math.atan2(x, -y);
    PAIR.forEach(([side, behind, late], i) => {
      const person = this.people[i];
      const end = this.path.length - behind;
      const gone = this.start - behind + t * WALK_SPEED;
      const d = clamp(gone, 0, end);
      const { point, heading } = this.path.at(d, side);
      const rest = smoothstep(gone - end, -0.15, 0.55); // 1 once they have arrived
      const h = facing(heading.x, heading.y);
      const [wx, wy] = [Math.sin(this.west), Math.cos(this.west)];
      const turned = smoothstep(gone - end, 0.8, 3.4);
      let to = facing(wx, wy) + (i ? 0.35 : -0.2) - h;
      to = Math.atan2(Math.sin(to), Math.cos(to));
      this.place(person, point.x, point.y, h + to * turned);
      const track = this.tracks[i];
      track.count = clamp(Math.floor((d + late * WALK_SPEED) / (STRIDE / 2)) + 1, 0, track.userData.steps); // prettier-ignore
      track.material.uniforms.uSun.value.copy(sun);
      track.material.uniforms.uLit.value = lit;
      track.material.uniforms.uShown.value = shown;
      if (rest < 1) walk(person, d / WALK_SPEED + late, 1 - rest);
      else idle(person, t + i * 7.3);
    });
    const [x, y, a] = this.spot;
    const sway = 0.35 * Math.sin(t * 0.17);
    this.place(this.people[2], x, y, a + sway);
    const w = (t + 4) % 26;
    idle(this.people[2], t, { wave: smoothstep(w, 6, 7.2) * (1 - smoothstep(w, 11.6, 13)) });
  }

  set visible(on) {
    this.group.visible = on;
  }

  dispose() {
    this.tracks.forEach((t) => {
      t.geometry.dispose();
      t.material.dispose();
    });
    this.people.forEach((p) => p.skeleton?.dispose());
    this.crew?.dispose();
  }
}
