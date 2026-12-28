# Progress — team-upgrade

Branch: `team-upgrade` (tracks `origin/team-upgrade`). Never merged to `main`,
never deployed to production. Plan: [PLAN.md](PLAN.md). Audit: [AUDIT.md](AUDIT.md).

## Done
| Phase | Commit | Summary |
|---|---|---|
| 0 Stabilize | a142c84 | Build fixes, timer bugs, repo hygiene, PWA icons, ESLint/Vitest/pytest, CI |
| 1 Physics engine | 46d50c9 | `frontend/src/physics/`: Hohmann/patched conics, ephemeris windows, rocket equation, mission model; 78 Vitest tests; App wired to engine |
| A Audit | a673c83 | AUDIT.md — architecture, backend/API, security, a11y, performance, UX/personas |
| B Plan | a673c83 | PLAN.md — Must/Should/Nice, phased |
| 2 Physics extension | 14c2de8 | Launch-vehicle catalog, stage × launcher model, BVAD life support, per-phase dose, seeded events (mulberry32), recoverable-launch success factors, score/achievements, fixed window IDs, 23 golden cases in `shared/golden_cases.json`, App copy fixes; 152 Vitest tests |
| 3 Backend mirror + API + Vercel | e213721 | `backend/app/physics/` mirrors the JS engine 1:1 (mulberry32 bit-exact, JS `Date`/`%`/`toFixed` semantics in `jscompat.py`); all 23 golden cases match (rel 1e-9, key order, int/float types). FastAPI ≥ 0.115 (0.165.0) / Starlette 1.10.0 / pydantic 2.x: strict `POST /api/mission` (snake_case + camelCase aliases), `GET /api/health`, `/api/vehicles`, `/api/windows`, uniform `{error:{code,message,details}}` envelope (NaN/Infinity → 422, never 500), dev-only CORS. `api/index.py` + `vercel.json` (functions, `/api` rewrite, CSP/HSTS/COOP headers, `sw.js` no-cache), root `requirements.txt`, `.python-version` 3.12, root `pyproject.toml` (ruff lint + format), CI backend job runs ruff + pytest; 147 pytest tests |

| 4 Refactor + a11y + tooling | 8798cc7 | App.jsx 2,630 → 96 lines; state/hooks/model/components split; tokens.css; self-hosted fonts; rAF flight clock; dialog/tabs/live-region a11y; 9 s splash and localhost call removed; Prettier, eslint-plugin-react + jsx-a11y, `--max-warnings 0`; RTL tests (183 total); Vite `/api` proxy + relative API client |
| Scope revision | a74fad8 | PLAN.md §6 after user feedback: design contract, finish gate, fact check, HOW_IT_WORKS |
| Design contract | 9033de1 | docs/DESIGN.md; `npm run screenshots` (Playwright); before/Phase 4 screenshots in docs/screenshots/ |

Preview check after Phase 3: deployment Ready; `npx vercel curl <preview>/api/mission` (POST) returns a feasible mission (nuclear, 2028-12, seed 42: 160.0 d, 4 launches, score 517.2); CSP/HSTS headers served.

| 5–7 Rebuild with 3D (branch `realistic-3d`) | local | Real 3D orbits, Lambert transfers and return windows checked against NASA/TM-2010-216764; finite departure burn; Mars entry and landing; Mars time and sky; mirrored in Python. New scene engine in three.js (`frontend/src/scene/`): scattering atmospheres, PBR ships, HDR pipeline, Jezero terrain, ice house. New interface on the "Flight dynamics console" direction: plan, launch-date chart, ship view, comparison, accuracy page, 3D flight, results in plain words. The plan is kept between visits. 2D replay stays as the fallback |
| 8 One flight for all ships (branch `realistic-3d`) | local | One launch day for every ship in a plan (`commonLaunch.js`); all of them leave one parking orbit in the same second (`race.js`); switch ships at any moment, on screen, from the board or with N; live board with speeds, gaps and a chart; maps around Earth and Mars at true scale (`NearMap.js`) and a race map in between; other crews' landers stand at Jezero when you arrive; finishing order. Fixed: the textbook plan could not be flown at all. Braking at Mars is now flown step by step (`capture.js`) |
| 9 Deeper realism (branch `realistic-3d`) | on GitHub | Crew in NASA's Z-2 suit, walking; ships and lander built from NASA's Gateway modules and our own baked hardware; assembly hall; simulated ground, grown rocks, dust and blast marks; ice house with its yard; clouds with height, storms, aurora, the Moon in its place; pale vacuum flames, glowing nozzles, attitude thrusters. Every ship takes its own travel time on screen. Map of Mars (`MarsMapView.js`, `components/map/`). Ship sounds, off until turned on. Rule book: `docs/ART_BIBLE.md` |

## Notes
- Vercel preview failures since Phase 0 — FIXED. Root cause: Vercel dashboard Root Directory was `frontend`, so `cd frontend` failed; cleared to repo root on 2026-11-20 (by the user/coordinator).

## Next
- Test on real phones and laptops: the 3D views have only been run on a software renderer. `Stage.adapt()` lowers the resolution when frames are slow; the tiers in `quality.js` may need tuning.
- Compare and share a plan by link (PLAN.md phase 6).

## How to resume
```bash
git checkout team-upgrade && git pull
export NVM_DIR="$HOME/.nvm"; . "$NVM_DIR/nvm.sh"
cd frontend && npm ci && npm run format:check && npm run lint && npm test && npm run build
cd ../backend && .venv/bin/python -m pytest      # create venv: python3 -m venv .venv && .venv/bin/pip install -r requirements.txt -r requirements-dev.txt
```
Screenshots: Playwright Chromium rev 1140 must exist in ~/.cache/ms-playwright; on WSL without root, missing libs (libnss3, libnspr4, libasound2t64) can be unpacked with `apt-get download` + `dpkg-deb -x` and exposed via `LD_LIBRARY_PATH`. Then `npm run build && npx vite preview` and `npm run screenshots -- http://127.0.0.1:4173 ../docs/screenshots/<dir> <prefix>`.

Then pick the first unchecked phase in PLAN.md. After each phase: lint + tests + build + pytest, commit
(`git -c user.name=... -c user.email=... commit`, message ends with the Co-Authored-By line), update this file, `git push origin team-upgrade`.
