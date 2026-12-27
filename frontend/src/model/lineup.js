/** Who takes part in a flight. */
import { chosenShip } from './trips.js';

/**
 * The ships that fly together: the ones being compared, plus the one that was
 * picked. A ship that has to leave on another day (its tanks allow no other)
 * flies alone.
 * @param {{fleet: object[], player: object|null, rockets: object[]}} results
 * @param {string|null} key The picked ship.
 * @returns {{start: object|null, flying: object[]}} `start`: the ship you ride in at first.
 */
export function lineUp({ fleet, player, rockets }, key) {
  const ships = player ? [...fleet, player] : fleet;
  const picked = chosenShip(ships, key, rockets);
  const start = picked && !picked.failed ? picked : (ships.find((r) => !r.failed) ?? null);
  if (!start) return { start, flying: [] };
  return {
    start,
    flying: ships.filter(
      (r) =>
        r === start ||
        (!r.failed && rockets.includes(r) && r.departureDate === start.departureDate),
    ),
  };
}
