/** What is true at this moment: distances, light time, the clock at Jezero and the next launch window. */
import {
  AU,
  DAY,
  LIGHT_SPEED,
  WINDOWS,
  earthMarsDistance,
  marsClock,
  marsSeason,
  sunAt,
} from '../physics/index.js';
import { LANDING_SITE } from '../flight/plan.js';

/** Missions that are flying to Mars as this version was made. */
export const EN_ROUTE = Object.freeze([
  {
    id: 'escapade',
    name: 'ESCAPADE',
    who: 'NASA, two small probes',
    launched: '2025-11-13',
    arrives: '2027-09',
    note: 'studies how Mars loses its air',
  },
  {
    id: 'mmx',
    name: 'MMX',
    who: 'JAXA, Japan',
    launched: '2026-10-19',
    arrives: '2027',
    note: 'will bring back rock from Phobos',
  },
]);

export const NOW_CHECKED = 'December 2026';

const pad = (n) => String(n).padStart(2, '0');

/** @param {number} ms Unix time */
export function rightNow(ms = Date.now()) {
  const distance = earthMarsDistance(ms);
  const m = marsClock(ms, LANDING_SITE.lon);
  const h = Math.floor(m.localTrueTime);
  const next =
    WINDOWS.find((w) => Date.parse(w.departureDate) > ms + 20 * DAY * 1000) ??
    WINDOWS[WINDOWS.length - 1];
  return {
    distance,
    distanceMkm: distance / 1e9,
    distanceAu: distance / AU,
    lightMinutes: distance / LIGHT_SPEED / 60,
    jezeroTime: `${pad(h)}:${pad(Math.floor((m.localTrueTime - h) * 60))}`,
    jezeroSun: sunAt(ms, LANDING_SITE.lat, LANDING_SITE.lon).altitude > 0 ? 'daylight' : 'night',
    season: marsSeason(m.ls),
    window: next,
    windowInDays: Math.round((Date.parse(next.departureDate) - ms) / (DAY * 1000)),
  };
}
