import { toDays } from '../../physics/index.js';
import './MissionTimeline.css';

const day = (ms) =>
  new Date(ms).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** The whole mission on one line: out, wait for the planets, home. */
export default function MissionTimeline({ ship }) {
  const m = ship.mission;
  if (!m) return null;
  const dep = Date.parse(m.departureDate);
  const arr = Date.parse(m.arrivalDate);
  const back = arr + m.duration.surfaceStay * 1000;
  const home = back + m.duration.return * 1000;
  const parts = [
    { id: 'out', label: 'Fly out', days: toDays(m.duration.outbound), from: dep },
    { id: 'stay', label: 'On Mars', days: toDays(m.duration.surfaceStay), from: arr },
    { id: 'back', label: 'Fly home', days: toDays(m.duration.return), from: back },
  ];
  return (
    <section className="timeline panel" aria-label="Mission dates">
      <ol>
        {parts.map((p) => (
          <li key={p.id} data-part={p.id} style={{ flexGrow: p.days }}>
            <span className="timeline__bar" aria-hidden="true" />
            <strong>{p.label}</strong>
            <span>{Math.round(p.days)} days</span>
            <span className="timeline__date">{day(p.from)}</span>
          </li>
        ))}
      </ol>
      <p className="timeline__end">
        Home <strong>{day(home)}</strong>
        <span>
          The stay is that long because the planets have to line up again.
          {m.returnLeg
            ? ` The crew hits Earth’s air at ${(m.returnLeg.earthEntrySpeed / 1000).toFixed(1)} km/s.`
            : ''}
        </span>
      </p>
    </section>
  );
}
