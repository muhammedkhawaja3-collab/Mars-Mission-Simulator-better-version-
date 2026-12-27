import { useEffect, useRef, useState } from 'react';
import { useGraphics } from '../../state/context.js';
import { hasWebGL2 } from '../../scene/core/quality.js';
import './SceneCanvas.css';

/**
 * A live 3D picture. Three.js and the scene load on demand, drawing stops when
 * the canvas is off screen, and a still picture (or `fallback`) is shown when 3D
 * is off or not available.
 *
 * @param {object} props
 * @param {() => Promise<object>} props.load       Resolves to a view (see scene/core/Stage.js).
 * @param {(view: object, stage: object) => void} [props.onView]
 * @param {string} props.label                     What the picture shows, for screen readers.
 * @param {string} [props.poster]                  Still image under the canvas.
 * @param {React.ReactNode} [props.fallback]       Shown when there is no 3D.
 * @param {boolean} [props.interactive]            The canvas takes focus and pointer input.
 * @param {boolean} [props.paused]
 * @param {'low'|'medium'|'high'} [props.tier]     Overrides the viewer's graphics setting.
 * @param {() => void} [props.onFail]              The 3D view could not start, or stopped.
 */
export default function SceneCanvas({
  load,
  onView,
  label,
  poster,
  fallback,
  interactive = false,
  paused = false,
  tier: forced,
  onFail,
  className = '',
  children,
}) {
  const { quality } = useGraphics();
  const [supported] = useState(hasWebGL2);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const holder = useRef(null);
  const stageRef = useRef(null);
  const pausedRef = useRef(paused);
  const latest = useRef({ load, onView, onFail });
  useEffect(() => {
    latest.current = { load, onView, onFail };
  });
  const on = supported && quality !== 'off';

  useEffect(() => {
    if (!on || !holder.current) return undefined;
    let dead = false;
    let watch;
    const fail = (how) => {
      if (dead) return;
      setStatus(how);
      latest.current.onFail?.();
    };
    const canvas = document.createElement('canvas');
    canvas.className = 'scene__canvas';
    if (interactive) canvas.tabIndex = 0;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    holder.current.append(canvas);
    setStatus('loading');
    (async () => {
      try {
        const { Stage } = await import('../../scene/core/Stage.js');
        if (dead) return;
        // If the graphics chip gave up once, try again with less to draw.
        const tier = forced ?? (quality !== 'auto' ? quality : attempt > 0 ? 'low' : undefined);
        const stage = new Stage(canvas, {
          tier,
          onLost: () => fail('lost'),
          onBroken: () => fail('failed'),
        });
        stageRef.current = stage;
        const view = await latest.current.load();
        if (dead) return;
        const ok = await stage.setView(view);
        if (!ok || dead) return;
        latest.current.onView?.(view, stage);
        setStatus('ready');
        const run = (visible) => (visible && !pausedRef.current ? stage.start() : stage.stop());
        stage.visible = true;
        if (typeof IntersectionObserver === 'function') {
          watch = new IntersectionObserver(([e]) => {
            stage.visible = e.isIntersecting;
            run(e.isIntersecting);
          });
          watch.observe(canvas);
        } else run(true);
      } catch (err) {
        if (!dead) {
          console.error('The 3D view could not start', err);
          fail('failed');
        }
      }
    })();
    return () => {
      dead = true;
      watch?.disconnect();
      stageRef.current?.dispose();
      stageRef.current = null;
      canvas.remove();
    };
  }, [on, quality, forced, attempt, interactive, label]);

  useEffect(() => {
    pausedRef.current = paused;
    const stage = stageRef.current;
    if (!stage?.view) return;
    if (paused) stage.stop();
    else if (stage.visible) stage.start();
  }, [paused]);

  return (
    <div className={`scene ${className}`} data-status={on ? status : 'off'}>
      {poster && (
        <img
          className="scene__poster"
          src={poster}
          alt={on && status === 'ready' ? '' : label}
          decoding="async"
        />
      )}
      {on && <div className="scene__holder" ref={holder} />}
      {!on && fallback}
      {on && status === 'loading' && !poster && <p className="scene__note">Loading the 3D view…</p>}
      {on && (status === 'failed' || status === 'lost') && (
        <p className="scene__note" role="status">
          The 3D view stopped.{' '}
          <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>
            Start it again
          </button>
        </p>
      )}
      {children}
    </div>
  );
}
