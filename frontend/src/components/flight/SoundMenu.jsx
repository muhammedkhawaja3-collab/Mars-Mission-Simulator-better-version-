import { useEffect, useRef, useState } from 'react';
import { useSound } from '../../state/context.js';
import './SoundMenu.css';

/** Sound of the film: music, what the crew hears, and how loud. */
export default function SoundMenu() {
  const { music, ship, volume, set, wake } = useSound();
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const button = useRef(null);
  const on = (music !== false || ship !== false) && volume > 0;

  useEffect(() => {
    if (!open) return undefined;
    const outside = (e) => !box.current?.contains(e.target) && setOpen(false);
    const escape = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const change = (what) => {
    wake();
    set(what);
  };
  return (
    <div className="sound" ref={box}>
      <button
        ref={button}
        type="button"
        className="tool"
        aria-expanded={open}
        aria-controls="sound-panel"
        onClick={() => setOpen(!open)}
      >
        {on ? 'Sound on' : 'Sound off'}
      </button>
      <div id="sound-panel" className="sound__panel" role="group" aria-label="Sound" hidden={!open}>
        <label className="sound__row">
          <input
            type="checkbox"
            checked={music !== false}
            onChange={(e) => change({ music: e.target.checked })}
          />
          <span>
            Music
            <small>Follows the film at normal speed</small>
          </span>
        </label>
        <label className="sound__row">
          <input
            type="checkbox"
            checked={ship !== false}
            onChange={(e) => change({ ship: e.target.checked })}
          />
          <span>
            Ship and wind
            <small>What the crew hears. Space itself is silent</small>
          </span>
        </label>
        <label className="sound__volume">
          <span>Volume</span>
          <input
            type="range"
            className="slider"
            min="0"
            max="100"
            step="5"
            value={volume}
            style={{ '--fill': `${volume}%` }}
            aria-valuetext={`${volume} percent`}
            onChange={(e) => change({ volume: Number(e.target.value) })}
          />
        </label>
      </div>
    </div>
  );
}
