# Mars Mission Control

Plan a crewed mission to Mars, then fly it in 3D.

Pick a crew, a launch date and a ship. The app works out the orbits, the
propellant, the launches and the radiation from real data and shows what
each choice costs. Then you fly the plan: out of Earth orbit, across to Mars,
through its atmosphere and down into Jezero Crater, on terrain measured by
NASA and the USGS.

## What it does

- **Real orbits.** Earth and Mars move on their tilted, oval orbits (JPL
  elements). A Lambert solver finds the path between any two dates. Launch
  energy matches NASA's Mars trajectory handbook (NASA/TM-2010-216764) within
  0.15 % on all twelve trips the tests check.
- **Launch-date chart.** Every launch day against every flight time, with the
  part each ship can fly. Click a point to use that date.
- **Three ships and a rocket builder.** Chemical, nuclear thermal and a
  Starship-class ship, or your own design from real engines and parts.
- **Every ship flies at once.** They wait side by side in Earth orbit and light
  their engines in the same second. Ride in one and switch to another at any
  moment. A live board shows who is ahead, by how much and how fast each ship
  is, and maps with dots at equal steps of time show it as a race: around Earth,
  to Mars, and into orbit there.
- **Each ship takes its own time.** A faster ship reaches Mars earlier, on the
  calendar and on the screen. Tests at equal times are there too, and marked.
- **A map of Mars.** The whole globe with every official name, every craft that
  came down there since 1971, heights, contour lines and a search. Zoom in on
  Jezero Crater and it turns into the surveyed ground, down to a few hundred
  metres above the crew's landing place.
- **A flight you can steer.** Speeds, heights, dates and positions on screen
  are the model's values for that moment. The landing is flown step by step
  through a model of Mars' air.
- **What is real and what is not.** The app says which parts are measured,
  estimated, invented or left out.

The 3D views use three.js with custom shaders: scattering in the air of both
planets, clouds with height and shadow, physically based materials, soft shadows
with the Sun's real size, terrain from 150 km out down to 1 m per pixel, light in
dust, and film-style exposure and tone mapping. The crew modules and the suits
come from NASA's own 3D models; the rest was modelled and simulated for this app.
Quality is chosen for the device and can be set in the header. Without WebGL 2
the app falls back to still pictures and a 2D replay.

## Run it

```bash
cd frontend
npm ci
npm run dev            # http://localhost:5173
```

The browser does all the physics, so this is the whole app. The optional API
runs the same mission in Python and is used as a cross-check:

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt -r requirements-dev.txt
.venv/bin/uvicorn main:app --reload --port 8000
```

## Check it

```bash
cd frontend && npm run lint && npm run format:check && npm test && npm run build
cd ../backend && .venv/bin/python -m pytest
```

`npm run build:static` makes a copy in `dist-static/` that runs from any folder
or static host (no service worker, no API).

## Where things are

| Path | What |
|---|---|
| `frontend/src/physics/` | The engine: pure functions, SI units, no React. Its [README](frontend/src/physics/README.md) explains the model. |
| `frontend/src/flight/` | Turns a mission into a flight plan: where the ship is at every second of the film, the captions, and the comparison of all ships at one moment (`race.js`). |
| `frontend/src/scene/` | The 3D engine: `core` (rendering), `bodies` (planets, sky), `ships`, `surface` (Jezero), `fx`, `views`. |
| `frontend/src/model/`, `state/`, `components/` | Display data, app state, user interface. |
| `backend/app/physics/` | Python mirror of the engine, checked against the same golden cases (`shared/golden_cases.json`). |
| `docs/` | [Fact check](docs/FACT_CHECK.md), [how real it has to look](docs/ART_BIBLE.md), [3D assets and credits](docs/3D_ASSETS.md), [design contract](docs/DESIGN.md). |
| `tools/scene/` | The scripts that modelled and baked the ships, the base, the rocks and the ground. |

## Limits

A learning tool, not for planning real missions. Costs, reliabilities and crew
health are rough estimates, random events are a game mechanic, and the ships
are our own designs. Not made or endorsed by NASA or SpaceX.
