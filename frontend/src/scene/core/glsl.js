/** GLSL shared by the scene shaders. */

/** Hashes, value noise, fractal noise and cell noise. */
export const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 hash33(vec3 p3){ p3 = fract(p3 * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y); }
float vnoise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i), hash13(i+vec3(1,0,0)), f.x), mix(hash13(i+vec3(0,1,0)), hash13(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i+vec3(0,0,1)), hash13(i+vec3(1,0,1)), f.x), mix(hash13(i+vec3(0,1,1)), hash13(i+vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec2 p, int n){ float a = .5, s = 0.; for(int i = 0; i < n; i++){ s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3; a *= .5; } return s; }
float fbm3(vec3 p, int n){ float a = .5, s = 0.; for(int i = 0; i < n; i++){ s += a * vnoise3(p); p = p * 2.03 + vec3(11.7, 5.1, 7.9); a *= .5; } return s; }
`;

/**
 * Single scattering in a planet's atmosphere, seen from anywhere (space, air or ground).
 *
 * Two layers, each falling off exponentially with height: gas (Rayleigh) and
 * dust or haze (Mie), plus an optional ozone band. Sunlight reaching each step
 * is dimmed with Schüler's approximation to the Chapman function ("An
 * Approximation to the Chapman Grazing-Incidence Function", GPU Pro 3), so
 * twilight and the long red path at the limb come out of the same formula.
 *
 * Lengths are km from the planet centre. Betas are per km.
 */
export const ATMOSPHERE = /* glsl */ `
uniform float uRadius;      // ground radius
uniform float uTop;         // top of the modelled air
uniform vec3  uBetaR; uniform float uHR;
uniform vec3  uBetaM; uniform vec3 uBetaMe; uniform float uHM; // Mie scattering, extinction
uniform vec3  uMieG;        // forward-scattering strength per colour
uniform vec3  uBetaO;       // ozone absorption (0 on Mars)
uniform vec3  uMulti;       // stand-in for light scattered more than once
uniform vec3  uSunDir;
uniform vec3  uSunLight;    // irradiance at this distance from the Sun

float chapman(float X, float h, float c){
  // X = radius / scale height, h = altitude / scale height, c = cos(zenith angle)
  float q = sqrt(1.5708 * (X + h));
  if (c >= 0.) return q / ((q - 1.) * c + 1.) * exp(-h);
  float x0 = sqrt(max(0., 1. - c*c)) * (X + h);
  float c0 = sqrt(1.5708 * x0);
  return min(1e4, 2. * c0 * exp(min(60., X - x0)) - q / (1. - (q - 1.) * c) * exp(-h));
}
/** Fraction of sunlight that survives to a point (0 in the planet's shadow). */
vec3 sunTransmittance(vec3 p, vec3 sun){
  float r = length(p), c = dot(p, sun) / r, alt = max(0., r - uRadius);
  if (c < 0.) { float b = r * sqrt(1. - c*c); if (b < uRadius - 0.02 * uHM) return vec3(0.); }
  vec3 tau = uBetaR * uHR * chapman(uRadius / uHR, alt / uHR, c) + uBetaMe * uHM * chapman(uRadius / uHM, alt / uHM, c);
  // Ozone: a thin shell near 25 km.
  float so = sqrt(max(1e-3, 1. - (1. - c*c) * pow(r / (uRadius + 25.), 2.)));
  tau += uBetaO * 15. * smoothstep(40., 10., alt) / so * (c < 0. ? 2. : 1.);
  return exp(-tau);
}
vec3 miePhase(float mu){
  vec3 g = uMieG, g2 = g*g;
  vec3 broad = (1. - g2) / (12.566 * pow(max(vec3(1e-4), 1. + g2 - 2.*g*mu), vec3(1.5)));
  return broad;
}
float rayleighPhase(float mu){ return .0596831 * (1. + mu*mu); }
/** Entry and exit distances of a ray through a sphere; x > y when it misses. */
vec2 raySphere(vec3 o, vec3 d, float R){
  float b = dot(o, d), c = dot(o, o) - R*R, h = b*b - c;
  if (h < 0.) return vec2(1e9, -1e9);
  h = sqrt(h); return vec2(-b - h, -b + h);
}
/** Light scattered towards the eye between tMin and tMax, and how much passes through. */
vec3 scatter(vec3 o, vec3 d, float tMin, float tMax, vec3 sun, int steps, float jitter, out vec3 T){
  T = vec3(1.);
  if (tMax <= tMin) return vec3(0.);
  float mu = dot(d, sun), pr = rayleighPhase(mu);
  vec3 pm = miePhase(mu), L = vec3(0.);
  float startAlt = length(o + d * tMin) - uRadius, endAlt = length(o + d * tMax) - uRadius;
  // Put the steps where the air is: bunch them towards the denser end.
  float k = startAlt < endAlt - 4. ? 2. : (startAlt > endAlt + 4. ? .55 : 1.);
  float prev = tMin;
  for (int i = 0; i < steps; i++) {
    float u = (float(i) + 1.) / float(steps);
    float t1 = tMin + (tMax - tMin) * pow(u, k);
    float dt = t1 - prev, t = prev + dt * (.5 + .16 * (jitter - .5)); prev = t1;
    vec3 p = o + d * t; float alt = max(0., length(p) - uRadius);
    float dr = exp(-alt / uHR), dm = exp(-alt / uHM);
    float oz = max(0., 1. - abs(alt - 25.) / 15.);
    vec3 ext = uBetaR * dr + uBetaMe * dm + uBetaO * oz;
    vec3 stepT = exp(-ext * dt);
    vec3 S = sunTransmittance(p, sun);
    vec3 src = (uBetaR * dr * pr + uBetaM * dm * pm) * S + (uBetaR * dr + uBetaM * dm) * uMulti * .0796 * smoothstep(-.12, .25, dot(p, sun) / length(p)) * sqrt(S);
    L += T * src * (1. - stepT) / max(ext, vec3(1e-7));
    T *= stepT;
  }
  return L * uSunLight;
}
`;

/** Fitted ACES filmic curve (S. Hill's fit of the RRT + ODT). */
export const ACES = /* glsl */ `
vec3 acesFilmic(vec3 c){
  const mat3 inM = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
  const mat3 outM = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  c = inM * c;
  c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081);
  return clamp(outM * c, 0., 1.);
}
`;

/** Vertex shader for a full-screen triangle. */
export const FULLSCREEN = /* glsl */ `
out vec2 vUv;
void main(){ vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(vUv * 2. - 1., 0., 1.); }
`;
