/** Turns mission results into paths that can be drawn. */
import { AU, planetVectors } from '../physics/index.js';
import { missionPath } from './path.js';

/** SVG dash pattern [px] that matches each ship's line style in 3D. */
const DASH_PX = { nuclear: '7 4', starship: '2 4', player: '8 3 2 3' };

/** @param {import('./fleet.js').DisplayRocket[]} rockets */
export function tripsOf(rockets) {
  return rockets
    .filter((r) => !r.failed && r.mission)
    .map((r) => {
      const path = missionPath(r.mission);
      return {
        key: r.key,
        label: r.label,
        brief: r.brief ?? r.label,
        color: r.color,
        dash: r.dash ?? null,
        dashPx: DASH_PX[r.key],
        departureMs: path.departureMs,
        arrivalMs: path.arrivalMs,
        at: path.at,
      };
    });
}

/**
 * Which ship the pictures and the flight are about: the picked one, else your own
 * rocket, else the first that can fly. Ships in the comparison come first.
 * @param {object[]} ships @param {string|null} key @param {object[]} [compared]
 */
export function chosenShip(ships, key, compared = ships) {
  const picked = ships.find((r) => r.key === key);
  if (picked) return picked;
  const flies = (r) => !r.failed;
  return (
    ships.find((r) => r.key === 'player' && flies(r)) ??
    compared.find(flies) ??
    ships.find(flies) ??
    ships[0] ??
    null
  );
}

/** A position seen from above the Sun's north pole, in SVG axes [AU]. */
export const fromAbove = (r) => [r[0] / AU, -r[1] / AU];

/** Points along a trip between two dates, seen from above [AU]. */
export function tripPath(trip, n = 90) {
  const tof = (trip.arrivalMs - trip.departureMs) / 1000;
  return Array.from({ length: n + 1 }, (_, i) => fromAbove(trip.at((i / n) * tof).r));
}

/** Where the ship is around the Sun on a date [m]: on its way, or with the planet it is at. */
export function shipOn(trip, ms) {
  if (ms <= trip.departureMs) return planetVectors('earth', ms).r;
  if (ms >= trip.arrivalMs) return planetVectors('mars', ms).r;
  return trip.at((ms - trip.departureMs) / 1000).r;
}
