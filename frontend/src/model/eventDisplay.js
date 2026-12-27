/** Display metadata for the engine's seeded event types (gameplay model). */
import { toMilliSieverts } from '../physics/index.js';

export const EVENT_DISPLAY = Object.freeze({
  'solar-particle-event': { icon: '☀', short: 'Solar event', tone: 'warning' },
  'engine-fault': { icon: '⚙', short: 'Engine fault', tone: 'danger' },
  micrometeoroid: { icon: '✶', short: 'Micrometeoroid', tone: 'info' },
  'comms-blackout': { icon: '⌁', short: 'Comms blackout', tone: 'info' },
});

/** One-line effect summary with units, e.g. "+8.2 mSv". */
export function eventEffect(e) {
  const fx = e.effects;
  if (fx.extraDose > 0) return `+${toMilliSieverts(fx.extraDose).toFixed(1)} mSv`;
  if (fx.deltaVPenalty > 0) return `+${(fx.deltaVPenalty / 1000).toFixed(2)} km/s Δv`;
  if (fx.consumablesLossKg > 0) return `−${fx.consumablesLossKg.toFixed(0)} kg consumables`;
  if (fx.commsOutageDays > 0) return `${fx.commsOutageDays} d without contact`;
  return '';
}

const KINDS = [
  [
    'solar-particle-event',
    'solar storm',
    (es) => `+${es.reduce((a, e) => a + toMilliSieverts(e.effects.extraDose), 0).toFixed(1)} mSv`,
  ],
  [
    'engine-fault',
    'engine fault',
    (es) =>
      `${(es.reduce((a, e) => a + e.effects.deltaVPenalty, 0) / 1000).toFixed(2)} km/s of the reserve used`,
  ],
  [
    'micrometeoroid',
    'micrometeoroid hit',
    (es) =>
      `${es.reduce((a, e) => a + e.effects.consumablesLossKg, 0).toFixed(0)} kg of supplies lost`,
  ],
  [
    'comms-blackout',
    'radio blackout',
    (es) => {
      const d = Math.max(...es.map((e) => e.effects.commsOutageDays));
      return `${es.length > 1 ? 'up to ' : ''}${d} day${d === 1 ? '' : 's'} without contact`;
    },
  ],
];

/** One line per kind of event: "2 solar storms, +31.7 mSv (days 159 and 166)". */
export function summarizeEvents(events) {
  return KINDS.flatMap(([type, name, effect]) => {
    const es = events.filter((e) => e.type === type);
    if (es.length === 0) return [];
    const days = es.map((e) => Math.round(e.day));
    const when =
      days.length > 1
        ? `days ${days.slice(0, -1).join(', ')} and ${days.at(-1)}`
        : `day ${days[0]}`;
    return [`${es.length} ${name}${es.length > 1 ? 's' : ''}, ${effect(es)} (${when})`];
  });
}
