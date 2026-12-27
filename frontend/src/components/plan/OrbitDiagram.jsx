import { useMemo } from 'react';
import { DAY, planetVectors } from '../../physics/index.js';
import { fromAbove, shipOn, tripPath } from '../../model/trips.js';

const PERIOD = { earth: 365.25, mars: 687 };
const path = (pts) => `M${pts.map((p) => `${p[0].toFixed(3)} ${p[1].toFixed(3)}`).join('L')}`;

/** Names sit on the Sun's side of their planet, so they never run off the edge. */
const beside = ([x, y]) => ({
  x: x + (x < 0 ? 0.1 : -0.1),
  y: y + 0.035,
  textAnchor: x < 0 ? 'start' : 'end',
});

/** The Solar System from above, to scale: small map in the flight, and the stand-in when there is no 3D. */
export default function OrbitDiagram({ trips, selected, ms, labels = true, className = '' }) {
  const main = trips.find((t) => t.key === selected) ?? trips[0];
  const t0 = main?.departureMs ?? 0;
  const orbits = useMemo(
    () =>
      Object.fromEntries(
        ['earth', 'mars'].map((id) => [
          id,
          `${path(Array.from({ length: 120 }, (_, i) => fromAbove(planetVectors(id, t0 + (i / 120) * PERIOD[id] * DAY * 1000).r)))}Z`,
        ]),
      ),
    [t0],
  );
  const arcs = useMemo(() => trips.map((t) => ({ ...t, d: path(tripPath(t)) })), [trips]);
  if (!main) return null;
  const earth = fromAbove(planetVectors('earth', ms).r);
  const mars = fromAbove(planetVectors('mars', ms).r);
  const dots = trips.map((t) => ({ ...t, p: fromAbove(shipOn(t, ms)) }));
  return (
    <svg
      className={`orbits ${className}`}
      viewBox="-1.8 -1.8 3.6 3.6"
      role="img"
      aria-label={`Map of the trip: ${main.label} on its way from Earth to Mars`}
    >
      <path
        d={orbits.earth}
        fill="none"
        stroke="#5d8fe0"
        strokeOpacity="0.75"
        strokeWidth="1.25"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={orbits.mars}
        fill="none"
        stroke="#d07848"
        strokeOpacity="0.75"
        strokeWidth="1.25"
        vectorEffect="non-scaling-stroke"
      />
      {arcs.map((a) => (
        <path
          key={a.key}
          d={a.d}
          fill="none"
          stroke={a.color}
          strokeWidth={a.key === main.key ? 2.5 : 1.5}
          strokeOpacity={a.key === main.key ? 1 : 0.6}
          strokeDasharray={a.dashPx}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      <circle r="0.07" fill="#ffd9a0" />
      <circle cx={earth[0]} cy={earth[1]} r="0.055" fill="#6fa3f0" />
      <circle cx={mars[0]} cy={mars[1]} r="0.045" fill="#e0855a" />
      {dots
        .sort((a, b) => (a.key === main.key) - (b.key === main.key)) // yours on top
        .map((d) => (
          <circle
            key={d.key}
            cx={d.p[0]}
            cy={d.p[1]}
            r={d.key === main.key ? 0.04 : 0.03}
            fill={d.key === main.key ? '#fff' : d.color}
            stroke={d.color}
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      {labels && (
        <g className="orbits__labels">
          <text {...beside(earth)}>Earth</text>
          <text {...beside(mars)}>Mars</text>
        </g>
      )}
    </svg>
  );
}
