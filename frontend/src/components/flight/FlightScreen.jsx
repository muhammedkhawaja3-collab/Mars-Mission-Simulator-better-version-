import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { buildFlightPlan, captionAt } from '../../flight/plan.js';
import { FlightSound } from '../../flight/sound.js';
import { readings } from '../../model/telemetry.js';
import { tripsOf } from '../../model/trips.js';
import { EVENT_DISPLAY, eventEffect } from '../../model/eventDisplay.js';
import { onProgress } from '../../scene/core/assets.js';
import { FlightView } from '../../scene/views/FlightView.js';
import { useAnnounce, useMotion } from '../../state/context.js';
import SceneCanvas from '../scene/SceneCanvas.jsx';
import Button from '../ui/Button.jsx';
import OrbitDiagram from '../plan/OrbitDiagram.jsx';
import { drawLabels } from '../scene/drawLabels.js';
import './FlightScreen.css';

const RATES = [0.5, 1, 2, 4];
const CAMERAS = [
  { id: 'auto', label: 'Film' },
  { id: 'free', label: 'Free' },
  { id: 'window', label: 'Window' },
];
const dateTime = (ms) =>
  new Date(ms).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
  });
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** The mission as a film you can steer: real positions, speeds and dates for the chosen ship. */
export default function FlightScreen({ rocket, onDone, onExit, onFlat }) {
  const { reduced } = useMotion();
  const announce = useAnnounce();
  const plan = useMemo(() => buildFlightPlan(rocket), [rocket]);
  const trips = useMemo(() => tripsOf([rocket]), [rocket]);
  const root = useRef(null);
  const view = useRef(null);
  const labels = useRef(null);
  const sound = useRef(null);
  const lastTick = useRef(0);
  const at = useRef(0);
  const [broken, setBroken] = useState(false);
  const [tries, setTries] = useState(0);
  const [snap, setSnap] = useState(() => ({ s: plan.at(0), waiting: false, mode: 'auto' }));
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(!reduced);
  const [rate, setRate] = useState(1);
  const [soundOn, setSoundOn] = useState(false);
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });
  const [full, setFull] = useState(false);
  const { s } = snap;
  const ended = s.clock >= plan.total - 0.01;

  const onFrame = useCallback((state, v) => {
    at.current = state.clock;
    drawLabels(labels.current, v.labels);
    sound.current?.update(state, v);
    const t = performance.now();
    if (t - lastTick.current < 90 && !v.jump) return;
    lastTick.current = t;
    setSnap({ s: state, waiting: v.waiting && !v.marsFailed, failed: v.marsFailed, mode: v.mode });
  }, []);
  const load = useCallback(
    async () => new FlightView({ plan, reduced, onFrame }),
    [plan, reduced, onFrame],
  );
  const onView = useCallback((v) => {
    view.current = v;
    if (at.current > 0.5) v.seek(at.current); // started again: carry on where it stopped
    setReady(true);
  }, []);

  useEffect(() => onProgress(setProgress), []);
  useEffect(() => {
    if (view.current) view.current.playing = playing && !ended;
  }, [playing, ready, ended]);
  useEffect(() => {
    if (view.current) view.current.rate = rate;
  }, [rate, ready]);
  useEffect(() => () => sound.current?.close(), []);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  useEffect(() => {
    const change = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  const seek = useCallback(
    (clock) => {
      const c = Math.min(plan.total, Math.max(0, clock));
      view.current?.seek(c);
      setSnap((q) => ({ ...q, s: plan.at(c) }));
    },
    [plan],
  );
  const setCamera = useCallback((mode) => {
    view.current?.setCamera(mode);
    if (mode === 'free' && view.current) view.current.mode = 'free';
    setSnap((q) => ({ ...q, mode }));
  }, []);
  const toggleSound = async () => {
    if (!sound.current) sound.current = new FlightSound();
    if (soundOn) sound.current.off();
    else await sound.current.on();
    setSoundOn(!soundOn);
  };
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else root.current?.requestFullscreen?.().catch(() => {});
  };

  // Keyboard: space, arrows, 1–5, C, S. Ignored while typing in a control that needs the key.
  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = e.target.tagName;
      const onButton = tag === 'BUTTON' || tag === 'SELECT';
      if (e.key === ' ' && !onButton) {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (
        (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
        tag !== 'CANVAS' &&
        tag !== 'INPUT' &&
        tag !== 'SELECT'
      ) {
        seek((view.current?.clock ?? 0) + (e.key === 'ArrowRight' ? 5 : -5));
      } else if (/^[1-5]$/.test(e.key)) seek(plan.phases[Number(e.key) - 1].start + 0.02);
      else if (e.key === 'c' || e.key === 'C')
        setCamera(
          CAMERAS[
            (CAMERAS.findIndex((x) => x.id === (view.current?.mode ?? 'auto')) + 1) % CAMERAS.length
          ].id,
        );
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [plan, seek, setCamera]);

  const phase = plan.phases.find((p) => p.id === s.phase);
  const caption = captionAt(plan, s);
  useEffect(() => {
    if (ready) announce(`${caption.title}. ${caption.text}`);
  }, [announce, caption, ready]);

  const rows = readings(plan, s);
  const event =
    s.phase === 'cruise'
      ? [...(s.events ?? [])].reverse().find((e) => s.day - e.day < 9 && s.day >= e.day)
      : null;
  const pct = progress.total
    ? Math.min(99, Math.round((progress.loaded / progress.total) * 100))
    : 0;

  return (
    <section
      ref={root}
      className="flight-screen"
      aria-labelledby="flight-title"
      data-ended={ended || undefined}
    >
      <h1 id="flight-title" className="visually-hidden" tabIndex={-1}>
        Flying {rocket.label} to Mars
      </h1>
      <SceneCanvas
        key={tries}
        tier={tries > 0 ? 'low' : undefined}
        className="flight-screen__scene"
        load={load}
        onView={onView}
        onFail={() => setBroken(true)}
        interactive
        label="3D view of the flight. Drag or use the arrow keys to look around, plus and minus to zoom."
      />
      <div ref={labels} className="flight-screen__labels" aria-hidden="true" />

      <div className="flight-screen__top">
        <div className="flight-screen__id">
          <strong>{rocket.label}</strong>
          <span className="mono">{dateTime(s.utc)} UTC</span>
        </div>
        <div className="flight-screen__tools">
          <div className="seg" role="group" aria-label="Camera">
            {CAMERAS.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={snap.mode === c.id}
                onClick={() => setCamera(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <button type="button" className="tool" aria-pressed={soundOn} onClick={toggleSound}>
            {soundOn ? 'Sound on' : 'Sound off'}
          </button>
          <button
            type="button"
            className="tool tool--wide"
            aria-pressed={full}
            onClick={toggleFull}
          >
            {full ? 'Exit full screen' : 'Full screen'}
          </button>
          <button type="button" className="tool" onClick={onExit}>
            Exit
          </button>
        </div>
      </div>

      <dl className="flight-screen__data">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="mono">{v}</dd>
          </div>
        ))}
      </dl>
      {trips.length > 0 &&
        (s.phase === 'departure' || s.phase === 'cruise' || s.phase === 'arrival') && (
          <div className="flight-screen__map">
            <OrbitDiagram trips={trips} selected={rocket.key} ms={s.utc} />
          </div>
        )}

      <div className="flight-screen__bottom">
        {!ended && (
          <div className="flight-screen__caption" key={caption.title}>
            <h2>{caption.title}</h2>
            <p>{caption.text}</p>
            {event && (
              <p className="flight-screen__event">
                Day {Math.round(event.day)}: {EVENT_DISPLAY[event.type]?.short ?? event.label},{' '}
                {eventEffect(event)} <span>made-up event, seed {plan.mission.inputs.seed}</span>
              </p>
            )}
          </div>
        )}
        <div className="flight-screen__bar">
          <button
            type="button"
            className="play"
            onClick={() => (ended ? (seek(0), setPlaying(true)) : setPlaying(!playing))}
          >
            {ended ? 'Again' : playing ? 'Pause' : 'Play'}
          </button>
          <div className="flight-screen__track">
            <input
              className="slider"
              type="range"
              min="0"
              max={plan.total}
              step="0.1"
              value={s.clock}
              style={{ '--fill': `${(s.clock / plan.total) * 100}%` }}
              aria-label="Position in the flight"
              aria-valuetext={`${phase.label}, ${time(s.clock)} of ${time(plan.total)}`}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <ol>
              {plan.phases.map((p) => (
                <li key={p.id} style={{ flexGrow: p.seconds }}>
                  <button
                    type="button"
                    aria-label={p.label}
                    aria-current={p.id === s.phase ? 'step' : undefined}
                    onClick={() => seek(p.start + 0.02)}
                  >
                    <span className="flight-screen__long">{p.label}</span>
                    <span className="flight-screen__short" aria-hidden="true">
                      {p.short}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <label className="flight-screen__rate">
            <span className="visually-hidden">Playback speed</span>
            <select value={rate} onChange={(e) => setRate(Number(e.target.value))}>
              {RATES.map((r) => (
                <option key={r} value={r}>
                  {r}×
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {ended && (
        <div className="flight-screen__end" role="group" aria-label="End of the flight">
          <h2>The crew is on Mars.</h2>
          <p>
            {Math.round(rocket.transit)} days from Earth orbit to Jezero Crater. They will be home
            on{' '}
            {new Date(
              plan.arrivalMs +
                (plan.mission.duration.surfaceStay + plan.mission.duration.return) * 1000,
            ).toLocaleDateString('en-GB', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'UTC',
            })}
            .
          </p>
          <div>
            <Button variant="primary" onClick={onDone}>
              See the results
            </Button>
            <Button onClick={onExit}>Change the plan</Button>
          </div>
        </div>
      )}
      {broken && (
        <div className="flight-screen__wait" role="alert">
          <p>This device could not keep the 3D view running.</p>
          <div className="flight-screen__choices">
            <Button
              variant="primary"
              onClick={() => {
                setReady(false);
                setBroken(false);
                setTries(tries + 1);
              }}
            >
              Try lighter graphics
            </Button>
            <Button onClick={onFlat}>Watch it in 2D</Button>
          </div>
        </div>
      )}
      {!broken && (!ready || snap.waiting) && (
        <div className="flight-screen__wait" role="status">
          <p>
            {ready ? 'Getting Mars and Jezero Crater ready' : 'Getting Earth and your ship ready'}
          </p>
          <progress max="100" value={pct} aria-label="Download progress" />
          <p className="mono">{pct}%</p>
        </div>
      )}
      {snap.failed && s.clock >= plan.starts.arrival - 0.1 && (
        <div className="flight-screen__wait" role="alert">
          <p>The Mars maps did not load. Check your connection.</p>
          <Button onClick={() => view.current?.loadMars()}>Try again</Button>
        </div>
      )}
    </section>
  );
}
