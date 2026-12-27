/**
 * Soft shadows that sharpen where things touch (percentage-closer soft shadows,
 * Fernando 2005). `light.shadow.radius` holds how fast the edge spreads: shadow-map
 * widths per unit of depth, worked out from the light's real angular size.
 *
 * On Mars the Sun is 0.35° across, so an edge blurs by 6 mm for every metre
 * between the object and its shadow.
 */
import * as THREE from 'three';

const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
const from = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )');
const to = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )');
if (from > 0 && to > from && !chunk.includes('blockerSum')) {
  THREE.ShaderChunk.shadowmap_pars_fragment = `${chunk.slice(0, from)}#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
      float texel = 1. / shadowMapSize.x;
      float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      float reach = clamp(shadowCoord.z * shadowRadius * .5, 1.5 * texel, 48. * texel);
      float blockerSum = 0., blockers = 0.;
      for (int i = 0; i < 9; i++) {
        float a = turn + float(i) * 2.399963; vec2 q = vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 9.) * reach;
        float d = unpackRGBAToDepth(texture2D(shadowMap, shadowCoord.xy + q));
        if (d < shadowCoord.z) { blockerSum += d; blockers += 1.; }
      }
      if (blockers > .5) {
        float spread = clamp((shadowCoord.z - blockerSum / blockers) * shadowRadius * .5, 1.1 * texel, reach), lit = 0.;
        for (int i = 0; i < 15; i++) { float a = turn + float(i) * 2.399963; lit += texture2DCompare(shadowMap, shadowCoord.xy + vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 15.) * spread, shadowCoord.z); }
        shadow = lit / 15.;
      }
    ${chunk.slice(to)}`;
}

/** Shadow softness for the Sun at a distance [AU] with an orthographic shadow camera. */
export function sunSoftness(shadowCamera, distanceAu) {
  const spread = 2 * Math.tan(0.004652 / distanceAu);
  return (
    ((shadowCamera.far - shadowCamera.near) * spread) / (shadowCamera.right - shadowCamera.left)
  );
}
