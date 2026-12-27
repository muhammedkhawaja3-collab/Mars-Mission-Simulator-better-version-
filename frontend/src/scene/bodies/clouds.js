/**
 * Earth's weather, for the planet shader.
 *
 * Where the clouds are comes from a real satellite picture, 5 km to a pixel. Up
 * close that is far too coarse, so noise breaks each patch into towers, holes and
 * wisps: closed decks stay closed, clear sky stays clear, and what lies between
 * becomes fields of small cumulus. The tops have height, so they shift against
 * the ground as the ship passes and throw shadows on the sea and on each other.
 */
export const CLOUDS = /* glsl */ `
uniform highp sampler3D tNoise; uniform float uClock;
struct Cloud { float cover, height, veil, lump; };       // 0–1, km, thin high haze 0–1, crest or hollow ±0.5
/** q: point on the sphere [km]; km: size of a pixel on the ground. */
Cloud cloudAt(vec3 q, vec2 uv, vec2 dx, vec2 dy, float km){
  float b = globe(tClouds, uv, dx, dy).r; Cloud c = Cloud(0., 0., 0., 0.); if (b < .012) return c;
  vec2 far = textureLod(tNoise, q / 173., max(0., log2(km * 64. / 173.))).rg - .5;
  q += far.g * 16. + far.r * 6.;
  vec2 n0 = textureLod(tNoise, q / 47., max(0., log2(km * 64. / 47.))).rg, n1 = textureLod(tNoise, q / 12.7 + .37, max(0., log2(km * 64. / 12.7))).rg, n2 = textureLod(tNoise, q / 3.7 + .71, max(0., log2(km * 64. / 3.7))).rg;
  float f = n0.r * .46 + n1.r * .34 + n2.r * .20 - .52;                       // around 0
  c.lump = f; float loose = smoothstep(.0, .22, b) * (1. - .62 * smoothstep(.45, .95, b)); // how broken the sky is here
  float x = b * 1.30 + f * 2.25 * loose - .03;
  c.cover = smoothstep(.26, .52, x);
  c.height = c.cover * (1.1 + 7.4 * b * b + (f + .1) * (2.2 + 3.2 * b));
  c.veil = smoothstep(.05, .7, b) * clamp(.62 + (n0.g - .5) * 1.9 + (n1.g - .5) * .9, 0., 1.) * .5;
  // From far away the picture itself is sharp enough: its greys are clouds too small to see one by one.
  float off_ = smoothstep(3.5, 11., km); c.cover = mix(c.cover, smoothstep(.03, .92, b), off_); c.height = mix(c.height, 8. * b * b, off_); c.veil *= 1. - off_;
  return c;
}
/** Flashes inside thunderstorms on the night side: x = brightness, seen through the cloud. */
float lightning(vec3 q, float storm){
  float s = 0.;
  for (int k = 0; k < 2; k++) {
    vec3 g = q / 260. + float(k) * 13.7, i = floor(g); float beat = uClock * (1.1 + .7 * float(k)), n = floor(beat), h = hash13(i + n * 7.13); if (h < .90) continue;
    vec3 at = .25 + .5 * hash33(i * 1.3 + n); float t = fract(beat), fork = exp(-t * 9.) + .7 * exp(-abs(t - .22) * 30.) + .4 * exp(-abs(t - .34) * 40.);
    s += fork * exp(-dot(g - i - at, g - i - at) * 95.);
  }
  return s * storm;
}
/** Glow of the northern and southern lights along a ray: curtains between 95 and 250 km around the magnetic poles. */
vec3 aurora(vec3 o, vec3 d, float tMax, vec3 sun, float jitter, float pix){
  vec2 s = raySphere(o, d, uRadius + 260.), g = raySphere(o, d, uRadius + 95.); if (s.x > s.y || s.y < 0.) return vec3(0.);
  float a = max(0., s.x), b = min(tMax > 0. ? tMax : 1e9, s.y); if (g.x < g.y && g.x > a) b = min(b, g.x + 1.); if (b <= a) return vec3(0.);
  const vec3 pole = vec3(.0475, -.1526, .9871); vec3 sum = vec3(0.); float dt = (b - a) / 14.;
  for (int i = 0; i < 14; i++) {
    vec3 p = o + d * (a + dt * (float(i) + jitter)); float r = length(p); vec3 n = uToBody * (p / r); float m = abs(dot(n, pole)), alt = r - uRadius;
    float ring = exp(-pow((acos(min(1., m)) - .37) / .045, 2.)); if (ring < .02) continue;
    vec3 e = normalize(cross(pole, n)); float lon = atan(dot(n, vec3(.9546, .2979, 0.)), dot(n, vec3(-.2941, .9423, .1598)));
    float colat = acos(min(1., m)), lod = log2(max(1e-3, pix * (a + dt * float(i)))), curtain = 0.; float ray = textureLod(tNoise, vec3(lon * 19., uClock * .011, .3), max(0., lod - .7)).g;
    for (int k = 0; k < 2; k++) { float bend = textureLod(tNoise, vec3(lon * 1.9, float(k) * .37 + uClock * .0021, uClock * .0013), 0.).g; curtain += exp(-pow((colat - .335 - .045 * float(k) - .13 * (bend - .5)) / .0085, 2.)) * (1. - .35 * float(k)); }
    curtain = (curtain + .06) * (.30 + 1.4 * smoothstep(.34, .72, ray)); float dark = smoothstep(.06, -.16, dot(p / r, sun));
    float low = exp(-pow((alt - 112.) / 16., 2.)), high = exp(-pow((alt - 205.) / 45., 2.)); sum += ring * curtain * dark * (vec3(.12, 1., .34) * low + vec3(.85, .10, .16) * high * .30 + vec3(.45, .15, .9) * exp(-pow((alt - 97.) / 5., 2.)) * .35) * dt;
  }
  return sum * .00085;
}
`;
