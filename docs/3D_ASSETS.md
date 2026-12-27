# 3D assets: sources, processing, licences

Everything in `frontend/public/scene/` is a map or a catalogue. Ships, rocks,
flames, dust, materials and sounds are generated in code.

| Files | Source | Licence | Processing |
|---|---|---|---|
| `mars_color_*.webp` | Viking colour mosaic MDIM 2.1 (NASA/USGS) for fine relief; base colour from Solar System Scope | Public domain; CC BY 4.0 | Colour rebuilt from brightness with a curve set near Mars' measured red-to-blue ratio (about 3 to 1); polar ice kept white; Viking detail blended in below 83° latitude |
| `mars_relief_*.jpg` | MOLA and MOLA–HRSC height maps (NASA/USGS) | Public domain | Red: slope east, green: slope north (signed square root, full scale 0.5), blue: height |
| `jezero_pad`, `jezero_near` | Mars 2020 landing-site terrain, HiRISE (Fergason et al. 2020, USGS; NASA/JPL-Caltech/University of Arizona) | Public domain | 1 m grid, 0.5 m and 1 m images; heights packed as 16 bits in red and green |
| `jezero_mid` | Same release, CTX (NASA/JPL-Caltech/MSSS) | Public domain | 20 m heights, about 15 m image; gaps filled from the regional grid |
| `jezero_far` | MOLA–HRSC blend, Viking mosaic | Public domain | 231 m, 300 km square around the site |
| `earth_day_*`, `earth_night_*`, `earth_clouds_*`, `earth_water_2048` | Solar System Scope, based on NASA images | CC BY 4.0 | Resized |
| `stars.json` | XHIP catalogue (Anderson and Francis 2012) through d3-celestial | BSD-3 (d3-celestial) | 9,931 stars: position, brightness, colour index |
| `milky_way.webp` | Brightness outlines by J. R. Vieira through d3-celestial | BSD-3 (d3-celestial) | Outlines filled and softened; dust lanes added with seeded noise |

The brightness of each finer Jezero map is matched to the coarser map around
it, so the joins do not show. The landing point is 18.4556° N, 77.4260° E, a
smooth spot 1.5 km north-west of where Perseverance touched down.

Detail finer than the maps (pebbles, ripples, cracks, cloud edges, crater
texture seen from orbit) is seeded noise. The number and size of rocks follow
counts from real landing sites (Golombek and Rapp 1997).

Drawn from published studies, not copied: the ice house (after NASA Langley's
Mars Ice Home concept) and the lander with its inflatable heat shield (after
NASA's human lander studies). The Starship-class ship is a generic methane
ship with the published size, not a copy of SpaceX's vehicle.
