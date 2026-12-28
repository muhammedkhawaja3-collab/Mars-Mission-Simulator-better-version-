/**
 * From scene to screen.
 *
 *   layers → HDR buffer → ambient occlusion + volumetric light → bloom → exposure,
 *   ACES filmic tone mapping, colour grade, vignette, grain → display
 *
 * Scenes are drawn in linear light with real brightness ratios, so the Sun and
 * engine flames are far brighter than white. Bloom comes from that brightness
 * alone (nothing is told to glow), and ACES rolls it off the way film does.
 */
import * as THREE from 'three';
import { ACES, FULLSCREEN, NOISE } from './glsl.js';

/** One triangle that covers the screen. Each pipeline has its own: a shared one would keep every old renderer alive. */
function triangle() {
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); // positions come from gl_VertexID
  tri.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return tri;
}

const pass = (fragmentShader, uniforms, extra = {}) =>
  new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: FULLSCREEN,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    ...extra,
  });

const U = (value) => ({ value });

/** Neutral grade; scenes override what they need. */
export const NEUTRAL_GRADE = Object.freeze({
  exposure: 1,
  bloom: 0.05,
  saturation: 1,
  contrast: 1,
  lift: [0, 0, 0],
  gamma: [1, 1, 1],
  gain: [1, 1, 1],
  vignette: 0.22,
  grain: 0.012,
});

const DOWN = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tSrc; uniform vec2 uTexel; uniform bool uFirst;
vec3 s(vec2 d){ vec3 c = texture(tSrc, vUv + d * uTexel).rgb; return min(c, vec3(6e3)); }
float w(vec3 c){ return uFirst ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }
void main(){
  vec3 a=s(vec2(-2,2)),b=s(vec2(0,2)),c=s(vec2(2,2)),d=s(vec2(-2,0)),e=s(vec2(0)),f=s(vec2(2,0)),g=s(vec2(-2,-2)),h=s(vec2(0,-2)),i=s(vec2(2,-2));
  vec3 j=s(vec2(-1,1)),k=s(vec2(1,1)),l=s(vec2(-1,-1)),m=s(vec2(1,-1));
  vec3 q0=(j+k+l+m)*.25, q1=(a+b+d+e)*.25, q2=(b+c+e+f)*.25, q3=(d+e+g+h)*.25, q4=(e+f+h+i)*.25;
  float w0=.5*w(q0), w1=.125*w(q1), w2=.125*w(q2), w3=.125*w(q3), w4=.125*w(q4);
  o = vec4((q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4), 1.);
}`;
const UP = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tSrc, tBase; uniform vec2 uTexel; uniform float uMix;
void main(){
  vec3 c = texture(tSrc, vUv).rgb * 4.;
  c += (texture(tSrc, vUv+uTexel*vec2(-1,0)).rgb+texture(tSrc, vUv+uTexel*vec2(1,0)).rgb+texture(tSrc, vUv+uTexel*vec2(0,-1)).rgb+texture(tSrc, vUv+uTexel*vec2(0,1)).rgb)*2.;
  c += texture(tSrc, vUv+uTexel*vec2(-1,-1)).rgb+texture(tSrc, vUv+uTexel*vec2(1,-1)).rgb+texture(tSrc, vUv+uTexel*vec2(-1,1)).rgb+texture(tSrc, vUv+uTexel*vec2(1,1)).rgb;
  o = vec4(mix(texture(tBase, vUv).rgb, c / 16., uMix), 1.);
}`;
const AO = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
uniform highp sampler2D tDepth; uniform mat4 uProjInv, uProj; uniform vec2 uTexel; uniform float uRadius, uFar; ${NOISE}
vec3 pos(vec2 uv){ float d = texture(tDepth, uv).r; vec4 p = uProjInv * vec4(vec3(uv, d) * 2. - 1., 1.); return p.xyz / p.w; }
void main(){
  float d = texture(tDepth, vUv).r; if (d >= 1.) { o = vec4(1.); return; }
  vec3 p = pos(vUv); if (-p.z > uFar) { o = vec4(1.); return; }
  vec3 r = pos(vUv + vec2(uTexel.x, 0.)) - p, l = p - pos(vUv - vec2(uTexel.x, 0.));
  vec3 u = pos(vUv + vec2(0., uTexel.y)) - p, b = p - pos(vUv - vec2(0., uTexel.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
  float screenR = min(.18, uRadius * uProj[1][1] * .5 / -p.z), a0 = hash12(gl_FragCoord.xy) * 6.2832, occ = 0.;
  const int N = 14;
  for (int i = 0; i < N; i++) {
    float t = (float(i) + .5) / float(N), a = a0 + t * 6.2832 * 5.;
    vec3 q = pos(vUv + vec2(cos(a) * uTexel.x / uTexel.y, sin(a)) * screenR * t) - p;
    float vv = dot(q, q), vn = dot(q, n) - (.01 + .0035 * -p.z);
    float f = max(0., uRadius * uRadius - vv);
    occ += f * f * f * max(0., vn / (vv + .0004 * uRadius));
  }
  float ao = max(0., 1. - occ * 5. / (pow(uRadius, 6.) * float(N)) * uRadius);
  o = vec4(mix(ao, 1., smoothstep(uFar * .6, uFar, -p.z)));
}`;
const AO_BLUR = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tSrc; uniform highp sampler2D tDepth; uniform vec2 uDir; uniform float uNear, uFarP;
float lin(float d){ return uNear * uFarP / (uFarP - d * (uFarP - uNear)); }
void main(){
  float c = lin(texture(tDepth, vUv).r), s = 0., w = 0.;
  for (int i = -3; i <= 3; i++) { vec2 q = vUv + uDir * float(i) * 1.5; float d = lin(texture(tDepth, q).r); float k = exp(-float(i*i) * .14) * step(abs(d - c), .04 * c + .02); s += texture(tSrc, q).r * k; w += k; }
  o = vec4(s / max(w, 1e-4));
}`;
const COMPOSITE = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D tHdr, tAo, tVol; uniform highp sampler2D tDepth; uniform float uAo, uNear, uFarP; uniform bool uHasAo, uHasVol;
float lin(float d){ return uNear * uFarP / (uFarP - d * (uFarP - uNear)); }
/** The half-size light volume, smoothed but not across edges, so nothing gets a halo. */
vec4 volume(){
  vec2 size = vec2(textureSize(tVol, 0)), at = vUv * size; ivec2 b = ivec2(at); float z = lin(texture(tDepth, vUv).r), w = 0.; vec4 v = vec4(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(b + ivec2(x, y), ivec2(0), ivec2(size) - 1); vec2 r = vec2(q) + .5 - at;
    float k = exp(-dot(r, r) * .55 - abs(lin(texture(tDepth, (vec2(q) + .5) / size).r) - z) / (.05 * z + .1)) + 1e-5; v += texelFetch(tVol, q, 0) * k; w += k;
  }
  return v / w;
}
void main(){
  vec3 c = texture(tHdr, vUv).rgb;
  if (uHasAo) { float a = mix(1., texture(tAo, vUv).r, uAo); vec3 k = clamp(c, 0., 1.); c *= mix(vec3(a), pow(vec3(a), vec3(.8, .95, 1.1)), .5); }
  if (uHasVol) { vec4 v = volume(); c = c * v.a + v.rgb; }
  o = vec4(c, 1.);
}`;
const FINAL = /* glsl */ `
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D tHdr, tBloom; uniform float uExposure, uBloom, uSat, uContrast, uVignette, uGrain, uTime, uFade, uAspect;
uniform vec3 uLift, uGamma, uGain; ${NOISE} ${ACES}
void main(){
  vec2 q = vUv - .5;
  vec3 c = texture(tHdr, vUv).rgb;
  c = mix(c, texture(tBloom, vUv).rgb, uBloom);
  float r2 = dot(q * vec2(min(uAspect, 1.6), 1.), q * vec2(min(uAspect, 1.6), 1.));
  c *= 1. - uVignette * smoothstep(.08, .85, r2 * 1.6);
  c = acesFilmic(max(c, 0.) * uExposure);
  c = pow(max(c * uGain + uLift * (1. - c), 0.), 1. / uGamma);          // lift, gamma, gain
  float y = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(y), c, uSat);
  c = clamp(mix(vec3(.18), c, uContrast), 0., 1.);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  float g = hash12(gl_FragCoord.xy + fract(uTime * 7.13) * 911.) - .5;
  c += g * uGrain * (1. - .6 * y) + (hash12(gl_FragCoord.yx + 3.7) - .5) / 255.;  // film grain, then dither against banding
  o = vec4(c * uFade, 1.);
}`;

export class Pipeline {
  constructor(renderer, tier) {
    this.renderer = renderer;
    this.tier = tier;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(triangle(), null);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.down = pass(DOWN, { tSrc: U(null), uTexel: U(new THREE.Vector2()), uFirst: U(true) });
    this.up = pass(UP, {
      tSrc: U(null),
      tBase: U(null),
      uTexel: U(new THREE.Vector2()),
      uMix: U(0.6),
    });
    this.ao = pass(AO, {
      tDepth: U(null),
      uProjInv: U(new THREE.Matrix4()),
      uProj: U(new THREE.Matrix4()),
      uTexel: U(new THREE.Vector2()),
      uRadius: U(1),
      uFar: U(200),
    });
    this.aoBlur = pass(AO_BLUR, {
      tSrc: U(null),
      tDepth: U(null),
      uDir: U(new THREE.Vector2()),
      uNear: U(0.1),
      uFarP: U(100),
    });
    this.composite = pass(COMPOSITE, {
      tHdr: U(null),
      tAo: U(null),
      tVol: U(null),
      tDepth: U(null),
      uNear: U(0.1),
      uFarP: U(100),
      uAo: U(1),
      uHasAo: U(false),
      uHasVol: U(false),
    });
    this.final = pass(FINAL, {
      tHdr: U(null),
      tBloom: U(null),
      uExposure: U(1),
      uBloom: U(0.05),
      uSat: U(1),
      uContrast: U(1),
      uVignette: U(0.2),
      uGrain: U(0.01),
      uTime: U(0),
      uFade: U(1),
      uAspect: U(1.6),
      uLift: U(new THREE.Vector3()),
      uGamma: U(new THREE.Vector3(1, 1, 1)),
      uGain: U(new THREE.Vector3(1, 1, 1)),
    });
    this.mips = [];
  }

  setSize(width, height) {
    if (this.width === width && this.height === height) return;
    this.disposeTargets();
    this.width = width;
    this.height = height;
    const half = {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    };
    const depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
    this.hdr = new THREE.WebGLRenderTarget(width, height, {
      ...half,
      depthBuffer: true,
      samples: this.tier.samples,
      depthTexture,
    });
    this.comp = new THREE.WebGLRenderTarget(width, height, half);
    if (this.tier.ao) {
      const w = Math.ceil(width / 2);
      const h = Math.ceil(height / 2);
      const r8 = {
        format: THREE.RedFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      };
      this.aoA = new THREE.WebGLRenderTarget(w, h, r8);
      this.aoB = new THREE.WebGLRenderTarget(w, h, r8);
    }
    let w = width;
    let h = height;
    for (let i = 0; i < this.tier.bloomMips; i++) {
      w = Math.max(2, Math.floor(w / 2));
      h = Math.max(2, Math.floor(h / 2));
      this.mips.push({
        down: new THREE.WebGLRenderTarget(w, h, half),
        up: new THREE.WebGLRenderTarget(w, h, half),
      });
    }
  }

  draw(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Draws one frame.
   * @param {Array<{scene:THREE.Scene, camera:THREE.Camera}>} layers Back to front; each starts with a fresh depth buffer.
   * @param {object} look Grade plus {ao?: {radius, far, strength}, volumetric?: (depthTexture) => THREE.Texture, time, fade}
   */
  render(layers, look, target = null) {
    const { renderer } = this;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.hdr);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    layers.forEach(({ scene, camera }, i) => {
      if (i > 0) renderer.clearDepth();
      renderer.render(scene, camera);
    });
    let source = this.hdr.texture;
    const near = layers[layers.length - 1].camera;
    const useAo = Boolean(look.ao && this.tier.ao);
    const volume = look.volumetric?.(this.hdr.depthTexture, near) ?? null;
    if (useAo) this.renderAo(near, look.ao);
    if (useAo || volume) {
      const u = this.composite.uniforms;
      u.tHdr.value = source;
      u.uHasAo.value = useAo;
      u.tAo.value = useAo ? this.aoA.texture : null;
      u.uAo.value = look.ao?.strength ?? 1;
      u.uHasVol.value = Boolean(volume);
      u.tVol.value = volume;
      u.tDepth.value = this.hdr.depthTexture;
      u.uNear.value = near.near;
      u.uFarP.value = near.far;
      this.draw(this.composite, this.comp);
      source = this.comp.texture;
    }
    const bloom = this.renderBloom(source);
    const f = this.final.uniforms;
    f.tHdr.value = source;
    f.tBloom.value = bloom;
    f.uExposure.value = look.exposure ?? 1;
    f.uBloom.value = look.bloom ?? 0.05;
    f.uSat.value = look.saturation ?? 1;
    f.uContrast.value = look.contrast ?? 1;
    f.uVignette.value = look.vignette ?? 0.2;
    f.uGrain.value = look.grain ?? 0.01;
    f.uTime.value = look.time ?? 0;
    f.uFade.value = look.fade ?? 1;
    f.uAspect.value = this.width / this.height;
    f.uLift.value.fromArray(look.lift ?? NEUTRAL_GRADE.lift);
    f.uGamma.value.fromArray(look.gamma ?? NEUTRAL_GRADE.gamma);
    f.uGain.value.fromArray(look.gain ?? NEUTRAL_GRADE.gain);
    this.draw(this.final, target);
    renderer.setRenderTarget(null);
  }

  renderAo(camera, { radius = 1, far = 200 }) {
    const a = this.ao.uniforms;
    a.tDepth.value = this.hdr.depthTexture;
    a.uProj.value.copy(camera.projectionMatrix);
    a.uProjInv.value.copy(camera.projectionMatrixInverse);
    a.uTexel.value.set(1 / this.width, 1 / this.height);
    a.uRadius.value = radius;
    a.uFar.value = far;
    this.draw(this.ao, this.aoA);
    const b = this.aoBlur.uniforms;
    b.tDepth.value = this.hdr.depthTexture;
    b.uNear.value = camera.near;
    b.uFarP.value = camera.far;
    b.tSrc.value = this.aoA.texture;
    b.uDir.value.set(2 / this.width, 0);
    this.draw(this.aoBlur, this.aoB);
    b.tSrc.value = this.aoB.texture;
    b.uDir.value.set(0, 2 / this.height);
    this.draw(this.aoBlur, this.aoA);
  }

  renderBloom(texture) {
    const d = this.down.uniforms;
    let src = texture;
    let w = this.width;
    let h = this.height;
    this.mips.forEach((m, i) => {
      d.tSrc.value = src;
      d.uTexel.value.set(1 / w, 1 / h);
      d.uFirst.value = i === 0;
      this.draw(this.down, m.down);
      src = m.down.texture;
      w = m.down.width;
      h = m.down.height;
    });
    const u = this.up.uniforms;
    let last = this.mips[this.mips.length - 1].down;
    for (let i = this.mips.length - 2; i >= 0; i--) {
      u.tSrc.value = last.texture;
      u.tBase.value = this.mips[i].down.texture;
      u.uTexel.value.set(1 / last.width, 1 / last.height);
      this.draw(this.up, this.mips[i].up);
      last = this.mips[i].up;
    }
    return last.texture;
  }

  disposeTargets() {
    this.hdr?.depthTexture?.dispose();
    [this.hdr, this.comp, this.aoA, this.aoB].forEach((t) => t?.dispose());
    this.mips.forEach((m) => {
      m.down.dispose();
      m.up.dispose();
    });
    this.mips = [];
    this.width = this.height = 0;
  }

  dispose() {
    this.disposeTargets();
    this.quad.geometry.dispose();
    [this.down, this.up, this.ao, this.aoBlur, this.composite, this.final].forEach((m) =>
      m.dispose(),
    );
  }
}

export { pass, U };
