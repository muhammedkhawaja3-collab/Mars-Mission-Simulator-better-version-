import { memo, useMemo } from 'react';
import { CHART_TIME, chartTime, raceBoard, raceCurves } from '../../flight/race.js';
import LineKey from '../ui/LineKey.jsx';
import './RaceBoard.css';

const W = 276;
const H = 126;
const PAD = { left: 28, right: 8, top: 8, bottom: 20 };
const DASH = { nuclear: '7 4', starship: '2 3', player: '8 3 2 3' };

/** Round steps for an axis that reaches `span`: 3 to 5 ticks. */
function roundStep(span) {
  const p = 10 ** Math.floor(Math.log10(span));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => span / s <= 4.5);
}

/** Axes for one of the charts: how to place a value, and which ticks to write. */
function axes({ measure, lines }) {
  const values = lines.flatMap((c) => c.points.map((p) => p[1]));
  const across = (u) => PAD.left + Math.min(1, Math.max(0, u)) * (W - PAD.left - PAD.right);
  const up = (u) => H - PAD.bottom - Math.min(1, Math.max(0, u)) * (H - PAD.top - PAD.bottom);
  if (measure === 'speed') {
    const [a, b] = [chartTime(CHART_TIME.from), chartTime(CHART_TIME.to)];
    const [low, high] = [7000, Math.ceil(Math.max(...values) / 1000 + 0.2) * 1000];
    return {
      x: (t) => across((chartTime(t) - a) / (b - a)),
      y: (v) => up((v - low) / (high - low)),
      xTicks: [
        [0, '0'],
        [60, '1 min'],
        [600, '10 min'],
        [3600, '1 h'],
      ],
      yTicks: [8, 10, 12, 14, 16, 18, 20]
        .filter((v) => v * 1000 < high)
        .map((v) => [v * 1000, String(v)]),
    };
  }
  const days = Math.max(...lines.map((c) => c.points.at(-1)[0]));
  const step = days > 130 ? 50 : 25;
  const [low, high] = [Math.min(0, ...values), Math.max(1e8, ...values)];
  const rise = roundStep(high - low);
  const from = Math.ceil(low / rise);
  return {
    x: (d) => across(d / days),
    y: (m) => up((m - low) / (high - low) / 1.04),
    xTicks: Array.from({ length: Math.floor((days - step * 0.3) / step) + 1 }, (_, i) => [
      i * step,
      i ? String(i * step) : 'day 0',
    ]),
    yTicks: Array.from({ length: Math.floor(high / rise) - from + 1 }, (_, i) => [
      (from + i) * rise,
      String(+(((from + i) * rise) / 1e9).toFixed(1)),
    ]),
  };
}

/** The lines and axes. They only change with the plan, so they are drawn once. */
const Lines = memo(function Lines({ lines, scale, you, race }) {
  return (
    <>
      {scale.yTicks.map(([v, text]) => (
        <g key={text}>
          <line x1={PAD.left} x2={W - PAD.right} y1={scale.y(v)} y2={scale.y(v)} />
          <text x={PAD.left - 5} y={scale.y(v) + 3.5} textAnchor="end">
            {text}
          </text>
        </g>
      ))}
      {scale.xTicks.map(([v, text], i) => (
        <text key={text} x={scale.x(v)} y={H - 5} textAnchor={i ? 'middle' : 'start'}>
          {text}
        </text>
      ))}
      {lines.map((c) => (
        <path
          key={c.key}
          d={`M${c.points.map(([a, b]) => `${scale.x(a).toFixed(1)} ${scale.y(b).toFixed(1)}`).join('L')}`}
          fill="none"
          stroke={race.get(c.key).rocket.color}
          strokeWidth={c.key === you ? 2.5 : 1.75}
          strokeDasharray={DASH[c.key]}
        />
      ))}
    </>
  );
});

const TITLE = {
  speed: () => 'Speed since ignition, km/s',
  lead: (last) => `Million km ahead of ${last}`,
  left: () => 'Million km left to Mars',
};

/** Speed since ignition near Earth, then who is ahead by how much: one line per ship, a dot where it is now. */
function RaceChart({ race, you, rows, seenFrom, utc }) {
  const curves = useMemo(() => raceCurves(race, seenFrom), [race, seenFrom]);
  const scale = useMemo(() => axes(curves), [curves]);
  const { measure } = curves;
  const since = (utc - race.plans[0].departureMs) / 1000;
  const lastLeft = rows.find((r) => r.key === curves.last.rocket.key).marsDistance;
  const place = (r) => {
    if (measure === 'speed') return [scale.x(since), scale.y(r.speed)];
    const { points } = curves.lines.find((c) => c.key === r.key);
    if (r.share >= 1) return [scale.x(points.at(-1)[0]), scale.y(points.at(-1)[1])]; // where it arrived
    return [
      scale.x(since / 86400),
      scale.y(measure === 'left' ? r.marsDistance : lastLeft - r.marsDistance),
    ];
  };
  const title = TITLE[measure](curves.last.rocket.brief);
  return (
    <figure className="race__chart">
      <figcaption>{title}</figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Chart: ${title}, one line per ship. The numbers for now are in the list below.`}
      >
        <Lines lines={curves.lines} scale={scale} you={you} race={race} />
        {[...rows]
          .sort((a, b) => a.you - b.you)
          .map((r) => {
            const [x, y] = place(r);
            return (
              <circle
                key={r.key}
                cx={x}
                cy={y}
                r={r.you ? 4.5 : 3.5}
                fill={r.you ? '#fff' : r.color}
                stroke={r.you ? r.color : '#0a0c10'}
                strokeWidth={r.you ? 2.5 : 1.5}
              />
            );
          })}
      </svg>
    </figure>
  );
}

const signed = (v) => `${v > 0 ? '+' : '−'}${Math.abs(v / 1000).toFixed(2)}`;

/**
 * All ships at this moment: who leads, how fast each one is and how far apart
 * they are. Each row is also the button that puts you in that ship.
 */
export default function RaceBoard({ race, you, state, onRide }) {
  const { seenFrom, top, rows } = raceBoard(race, you, state);
  return (
    <section className="race" aria-label="All ships, live" data-many={rows.length > 3 || undefined}>
      <RaceChart race={race} you={you} rows={rows} seenFrom={seenFrom} utc={state.utc} />
      <p className="race__head" aria-hidden="true">
        <span>Pick your ship</span>
        <span>{seenFrom === 'earth' ? 'Trip · speed' : 'Trip · speed round the Sun'}</span>
      </p>
      <ul>
        {rows.map((r) => (
          <li key={r.key}>
            <button
              type="button"
              className="race__row"
              aria-pressed={r.you}
              aria-label={`${r.you ? 'You ride in' : 'Ride in'} ${r.label}. ${r.days} days to Mars. ${r.value}. ${r.note}.`}
              style={{ '--ship': r.color }}
              onClick={() => onRide(r.key)}
            >
              <span className="race__rank mono">{r.stage === 'parked' ? '' : r.rank}</span>
              <span className="race__name">
                <LineKey ship={r} />
                {r.brief}
              </span>
              <span className="race__days mono">{r.days} d</span>
              <span className="race__value mono">{r.value}</span>
              <span className="race__more">
                <span className="race__note">{r.note}</span>
                {r.faster !== null && <span className="race__faster mono">{signed(r.faster)}</span>}
              </span>
              <span className="race__bar">
                <span
                  style={{
                    width: `${(seenFrom === 'earth' ? (r.speed ?? 0) / top : r.share) * 100}%`,
                  }}
                />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
