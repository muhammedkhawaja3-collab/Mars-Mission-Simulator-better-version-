/** Read-outs for the flight screen: what matters in each phase, in plain words. */
import { toDays } from '../physics/index.js';

const fmt = (v, d = 0) =>
  v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const clock = (sec) => {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return m >= 60
    ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`
    : `${m}:${String(s % 60).padStart(2, '0')}`;
};
const height = (m) =>
  m >= 1e6
    ? `${fmt(m / 1000)} km`
    : m >= 10_000
      ? `${fmt(m / 1000, 1)} km`
      : m >= 1000
        ? `${fmt(m / 1000, 2)} km`
        : `${fmt(Math.max(0, m))} m`;
const speed = (v) => (v >= 1000 ? `${fmt(v / 1000, 2)} km/s` : `${fmt(v)} m/s`);
const delay = (sec) => {
  const s = Math.round(sec); // round first, or 59.6 s would read as 0 min 00 s
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
};
const far = (m) => (m >= 1e9 ? `${fmt(m / 1e9, 1)} million km` : `${fmt(m / 1e3)} km`);

/** @returns {Array<[string, string]>} Label and value pairs, most important first. */
export function readings(plan, s) {
  switch (s.phase) {
    case 'departure':
      return [
        ['Speed', speed(s.speed)],
        ['Height', height(s.altitude)],
        s.met < 0
          ? ['Burn starts in', clock(-s.met)]
          : s.burning
            ? ['Burn left', clock(s.burnLeft)]
            : ['Engines', 'off'],
        ['Crew feels', `${fmt(s.load, 2)} g`],
        ['Push so far (Δv)', `${fmt(s.deltaV / 1000, 2)} km/s`],
        ['Propellant', `${fmt(s.propellant / 1000)} t`],
      ];
    case 'cruise':
      return [
        ['Day', `${Math.floor(s.day)} of ${Math.round(s.days)}`],
        ['Around the Sun', `${fmt(s.speed / 1000, 1)} km/s`],
        ['To Mars', far(s.marsDistance)],
        ['From Earth', far(s.earthDistance)],
        ['Radio delay', delay(s.signalDelay)],
        ['Crew dose', `${fmt(s.dose, 0)} mSv`],
      ];
    case 'arrival':
      return [
        ['Speed', speed(s.speed)],
        ['Height', height(s.altitude)],
        s.toPeriapsis < 0
          ? ['Closest in', clock(-s.toPeriapsis)]
          : ['Since closest', clock(s.toPeriapsis)],
        ['Crew feels', `${fmt(s.load, 1)} g`],
        ['Radio delay', delay(s.signalDelay)],
        ['Propellant', `${fmt(s.propellant / 1000)} t`],
      ];
    case 'landing':
      return [
        ['Height', height(s.altitude)],
        ['Speed', speed(s.speed)],
        ['Mach', s.mach >= 0.1 ? fmt(s.mach, 1) : '0'],
        ['Crew feels', `${fmt(s.load, 1)} g`],
        ['To landing site', height(Math.max(0, s.toGo))],
        ['Shield heat', `${fmt(s.heating / 1e4)} W/cm²`],
      ];
    default: {
      const h = Math.floor(s.localTime);
      return [
        [
          'Local time',
          `${String(h).padStart(2, '0')}:${String(Math.floor((s.localTime - h) * 60)).padStart(2, '0')}`,
        ],
        ['Sun', s.sunAltitude > 0 ? `${fmt((s.sunAltitude * 180) / Math.PI, 0)}° up` : 'has set'],
        ['Season', `northern ${s.season}`],
        ['Earth is', far(s.earthDistance)],
        ['Radio delay', delay(s.signalDelay)],
        ['Since launch', `${Math.floor(toDays(s.met))} days`],
      ];
    }
  }
}
