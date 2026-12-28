/**
 * Loads textures and data for the 3D scenes.
 *
 * Files are fetched as bytes (so progress is real, not faked), decoded off the
 * main thread where the browser allows it. Big maps come in tiers: a scene
 * starts on the small one and swaps in the large one when it arrives.
 */
import * as THREE from 'three';
import { canReadPng, readPng } from './png.js';

const BASE = `${import.meta.env?.BASE_URL ?? './'}scene/`;
const cache = new Map();
const listeners = new Set();
const progress = { loaded: 0, total: 0 };

/** Rough sizes [bytes] so the progress bar has a total before the responses arrive. */
const SIZES = {
  'mars_color_8192.webp': 3935204,
  'mars_color_4096.webp': 1311566,
  'mars_color_2048.webp': 394330,
  'mars_relief_4096.jpg': 4284342,
  'mars_relief_2048.jpg': 896169,
  'earth_day_8192.webp': 1207654,
  'earth_day_4096.webp': 522772,
  'earth_day_2048.webp': 155942,
  'earth_clouds_8192.webp': 4889244,
  'earth_clouds_4096.jpg': 2113819,
  'earth_clouds_2048.jpg': 571306,
  'earth_night_8192.webp': 811588,
  'earth_night_4096.webp': 250850,
  'earth_night_2048.webp': 70738,
  'earth_water_2048.jpg': 464685,
  'milky_way.webp': 13632,
  'moon.webp': 142276,
  'crew_mesh.png': 202154,
  'crew_color.webp': 200910,
  'crew_normal.webp': 113200,
  'crew_orm.webp': 97862,
  'kit_mesh.png': 1099837,
  'kit_color.webp': 1121162,
  'kit_normal.webp': 1596062,
  'kit_orm.webp': 446188,
  'ground_gravel.webp': 408190,
  'ground_gravel_1k.webp': 100218,
  'ground_gravel_n.webp': 1874014,
  'ground_gravel_n_1k.webp': 419438,
  'ground_sand.webp': 427754,
  'ground_sand_1k.webp': 54072,
  'ground_sand_n.webp': 1478194,
  'ground_sand_n_1k.webp': 280932,
  'ground_slab.webp': 341668,
  'ground_slab_1k.webp': 77894,
  'ground_slab_n.webp': 1363874,
  'ground_slab_n_1k.webp': 304358,
  'parts_mesh.png': 1146022,
  'parts_color.webp': 1295380,
  'parts_normal.webp': 2084662,
  'parts_orm.webp': 504908,
  'rock_color.webp': 691376,
  'rock_color_2k.webp': 204360,
  'rock_normal.webp': 1798744,
  'rock_normal_2k.webp': 580518,
  'rocks_mesh.png': 620649,
  'site_mesh.png': 780407,
  'site_color.webp': 783692,
  'site_normal.webp': 970998,
  'site_orm.webp': 453536,
  'cloth.webp': 75586,
  'stars.json': 183577,
  'jezero_near.jpg': 5553429,
  'jezero_near_h.png': 2870383,
  'jezero_pad.jpg': 604635,
  'jezero_pad_h.png': 717887,
  'jezero_mid.jpg': 1487465,
  'jezero_mid_h.png': 1243097,
  'jezero_far.jpg': 732716,
  'jezero_far_h.png': 2239397,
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
  const type = name.endsWith('.png')
    ? 'image/png'
    : name.endsWith('.webp')
      ? 'image/webp'
      : name.endsWith('.jpg')
        ? 'image/jpeg'
        : 'application/json';
  return new Blob(chunks, { type });
}

const once = (key, make) => {
  if (!cache.has(key)) {
    cache.set(
      key,
      make().catch((err) => {
        cache.delete(key); // let a later scene try again
        throw err;
      }),
    );
  }
  return cache.get(key);
};

async function toBitmap(blob, flipY, size) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(blob, {
        imageOrientation: flipY ? 'flipY' : 'none',
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
        ...(size && { resizeWidth: size[0], resizeHeight: size[1], resizeQuality: 'high' }),
      });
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

/** Downloads are kept (compressed, 30 MB in all), so a second view opens at once. */
const download = (name) => once(`file:${name}`, () => fetchBlob(name));

/**
 * The maps one 3D view has on the GPU. The decoded copy in main memory is dropped
 * as soon as the GPU has the picture, and everything goes when the view closes:
 * at full quality the maps take about 800 MB, too much to hold twice on a phone.
 */
export class Textures {
  /** @param {THREE.WebGLRenderer} renderer */
  constructor(renderer) {
    this.renderer = renderer;
    this.items = new Map();
  }

  /**
   * @param {string} name File in public/scene.
   * @param {{srgb?:boolean, wrap?:boolean, wrapT?:boolean, anisotropy?:number, gray?:boolean, size?:number[]}} [opts]
   *   wrap: repeats sideways (maps of a globe). wrapT: up and down as well (tiles). srgb: colour data (decoded to linear by the GPU). gray: one channel, a quarter of the memory.
   *   size: [width, height] to shrink the picture to while decoding.
   * @returns {Promise<THREE.Texture>}
   */
  load(
    name,
    { srgb = false, wrap = true, wrapT = false, anisotropy = 8, gray = false, size } = {},
  ) {
    if (this.items.has(name)) return this.items.get(name);
    const p = (async () => {
      const bitmap = await toBitmap(await download(name), true, size);
      const t = new THREE.Texture(bitmap);
      const isBitmap = typeof ImageBitmap !== 'undefined' && bitmap instanceof ImageBitmap;
      t.flipY = !isBitmap;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (gray) t.format = THREE.RedFormat;
      t.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.wrapT = wrapT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = anisotropy;
      t.needsUpdate = true;
      if (!this.closed) this.renderer.initTexture(t); // now, not in the middle of a shot
      if (isBitmap) bitmap.close();
      return t;
    })();
    this.items.set(name, p);
    p.catch(() => this.items.delete(name)); // let the next try start over
    return p;
  }

  dispose() {
    this.closed = true;
    for (const p of this.items.values())
      p.then(
        (t) => t.dispose(),
        () => {},
      );
    this.items.clear();
  }
}

/** Parsed JSON from public/scene. */
export const loadJson = (name) =>
  once(`json:${name}`, async () => JSON.parse(await (await fetchBlob(name)).text()));

/** The numbers in a lossless picture: byte for byte where the browser can, else through a canvas. */
async function pixels(blob) {
  if (blob.type === 'image/png' && canReadPng()) return readPng(await blob.arrayBuffer());
  const bitmap = await toBitmap(blob, false);
  const { width, height } = bitmap;
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(width, height)
      : Object.assign(document.createElement('canvas'), { width, height });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  const { data } = ctx.getImageData(0, 0, width, height);
  bitmap.close?.();
  return { width, height, channels: 4, data };
}

/** Packed geometry: any bytes, three to a pixel (tools/scene/common/to_png.py). @returns {Promise<ArrayBuffer>} */
export const loadBinary = (name) =>
  once(`bin:${name}`, async () => {
    const { data, channels, width, height } = await pixels(await fetchBlob(name));
    if (channels === 3) return data.buffer;
    const out = new Uint8Array(width * height * 3);
    for (let i = 0; i < width * height; i++)
      for (let k = 0; k < 3; k++) out[i * 3 + k] = data[i * channels + k];
    return out.buffer;
  });

/**
 * Heights packed as 16-bit values in a picture's red (high) and green (low) bytes.
 * @returns {Promise<{data: Float32Array, width:number, height:number}>} metres, row 0 at the north edge.
 */
export function loadHeights(name, lo, step) {
  return once(`h:${name}`, async () => {
    const { data: px, channels, width, height } = await pixels(await fetchBlob(name));
    const data = new Float32Array(width * height);
    for (let i = 0; i < data.length; i++)
      data[i] = lo + (px[i * channels] * 256 + px[i * channels + 1]) * step;
    return { data, width, height };
  });
}
