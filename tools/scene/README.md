# How the 3D models were made

These scripts built the ships, the crew, the base, the rocks and the ground in
`frontend/public/scene/`. The app does not need them: they are here so that
anyone can change a model and bake it again. They are workshop tools, dense and
without tests.

## What you need

- Python 3.12 or newer with `numpy`, `scipy`, `opencv-python-headless`
- Blender as a Python module: `pip install bpy` in an environment of its own
  (only for `blender/`; its own Python version has to match)
- Node 20 and `npm install` in this folder; gcc and `sh build_native.sh`
- Two models from [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources):
  the Gateway station (`Gateway_Core.glb`) and the Z-2 suit (`Z2_Spacesuit.glb`)

Run everything from one empty work folder. Each script reads what the one before
it left there and writes `preview_*.jpg` so that you can see what it did. Copy the
finished `.json` and `.webp` files to `frontend/public/scene/`, and turn the `.bin`
files into pictures there with `common/to_png.py ../frontend/public/scene kit parts …`.

## Steps

`$T` is the path to this folder.

| To make | Run, in this order |
|---|---|
| Insulation folds | `python $T/cloth/sheets.py` (big folds from a cloth simulation, sharp creases on top), `python $T/cloth/export.py` |
| Crew modules, lander cabin (`kit.*`) | `node $T/common/mesh.mjs Gateway_Core.glb gwmesh`, `node $T/common/unpack.mjs Gateway_Core.glb gw`, then `station/kit_mesh.py`, `kit_ao.py`, `kit_textures.py` |
| Crew (`crew.*`) | `mesh.mjs Z2_Spacesuit.glb z2mesh`, `unpack.mjs Z2_Spacesuit.glb z2`, then `suit/suit.py`, `suitmesh.py` |
| Engines, capsule, lander, legs (`parts.*`) | with Blender's Python: `blender/build_parts.py`, `bake.py 4096 parts "dict(color=16,rm=8,normal=24)" parts`, `dump.py parts`; then `pack_mesh.py parts`, `pack_textures.py parts . 2048 parts` |
| Base and assembly hall (`site.*`) | the same with `build_site.py`, size 3072, the word `site`, and 1536 for the last number |
| Rocks | `rock/bake_rocks.py` |
| Ground tiles | `rock/ground.py`, after the rocks: the stones in the soil are the same twelve |

## Rules of thumb that paid off

- Every texture coordinate is in metres before packing, so all parts get the same
  detail per metre. Flat, plain surfaces get less.
- Dirt goes where occlusion is high, wear where edges are sharp. Both come from
  the shape, never from a painted overlay.
- Simplify with the normals and texture coordinates in the error, and check that
  no normal flips.
- Marks of agencies and companies come off. NASA's models are free to use, its
  insignia is not.
