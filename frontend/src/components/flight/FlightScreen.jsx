import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { captionAt } from '../../flight/plan.js';
import { buildRace, finish } from '../../flight/race.js';
import { readings } from '../../model/telemetry.js';
import { tripsOf } from '../../model/trips.js';
import { EVENT_DISPLAY, eventEffect } from '../../model/eventDisplay.js';
import { cap, fmtDay } from '../../model/format.js';
import { onProgress } from '../../scene/core/assets.js';
import { FlightView } from '../../scene/views/FlightView.js';
import { useAnnounce, useMotion, useSound } from '../../state/context.js';
import SceneCanvas from '../scene/SceneCanvas.jsx';
import Button from '../ui/Button.jsx';
import OrbitDiagram from '../plan/OrbitDiagram.jsx';
import { drawLabels } from '../scene/drawLabels.js';
import RaceBoard from './RaceBoard.jsx';
import SoundMenu from './SoundMenu.jsx';
import './FlightScreen.css';

const RATES = [0.5, 1, 2, 4];
const CAMERAS = [
  { id: 'auto', label: 'Film' },
  { id: 'free', label: 'Free' },
  { id: 'window', label: 'Window' },
  { id: 'map', label: 'Map' },
];
const hour = (ms) =>
  new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * The mission as a film you can steer: every ship leaves in the same second, and
 * you ride in one of them. Real positions, speeds and dates for all.
 *
 * @param {object} props
 * @param {import('../../model/fleet.js').DisplayRocket[]} props.rockets The ships that fly.
 * @param {string} props.start  The ship you ride in at first.
 * @param {(key: string) => void} props.onRide You moved to another ship.
 */
export default function FlightScreen({ rockets, start, onRide, onDone, onExit, onFlat }) {
  const { reduced } = useMotion();
  const announce = useAnnounce();
  const { film, filmOver, music, ship, set: setSound, wake } = useSound();
  const race = useMemo(() => buildRace(rockets), [rockets]);
  const trips = useMemo(() => tripsOf(rockets), [rockets]);
  const root = useRef(null);
  const view = useRef(null);
  const labels = useRef(null);
  const lastTick = useRef(0);
  const at = useRef({ key: start, clock: 0 });
  const [broken, setBroken] = useState(false);
  const [tries, setTries] = useState(0);
  const [snap, setSnap] = useState(() => ({
    key: race.get(start).rocket.key,
    s: race.get(start).at(0),
    waiting: false,
    mode: 'auto',
  }));
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(!reduced);
  const [rate, setRate] = useState(1);
  const [progress, setProgress] = useState({ loaded: 0, total: 0 });
  const [full, setFull] = useState(false);
  const { s, key } = snap;
  const plan = race.get(key);
  const { rocket } = plan;
  const ended = s.clock >= plan.total - 0.01;
  const several = race.plans.length > 1;

  const onFrame = useCallback(
    (state, v) => {
      at.current = { key: v.me.key, clock: state.clock };
      drawLabels(labels.current, v.labels, v.clear.right);
      const { phases, total } = race.get(v.me.key);
      const rolling = v.playing && !v.waiting;
      film(
        {
          phase: state.phase,
          into: state.clock - phases.find((p) => p.id === state.phase).start,
          rate: v.rate,
          playing: rolling,
          ended: state.clock >= total - 0.05,
        },
        state,
        {
          throttle: v.throttle ?? 0,
          playing: rolling,
          inside: v.mode === 'window',
          far: Boolean(v.map),
          jets: Boolean(v.me.puffs?.mesh.visible),
        },
      );
      const t = performance.now();
      if (t - lastTick.current < 90 && !v.jump) return;
      lastTick.current = t;
      setSnap({
        key: v.me.key,
        s: state,
        waiting: v.waiting && !v.marsFailed,
        failed: v.marsFailed,
        mode: v.mode,
        mapped: Boolean(v.map),
      });
    },
    [race, film],
  );
  /** Moves to another ship at the same moment of the calendar. */
  const ride = useCallback(
    (next) => {
      if (next === at.current.key) return;
      const to = race.get(next);
      const now = race.get(at.current.key).at(at.current.clock);
      const clock = to.clockAt(now.utc);
      view.current?.ride(next);
      at.current = { key: next, clock };
      setSnap((q) => ({ ...q, key: next, s: to.at(clock) }));
      announce(`You now ride in ${to.rocket.spoken}.`);
      onRide(next);
    },
    [race, announce, onRide],
  );
  const load = useCallback(
    async () => new FlightView({ race, key: at.current.key, reduced, onFrame, onPick: ride }),
    [race, reduced, onFrame, ride],
  );
  const onView = useCallback((v) => {
    view.current = v;
    if (at.current.key !== v.me.key) v.take(v.crafts.find((c) => c.key === at.current.key));
    if (at.current.clock > 0.5) v.seek(at.current.clock); // started again: carry on where it stopped
    setReady(true);
  }, []);

  useEffect(() => onProgress(setProgress), []);
  useEffect(() => {
    if (view.current) view.current.playing = playing && !ended;
  }, [playing, ready, ended]);
  useEffect(() => {
    if (view.current) view.current.rate = rate;
  }, [rate, ready]);
  useEffect(() => filmOver, [filmOver]);
  useEffect(() => {
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = before;
    };
  }, []);
  // The camera aims at the part of the picture that no panel covers.
  useEffect(() => {
    if (!ready) return undefined;
    const measure = () => view.current?.setMargins(freeEdges(root.current));
    measure();
    const id = setInterval(measure, 700); // captions come and go
    return () => clearInterval(id);
  }, [ready]);
  useEffect(() => {
    const change = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);

  const seek = useCallback(
    (clock) => {
      const c = Math.min(plan.total, Math.max(0, clock));
      view.current?.seek(c);
      at.current = { ...at.current, clock: c };
      setSnap((q) => ({ ...q, s: plan.at(c) }));
    },
    [plan],
  );
  const setCamera = useCallback((mode) => {
    view.current?.setCamera(mode);
    if (mode === 'free' && view.current) view.current.mode = 'free';
    setSnap((q) => ({ ...q, mode }));
  }, []);
  /** Everything quiet, or everything back. */
  const mute = useCallback(() => {
    const on = music !== false || ship !== false;
    wake();
    setSound({ music: !on, ship: !on });
    announce(on ? 'Sound off.' : 'Sound on.');
  }, [music, ship, wake, setSound, announce]);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else root.current?.requestFullscreen?.().catch(() => {});
  };

  // Keyboard: space, arrows, 1–5, C for camera, N for the next ship, M for sound. Ignored while typing in a control that needs the key.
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
      else if (e.key === 'm' || e.key === 'M') mute();
      else if ((e.key === 'n' || e.key === 'N') && several) {
        const i = race.plans.indexOf(plan);
        ride(race.plans[(i + 1) % race.plans.length].rocket.key);
      } else if (e.key === 'c' || e.key === 'C')
        setCamera(
          CAMERAS[
            (CAMERAS.findIndex((x) => x.id === (view.current?.mode ?? 'auto')) + 1) % CAMERAS.length
          ].id,
        );
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [plan, race, several, seek, setCamera, ride, mute]);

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
      {/* The names are a shortcut for the mouse; the list of ships does the same for everyone. */}
      <div
        ref={labels}
        className="flight-screen__labels"
        aria-hidden="true"
        onClick={(e) => e.target.dataset.ship && ride(e.target.dataset.ship)}
      />

      <div className="flight-screen__top">
        <div className="flight-screen__id">
          <strong>{rocket.label}</strong>
          <span className="mono">
            {fmtDay(s.utc)}
            <span className="flight-screen__hour">, {hour(s.utc)} UTC</span>
          </span>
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
          <SoundMenu />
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

      <div className="flight-screen__panels">
        <dl className="flight-screen__data">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd className="mono">{v}</dd>
            </div>
          ))}
        </dl>
        {several ? (
          <RaceBoard race={race} you={key} state={s} onRide={ride} />
        ) : (
          !snap.mapped &&
          (s.phase === 'departure' || s.phase === 'cruise' || s.phase === 'arrival') && (
            <div className="flight-screen__map">
              <OrbitDiagram trips={trips} selected={rocket.key} ms={s.utc} />
            </div>
          )
        )}
      </div>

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

      {ended && <TheEnd race={race} plan={plan} onDone={onDone} onExit={onExit} onRide={ride} />}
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
            {ready
              ? 'Getting Mars and Jezero Crater ready'
              : several
                ? `Getting Earth and ${race.plans.length} ships ready`
                : 'Getting Earth and your ship ready'}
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

/** How much of each edge of the screen the panels cover, as shares of its width and height. */
function freeEdges(root) {
  const none = { left: 0, right: 0, top: 0, bottom: 0, low: 0 };
  const all = root?.getBoundingClientRect();
  if (!all?.width) return none;
  const box = (name) => {
    const r = root.querySelector(name)?.getBoundingClientRect();
    return r?.width ? r : null;
  };
  const [tools, data, side, caption, bar] = [
    '.flight-screen__top',
    '.flight-screen__data',
    '.race, .flight-screen__map',
    '.flight-screen__caption',
    '.flight-screen__bar',
  ].map(box);
  const wide = (r) => r && r.width > all.width * 0.45;
  const top = Math.max(
    tools?.bottom ?? 0,
    wide(data) ? data.bottom : 0,
    wide(side) ? side.bottom : 0,
  );
  const bottom = wide(caption) ? caption.top : (bar?.top ?? all.height);
  return {
    left: data && !wide(data) ? data.right / all.width : 0,
    right: side && !wide(side) ? 1 - side.left / all.width : 0,
    top: top / all.height,
    bottom: 1 - bottom / all.height,
    low: 1 - (caption?.top ?? bottom) / all.height,
  };
}

/** After the last picture: who arrived when, and what to do next. */
function TheEnd({ race, plan, onDone, onExit, onRide }) {
  const order = finish(race);
  const place = order.findIndex((o) => o.key === plan.rocket.key);
  const next = order[place + 1];
  const several = order.length > 1;
  const same = order.every((o) => o.behind === 0);
  const home =
    plan.arrivalMs + (plan.mission.duration.surfaceStay + plan.mission.duration.return) * 1000;
  return (
    <div className="flight-screen__end" role="group" aria-label="End of the flight">
      <h2>
        {!several
          ? 'The crew is on Mars.'
          : same || !next
            ? 'Everyone is on Mars.'
            : place === 0
              ? `${cap(plan.rocket.spoken)} is first on Mars.`
              : `${cap(plan.rocket.spoken)} is on Mars.`}
      </h2>
      {several && (
        <ol className="flight-screen__finish">
          {order.map((o, i) => (
            <li key={o.key} data-you={o.key === plan.rocket.key || undefined}>
              <span className="mono">{same ? 1 : o.place}</span>
              <span>
                <strong>{o.label}</strong>
                <span>
                  {fmtDay(o.touchdownMs)}
                  {i > 0 && !same && `, ${o.behind} day${o.behind === 1 ? '' : 's'} later`}
                </span>
              </span>
              <span className="mono">{o.days} days</span>
            </li>
          ))}
        </ol>
      )}
      <p>
        {several ? 'Days count' : `${Math.round(plan.rocket.transit)} days`} from Earth orbit to
        {several ? ' Mars orbit' : ' Jezero Crater'}. {several ? 'This crew' : 'They'} will be home
        on {fmtDay(home)}.
      </p>
      <div>
        <Button variant="primary" onClick={onDone}>
          See the results
        </Button>
        {next && !same && (
          <Button onClick={() => onRide(next.key)}>
            Ride on in {race.get(next.key).rocket.spoken}
          </Button>
        )}
        <Button onClick={onExit}>Change the plan</Button>
      </div>
    </div>
  );
}
