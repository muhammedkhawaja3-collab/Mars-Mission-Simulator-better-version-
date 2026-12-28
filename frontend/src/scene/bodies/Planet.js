/**
 * Mars and Earth, seen from space, from the air or from the ground.
 *
 * Each planet is ray-traced in one shader: the ground from real maps, the air
 * from the scattering code in glsl.js. Because the horizon is computed and not
 * built from triangles, it stays perfectly round at any distance.
 *
 * Frame: scene axes are whatever the caller uses (J2000 equatorial in space,
 * east-north-up on the ground); setPose() supplies the rotation to the planet's
 * own latitude and longitude. Lengths are km; the camera sits at the origin.
 */
import * as THREE from 'three';
import { ATMOSPHERE, NOISE } from '../core/glsl.js';
import { MAP_INK } from '../core/mapInk.js';
import { noiseVolume } from '../core/noise3d.js';
import { CLOUDS } from './clouds.js';

/** Physical settings. Betas per km; see glsl.js for what each one does. */
export const PLANETS = Object.freeze({
  mars: Object.freeze({
    radius: 3389.5,
    top: 3389.5 + 95,
    betaR: [0.00017, 0.0004, 0.001],
    hR: 11.1, // thin CO₂
    // Suspended dust: optical depth ≈ 0.45 over an 11 km scale height. It absorbs
    // blue more than red (Tomasko et al. 1999), and scatters blue light more
    // tightly forward, which is what makes Martian sunsets blue around the Sun.
    betaM: [0.0394, 0.0322, 0.0252],
    betaMe: [0.0405, 0.0397, 0.0385],
    hM: 11.1,
    mieG: [0.54, 0.645, 0.79],
    betaO: [0, 0, 0],
    multi: [1.3, 0.92, 0.72],
  }),
  earth: Object.freeze({
    radius: 6371,
    top: 6371 + 90,
    betaR: [0.0058, 0.01356, 0.0331],
    hR: 8,
    betaM: [0.004, 0.004, 0.004],
    betaMe: [0.0044, 0.0044, 0.0044],
    hM: 1.2,
    mieG: [0.76, 0.76, 0.76],
    betaO: [0.00065, 0.00188, 0.00008],
    multi: [0.9, 0.9, 0.9],
  }),
});

const VERT = /* glsl */ `
out vec3 vDir;
void main(){ vec4 w = modelMatrix * vec4(position, 1.); vDir = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = 0.; }
`;

const FRAG = /* glsl */ `
precision highp float; precision highp sampler2D;
in vec3 vDir; out vec4 fragColor;
uniform vec3 uCam; uniform float uCamAlt; uniform mat3 uToBody;
uniform sampler2D tColor, tRelief; uniform vec2 uMapSize; uniform float uReliefGain, uTime, uPixel, uSurface; uniform vec4 uHole;
#ifdef EARTH
uniform sampler2D tNight, tClouds, tWater;
#endif
${NOISE} ${ATMOSPHERE}

vec2 lonLat(vec3 n){ return vec2(atan(n.y, n.x) / 6.2831853 + .5, asin(clamp(n.z, -1., 1.)) / 3.14159265 + .5); }
/** Equirectangular lookup without the seam at 180° longitude. */
vec4 globe(sampler2D t, vec2 uv, vec2 dx, vec2 dy){ return textureGrad(t, uv, dx, dy); }
vec2 unwrap(vec2 d){ return vec2(d.x - round(d.x), d.y); }
#ifdef EARTH
${CLOUDS}
#endif
#ifdef MAP
uniform sampler2D tHeight;
${MAP_INK}
#endif

void main(){
  vec3 d = normalize(vDir), o = uCam, sun = uSunDir;
  float b = dot(o, d), c = uCamAlt * (2. * uRadius + uCamAlt), h = b*b - c;
  float tg = (h > 0. && b < 0.) ? c / (-b + sqrt(h)) : -1.;
  vec2 shell = raySphere(o, d, uTop);
  float t0 = max(shell.x, 0.), t1 = shell.y;
  bool miss = shell.x > shell.y || t1 < 0.;
  vec3 ground = vec3(0.);
  float jitter = hash12(gl_FragCoord.xy);
  // Surface coordinates are needed for derivatives even where the ray misses.
  vec3 p = o + d * max(tg, 0.), n = normalize(p), nb = uToBody * n;
  vec2 uv = lonLat(nb), dx = unwrap(dFdx(uv)), dy = unwrap(dFdy(uv));
  if (tg > 0. && miss == false) {
    t1 = tg;
    vec3 east = normalize(cross(vec3(0., 0., 1.), nb) + vec3(1e-6)), north = cross(nb, east);
    float foot = max(length(dx * uMapSize), length(dy * uMapSize)); // texels per pixel
    vec3 nrm = nb; float mu0g = dot(n, sun);
    float cosV = max(.03, -dot(n, d));
    vec3 S = sunTransmittance(n * (uRadius + .1), sun);
#ifdef MARS
    vec3 rel = globe(tRelief, uv, dx, dy).rgb * 2. - 1.;
    vec2 slope = sign(rel.rg) * rel.rg * rel.rg * .5;
    vec3 albedo = globe(tColor, uv, dx, dy).rgb;
    // Below the map's 1–3 km resolution: seeded noise, so close passes stay crisp.
    float detail = smoothstep(.9, .12, foot);
    if (detail > 0.) {
      vec3 q = nb * uRadius; float f = .16, e = .12 / f * max(.25, foot);
      float n0 = fbm3(q * f, 7), nx = fbm3((q + east * e) * f, 7), ny = fbm3((q + north * e) * f, 7);
      float rough = .4 + .9 * smoothstep(.0, .12, length(slope)); // rugged ground stays rugged, plains stay smooth
      slope += vec2(nx - n0, ny - n0) / e * 1.5 * detail * rough;
      albedo *= 1. + (n0 - .47) * .85 * detail;
    }
#ifdef MAP
    float km_ = globe(tHeight, uv, dx, dy).r; vec2 deg = (uv - .5) * vec2(360., 180.);
    albedo = inked(albedo, km_, length(vec2(dFdx(km_), dFdy(km_))), deg, vec2(length(vec2(dx.x, dy.x)) * 360., length(vec2(dx.y, dy.y)) * 180.));
#endif
    slope /= 1. + 1.4 * length(slope); // no slope on Mars is a wall at this scale
    nrm = normalize(nb - (east * slope.x + north * slope.y) * uReliefGain);
    vec3 sb = uToBody * sun; float mu0 = max(0., dot(nrm, sb));
    mu0 *= smoothstep(-.04, .05, mu0g);
    // Dusty ground scatters back towards the light: half Lambert, half Lommel–Seeliger.
    float refl = mix(mu0, 2. * mu0 / (mu0 + cosV + .02), .5);
    vec3 amb = vec3(.05, .037, .027) * smoothstep(-.15, .3, mu0g);
    ground = albedo * vec3(1.05, .985, .94) * uSunLight * .3183 * (refl * S + amb);
#endif
#ifdef EARTH
    vec3 albedo = globe(tColor, uv, dx, dy).rgb;
    float water = globe(tWater, uv, dx, dy).r;
    vec3 q = nb * uRadius, sb = uToBody * sun; float km = max(length(dFdx(p)), length(dFdy(p)));
    float detail = smoothstep(.5, .06, foot * .5);
    // Below the map's 10 km resolution: crisper coastlines and uneven land, from seeded noise.
    float land = 1. - water, rugged = 0., hillLight = 1.;
    if (detail > 0. && land > .03) {
      rugged = fbm3(q * .075 + 40., 6) - .47;
      water = mix(water, smoothstep(.36, .64, water + rugged * .8), detail); land = 1. - water;
      albedo *= 1. + rugged * .75 * detail * land;
      // Hills and valleys too small for the map, lit from the side.
      vec2 l1 = vec2(max(0., log2(km * 64. / 21.)), max(0., log2(km * 64. / 5.3))); float hh = textureLod(tNoise, q / 21., l1.x).g + .45 * textureLod(tNoise, q / 5.3, l1.y).r, eh = max(.35, km * 1.3);
      vec2 gl = vec2(textureLod(tNoise, (q + east * eh) / 21., l1.x).g + .45 * textureLod(tNoise, (q + east * eh) / 5.3, l1.y).r, textureLod(tNoise, (q + north * eh) / 21., l1.x).g + .45 * textureLod(tNoise, (q + north * eh) / 5.3, l1.y).r) - hh;
      float wild = smoothstep(.40, .62, textureLod(tNoise, q / 310., 0.).g); hillLight = 1. - dot(gl / eh, vec2(dot(sb, east), dot(sb, north))) * (.45 + 1.3 * wild) * detail * land / max(.35, mu0g); hillLight = clamp(hillLight, .4, 1.6); albedo *= 1. + (hh - .75) * (.25 + .35 * wild) * detail * land;
    }
    // Clouds: step down the line of sight until it meets their tops.
    vec2 drift = vec2(uTime * 2e-6, 0.); vec3 db = uToBody * d; float steep = max(.10, cosV); Cloud cl = Cloud(0., 0., 0., 0.);
    vec3 cq = q; vec2 cuv = uv + drift; float hitH = 0.;
    float relief = smoothstep(26., 5., km);
#if CLOUD_STEPS > 1
    if (relief > 0.) {
      float top = 9.5, prevGap = 9., stepH = top / float(CLOUD_STEPS); vec3 back = db / steep; Cloud was = cl;
      for (int i = 0; i < CLOUD_STEPS; i++) {
        float level = top - stepH * (float(i) + .5 + .5 * (jitter - .5)); vec3 g = q - back * level; vec3 gn = normalize(g); vec2 gu = lonLat(gn); gu.x = uv.x + unwrap(gu - uv).x;
        cl = cloudAt(gn * uRadius, gu + drift, dx, dy, km); float gap = level - cl.height;
        if (gap < 0. || i == CLOUD_STEPS - 1) { float k = i == 0 ? 1. : clamp(prevGap / max(1e-3, prevGap - gap), 0., 1.); hitH = level + stepH * (1. - k); cq = gn * uRadius; cuv = gu + drift; break; }
        prevGap = gap;
      }
    } else
#endif
    cl = cloudAt(q, cuv, dx, dy, km);
    // Light on the tops: their slope, and what stands between them and the Sun.
    float e = max(km * 1.5, .22); vec3 slopeN = nb; float lit_ = 1., sunUp = max(.05, mu0g), ground_ = 1.;
#if CLOUD_STEPS > 1
    if (relief > 0. && cl.cover > .01) {
      vec2 de = vec2(e / uRadius / 6.2831853 / max(.2, cos((uv.y - .5) * 3.14159)), 0.), dn = vec2(0., e / uRadius / 3.14159265);
      float hx = cloudAt(cq + east * e, cuv + de, dx, dy, km).height, hy = cloudAt(cq + north * e, cuv + dn, dx, dy, km).height; vec2 gr = vec2(hx - cl.height, hy - cl.height) / e; gr *= 1.5; gr /= 1. + .5 * length(gr); slopeN = normalize(nb - (east * gr.x + north * gr.y) * relief);
    }
    if (relief > 0. && mu0g > -.02) {
      vec3 along = normalize(sb - nb * dot(sb, nb) + 1e-6); float rise = sunUp / sqrt(max(1e-3, 1. - sunUp * sunUp)); vec2 toUv = vec2(dot(along, east) / 6.2831853 / max(.2, cos((uv.y - .5) * 3.14159)), dot(along, north) / 3.14159265) / uRadius;
      float s0 = 0., s1 = 0.;
      for (int i = 0; i < 4; i++) { float t = (float(i) + .35 + .4 * jitter) / 4.; float up = 8.5 * t * t + .25, run = min(up / rise, 60.); Cloud k = cloudAt(q + along * run, uv + drift + toUv * run, dx, dy, max(km, run * .12)); s0 = max(s0, k.cover * smoothstep(-.6, 1.2, k.height - up)); float run2 = run * .55; Cloud j = cloudAt(cq + along * run2, cuv + toUv * run2, dx, dy, max(km, run2 * .15)); s1 = max(s1, smoothstep(.0, 2.6, j.height - cl.height - run2 * rise)); }
      ground_ = 1. - s0 * .80 * relief; lit_ = 1. - s1 * .62 * relief;
    } else
#endif
    { vec2 toSun = vec2(dot(sb, east) / max(.2, cos((uv.y - .5) * 3.14159)), dot(sb, north)) * 5. / uRadius / max(.15, mu0g); ground_ = 1. - .62 * cloudAt(q, cuv + toSun / vec2(6.2831853, 3.14159265), dx, dy, km).cover; }
    float mu0 = max(0., mu0g), top_ = max(0., dot(slopeN, sb)) * smoothstep(-.03, .06, mu0g);
    albedo = mix(pow(albedo, vec3(1.08)) * 1.05, vec3(.012, .032, .075), water * .8);
    vec3 lit = albedo * mu0 * ground_ * hillLight;
    // Sun glint on the sea: GGX with a wind-roughened surface.
    vec3 H = normalize(sun - d); float nh = max(0., dot(n, H)), a2 = mix(.06, .028, detail); a2 *= a2;
    if (detail > 0.) nh *= 1. - .004 * fbm3(q * .9, 4) * detail;
    float D = a2 / (3.14159 * pow(nh*nh*(a2 - 1.) + 1., 2.)), F = .02 + .98 * pow(1. - max(0., -dot(d, H)), 5.);
    lit += water * D * F * mu0 * .25 / max(.12, cosV) * .8 * mix(1., ground_, .7);
    // Blue light scattered out of the beam still reaches the ground from the sky, so daylight stays white; only near sunset does it redden.
    float high = smoothstep(.02, .38, mu0g); S = mix(S, vec3(dot(S, vec3(.3333))) * 1.12, .72 * high);
    vec3 Sc = sunTransmittance(n * (uRadius + 9.), sun); Sc = mix(Sc, vec3(1.), .8 * high); // cloud tops sit above most of the air
    // Thick cloud is bright and white; thin edges let the sea through. Light bounces about inside, so shaded sides stay pale blue-grey.
    float dense = (.62 + .38 * smoothstep(.2, 6., cl.height)) * clamp(.93 + cl.lump * 1.15, .62, 1.06), day = smoothstep(-.08, .1, mu0g);
    vec3 cloudLit = (vec3(1., .985, .96) * (top_ * .92 + mu0 * .08) * lit_ * dense + vec3(.60, .72, .92) * .13 * day * (.35 + mu0)) * Sc;
    vec3 veilLit = vec3(.93, .96, 1.) * (mu0 * .85 + .06 * day) * Sc; float thin = cl.veil * (1. - cl.cover);
    ground = mix(mix(lit * S, veilLit * 1.1, thin * .75), cloudLit * 1.06, cl.cover) * uSunLight * .62;
    float all_ = clamp(cl.cover + thin * .8, 0., 1.);
    ground += mix(albedo * .35 + .004, vec3(.62, .68, .8) * (.25 + .75 * max(0., dot(slopeN, normalize(nb + east * .7)))) * dense, all_) * vec3(.55, .72, 1.) * .055 * smoothstep(.02, -.12, mu0g);   // moonlight
    // City lights, hidden by cloud and by daylight; storms flash.
    float dusk = smoothstep(.05, -.12, mu0g); vec3 night = globe(tNight, uv, dx, dy).rgb; night = pow(night, vec3(1.9)) * vec3(1.25, .98, .62);
    ground += night * 3.6 * dusk * (1. - all_ * .82);
    if (dusk > 0. && cl.height > 2.5) ground += vec3(.62, .72, 1.) * 2.6 * dusk * lightning(cq, smoothstep(2.5, 6., cl.height) * smoothstep(.75, .35, abs(nb.z)));
#endif
    if (uHole.w > 0. && length(p - uHole.xyz) < uHole.w) ground = vec3(0.);
    ground *= uSurface;
  }
  vec3 T = vec3(1.), L = vec3(0.);
  if (!miss) L = scatter(o, d, t0, t1, sun, STEPS, jitter, T);
  // Night glow: a thin green-grey layer of excited oxygen near 95 km on Earth.
#ifdef EARTH
  if (!miss) { float bmin = tg > 0. ? 0. : length(o - d * b * step(b, 0.)); float air = exp(-pow((bmin - uRadius - 92.) / 5., 2.)) + .35 * exp(-max(0., bmin - uRadius - 4.) / 16.) * step(uRadius, bmin);
    float dark = smoothstep(.1, -.12, dot(normalize(o + d * max(0., -b)), sun)); L += vec3(.34, .62, .34) * .030 * air * mix(.12, 1., dark); L += aurora(o, d, tg, sun, jitter, length(fwidth(vDir)) / length(vDir)) * uSunLight.x; }
#endif
  float opacity = miss ? 0. : (tg > 0. ? 1. : 1. - dot(T, vec3(.3333)));
  fragColor = vec4(ground * T + L, opacity);
}
`;

const v3 = (a) => new THREE.Vector3(...a);

export class Planet {
  /**
   * @param {'mars'|'earth'} id
   * @param {import('../core/quality.js').TIERS['low']} tier
   * @param {{map?: boolean}} [o] map: can show height colours, contour lines and a grid
   */
  constructor(id, tier, { map = false } = {}) {
    const P = PLANETS[id];
    this.id = id;
    this.radius = P.radius;
    this.tier = tier;
    const blank = new THREE.DataTexture(
      new Uint8Array(id === 'mars' ? [150, 118, 92, 255] : [20, 40, 80, 255]),
      1,
      1,
    );
    blank.colorSpace = THREE.SRGBColorSpace;
    blank.needsUpdate = true;
    const flat = new THREE.DataTexture(new Uint8Array([128, 128, 70, 255]), 1, 1);
    flat.needsUpdate = true;
    const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    black.needsUpdate = true;
    this.placeholders = [blank, flat, black];
    this.uniforms = {
      uCam: { value: new THREE.Vector3(0, 0, 1e4) },
      uCamAlt: { value: 1e3 },
      uToBody: { value: new THREE.Matrix3() },
      tColor: { value: blank },
      tRelief: { value: flat },
      tNight: { value: black },
      tClouds: { value: black },
      tWater: { value: black },
      uMapSize: { value: new THREE.Vector2(2048, 1024) },
      uReliefGain: { value: 1.9 },
      uTime: { value: 0 },
      /** Seconds on the viewer's clock, for flashes and curtains of light. */
      uClock: { value: 0 },
      tNoise: { value: null },
      uPixel: { value: 1 },
      uSurface: { value: 1 },
      uHole: { value: new THREE.Vector4(0, 0, 0, 0) },
      uRadius: { value: P.radius },
      uTop: { value: P.top },
      uBetaR: { value: v3(P.betaR) },
      uHR: { value: P.hR },
      uBetaM: { value: v3(P.betaM) },
      uBetaMe: { value: v3(P.betaMe) },
      uHM: { value: P.hM },
      uMieG: { value: v3(P.mieG) },
      uBetaO: { value: v3(P.betaO) },
      uMulti: { value: v3(P.multi) },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      uSunLight: { value: new THREE.Vector3(1, 1, 1) },
      ...(map && {
        tHeight: { value: black },
        uInk: { value: new THREE.Vector4(0, 0, 0, 1) },
        uSpan: { value: new THREE.Vector4(-8, 21, -8, 21) },
      }),
    };
    this.material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      defines: {
        [id.toUpperCase()]: 1,
        STEPS: tier.steps,
        CLOUD_STEPS: tier.clouds,
        ...(map && { MAP: 1 }),
      },
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), this.material);
    this.mesh.scale.setScalar(P.top * 1.03);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.level = 0;
  }

  /**
   * Loads maps: small ones first, then the best this device should use.
   * @param {import('../core/assets.js').Textures} textures
   */
  async load(textures, { best = true } = {}) {
    const u = this.uniforms;
    if (this.id === 'earth') u.tNoise.value ??= noiseVolume(textures.renderer);
    const set = (key, name, opts) =>
      textures.load(name, opts).then((t) => {
        u[key].value = t;
        return t;
      });
    const tier = async (size) => {
      if (this.id === 'mars') {
        await Promise.all([
          set('tColor', `mars_color_${size}.webp`, { srgb: true }),
          set('tRelief', `mars_relief_${Math.min(4096, size)}.jpg`),
        ]);
      } else {
        await Promise.all([
          set('tColor', `earth_day_${size}.webp`, { srgb: true }),
          set('tNight', `earth_night_${size}.webp`, { srgb: true }),
          set('tClouds', `earth_clouds_${size}.${size > 4096 ? 'webp' : 'jpg'}`, { gray: true }),
          set('tWater', 'earth_water_2048.jpg', { gray: true }),
        ]);
      }
      u.uMapSize.value.set(size, size / 2);
      this.level = size;
    };
    if (this.level < 2048) await tier(2048);
    if (best && this.tier.globe > this.level) await tier(this.tier.globe);
    return this;
  }

  /**
   * Places the planet for this frame.
   * @param {THREE.Vector3} center Planet centre relative to the camera [km, scene axes].
   * @param {number} altitude Camera height above the mean radius [km] (passed separately to keep precision).
   * @param {THREE.Matrix3} toBody Scene axes → planet axes (x to 0° longitude, z to the north pole).
   * @param {THREE.Vector3} sunDir Unit vector to the Sun.
   * @param {number} sunLight Sunlight strength (1 = at 1 AU).
   */
  setPose(center, altitude, toBody, sunDir, sunLight) {
    this.mesh.position.copy(center);
    this.uniforms.uCam.value.copy(center).negate();
    this.uniforms.uCamAlt.value = altitude;
    this.uniforms.uToBody.value.copy(toBody);
    this.uniforms.uSunDir.value.copy(sunDir);
    this.uniforms.uSunLight.value.setScalar(sunLight * 3.6);
  }

  /**
   * How dusty the air is, as optical depth looking straight up (Mars: ≈ 0.4 on a
   * typical clear day, > 1 in a storm). The colour map was photographed through
   * Mars' own haze, so views from orbit use less to avoid counting it twice.
   */
  setDust(opticalDepth) {
    const P = PLANETS[this.id];
    const k = opticalDepth / (P.betaMe[0] * P.hM);
    this.uniforms.uBetaM.value.set(...P.betaM).multiplyScalar(k);
    this.uniforms.uBetaMe.value.set(...P.betaMe).multiplyScalar(k);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.placeholders.forEach((t) => t.dispose());
  }
}
