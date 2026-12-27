import { useEffect, useState } from 'react';
import { rightNow } from '../../model/now.js';
import './NowStrip.css';

const lightTime = (min) =>
  `${Math.floor(min)} min ${String(Math.round((min % 1) * 60) % 60).padStart(2, '0')} s`;

/** Facts worked out for this moment by the same code that plans the missions. */
export default function NowStrip({ now = Date.now }) {
  const [state, setState] = useState(() => rightNow(now()));
  useEffect(() => {
    const id = setInterval(() => setState(rightNow(now())), 15_000);
    return () => clearInterval(id);
  }, [now]);
  const days = state.windowInDays;
  return (
    <section className="now" aria-labelledby="now-title">
      <div className="container">
        <h2 id="now-title" className="visually-hidden">
          Right now
        </h2>
        <dl className="now__grid">
          <div>
            <dt>Earth to Mars, right now</dt>
            <dd>{state.distanceMkm.toFixed(1)} million km</dd>
          </div>
          <div>
            <dt>A radio message takes</dt>
            <dd>{lightTime(state.lightMinutes)}</dd>
          </div>
          <div>
            <dt>Clock at Jezero Crater</dt>
            <dd>
              {state.jezeroTime}{' '}
              <span>
                {state.jezeroSun}, northern {state.season}
              </span>
            </dd>
          </div>
          <div>
            <dt>Next good launch date</dt>
            <dd>
              {new Date(state.window.departureDate).toLocaleDateString('en-GB', {
                month: 'short',
                year: 'numeric',
                timeZone: 'UTC',
              })}{' '}
              <span>in {days.toLocaleString('en-US')} days</span>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
