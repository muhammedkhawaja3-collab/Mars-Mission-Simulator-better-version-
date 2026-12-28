# How real it has to look

The rule book for every picture in this app. A change to a scene is finished
when it passes the test at the end of its section, with a screenshot to show it.

**One sentence:** it should look like a photograph taken by someone who was
there, and every number behind it should be true.

## The order of things

1. **True first.** Sizes, distances, light, dates and positions come from data
   or physics. Nothing is moved, scaled or lit "because it looks better" without
   saying so on the Accuracy page.
2. **Real sources before invented ones.** Survey data, real hardware models and
   published photographs first. Then simulation. Hand-made shapes last.
3. **Then the camera.** Exposure, lens, dust and colour are what a camera on the
   spot would have recorded. No glow, flare or colour that no lens would make.
4. **Then fast enough.** A scene that stutters is not realistic either.

When two of these pull against each other, the lower number wins.

## Techniques: use what the scene needs

Procedural instancing, physically based materials, planar reflections, bloom,
volumetric light, colour grading, layered noise for normals and roughness,
ambient occlusion, soft directional shadows, subsurface scattering, water
caustics, Fresnel rim light, fog, ACES tone mapping, erosion, geometry
clipmaps, texture splatting, Rayleigh and Mie scattering, image-based light,
crepuscular rays, quaternion rotation.

They are a toolbox, not a checklist. Each one must make the picture more true.
Left out on purpose: depth of field (everything in space is far away, so a real
lens keeps it sharp), wing-tip vortices and shock diamonds in vacuum (there is
no air to show them).

## Subject by subject

### Ships and machines
- Start from a real model of the real thing, or from drawings and photographs of
  hardware of that kind. Keep true size.
- Every surface has a reason: blanket folds, seams, fasteners, handrails,
  scorching near engines, dust only where it would settle.
- Insulation is crumpled, not patterned. No tile, scratch or fold may repeat
  where the eye can catch it.
- No face: two round windows over a hatch read as eyes. Check from the front.
- Nozzles glow only while hot, and the glow follows the wall of the nozzle.
- In vacuum a flame spreads wide, pale and almost clear. In air it is narrow and
  bright, and on the ground it blows the dust away.
- **Test:** crop any quarter of the ship. Does it still look like a photograph?

### People
- Real suit, real proportions, feet that stay put while they carry weight.
- Walking fits the gravity: long, slow steps on Mars.
- Dust climbs from the boots up. Indoors the suits are clean.
- **Test:** hide the background. Could you tell which planet they are on?

### Ground
- The shape comes from survey data. Only what is finer than the survey is made
  up, and it follows counts and photographs from real landing sites.
- At most four ground layers. The higher material wins where two meet.
- Stones lie *in* the ground: a dark line of contact, sand drifted against one
  side, a shadow that starts exactly at the stone.
- **Test:** can you find the edge where the tile repeats? Then it is not done.

### Planets, air and sky
- Air is computed from scattering, not painted: blue sunset on Mars, white
  clouds and blue haze on Earth.
- Clouds have height, cast shadows, and grow finer as you come closer.
- Stars are the real ones, and they vanish when the picture is exposed for
  daylight. The Moon, the Sun and both planets stand where they stood that day.
- Terminator, city lights, storms and aurora only where they belong.
- **Test:** compare with a photograph from the same height and Sun angle.

### Light
- One Sun, with its real size, so shadows are sharp at the foot and soft far out.
- Shadows are never pure black where there is air or ground to bounce light.
- The exposure belongs to the scene: afternoon, dusk and night each have one.
- **Test:** squint. The brightest and darkest spots should be where you expect.

### Maps
- Height colours run from blue over sand to brown and white. They stay readable
  with every common kind of colour blindness. No rainbow.
- Shape as well as colour tells marks apart. Names never cover each other.
- A map with every name says nothing: far away only the famous ones.
- Always a scale, the position and the height under the pointer.
- **Test:** can a stranger say what a mark means without asking?

### Sound
- Space is silent. What you hear is what the crew hears through the metal.
- Off until someone turns it on. No music.

## Motion
- Every ship moves at the speed the physics gives it. A faster ship arrives
  sooner on the calendar *and* on the screen. Equal times appear only when the
  user asks for a test at equal times, and then it says so.
- Cameras glide and never cut through objects. With "Reduce motion" they jump.

## Budgets

| What | Limit | Now |
|---|---|---|
| First visit, before any 3D | 1.5 MB | see `docs/3D_ASSETS.md` |
| One scene file | 6 MB | largest 5.6 MB |
| Everything in `public/scene/` | 70 MB | 67 MB |
| Texture reads per ground pixel, phone | 14 | 12 |
| Rocks drawn: light / medium / high | 1,500 / 5,000 / 11,000 | same |
| Shadow map: light / medium / high | 1,024 / 2,048 / 4,096 | same |

The resolution follows the frame time by itself (`Stage.adapt`). Speed on real
phones and laptops has **not been measured**: every test so far ran on a
software renderer. Say so when asked; do not guess.

## Before you call it done
1. A screenshot of every changed scene, from at least two cameras, on a wide and
   on a narrow screen.
2. Side by side with a real photograph of the same kind of thing.
3. Tests, lint and build pass. No errors in the browser console.
4. New facts are in `docs/FACT_CHECK.md`, new files in `docs/3D_ASSETS.md`.
5. Anything invented is named on the Accuracy page.
