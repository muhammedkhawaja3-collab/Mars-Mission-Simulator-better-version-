# 3D assets: sources, processing, licences

Everything in `frontend/public/scene/` is a map, a catalogue, a model or a
surface picture. Flames, dust, clouds in motion and sounds are made in code. The
rules the pictures have to meet are in [ART_BIBLE.md](ART_BIBLE.md); the scripts
that made the models are in [`tools/scene/`](../tools/scene/README.md).

## Maps and catalogues

| Files | Source | Licence | Processing |
|---|---|---|---|
| `mars_color_*.webp` | Viking colour mosaic MDIM 2.1 (NASA/USGS) for fine relief; base colour from Solar System Scope | Public domain; CC BY 4.0 | Colour rebuilt from brightness with a curve set near Mars' measured red-to-blue ratio (about 3 to 1); polar ice kept white; Viking detail blended in below 83° latitude |
| `mars_relief_*.jpg` | MOLA and MOLA–HRSC height maps (NASA/USGS) | Public domain | Red: slope east, green: slope north (signed square root, full scale 0.5), blue: height |
| `mars_height_2048.webp` | MOLA–HRSC blend (NASA/USGS) | Public domain | Average height of each 10 km cell in steps of 8 m, packed as 16 bits in red and green, lossless |
| `mars_places.json` | IAU/USGS Gazetteer of Planetary Nomenclature, read from the copy in Stellarium's open data | Public domain (USGS) | 1,928 landforms: name, kind, position, size, what it is named after. Albedo markings and one double entry left out |
| `jezero_pad`, `jezero_near` | Mars 2020 landing-site terrain, HiRISE (Fergason et al. 2020, USGS; NASA/JPL-Caltech/University of Arizona) | Public domain | 1 m grid, 0.5 m and 1 m images; heights packed as 16 bits in red and green |
| `jezero_mid` | Same release, CTX (NASA/JPL-Caltech/MSSS) | Public domain | 20 m heights, about 15 m image; gaps filled from the regional grid |
| `jezero_far` | MOLA–HRSC blend, Viking mosaic | Public domain | 231 m, 300 km square around the site |
| `earth_day_*`, `earth_night_*`, `earth_clouds_*`, `earth_water_2048`, `moon` | Solar System Scope, based on NASA images | CC BY 4.0 | Resized |
| `stars.json` | XHIP catalogue (Anderson and Francis 2012) through d3-celestial | BSD-3 (d3-celestial) | 9,931 stars: position, brightness, colour index |
| `milky_way.webp` | Brightness outlines by J. R. Vieira through d3-celestial | BSD-3 (d3-celestial) | Outlines filled and softened; dust lanes added with seeded noise |

The brightness of each finer Jezero map is matched to the coarser map around
it, so the joins do not show. The landing point is 18.4556° N, 77.4260° E, a
smooth spot 1.5 km north-west of where Perseverance touched down.

## Models

| Files | Source | Licence | Processing |
|---|---|---|---|
| `kit.*` crew modules of the ships, the lander's cabin | NASA's 3D model of the Gateway station (NASA 3D Resources, `Gateway_Core`) | NASA media guidelines: free to use, no endorsement | Split into modules at true size, simplified, new surfaces: crumpled insulation, seams, contact shading. Agency marks removed |
| `crew.*` | NASA's 3D model of the Z-2 suit (NASA 3D Resources, `Z2_Spacesuit`) | NASA media guidelines | Given bones and a walk that fits Mars' gravity; fabric folds, dust map. Insignia removed |
| `parts.*` engines, crew capsule, thruster blocks, landing stage and legs | Modelled for this app in Blender after published drawings and photographs of hardware of that kind | Ours | Detail and contact shading baked from a finer model into colour, relief and roughness |
| `site.*` house entrance, water plant, mast, solar panels, crates, stands, stairs | Modelled for this app in Blender | Ours | Baked in the same way |
| `cloth.webp` | Cloth simulation written for this app | Ours | A crumpled sheet, used for insulation blankets |
| `rocks.*`, `rocks_mesh.png`, `rock_*` | Twelve stones grown by a program: joint planes, broken edges, layers, gas holes, wind grooves | Ours | Four levels of detail each |
| `ground_*` | Three tiles built by simulation: 28,000 stones dropped into soil one by one, sand ripples grown by wind (Nishimori and Ouchi 1993), pitted slabs half buried in sand | Ours | Colour, slope and height; half size on phones |

The shapes themselves are in `*_mesh.png`: packed numbers stored as lossless
pictures, half the size of a plain binary file and served by every web host. They
are read byte for byte (`src/scene/core/png.js`), and so are the Jezero heights.

The number and size of rocks follow counts from real landing sites (Golombek and
Rapp 1997). Detail between the 1 m survey and the ground tiles is seeded noise.

Tanks, trusses, the heat shield, the shell of the ice house and the Starship-class
hull are built in code, because their size depends on the plan.

Drawn from published studies, not copied: the ice house (after NASA Langley's
Mars Ice Home concept) and the lander with its inflatable heat shield (after
NASA's human lander studies). The Starship-class ship is a generic methane
ship with the published size, not a copy of SpaceX's vehicle.

NASA's models are used under NASA's media guidelines. NASA has not made, checked
or endorsed this app.

## Sizes

| Group | On disk |
|---|---|
| Jezero survey | 15.4 MB |
| Ships, lander, base | 12.4 MB |
| Mars from space, heights, names | 12.2 MB |
| Ground and rocks | 11.0 MB |
| Earth | 11.1 MB |
| Crew | 0.6 MB |
| Moon and sky | 0.3 MB |

Nobody downloads all of it: each scene fetches what it shows, and phones get the
small versions.
