import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import fs from 'fs';
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const [, , file, out] = process.argv;
const doc = await io.read(file);
const r = doc.getRoot();
fs.mkdirSync(out, { recursive: true });
for (const t of r.listTextures()) {
  const n = (t.getName() || t.getURI() || 'tex' + r.listTextures().indexOf(t)).replace(
    /[^\w.-]/g,
    '_',
  );
  const e = t.getMimeType().split('/')[1];
  fs.writeFileSync(`${out}/${n}.${e}`, t.getImage());
  console.log(n, e, t.getSize());
}
for (const m of r.listMaterials())
  if (r.listMaterials().length < 5)
    console.log(
      m.getName(),
      'base',
      m.getBaseColorTexture()?.getName(),
      'normal',
      m.getNormalTexture()?.getName(),
      m.getBaseColorFactor(),
      m.getRoughnessFactor(),
      m.getMetallicFactor(),
      m.getAlphaMode(),
      m.getDoubleSided(),
    );
