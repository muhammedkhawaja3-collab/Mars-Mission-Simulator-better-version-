import { toDays } from '../../physics/index.js';
import { daysLost } from '../../model/explain.js';
import { fmtDay } from '../../model/format.js';
import { verdict } from '../../model/verdict.js';
import './Outcome.css';

const SEGMENTS = [
  { id: 'departure', label: 'Leave Earth', tone: 'a' },
  { id: 'capture', label: 'Stop at Mars', tone: 'b' },
  { id: 'reserve', label: 'Reserve', tone: 'c' },
];

/** Where the ship's speed budget goes. */
function Budget({ ship }) {
  const d = ship.mission.deltaV;
  const parts = {
    departure: d.departure,
    capture: d.capture,
    reserve: Math.max(0, d.capability - d.total),
  };
  const total = d.capability;
  return (
    <figure className="budget">
      <figcaption>
        What the {(total / 1000).toFixed(2)} km/s in the tanks buys{' '}
        <span className="text-subtle">(Δv)</span>
      </figcaption>
      <div className="budget__bar" aria-hidden="true">
        {SEGMENTS.filter((s) => parts[s.id] > 0).map((s) => (
          <span key={s.id} data-tone={s.tone} style={{ flexGrow: parts[s.id] }} />
        ))}
      </div>
      <ul>
        {SEGMENTS.map((s) => (
          <li key={s.id} data-tone={s.tone}>
            {s.label}
            <strong>
              {s.id === 'capture' && parts.capture === 0
                ? 'uses air'
                : `${(parts[s.id] / 1000).toFixed(2)}`}
            </strong>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** Results for the chosen ship. */
export default function Outcome({ ship }) {
  const v = verdict(ship);
  const m = ship.mission;
  return (
    <section className="outcome" aria-labelledby="outcome-title" aria-live="polite">
      <h3 id="outcome-title" className="outcome__title" data-ok={v.ok}>
        {v.title}
      </h3>
      <p className="outcome__text">{v.text}</p>
      {m && (
        <>
          <dl className="outcome__stats">
            <div>
              <dt>Flight to Mars</dt>
              <dd>{Math.round(ship.transit)} days</dd>
              <dd className="outcome__sub">
                {fmtDay(m.departureDate)} to {fmtDay(m.arrivalDate)}
              </dd>
              {daysLost(ship) > 2 && (
                <dd className="outcome__sub">
                  Alone, from {fmtDay(ship.alone.departure)}: {ship.alone.days} days
                </dd>
              )}
            </div>
            <div>
              <dt>Whole mission</dt>
              <dd>{(toDays(m.duration.total) / 365.25).toFixed(1)} years</dd>
              <dd className="outcome__sub">
                {Math.round(toDays(m.duration.surfaceStay))} days on Mars
              </dd>
            </div>
            <div>
              <dt>Launches</dt>
              <dd>{ship.launches}</dd>
              <dd className="outcome__sub">{ship.launchVehicleName}</dd>
            </div>
            <div>
              <dt>Weight in orbit</dt>
              <dd>{ship.imleo.toLocaleString('en-US')} t</dd>
              <dd className="outcome__sub">
                {Math.round((m.mass.propellant / m.mass.initialMassInLEO) * 100)}% is propellant
              </dd>
            </div>
            <div>
              <dt>Radiation, whole trip</dt>
              <dd>{ship.missionDose.toLocaleString('en-US')} mSv</dd>
              <dd className="outcome__sub">{Math.round(ship.careerRadPct)}% of the career limit</dd>
            </div>
            <div>
              <dt>Transport cost</dt>
              <dd>${ship.cost.toFixed(1)}B</dd>
              <dd className="outcome__sub">rough estimate</dd>
            </div>
          </dl>
          <Budget ship={ship} />
        </>
      )}
    </section>
  );
}
