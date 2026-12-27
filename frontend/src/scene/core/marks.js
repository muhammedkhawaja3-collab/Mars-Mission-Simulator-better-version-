/**
 * What the maps are drawn with: lines and dots that keep their width on screen,
 * rings, and names. On a map with a `ball` (a planet at its true size) whatever
 * is behind the planet is only hinted at.
 */
import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

/** `ball`: a planet's centre and radius in camera space, or nothing in the way. */
const SEEN = /* glsl */ `
uniform vec4 uBall; varying vec3 vEye;
float seen(){
  vec3 d = normalize(vEye); float b = dot(uBall.xyz, d), h = uBall.w * uBall.w - dot(uBall.xyz, uBall.xyz) + b * b;
  return h > 0. && b > 0. && b - sqrt(h) < length(vEye) ? .2 : 1.;
}
`;

/**
 * A line of constant width through points.
 * @param {THREE.Vector3[]} points
 * @param {object} o
 * @param {THREE.ColorRepresentation} o.color @param {number} o.width [px] @param {number} o.opacity
 * @param {[number, number]|null} [o.dash] Dash and gap, in the map's own units.
 * @param {{value: THREE.Vector4}} [o.ball] A planet that hides what is behind it.
 */
export function line(points, { color, width, opacity, dash, ball }) {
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
    depthTest: !ball,
  });
  if (ball)
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uBall = ball;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEye;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvEye = mvPosition.xyz;');
      // No round ends either: on a see-through line they would show as beads.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${SEEN}`)
        .replace(
          'float alpha = opacity;',
          'if (abs(vUv.y) > 1.) discard;\nfloat alpha = opacity * seen();',
        );
    };
  const l = new Line2(g, m);
  l.frustumCulled = !ball;
  if (dash) l.computeLineDistances();
  l.userData.width = width;
  return l;
}

/** Keeps lines the same width on screen. @param {object} stage @param {number} width Width of the picture [CSS px]. */
export function sizeLines(lines, stage, width) {
  const k = stage.pw / Math.max(1, width);
  for (const l of lines) {
    l.material.resolution.set(stage.pw, stage.ph);
    l.material.linewidth = l.userData.width * k;
  }
}

/** Shows a line up to a moment: whole pieces, then a last one that ends exactly at `tip`. */
export function drawUpTo(l, pieces, tip) {
  const { data } = l.geometry.attributes.instanceEnd;
  const a = data.array;
  const n = Math.min(Math.floor(pieces), a.length / 6 - 1);
  l.visible = pieces > 0;
  if (!l.visible) return;
  const { cut } = l.userData;
  if (cut) a.set(cut.was, cut.at);
  const at = n * 6 + 3;
  l.userData.cut = { at, was: a.slice(at, at + 3) };
  a.set([tip.x, tip.y, tip.z], at);
  data.needsUpdate = true;
  l.geometry.instanceCount = n + 1;
}

/** Dots at equal steps of time along a path: the wider apart, the faster the ship. */
export function ticks(points, { color, ball }) {
  const g = new THREE.BufferGeometry().setFromPoints(points);
  const uniforms = {
    uColor: { value: new THREE.Color(color) },
    uSize: { value: 7 },
    uBall: ball ?? { value: new THREE.Vector4() },
  };
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthTest: !ball,
      depthWrite: false,
      vertexShader:
        'uniform float uSize; varying vec3 vEye; void main(){ vec4 e = modelViewMatrix * vec4(position, 1.); vEye = e.xyz; gl_Position = projectionMatrix * e; gl_PointSize = uSize; }',
      fragmentShader: `uniform vec3 uColor; ${SEEN} void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(uColor, smoothstep(1., .72, r) * seen()); }`,
    }),
  );
  p.frustumCulled = false;
  return p;
}

/** Sizes the dots so that they stay apart: smaller when the gaps between them are small. @param {number} gap [CSS px] */
export function sizeTicks(dots, gap, pixelRatio) {
  dots.material.uniforms.uSize.value = THREE.MathUtils.clamp(gap * 0.42, 2.4, 7) * pixelRatio;
}

/** A ring around something, to be turned towards the camera. */
export function ring(color) {
  return new THREE.Mesh(
    new THREE.TorusGeometry(0.052, 0.0032, 8, 48),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 }),
  );
}

/**
 * Adds a name for a point, if it is in the picture.
 * @param {object[]} labels @param {THREE.Vector3} p In the camera's world. @returns {object|undefined}
 */
export function nameAt(labels, camera, p, label) {
  const q = p.clone().project(camera);
  if (q.z > 1 || Math.abs(q.x) > 0.98 || Math.abs(q.y) > 0.98) return undefined;
  const l = { ...label, x: q.x * 50 + 50, y: 50 - q.y * 50 };
  labels.push(l);
  return l;
}

/** Frees the memory of everything in a scene that is not shared. */
export function disposeMarks(root) {
  root?.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose?.();
  });
}
