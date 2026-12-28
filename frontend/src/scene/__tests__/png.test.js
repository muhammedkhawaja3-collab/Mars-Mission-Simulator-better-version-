// @vitest-environment node
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readPng } from '../core/png.js';

/** A tiny PNG, each row stored with the filter asked for. */
function makePng(rows, channels, filters) {
  const width = rows[0].length / channels;
  const chunk = (kind, body) => {
    const out = Buffer.alloc(12 + body.length); // the reader does not look at the check sum
    out.writeUInt32BE(body.length);
    out.write(kind, 4, 'latin1');
    body.copy(out, 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(rows.length, 4);
  head.set([8, { 1: 0, 3: 2, 4: 6 }[channels]], 8);
  const at = (y, i) => (y < 0 || i < 0 ? 0 : rows[y][i]);
  const paeth = (a, b, c) => {
    const p = a + b - c;
    const [x, y, z] = [a, b, c].map((v) => Math.abs(p - v));
    return x <= y && x <= z ? a : y <= z ? b : c;
  };
  const guess = [() => 0, (a) => a, (a, b) => b, (a, b) => (a + b) >> 1, paeth];
  const raw = rows.flatMap((row, y) => [
    filters[y],
    ...row.map((v, i) => {
      const [a, b, c] = [at(y, i - channels), at(y - 1, i), i < channels ? 0 : at(y - 1, i - channels)]; // prettier-ignore
      return (v - guess[filters[y]](a, b, c)) & 255;
    }),
  ]);
  const packed = deflateSync(Buffer.from(raw));
  const cut = packed.length >> 1; // pictures may come in several pieces
  const file = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('tEXt', Buffer.from('ignored')),
    chunk('IDAT', packed.subarray(0, cut)),
    chunk('IDAT', packed.subarray(cut)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
}

const load = (name) => {
  const b = readFileSync(`public/scene/${name}`);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
};

describe('the PNG reader', () => {
  it.each([1, 3, 4])('undoes every kind of row filter, %i bytes per pixel', async (channels) => {
    let seed = 7;
    const rows = Array.from({ length: 10 }, () =>
      Array.from({ length: 5 * channels }, () => (seed = (seed * 73 + 41) % 256)),
    );
    const file = makePng(rows, channels, [0, 1, 2, 3, 4, 4, 3, 2, 1, 0]);
    const { width, height, channels: n, data } = await readPng(file);
    expect([width, height, n]).toEqual([5, 10, channels]);
    expect([...data]).toEqual(rows.flat());
  });

  it('refuses a picture it would read wrongly', async () => {
    const file = makePng([[1, 2, 3]], 3, [0]);
    new Uint8Array(file)[24] = 16; // 16 bits per colour
    await expect(readPng(file)).rejects.toThrow(/does not know/);
  });

  it.each(['kit', 'parts', 'site', 'crew'])('unpacks the %s models whole', async (name) => {
    const { data } = await readPng(load(`${name}_mesh.png`));
    const meta = JSON.parse(readFileSync(`public/scene/${name}.json`, 'utf8'));
    const meshes = meta.lods ?? Object.values(meta.parts).flat();
    for (const m of meshes) {
      const index = new Uint16Array(data.buffer, ...m.index);
      expect(index.length).toBe(m.tris * 3);
      expect(index.reduce((a, b) => Math.max(a, b), 0)).toBe(m.verts - 1);
    }
  });
});
