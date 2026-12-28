import { useGraphics, useMotion, useSound } from '../../state/context.js';
import './Header.css';

const QUALITY = [
  ['auto', 'Auto'],
  ['high', 'High'],
  ['medium', 'Medium'],
  ['low', 'Low'],
  ['off', 'No 3D'],
];

/** Name, page links and the settings that belong to the whole app: music, graphics, motion. */
export default function Header({ phase, onHome }) {
  const { reduced, toggle } = useMotion();
  const { quality, setQuality } = useGraphics();
  const { music, set, wake } = useSound();
  const playing = music === true;
  return (
    <header className="header">
      <div className="container header__inner">
        <a
          className="header__brand"
          href="#top"
          onClick={
            phase === 'setup'
              ? undefined
              : (e) => {
                  e.preventDefault();
                  onHome();
                }
          }
        >
          <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true" focusable="false">
            <g
              fill="none"
              stroke="var(--color-text)"
              strokeWidth="1.3"
              strokeLinecap="round"
              transform="rotate(-24 14 14)"
            >
              <path d="M1 14a13 4.6 0 0 1 26 0" />
              <circle cx="14" cy="14" r="7.2" fill="var(--color-accent)" stroke="none" />
              <path d="M1 14a13 4.6 0 0 0 26 0" />
            </g>
          </svg>
          Mars Mission Control
        </a>
        {phase === 'setup' && (
          <nav className="header__nav" aria-label="Page">
            <a href="#plan">Plan</a>
            <a href="#compare">Compare</a>
            <a href="#accuracy">Accuracy</a>
          </nav>
        )}
        <div className="header__tools">
          <button
            type="button"
            className="btn btn--ghost btn--sm header__music"
            aria-pressed={playing}
            onClick={() => {
              wake();
              set({ music: !playing });
            }}
          >
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true" focusable="false">
              <path
                d="M6 12.2V3.4l7-1.4v8.6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <ellipse cx="4.2" cy="12.4" rx="2.1" ry="1.7" fill="currentColor" />
              <ellipse cx="11.2" cy="10.8" rx="2.1" ry="1.7" fill="currentColor" />
            </svg>
            Music
          </button>
          <label className="header__quality">
            <span>Graphics</span>
            <select value={quality} onChange={(e) => setQuality(e.target.value)}>
              {QUALITY.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            aria-pressed={reduced}
            onClick={toggle}
          >
            Reduce motion
          </button>
        </div>
      </div>
    </header>
  );
}
