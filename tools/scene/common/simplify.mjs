// simplify.mjs in.json in.bin out.bin : [{pos,nor,uv,idx,targets:[tris...],error}] -> index lists
import { MeshoptSimplifier as S } from 'meshoptimizer';
import fs from 'fs';
await S.ready;
const [, , j, b, o] = process.argv;
const L = JSON.parse(fs.readFileSync(j));
const B = fs.readFileSync(b);
const ab = B.buffer.slice(B.byteOffset, B.byteOffset + B.length);
const chunks = [];
const meta = [];
for (const m of L) {
  const P = new Float32Array(ab, m.pos[0], m.pos[1]),
    N = new Float32Array(ab, m.nor[0], m.nor[1]),
    U = new Float32Array(ab, m.uv[0], m.uv[1]),
    I = new Uint32Array(ab, m.idx[0], m.idx[1]);
  const n = P.length / 3;
  const A = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) {
    A.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1]], i * 5);
  }
  const res = [];
  for (const t of m.targets) {
    let idx, err;
    if (m.sloppy && t < m.sloppy) [idx, err] = S.simplifySloppy(I, P, 3, null, t * 3, m.error ?? 1);
    else
      [idx, err] = S.simplifyWithAttributes(
        I,
        P,
        3,
        A,
        5,
        [m.wn ?? 0.3, m.wn ?? 0.3, m.wn ?? 0.3, m.wu ?? 0.4, m.wu ?? 0.4],
        null,
        t * 3,
        m.error ?? 0.05,
        m.flags ?? ['Prune'],
      );
    chunks.push(Buffer.from(idx.buffer, idx.byteOffset, idx.byteLength));
    res.push([idx.length, err]);
  }
  meta.push(res);
}
fs.writeFileSync(o, Buffer.concat(chunks));
console.log(JSON.stringify(meta));
