/**
 * What this device can draw. Chosen once from what the GPU and browser report,
 * then lowered at run time if frames take too long (see Stage).
 */
export const TIERS = Object.freeze({
  low: Object.freeze({
    name: 'low',
    pixelRatio: 1,
    samples: 0,
    globe: 2048,
    steps: 6,
    clouds: 1,
    bloomMips: 4,
    ao: false,
    volumetric: 0,
    shadow: 1024,
    rocks: 1500,
    grid: 96,
    plumeSteps: 10,
  }),
  medium: Object.freeze({
    name: 'medium',
    pixelRatio: 1.25,
    samples: 2,
    globe: 4096,
    steps: 9,
    clouds: 6,
    bloomMips: 5,
    ao: true,
    volumetric: 12,
    shadow: 2048,
    rocks: 5000,
    grid: 128,
    plumeSteps: 16,
  }),
  high: Object.freeze({
    name: 'high',
    pixelRatio: 1.75,
    samples: 4,
    globe: 8192,
    steps: 14,
    clouds: 12,
    bloomMips: 6,
    ao: true,
    volumetric: 24,
    shadow: 4096,
    rocks: 11000,
    grid: 160,
    plumeSteps: 26,
  }),
});

const LOADING = 'mars-3d-loading';
const LIGHT = 'mars-3d-light';
const note = (key, on) => {
  try {
    if (on) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    /* no storage: nothing to remember */
  }
};
const noted = (key) => {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};

/**
 * A phone can run out of memory while the flight's maps load, and then the
 * browser throws the whole page away. A note is kept while they load. If it is
 * still there on the next visit, that is what happened: start with light graphics.
 */
export const noteLoading = (on) => note(LOADING, on);
if (noted(LOADING)) {
  note(LIGHT, true);
  note(LOADING, false);
}

/** Can this browser draw the 3D views at all? */
export function hasWebGL2() {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document
      .createElement('canvas')
      .getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    const ok = Boolean(
      gl &&
      (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')),
    );
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

/** Picks a starting tier. `forced` (from settings) wins. */
export function pickTier(renderer, forced) {
  if (forced && TIERS[forced]) return TIERS[forced];
  if (noted(LIGHT)) return TIERS.low;
  const max = renderer.capabilities.maxTextureSize;
  const mobile =
    /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
  const cores = navigator.hardwareConcurrency ?? 4;
  const memory = navigator.deviceMemory ?? 8;
  if (max < 8192 || memory <= 2 || cores <= 2) return TIERS.low;
  if (mobile) return memory >= 6 || cores >= 6 ? TIERS.medium : TIERS.low;
  const dbg = renderer.getContext().getExtension('WEBGL_debug_renderer_info');
  const gpu = dbg ? String(renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  if (/SwiftShader|llvmpipe|Software/i.test(gpu)) return TIERS.low;
  if (/Intel(?!.*Arc)/i.test(gpu) || memory < 8 || cores < 6) return TIERS.medium;
  return TIERS.high;
}
