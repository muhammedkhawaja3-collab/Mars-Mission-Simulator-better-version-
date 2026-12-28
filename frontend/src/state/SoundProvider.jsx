import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SoundEngine } from '../audio/engine.js';
import { SoundContext } from './context.js';

const KEY = 'mars-sound';
/** 'auto': the film has sound, the planning pages stay quiet until someone turns the music on. */
const DEFAULTS = { music: 'auto', ship: 'auto', volume: 70 };
const CHOICES = [true, false, 'auto'];

const read = () => {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY)) ?? {};
    return {
      music: CHOICES.includes(v.music) ? v.music : DEFAULTS.music,
      ship: CHOICES.includes(v.ship) ? v.ship : DEFAULTS.ship,
      volume: Number.isFinite(v.volume) ? Math.min(100, Math.max(0, v.volume)) : DEFAULTS.volume,
    };
  } catch {
    return DEFAULTS;
  }
};

/**
 * Music and ship sounds for the whole app. The film calls `film` once a frame and
 * `filmOver` when it closes; everything else only changes settings. Nothing makes
 * a sound before a click, and nothing at all on the planning pages unless asked.
 */
export default function SoundProvider({ children }) {
  const [settings, setSettings] = useState(read);
  const engine = useRef(null);
  const now = useRef(settings);
  const filming = useRef(false);

  useEffect(() => {
    now.current = settings;
    engine.current?.setVolume(settings.volume);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(settings));
    } catch {
      /* private window: the choice lasts until the tab closes */
    }
  }, [settings]);

  /** Call this from the click or key that asks for sound. */
  const wake = useCallback(() => {
    engine.current ??= SoundEngine.create();
    if (!engine.current) return;
    engine.current.setVolume(now.current.volume);
    engine.current.wake();
  }, []);
  const set = useCallback((change) => setSettings((old) => ({ ...old, ...change })), []);

  const film = useCallback((frame, state, view) => {
    filming.current = true;
    engine.current?.frame(frame, state, view, {
      music: now.current.music !== false,
      ship: now.current.ship !== false,
    });
  }, []);
  const filmOver = useCallback(() => {
    filming.current = false;
    engine.current?.leaveFilm();
  }, []);

  // The planning music looks after itself; without anything to play, the audio hardware rests.
  useEffect(() => {
    let idle = 0;
    const id = setInterval(() => {
      const e = engine.current;
      if (!e || document.hidden) return;
      if (filming.current) {
        idle = 0;
        return;
      }
      const on = now.current.music === true;
      if (e.ctx.state === 'running') e.music.planning(on);
      idle = on ? 0 : idle + 1;
      if (idle === 14) e.sleep();
    }, 500);
    const hide = () => {
      if (document.hidden) engine.current?.sleep();
      else if (filming.current || now.current.music === true) engine.current?.wake();
    };
    document.addEventListener('visibilitychange', hide);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);
  // A phone call or another app can stop the sound; the next tap brings it back.
  useEffect(() => {
    const again = () => {
      const { music, ship } = now.current;
      const wanted = filming.current ? music !== false || ship !== false : music === true;
      if (wanted) wake();
    };
    window.addEventListener('pointerup', again);
    window.addEventListener('keydown', again);
    return () => {
      window.removeEventListener('pointerup', again);
      window.removeEventListener('keydown', again);
    };
  }, [wake]);

  const value = useMemo(
    () => ({ ...settings, set, wake, film, filmOver }),
    [settings, set, wake, film, filmOver],
  );
  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>;
}
