/**
 * Close-up ground: three tiles 3 m across that repeat without a seam.
 *
 *   gravel  soil with some 28 000 stones dropped into it one by one, 4 mm to 13 cm
 *   sand    ripples grown by a wind simulation (hopping grains, Nishimori & Ouchi 1993)
 *   slab    flat, pitted rock half buried in sand, like the crater floor at Jezero
 *
 * Each has a colour picture (with the light lost in the gaps) and a relief picture:
 * R,G = surface normal, B = height between 0 and `RELIEF` metres.
 */

/** Tile size in metres. */
export const GROUND_TILE = 3;
/** Height between the lowest and the highest point of each tile [m]. */
export const RELIEF = Object.freeze({ sand: 0.028, gravel: 0.04, slab: 0.049 });

/**
 * @param {import('../core/assets.js').Textures} textures
 * @param {{name:string}} tier Phones and tablets get the pictures at half size.
 * @returns {Promise<Record<string, {value: import('three').Texture}>>} Shader uniforms.
 */
export async function loadGround(textures, tier) {
  const size = tier.name === 'high' ? '' : '_1k';
  const names = Object.keys(RELIEF);
  const load = (n, relief) =>
    textures.load(`ground_${n}${relief ? '_n' : ''}${size}.webp`, { srgb: !relief, wrapT: true });
  const maps = await Promise.all(names.flatMap((n) => [load(n, false), load(n, true)]));
  return Object.fromEntries(
    names.flatMap((n, i) => {
      const key = n[0].toUpperCase() + n.slice(1);
      return [
        [`t${key}`, { value: maps[i * 2] }],
        [`t${key}N`, { value: maps[i * 2 + 1] }],
      ];
    }),
  );
}
