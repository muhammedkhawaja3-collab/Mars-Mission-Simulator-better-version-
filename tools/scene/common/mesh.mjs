// mesh.mjs in.glb out.json/.bin [names regex] : flatten geometry to raw arrays (world space)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import fs from 'fs';
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const [, , file, out, re] = process.argv;
const doc = await io.read(file);
const R = re ? new RegExp(re) : /./;
const list = [];
const chunks = [];
let off = 0;
const put = (a) => {
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  const o = off;
  chunks.push(b);
  off += b.length;
  return [o, a.length];
};
for (const n of doc.getRoot().listNodes()) {
  const m = n.getMesh();
  if (!m || !R.test(n.getName())) continue;
  const w = n.getWorldMatrix();
  for (const p of m.listPrimitives()) {
    const P = p.getAttribute('POSITION'),
      N = p.getAttribute('NORMAL'),
      U = p.getAttribute('TEXCOORD_0'),
      I = p.getIndices();
    const c = P.getCount();
    const pos = new Float32Array(c * 3),
      nor = new Float32Array(c * 3),
      uv = new Float32Array(c * 2);
    const e = [0, 0, 0];
    for (let i = 0; i < c; i++) {
      P.getElement(i, e);
      for (let k = 0; k < 3; k++)
        pos[i * 3 + k] = w[k] * e[0] + w[4 + k] * e[1] + w[8 + k] * e[2] + w[12 + k];
      if (N) {
        N.getElement(i, e);
        const q = [0, 1, 2].map((k) => w[k] * e[0] + w[4 + k] * e[1] + w[8 + k] * e[2]);
        const l = Math.hypot(...q) || 1;
        for (let k = 0; k < 3; k++) nor[i * 3 + k] = q[k] / l;
      }
      if (U) {
        const f = [0, 0];
        U.getElement(i, f);
        uv[i * 2] = f[0];
        uv[i * 2 + 1] = f[1];
      }
    }
    const idx = new Uint32Array(I ? I.getCount() : c);
    for (let i = 0; i < idx.length; i++) idx[i] = I ? I.getScalar(i) : i;
    list.push({
      name: n.getName(),
      material: p.getMaterial()?.getName() ?? '',
      color: p.getMaterial()?.getBaseColorFactor(),
      metal: p.getMaterial()?.getMetallicFactor(),
      rough: p.getMaterial()?.getRoughnessFactor(),
      verts: c,
      tris: idx.length / 3,
      pos: put(pos),
      nor: put(nor),
      uv: put(uv),
      idx: put(idx),
    });
  }
}
fs.writeFileSync(out + '.json', JSON.stringify(list));
fs.writeFileSync(out + '.bin', Buffer.concat(chunks));
console.log(list.length, 'parts', off / 1e6, 'MB');
