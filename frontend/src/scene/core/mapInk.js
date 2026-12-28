/**
 * What turns a picture of Mars into a map: colours for height, contour lines and
 * a grid. The globe and the ground at Jezero use the same code, so nothing
 * changes colour when the map zooms from one to the other.
 *
 * The colours run from blue (low) over pale sand (the reference level) to brown
 * and white (high). Blue against orange stays readable with every common kind of
 * colour blindness, which the usual rainbow map of Mars does not.
 */
import * as THREE from 'three';

/** Height [km] and colour. */
export const RAMP = Object.freeze([
  [-8, '#27306b'],
  [-5, '#3d63a5'],
  [-3, '#6f9cc0'],
  [-1.2, '#b9cbc9'],
  [0, '#e6dcc3'],
  [2, '#dfb47a'],
  [4.5, '#c07a3f'],
  [8, '#8b4128'],
  [12, '#9c6a5c'],
  [21, '#f7f1ec'],
]);

const vec = (hex) => {
  const c = new THREE.Color(hex); // sRGB in, linear out
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};
const steps = RAMP.slice(1)
  .map(
    ([km, hex], i) =>
      `c = mix(c, ${vec(hex)}, smoothstep(${RAMP[i][0].toFixed(1)}, ${km.toFixed(1)}, h));`,
  )
  .join(' ');

/** The ramp between two of its heights as a CSS gradient, for the key. */
export const rampGradient = (lo = RAMP[0][0], hi = RAMP[RAMP.length - 1][0]) =>
  `linear-gradient(to right, ${RAMP.map(([km, hex]) => `${hex} ${(((km - lo) / (hi - lo)) * 100).toFixed(1)}%`).join(', ')})`;

/** The part of the ramp used for a close-up, where blue to brown spans the heights in view. */
export const CLOSE_UP = Object.freeze([-7, 8]);

/**
 * uInk: height colours 0–1, contour step [km], grid step [°], strength of the lines.
 * uSpan: heights [km] from x to y get the colours from z to w on the ramp.
 */
export const MAP_INK = /* glsl */ `
uniform vec4 uInk, uSpan;
vec3 heightColor(float h){ h = uSpan.z + (h - uSpan.x) / (uSpan.y - uSpan.x) * (uSpan.w - uSpan.z); vec3 c = ${vec(RAMP[0][1])}; ${steps} return c * .40; }
/** Coverage of a thin line where v is a whole number; w: how much v changes per pixel. */
float lineAt(float v, float w, float wide){ float d = abs(fract(v - .5) - .5) / max(w, 1e-6); return (1. - smoothstep(wide - .5, wide + .5, d)) * smoothstep(.42, .16, w); }
/** @param h height [km]  @param dh its change per pixel  @param deg longitude, latitude [°]  @param dd their change per pixel */
vec3 inked(vec3 c, float h, float dh, vec2 deg, vec2 dd){
  c = mix(c, heightColor(h), uInk.x);
  if (uInk.y > 0.) {
    float thin = lineAt(h / uInk.y, dh / uInk.y, .55), thick = lineAt(h / (uInk.y * 5.), dh / (uInk.y * 5.), .95);
    c = mix(c, mix(vec3(.020, .014, .010), vec3(.52, .36, .24), step(uInk.x, .5)), max(thin * .42, thick * .78) * uInk.w);
  }
  if (uInk.z > 0.) c = mix(c, vec3(.60, .66, .72), max(lineAt(deg.x / uInk.z, dd.x / uInk.z, .5) * step(abs(deg.y), 89.), lineAt(deg.y / uInk.z, dd.y / uInk.z, .5)) * .34 * uInk.w);
  return c;
}
`;
