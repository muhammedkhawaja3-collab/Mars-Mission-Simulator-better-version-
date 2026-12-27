import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DAY, deltaVMargin } from '../../physics/index.js';
import { ALL_SHIPS } from '../../model/catalog.js';
import { dateGrid } from '../../model/dateGrid.js';
import Button from '../ui/Button.jsx';
import '../ui/Field.css';
import './LaunchDates.css';

const DAY_MS = DAY * 1000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const short = (ms) =>
  new Date(ms).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
const month = (ms) => new Date(ms).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });

/** One hue, brighter = easier. Stops from hardest to easiest. */
const RAMP = [
  [17, 26, 33],
  [20, 52, 60],
  [25, 86, 94],
  [38, 130, 132],
  [79, 180, 172],
  [150, 224, 214],
  [226, 250, 246],
];
function ramp(t) {
  const x = Math.min(0.9999, Math.max(0, t)) * (RAMP.length - 1);
  const i = Math.floor(x);
  return RAMP[i].map((c, k) => c + (RAMP[i + 1][k] - c) * (x - i));
}

const PAD = { left: 44, right: 14, top: 34, bottom: 46 };

/**
 * Launch-date chart: every launch day against every flight time. Bright means
 * easy; the outlined area is what the chosen ship can fly. Click to use a date.
 */
export default function LaunchDates({ config, ship, ships, onChoose }) {
  const canvas = useRef(null);
  const box = useRef(null);
  const [size, setSize] = useState([720, 420]);
  const [hover, setHover] = useState(null);
  const grid = useMemo(() => dateGrid(config.windowId, ship), [config.windowId, ship]);
  const limit = ship.mission
    ? ship.mission.deltaV.capability / (1 + deltaVMargin(config.riskTolerance)) / 1000
    : null;
  const [w, h] = size;
  const plotW = w - PAD.left - PAD.right;
  const plotH = h - PAD.top - PAD.bottom;
  const t0 = grid.windowMs - grid.before * DAY_MS;
  const span = (grid.before + grid.after) * DAY_MS;
  const xOf = (ms) => PAD.left + ((ms - t0) / span) * plotW;
  const yOf = (days) => PAD.top + (1 - (days - grid.tofMin) / (grid.tofMax - grid.tofMin)) * plotH;
  const needAt = useCallback(
    (ms, days) => {
      const i = Math.round(((ms - t0) / span) * (grid.columns - 1));
      const j = Math.round(((days - grid.tofMin) / (grid.tofMax - grid.tofMin)) * (grid.rows - 1));
      return i < 0 || j < 0 || i >= grid.columns || j >= grid.rows
        ? NaN
        : grid.need[j * grid.columns + i];
    },
    [grid, span, t0],
  );

  useEffect(() => {
    if (!box.current || typeof ResizeObserver !== 'function') return undefined;
    const o = new ResizeObserver(([e]) =>
      setSize([
        Math.max(280, Math.round(e.contentRect.width)),
        Math.round(Math.min(460, Math.max(300, e.contentRect.width * 0.62))),
      ]),
    );
    o.observe(box.current);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext?.('2d');
    if (!ctx) return;
    const { columns: C, rows: R, need, low } = grid;
    // Paint the field small, then let the browser smooth it up.
    const img = ctx.createImageData(C, R);
    const top = low + 5.5;
    for (let j = 0; j < R; j++) {
      for (let i = 0; i < C; i++) {
        const v = need[j * C + i];
        const k = ((R - 1 - j) * C + i) * 4;
        const can = !Number.isNaN(v) && (limit === null || v <= limit);
        const rgb = Number.isNaN(v)
          ? [20, 22, 27]
          : ramp(Math.max(0, 1 - (v - low) / (top - low)) ** 1.5);
        const dim = can ? 1 : 0.42;
        img.data.set(
          [
            rgb[0] * dim + 8 * (1 - dim),
            rgb[1] * dim + 10 * (1 - dim),
            rgb[2] * dim + 13 * (1 - dim),
            255,
          ],
          k,
        );
      }
    }
    const small = document.createElement('canvas');
    small.width = C;
    small.height = R;
    small.getContext('2d').putImageData(img, 0, 0);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = plotW * dpr;
    c.height = plotH * dpr;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, c.width, c.height);
  }, [grid, limit, plotW, plotH]);

  // Outline of what this ship can fly (marching squares).
  const outline = useMemo(() => {
    if (limit === null) return '';
    const { columns: C, rows: R, need } = grid;
    const px = (i) => PAD.left + (i / (C - 1)) * plotW;
    const py = (j) => PAD.top + (1 - j / (R - 1)) * plotH;
    const val = (i, j) => {
      const v = need[j * C + i];
      return Number.isNaN(v) ? 99 : v;
    };
    let d = '';
    for (let j = 0; j < R - 1; j++) {
      for (let i = 0; i < C - 1; i++) {
        const v = [val(i, j), val(i + 1, j), val(i + 1, j + 1), val(i, j + 1)];
        const at = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ];
        const cut = [];
        for (let e = 0; e < 4; e++) {
          const a = v[e];
          const b = v[(e + 1) % 4];
          if (a <= limit !== b <= limit) {
            const u = (limit - a) / (b - a);
            const [p, q] = [at[e], at[(e + 1) % 4]];
            cut.push(
              `${px(p[0] + (q[0] - p[0]) * u).toFixed(1)} ${py(p[1] + (q[1] - p[1]) * u).toFixed(1)}`,
            );
          }
        }
        if (cut.length >= 2) d += `M${cut[0]}L${cut[1]}`;
      }
    }
    return d;
  }, [grid, limit, plotW, plotH]);

  const months = [];
  const d0 = new Date(t0);
  for (let k = 1; k < 9; k++) {
    const ms = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + k, 1);
    if (ms < t0 + span) months.push(ms);
  }
  const pointAt = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width;
    const v = 1 - (e.clientY - r.top) / r.height;
    const ms = t0 + Math.round((Math.min(1, Math.max(0, u)) * span) / DAY_MS) * DAY_MS;
    const days = Math.round(
      grid.tofMin + Math.min(1, Math.max(0, v)) * (grid.tofMax - grid.tofMin),
    );
    return { ms, days, need: needAt(ms, days) };
  };
  const marks = ships
    .filter((s) => s.mission)
    .map((s) => ({ ship: s, x: xOf(Date.parse(s.mission.departureDate)), y: yOf(s.transit) }))
    .filter(
      (m) =>
        m.x > PAD.left - 1 &&
        m.x < w - PAD.right + 1 &&
        m.y > PAD.top - 1 &&
        m.y < h - PAD.bottom + 1,
    );
  // Keep names apart when two ships leave at nearly the same time.
  [...marks]
    .sort((a, b) => a.y - b.y)
    .forEach((m, i, all) => {
      m.ty = m.y;
      const above = all.slice(0, i).find((q) => Math.abs(q.x - m.x) < 120 && m.ty - q.ty < 16);
      if (above) m.ty = above.ty + 16;
    });
  const chosen = config.transferChoice === 'dates' ? config.customDates : null;
  const together = chosen?.ship === ALL_SHIPS;
  const main = ship.mission;
  const depValue =
    chosen?.departure ?? (main ? main.departureDate.slice(0, 10) : iso(grid.windowMs));
  const own = chosen && (together || chosen.ship === ship.key) ? chosen.arrival : null;
  const arrValue =
    own ?? (main ? main.arrivalDate.slice(0, 10) : iso(grid.windowMs + 200 * DAY_MS));
  const tip =
    hover &&
    (Number.isNaN(hover.need)
      ? 'Arrives too fast for the heat shield'
      : `Needs ${hover.need.toFixed(2)} km/s${limit === null ? '' : hover.need <= limit ? `, ${ship.label} can do it` : `, ${ship.label} has ${limit.toFixed(2)}`}`);
  return (
    <div className="dates">
      <div className="dates__chart" ref={box}>
        <canvas
          ref={canvas}
          style={{ left: PAD.left, top: PAD.top, width: plotW, height: plotH }}
          aria-hidden="true"
        />
        <svg
          width={w}
          height={h}
          role="img"
          aria-label={`Launch-date chart for ${ship.label}. The easiest trip in this window needs ${grid.low.toFixed(2)} km/s. Use the date fields below to choose days.`}
        >
          {[100, 150, 200, 250, 300, 350].map((d) => (
            <g key={d}>
              <line
                x1={PAD.left}
                x2={w - PAD.right}
                y1={yOf(d)}
                y2={yOf(d)}
                className="dates__grid"
              />
              <text x={PAD.left - 8} y={yOf(d) + 4} textAnchor="end">
                {d}
              </text>
            </g>
          ))}
          {months.map((ms) => (
            <g key={ms}>
              <line
                x1={xOf(ms)}
                x2={xOf(ms)}
                y1={PAD.top}
                y2={h - PAD.bottom}
                className="dates__grid"
              />
              <text x={xOf(ms) + 4} y={h - PAD.bottom + 16}>
                {month(ms)}
              </text>
              {(new Date(ms).getUTCMonth() === 0 || ms === months[0]) && (
                <text x={xOf(ms) + 4} y={h - PAD.bottom + 32}>
                  {new Date(ms).getUTCFullYear()}
                </text>
              )}
            </g>
          ))}
          <path d={outline} className="dates__limit" />
          {hover && (
            <g className="dates__cross">
              <line x1={xOf(hover.ms)} x2={xOf(hover.ms)} y1={PAD.top} y2={h - PAD.bottom} />
              <line x1={PAD.left} x2={w - PAD.right} y1={yOf(hover.days)} y2={yOf(hover.days)} />
            </g>
          )}
          {/* All names first, then all symbols, so no name covers another ship's symbol. */}
          {marks.map((m) => (
            <text
              key={m.ship.key}
              className="dates__name"
              data-main={m.ship.key === ship.key}
              x={m.x + (m.x > w - 120 ? -11 : 11)}
              y={m.ty + 4}
              textAnchor={m.x > w - 120 ? 'end' : 'start'}
            >
              {m.ship.label}
            </text>
          ))}
          {marks.map((m) => (
            <g
              key={m.ship.key}
              transform={`translate(${m.x} ${m.y})`}
              className="dates__mark"
              data-main={m.ship.key === ship.key}
            >
              {m.ship.key === 'nuclear' ? (
                <path d="M0-7 7 0 0 7-7 0Z" fill={m.ship.color} />
              ) : m.ship.key === 'starship' ? (
                <rect x="-5.5" y="-5.5" width="11" height="11" fill={m.ship.color} />
              ) : (
                <circle r="6" fill={m.ship.color} />
              )}
            </g>
          ))}
          {/* The date fields below do the same job for keyboard and screen-reader users. */}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={plotW}
            height={plotH}
            fill="transparent"
            style={{ cursor: 'crosshair' }}
            onPointerMove={(e) => setHover(pointAt(e))}
            onPointerLeave={() => setHover(null)}
            onClick={(e) => {
              const p = pointAt(e);
              onChoose(iso(p.ms), iso(p.ms + p.days * DAY_MS), together ? ALL_SHIPS : ship.key);
            }}
          />
        </svg>
        {hover && (
          <p
            className="dates__tip"
            style={{
              left: Math.min(w - 250, Math.max(PAD.left, xOf(hover.ms) + 14)),
              top: Math.max(PAD.top, yOf(hover.days) - 74),
            }}
          >
            <strong>
              {short(hover.ms)}, {hover.days} days
            </strong>
            <span>Arrives {short(hover.ms + hover.days * DAY_MS)}</span>
            <span>{tip}</span>
          </p>
        )}
        <p className="dates__y">Days to Mars</p>
      </div>
      <div className="dates__foot">
        <p className="dates__scale">
          <span>Hard</span>
          <span className="dates__ramp" aria-hidden="true" />
          <span>Easy, {grid.low.toFixed(1)} km/s</span>
        </p>
        <p>
          The line encloses what <strong>{ship.label}</strong> can fly. Click a point to send it on
          that trip. The other ships leave the same day and fly as fast as they can.
        </p>
      </div>
      <form
        className="dates__form"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          onChoose(f.get('departure'), f.get('arrival'), f.get('all') ? ALL_SHIPS : ship.key);
        }}
        key={`${depValue}${arrValue}${together}`}
      >
        <label className="field">
          <span className="field__label">Launch day</span>
          <input
            className="input"
            type="date"
            name="departure"
            defaultValue={depValue}
            min="2026-01-01"
            max="2050-12-31"
            required
          />
        </label>
        <label className="field">
          <span className="field__label">Arrival day, {ship.brief ?? ship.label}</span>
          <input
            className="input"
            type="date"
            name="arrival"
            defaultValue={arrValue}
            min="2026-03-01"
            max="2050-12-31"
            required
          />
        </label>
        <label className="dates__all">
          <input type="checkbox" name="all" defaultChecked={together} />
          Same arrival day for every ship (a test)
        </label>
        <Button type="submit">Use these dates</Button>
      </form>
    </div>
  );
}
