/**
 * One launch day for several ships.
 *
 * Ships that leave on the same day can be compared fairly: the planets stand in
 * the same places for all of them, so every difference comes from the ship.
 * This looks through a launch window, in whole days, for the day that suits the
 * ships best together, and works out when each one then arrives.
 *
 * "Best" follows the way the trip is chosen:
 *   fastest       the shortest flights, all ships added up
 *   cheapest      the least Δv, all ships added up
 *   timeOfFlight  the same (every ship flies the same number of days)
 *
 * This only picks the dates. simulateMission() then flies them ({kind: 'dates'}).
 */
import { DAY } from './constants.js';
import { deltaVMargin, sizeForPath } from './mission.js';
import { DEPARTURE_SEARCH, TOF_LIMITS, transferSpeeds } from './trajectory3d.js';
import { getWindow } from './windows.js';

const DAY_MS = DAY * 1000;
const STEP = 5; // days between trial trip lengths
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Sizes a ship for a trip of `days` from `dep`. */
function trial(ship, dep, days) {
  const s = transferSpeeds(dep, dep + days * DAY_MS);
  return sizeForPath({ ...s, timeOfFlight: days * DAY }, ship);
}

/** Least-Δv trip from this day, in whole days, or null if the ship cannot fly even that one. */
function cheapestFrom(ship, dep) {
  let best = null;
  const look = (days) => {
    const s = trial(ship, dep, days);
    // The easiest trip, unless the ship would arrive too fast for its heat shield.
    const cost = s.total + (s.reason?.startsWith('Arrival') ? 1e6 : 0);
    if (!best || cost < best.cost) best = { days, cost, ok: !s.reason };
  };
  for (let t = TOF_LIMITS.min + 40; t <= TOF_LIMITS.max; t += 2 * STEP) look(t);
  const around = best.days;
  for (let t = Math.max(TOF_LIMITS.min, around - 2 * STEP + 1); t < Math.min(TOF_LIMITS.max + 1, around + 2 * STEP); t++) look(t);
  return best.ok ? { days: best.days, cost: best.cost } : null;
}

/** Shortest trip from this day: `cost` is exact, `days` rounded up to a whole day it can still fly. */
function shortestFrom(ship, dep) {
  const can = (days) => !trial(ship, dep, days).reason;
  const { min, max } = TOF_LIMITS;
  let hi = min;
  let gap = STEP;
  while (hi <= max && !can(hi)) hi += STEP;
  if (hi > max) {
    // A weak ship's few possible trips can fall between two steps: start from the easiest one.
    const easy = cheapestFrom(ship, dep);
    if (!easy) return null;
    hi = easy.days;
    gap = 1;
    while (hi > min && can(hi - 1)) hi -= 1;
  }
  let lo = Math.max(min, hi - gap); // known to be too short
  while (hi - lo > 0.02) {
    const mid = (lo + hi) / 2;
    if (can(mid)) hi = mid; else lo = mid;
  }
  let days = Math.ceil(hi - 1e-9);
  while (!can(days)) if (++days > hi + STEP) return null;
  if (days > min && can(days - 1)) days -= 1; // the limit can lie a hair below a whole day
  return { days, cost: hi };
}

/** A trip of a set length, or null. */
function fixedFrom(ship, dep, days) {
  const s = trial(ship, dep, days);
  return s.reason ? null : { days, cost: s.total };
}

/**
 * The fastest trip one ship can make from a given day, or null if it cannot leave then.
 * @param {{vehicle: import('./vehicles.js').Vehicle, crewSize:number, riskTolerance:number, habitatMass?:number}} ship
 * @param {string} departure 'YYYY-MM-DD'
 * @returns {{departure:string, arrival:string, days:number}|null}
 */
export function fastestFrom(ship, departure) {
  const dep = Date.parse(departure);
  const trip = shortestFrom({ ...ship, margin: deltaVMargin(ship.riskTolerance) }, dep);
  return trip && { departure, arrival: iso(dep + trip.days * DAY_MS), days: trip.days };
}

/**
 * @param {object} p
 * @param {Array<{vehicle: import('./vehicles.js').Vehicle, crewSize:number, riskTolerance:number, habitatMass?:number}>} p.ships
 * @param {string} p.windowId
 * @param {{kind:'fastest'|'cheapest'|'timeOfFlight', timeOfFlight?:number}} p.transferChoice
 * @returns {{departure: string|null, trips: Array<null|{departure:string, arrival:string, days:number,
 *   alone: {departure:string, days:number}}>}}
 *   `trips` is in the order of `ships`; null for a ship that cannot fly on that day.
 *   `alone` is what the ship would do if it could pick the day by itself.
 */
export function commonLaunch({ ships, windowId, transferChoice }) {
  const { kind } = transferChoice;
  const plans = ships.map((s) => ({ ...s, margin: deltaVMargin(s.riskTolerance) }));
  const fly = {
    fastest: shortestFrom,
    cheapest: cheapestFrom,
    timeOfFlight: (ship, dep) => fixedFrom(ship, dep, Math.round(transferChoice.timeOfFlight / DAY)),
  }[kind];
  if (!fly) throw new TypeError("commonLaunch needs 'fastest', 'cheapest' or 'timeOfFlight'");
  const day0 = Math.round(Date.parse(getWindow(windowId).departureDate) / DAY_MS) * DAY_MS; // midnight UTC
  const { before, after, step } = DEPARTURE_SEARCH;
  const seen = new Map();
  const at = (offset) => {
    if (!seen.has(offset)) {
      const dep = day0 + offset * DAY_MS;
      const trips = plans.map((ship) => fly(ship, dep));
      const flying = trips.filter(Boolean);
      seen.set(offset, { offset, dep, trips, flying: flying.length, cost: flying.reduce((a, t) => a + t.cost, 0) });
    }
    return seen.get(offset);
  };
  /** Best day by some measure: every `step` days first, then day by day around the winner. */
  const search = (better) => {
    let best = null;
    const look = (o) => { const d = at(o); if (!best || better(d, best)) best = d; };
    for (let o = -before; o <= after; o += step) look(o);
    const around = best.offset;
    for (let o = Math.max(-before, around - step + 1); o < Math.min(after + 1, around + step); o++) look(o);
    return best;
  };
  // As many ships as possible first, then the best total.
  const day = search((a, b) => a.flying > b.flying || (a.flying === b.flying && a.cost < b.cost - 1e-9));
  if (!day.flying) return { departure: null, trips: ships.map(() => null) };
  return {
    departure: iso(day.dep),
    trips: day.trips.map((t, i) => {
      if (!t) return null;
      const own = search((a, b) => (a.trips[i]?.cost ?? Infinity) < (b.trips[i]?.cost ?? Infinity) - 1e-9);
      return {
        departure: iso(day.dep),
        arrival: iso(day.dep + t.days * DAY_MS),
        days: t.days,
        alone: { departure: iso(own.dep), days: own.trips[i].days },
      };
    }),
  };
}
