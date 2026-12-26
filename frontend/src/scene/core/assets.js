/**
 * Loads textures and data for the 3D scenes.
 *
 * Files are fetched as bytes (so progress is real, not faked), decoded off the
 * main thread where the browser allows it, and cached. Big maps come in tiers:
 * a scene starts on the small one and swaps in the large one when it arrives.
 */
import * as THREE from 'three';

const BASE = `${import.meta.env?.BASE_URL ?? './'}scene/`;
const cache = new Map();
const listeners = new Set();
const progress = { loaded: 0, total: 0 };

/** Rough sizes [bytes] so the progress bar has a total before the responses arrive. */
const SIZES = {
  'mars_color_8192.webp': 3935204, 'mars_color_4096.webp': 1311566, 'mars_color_2048.webp': 394330,
  'mars_relief_4096.jpg': 4284342, 'mars_relief_2048.jpg': 896169,
  'earth_day_8192.webp': 1207654, 'earth_day_4096.webp': 522772, 'earth_day_2048.webp': 155942,
  'earth_clouds_4096.jpg': 2113819, 'earth_clouds_2048.jpg': 571306,
  'earth_night_8192.webp': 811588, 'earth_night_4096.webp': 250850, 'earth_night_2048.webp': 70738,
  'earth_water_2048.jpg': 464685, 'moon_2048.webp': 596734, 'milky_way.webp': 20270, 'stars.json': 183577,
  'phobos.jpg': 601584, 'deimos.jpg': 480429,
  'jezero_near.jpg': 4397025, 'jezero_near_h.png': 2870383, 'jezero_pad.jpg': 604635, 'jezero_pad_h.png': 717887,
  'jezero_mid.jpg': 1336064, 'jezero_mid_h.png': 1243097, 'jezero_far.jpg': 732716, 'jezero_far_h.png': 2239397,
};

/** Subscribe to download progress: fn({loaded, total}). Returns an unsubscribe function. */
export function onProgress(fn) {
  listeners.add(fn);
  fn(progress);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn({ ...progress }));

async function fetchBlob(name) {
  progress.total += SIZES[name] ?? 0;
  const res = await fetch(BASE + name);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  if (!res.body?.getReader) {
    const blob = await res.blob();
    progress.loaded += SIZES[name] ?? blob.size;
    notify();
    return blob;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (SIZES[name]) progress.loaded += value.length;
    notify();
  }
  if (SIZES[name]) progress.loaded += SIZES[name] - got; // compressed transfers can differ
  const type = name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : name.endsWith('.jpg') ? 'image/jpeg' : 'application/json';
  return new Blob(chunks, { type });
}

const once = (key, make) => {
  if (!cache.has(key)) {
    cache.set(key, make().catch((err) => {
      cache.delete(key); // let a later scene try again
      throw err;
    }));
  }
  return cache.get(key);
};

async function toBitmap(blob, flipY) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, { imageOrientation: flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    } catch {
      /* older Safari rejects the options object: fall through to <img> */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * A GPU texture from a file in public/scene.
 * @param {string} name
 * @param {{srgb?:boolean, wrap?:boolean, anisotropy?:number}} [opts] srgb: colour data (decoded to linear by the GPU).
 */
export function loadTexture(name, { srgb = false, wrap = true, anisotropy = 8 } = {}) {
  return once(`tex:${name}`, async () => {
    const bitmap = await toBitmap(await fetchBlob(name), true);
    const t = new THREE.Texture(bitmap);
    t.flipY = !(typeof ImageBitmap !== 'undefined' && bitmap instanceof ImageBitmap);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
  });
}

/** Parsed JSON from public/scene. */
export const loadJson = (name) => once(`json:${name}`, async () => JSON.parse(await (await fetchBlob(name)).text()));

/**
 * Heights packed as 16-bit values in a PNG's red (high) and green (low) bytes.
 * @returns {Promise<{data: Float32Array, width:number, height:number}>} metres, row 0 at the north edge.
 */
export function loadHeights(name, lo, step) {
  return once(`h:${name}`, async () => {
    const bitmap = await toBitmap(await fetchBlob(name), false);
    const w = bitmap.width;
    const h = bitmap.height;
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const px = ctx.getImageData(0, 0, w, h).data;
    const data = new Float32Array(w * h);
    for (let i = 0; i < data.length; i++) data[i] = lo + (px[i * 4] * 256 + px[i * 4 + 1]) * step;
    bitmap.close?.();
    return { data, width: w, height: h };
  });
}

/** Frees every cached texture (called when the 3D views are closed for good). */
export async function disposeAssets() {
  for (const [key, p] of cache) {
    if (!key.startsWith('tex:')) continue;
    cache.delete(key);
    try { (await p).dispose(); } catch { /* it never loaded */ }
  }
}
