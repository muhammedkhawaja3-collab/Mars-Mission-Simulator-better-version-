import { transferBetween } from '../../physics/index.js';
import { EN_ROUTE, NOW_CHECKED } from '../../model/now.js';
import './Accuracy.css';

/** NASA/TM-2010-216764: launch day, arrival day, launch energy C3 [km²/s²], arrival speed [km/s]. */
const NASA_ROWS = [
  ['2026-11-14', '2027-08-09', 11.11, 2.915],
  ['2028-12-02', '2029-10-16', 8.928, 3.261],
  ['2028-12-10', '2029-07-20', 9.048, 4.892],
  ['2031-01-28', '2031-08-06', 9.0, 5.541],
  ['2033-04-06', '2033-10-01', 8.412, 3.956],
  ['2033-04-20', '2033-11-06', 9.266, 3.311],
];

const day = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

const REAL = [
  [
    'Where everything is',
    'JPL’s orbital elements for Earth and Mars, in three dimensions. The Moon stands where it stood that day.',
  ],
  [
    'The ground at Jezero',
    'NASA and USGS height maps and photos: 1 metre per pixel at the landing site, out to 150 km.',
  ],
  [
    'The map of Mars',
    'NASA’s height map of the whole planet, 1,928 official names, and every craft that came down there. A few were never found: those spots are estimates, and they say so.',
  ],
  [
    'Crew cabins and suits',
    'Built from NASA’s own 3D models: the Gateway station and the Z-2, a suit prototype for Mars.',
  ],
  ['The stars', '9,931 catalogued stars at their real positions, brightness and colour.'],
  ['Sunrise, sunset and seasons on Mars', 'NASA’s Mars24 method, matching its published examples.'],
  ['The landing', 'Flown step by step through a model of Mars’ air: drag, heating, then engines.'],
  ['Radiation', 'Dose rates measured by the Curiosity rover on its trip and on the ground.'],
];

const MADE_UP = [
  [
    'The ships',
    'Real kinds of parts, put together our own way. Nobody has built these ships. Propellant, mass and tank size are calculated.',
  ],
  [
    'Close-up ground detail',
    'Pebbles, ripples and cracks smaller than a metre are generated. The number of rocks follows counts from real landing sites.',
  ],
  [
    'The base',
    'The ice house is a concept based on a NASA Langley study. The base is not part of the mission’s mass or cost.',
  ],
  [
    'Weather on Earth',
    'The clouds come from one NASA-based picture of the whole Earth, not from that day. Their height, the lightning and the polar lights are added where they are common.',
  ],
  [
    'Sounds',
    'What a crew would hear through the walls, made in code. Nobody has recorded these ships.',
  ],
  ['Cost and odds of success', 'Rough estimates, useful for comparing ships, not for a budget.'],
  ['Events on the way', 'Solar storms and faults are drawn at random from a seed, like in a game.'],
  [
    'The shared start',
    'Every ship lights its engines in the same second, side by side, so you can compare them. How fast they pull apart is calculated. A real fleet would keep kilometres apart, and each ship would start at its own point of the orbit, up to about 25 minutes apart, so that all of them leave in the right direction. Their landers also stand closer together than would be safe.',
  ],
  [
    'Time',
    'Months are squeezed into minutes, and the clock slows down while the engines light. Speeds, dates and positions on screen are the real ones for that moment. After landing, a real crew would wait for hours before going outside.',
  ],
];

const LEFT_OUT = [
  'Other planets’ pull and mid-course corrections',
  'The lander, ascent ship and surface cargo in the mass and cost of the chemical and nuclear plans (sent ahead)',
  'Propellant made or stored for the trip home',
  'Splitting a long departure burn into several short ones',
  'Weather: the landing always gets a clear day',
];

/** What to trust, what is invented, and how the numbers compare with NASA's. */
export default function Accuracy() {
  return (
    <section id="accuracy" className="accuracy container" aria-labelledby="accuracy-title">
      <div className="section-head">
        <h2 id="accuracy-title">How accurate is this?</h2>
        <p className="section-head__sub">
          The orbits match NASA’s own tables. Other parts are estimates, and they are marked.
        </p>
      </div>
      <div className="accuracy__grid">
        <div className="panel accuracy__table">
          <h3>Checked against NASA’s Mars trajectory handbook</h3>
          <div
            className="table-scroll"
            role="region"
            aria-label="Comparison with NASA"
            tabIndex={-1}
          >
            <table>
              <colgroup>
                <col />
                <col span={2} />
                <col span={2} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" rowSpan={2}>
                    Launch and arrival
                  </th>
                  <th scope="colgroup" colSpan={2}>
                    Launch energy
                  </th>
                  <th scope="colgroup" colSpan={2}>
                    Arrival speed
                  </th>
                </tr>
                <tr>
                  <th scope="col">NASA</th>
                  <th scope="col">This app</th>
                  <th scope="col">NASA</th>
                  <th scope="col">This app</th>
                </tr>
              </thead>
              <tbody>
                {NASA_ROWS.map(([dep, arr, c3, v]) => {
                  const t = transferBetween(Date.parse(dep), Date.parse(arr));
                  return (
                    <tr key={dep}>
                      <th scope="row">
                        {day(dep)} <span>to {day(arr)}</span>
                      </th>
                      <td>{c3.toFixed(2)}</td>
                      <td>{(t.c3 / 1e6).toFixed(2)}</td>
                      <td>{v.toFixed(2)}</td>
                      <td>{(t.vInfArrival / 1000).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="accuracy__note">
            Energy in km²/s², speed in km/s. NASA values: Burke, Falck and McGuire,{' '}
            <a href="https://ntrs.nasa.gov/citations/20100037210" rel="noreferrer" target="_blank">
              NASA/TM-2010-216764
            </a>
            . Your browser worked out the “this app” columns just now. Twelve such trips are checked
            by the app’s tests, all within 0.15%.
          </p>
        </div>
        <div className="panel">
          <h3>Real data</h3>
          <dl className="accuracy__list">
            {REAL.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="panel">
          <h3>Estimated or invented</h3>
          <dl className="accuracy__list">
            {MADE_UP.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="panel">
          <h3>Left out</h3>
          <ul className="accuracy__bullets">
            {LEFT_OUT.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <h3>Flying to Mars right now</h3>
          <dl className="accuracy__list">
            {EN_ROUTE.map((m) => (
              <div key={m.id}>
                <dt>{m.name}</dt>
                <dd>
                  {m.who}. Launched {day(m.launched)}, arrives{' '}
                  {m.arrives.length === 4
                    ? m.arrives
                    : new Date(`${m.arrives}-01`).toLocaleDateString('en-GB', {
                        month: 'short',
                        year: 'numeric',
                        timeZone: 'UTC',
                      })}
                  ; {m.note}.
                </dd>
              </div>
            ))}
          </dl>
          <p className="accuracy__note">Checked in {NOW_CHECKED}.</p>
        </div>
      </div>
      <details className="panel accuracy__credits">
        <summary>Sources and picture credits</summary>
        <ul>
          <li>
            Mars surface: Viking colour mosaic (MDIM 2.1), MOLA and MOLA–HRSC height maps,
            NASA/USGS. Base colour map: Solar System Scope, CC BY 4.0.
          </li>
          <li>
            Jezero Crater: Mars 2020 landing maps, Fergason et al. 2020 (USGS), made from HiRISE and
            CTX images, NASA/JPL-Caltech/University of Arizona/MSSS.
          </li>
          <li>
            Map of Mars: names from the IAU/USGS Gazetteer of Planetary Nomenclature. Landing spots
            from NASA’s Planetary Data System, Golombek et al. 2019 (InSight), Bridges et al. 2017
            (Beagle 2) and the Planetary Society.
          </li>
          <li>
            Crew cabins and suits: adapted from NASA’s 3D models of the Gateway station and the Z-2
            suit (NASA 3D Resources), with new surfaces. Engines, lander, base, rocks and ground
            were modelled for this app.
          </li>
          <li>
            Earth by day and night, clouds, and the Moon: Solar System Scope, CC BY 4.0, based on
            NASA images. Place of the Moon: Meeus, Astronomical Algorithms.
          </li>
          <li>
            Stars: XHIP catalogue (Anderson and Francis 2012) and Milky Way outlines (J. R. Vieira),
            both through d3-celestial, BSD-3.
          </li>
          <li>
            Orbits: JPL approximate positions of the planets (Standish). Mars clock and Sun: Allison
            and McEwen 2000, NASA GISS Mars24.
          </li>
          <li>
            Radiation: Zeitlin et al. 2013 and Hassler et al. 2014 (Curiosity RAD). Career limit:
            NASA-STD-3001.
          </li>
          <li>
            Rocks: Golombek and Rapp 1997. Mission design values: NASA Design Reference Architecture
            5.0.
          </li>
          <li>This app is a student project. It is not made or endorsed by NASA or SpaceX.</li>
        </ul>
      </details>
    </section>
  );
}
