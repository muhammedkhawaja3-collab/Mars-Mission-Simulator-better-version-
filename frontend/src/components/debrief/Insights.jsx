import { explainResults } from '../../model/explain.js';
import EventLog from './EventLog.jsx';
import './Insights.css';

/** What each number in the results is based on. */
const SOURCES = [
  ['Planet positions', 'JPL approximate elements (Standish)'],
  ['Mission design', 'NASA Design Reference Architecture 5.0, NASA-SP-2009-566'],
  [
    'Radiation',
    'Curiosity RAD: Zeitlin et al. 2013 (1.84 mSv a day in space), Hassler et al. 2014 (0.64 mSv a day on Mars). Career limit: NASA-STD-3001',
  ],
  [
    'Engines',
    'RL10 (about 460 s). Nuclear: 900 s is NASA’s design value, ground tests reached about 875 s. Starship: about 380 s, not published by SpaceX',
  ],
  [
    'Launch rockets',
    'SLS Block 1, 95 t, about $2.2 billion each (NASA OIG IG-22-003). Falcon Heavy, 63.8 t. New Glenn, 45 t',
  ],
  [
    'Food, water and air',
    'NASA BVAD Rev 2, NASA/TP-2015-218570. Water recycling as on the space station, 93 to 98%',
  ],
];

/** The results explained, the random events, and where the numbers come from. */
export default function Insights({ rockets, config }) {
  return (
    <div className="insights">
      <section aria-labelledby="insights-title">
        <h3 id="insights-title">What the numbers say</h3>
        <dl className="insights__points">
          {explainResults(rockets).map((p) => (
            <div key={p.id} data-bad={p.bad || undefined}>
              <dt>{p.title}</dt>
              <dd>{p.text}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="insights__side">
        <EventLog rockets={rockets} seed={config.seed} />
        <section aria-labelledby="sources-title">
          <h3 id="sources-title">Data sources</h3>
          <dl className="insights__sources">
            {SOURCES.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </div>
  );
}
