import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMotion } from '../../state/context.js';
import { tripsOf } from '../../model/trips.js';
import { AU, DAY, LIGHT_SPEED, planetVectors } from '../../physics/index.js';
import { norm, sub } from '../../physics/ephemeris3d.js';
import { fmtDay } from '../../model/format.js';
import SceneCanvas from '../scene/SceneCanvas.jsx';
import { drawLabels } from '../scene/drawLabels.js';
import Button from '../ui/Button.jsx';
import LineKey from '../ui/LineKey.jsx';
import OrbitDiagram from './OrbitDiagram.jsx';

const DAY_MS = DAY * 1000;
/** Where the ship is on a day of the trip, in numbers, or null once it is at Mars. */
function readout(trip, ms) {
  if (ms > trip.arrivalMs) return null;
  const s = trip.at((ms - trip.departureMs) / 1000);
  const earth = norm(sub(planetVectors('earth', ms).r, s.r));
  return {
    speed: norm(s.v) / 1000,
    sun: norm(s.r) / AU,
    light: earth / LIGHT_SPEED / 60,
    earth: earth / 1e9,
  };
}

/** The path to Mars on real orbits, with a time slider. */
export default function RouteView({ ships, ship, onPick }) {
  const { reduced } = useMotion();
  const trips = useMemo(() => tripsOf(ships), [ships]);
  const main = trips.find((t) => t.key === ship.key) ?? trips[0];
  const [fraction, setFraction] = useState(0.34);
  const [playing, setPlaying] = useState(false);
  const viewRef = useRef(null);
  const labels = useRef(null);
  // Runs until the last ship is there, so the others can be seen falling behind or catching up.
  const end = main
    ? Math.max(...trips.filter((t) => t.departureMs === main.departureMs).map((t) => t.arrivalMs))
    : 0;
  const ms = main ? main.departureMs + fraction * (end - main.departureMs) : 0;
  const first = useRef({ trips, reduced });
  const load = useCallback(
    () =>
      import('../../scene/views/MapView.js').then(
        (m) => new m.MapView({ ...first.current, onLabels: (l) => drawLabels(labels.current, l) }),
      ),
    [],
  );
  useEffect(() => {
    first.current = { trips, reduced };
    const v = viewRef.current;
    if (v && main) {
      v.setTrips(trips, main.key);
      v.setDate(ms);
    }
  });
  useEffect(() => {
    if (!playing) return undefined;
    let id;
    let last = null;
    const step = (t) => {
      if (last !== null)
        setFraction((f) => (f + (t - last) / 14_000 >= 1 ? 0 : f + (t - last) / 14_000));
      last = t;
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  if (!main)
    return (
      <p className="scene__note stage-panel__scene">
        No ship can fly this plan. Change the crew, the dates or the reserve.
      </p>
    );
  const now = readout(main, ms);
  const total = Math.round((main.arrivalMs - main.departureMs) / DAY_MS);
  const today = Math.round((ms - main.departureMs) / DAY_MS);
  return (
    <>
      <SceneCanvas
        className="stage-panel__scene"
        load={load}
        interactive
        label="3D map of the trip. Drag or use the arrow keys to turn it, plus and minus to zoom."
        onView={(v) => {
          viewRef.current = v;
          v.setTrips(trips, main.key);
          v.setDate(ms);
        }}
        fallback={<OrbitDiagram trips={trips} selected={main.key} ms={ms} />}
      >
        <div ref={labels} />
        <p className="route__clock mono">
          {fmtDay(ms)} · day {today}
          {now && ` of ${total}`}
          {now ? (
            <>
              <span>
                {now.speed.toFixed(1)} km/s · {now.sun.toFixed(2)} AU from the Sun
              </span>
              <span>
                {now.earth.toFixed(0)} million km from Earth, {now.light.toFixed(1)} min by radio
              </span>
            </>
          ) : (
            <span>
              {main.label} got to Mars on day {total}
            </span>
          )}
        </p>
      </SceneCanvas>
      <div className="stage-panel__foot">
        <div className="route__time">
          <Button size="sm" onClick={() => setPlaying((p) => !p)}>
            {playing ? 'Pause' : 'Play trip'}
          </Button>
          <input
            className="slider"
            type="range"
            min="0"
            max="1"
            step="0.002"
            value={fraction}
            style={{ '--fill': `${fraction * 100}%` }}
            aria-label="Day of the trip"
            aria-valuetext={`Day ${today}, ${fmtDay(ms)}${now ? '' : `, ${main.label} is at Mars`}`}
            onChange={(e) => {
              setPlaying(false);
              setFraction(Number(e.target.value));
            }}
          />
        </div>
        <ul className="legend" aria-label="Ships on the map">
          {trips.map((t) => {
            const s = ships.find((q) => q.key === t.key);
            return (
              <li key={t.key}>
                <button
                  type="button"
                  aria-pressed={t.key === main.key}
                  onClick={() => onPick(t.key)}
                >
                  <LineKey ship={s} />
                  {s.label}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
