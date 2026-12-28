/**
 * Reads a PNG byte for byte.
 *
 * Heights and 3D models are stored as lossless pictures: any web host serves
 * them, and they are half the size of the bare numbers. Reading them back
 * through a canvas would be shorter, but some browsers change a few pixels
 * there to protect people from tracking, and one wrong byte moves a mountain.
 */
const CHANNELS = { 0: 1, 2: 3, 4: 2, 6: 4 };

/** Can this browser unpack a PNG without a canvas? (Safari from 16.4, Firefox from 113.) */
export const canReadPng = () =>
  typeof DecompressionStream === 'function' && typeof Response === 'function';

/**
 * @param {ArrayBuffer} file
 * @returns {Promise<{width: number, height: number, channels: number, data: Uint8Array}>}
 */
export async function readPng(file) {
  const bytes = new Uint8Array(file);
  const view = new DataView(file);
  const packed = [];
  let width = 0;
  let height = 0;
  let channels = 0;
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = view.getUint32(at);
    const kind = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const body = bytes.subarray(at + 8, at + 8 + size);
    if (kind === 'IHDR') {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      channels = CHANNELS[body[9]];
      if (body[8] !== 8 || !channels || body[12])
        throw new Error('This PNG has colours packed in a way the reader does not know');
    } else if (kind === 'IDAT') packed.push(body);
    at += size + 12;
  }
  const stream = new Response(new Blob(packed)).body.pipeThrough(
    new DecompressionStream('deflate'),
  );
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  const row = width * channels;
  if (raw.length < (row + 1) * height) throw new Error('This PNG ends too early');
  return { width, height, channels, data: unfilter(raw, row, height, channels) };
}

/** PNG stores each row as differences to the pixel on the left (a), above (b) or both. */
function unfilter(raw, row, height, step) {
  const out = new Uint8Array(row * height);
  for (let y = 0; y < height; y++) {
    const from = y * (row + 1) + 1;
    const to = y * row;
    const filter = raw[from - 1];
    if (filter === 0) {
      out.set(raw.subarray(from, from + row), to);
      continue;
    }
    for (let i = 0; i < row; i++) {
      const a = i < step ? 0 : out[to + i - step];
      const b = y ? out[to + i - row] : 0;
      let guess = 0;
      if (filter === 1) guess = a;
      else if (filter === 2) guess = b;
      else if (filter === 3) guess = (a + b) >> 1;
      else {
        const c = y && i >= step ? out[to + i - row - step] : 0;
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[to + i] = raw[from + i] + guess;
    }
  }
  return out;
}
