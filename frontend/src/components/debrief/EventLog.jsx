import { summarizeEvents } from '../../model/eventDisplay.js';

/** Every random event of the whole mission, per ship, one line per kind. */
export default function EventLog({ rockets, seed }) {
  const flying = rockets.filter((r) => !r.failed);
  return (
    <section className="event-log" aria-labelledby="event-log-title">
      <h3 id="event-log-title">Random events (seed {seed})</h3>
      <dl className="event-log__ships">
        {flying.map((r) => (
          <div key={r.key}>
            <dt>
              <span className="swatch" style={{ '--swatch': r.color }} aria-hidden="true" />
              {r.label}
              {r.aborted && <span className="text-danger">had to turn back</span>}
            </dt>
            {r.events.length === 0 && <dd>None</dd>}
            {summarizeEvents(r.events).map((line) => (
              <dd key={line}>{line}</dd>
            ))}
          </div>
        ))}
      </dl>
      <p className="event-log__note">
        Drawn at random like in a game; the odds follow your risk setting. Storms add to the dose
        and engine faults use up reserve. The route never depends on them.
      </p>
    </section>
  );
}
