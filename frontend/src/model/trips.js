/** Turns mission results into paths that can be drawn. */
import { AU, MU_SUN, propagateKepler, transferBetween } from '../physics/index.js';

/** SVG dash pattern [px] that matches each ship's line style in 3D. */
const DASH_PX = { nuclear: '7 4', starship: '2 4', player: '8 3 2 3' };

/** @param {import('./fleet.js').DisplayRocket[]} rockets */
export function tripsOf(rockets) {
  return rockets
    .filter((r) => !r.failed && r.mission)
    .map((r) => {
      const departureMs = Date.parse(r.mission.departureDate);
      const arrivalMs = Date.parse(r.mission.arrivalDate);
      const t = transferBetween(departureMs, arrivalMs);
      return {
        key: r.key,
        label: r.label,
        color: r.color,
        dash: r.dash ?? null,
        dashPx: DASH_PX[r.key],
        departureMs,
        arrivalMs,
        r0: t.state.r1,
        v0: t.state.v1,
      };
    });
}

/** Which ship the pictures and the flight are about: the picked one, else the first that can fly. */
export function chosenShip(rockets, key) {
  const picked = rockets.find((r) => r.key === key);
  if (picked) return picked;
  return (
    rockets.find((r) => r.key === 'player' && !r.failed) ??
    rockets.find((r) => !r.failed) ??
    rockets[0] ??
    null
  );
}

/** A position seen from above the Sun's north pole, in SVG axes [AU]. */
export const fromAbove = (r) => [r[0] / AU, -r[1] / AU];

/** Points along a trip between two dates, seen from above [AU]. */
export function tripPath(trip, n = 90) {
  const tof = (trip.arrivalMs - trip.departureMs) / 1000;
  return Array.from({ length: n + 1 }, (_, i) =>
    fromAbove(propagateKepler(trip.r0, trip.v0, (i / n) * tof, MU_SUN).r),
  );
}

/** Where the ship is on a date, seen from above [AU]. Clamped to the trip. */
export function shipAt(trip, ms) {
  const t = Math.min(trip.arrivalMs - trip.departureMs, Math.max(0, ms - trip.departureMs)) / 1000;
  return fromAbove(propagateKepler(trip.r0, trip.v0, t, MU_SUN).r);
}
