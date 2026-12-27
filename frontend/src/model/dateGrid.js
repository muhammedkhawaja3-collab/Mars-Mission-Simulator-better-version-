import {
  MARS_ENTRY_INTERFACE_ALTITUDE,
  MU_MARS,
  R_MARS,
  VEHICLES,
  getWindow,
  maxVInfForEntrySpeed,
  outboundDeltaV,
  porkchop,
} from '../physics/index.js';

/** Total push needed for every pair of launch day and flight time, for one ship. */
export function dateGrid(windowId, ship) {
  const windowMs = Date.parse(getWindow(windowId).departureDate);
  const grid = porkchop({ windowMs });
  const aero = ship.mission
    ? ship.mission.vehicle.marsCapture === 'aerocapture'
    : ship.key === 'starship';
  const need = new Float32Array(grid.c3.length);
  // An air-braking ship may not arrive faster than its heat shield can take.
  const maxV = aero
    ? maxVInfForEntrySpeed(
        VEHICLES.starship.maxEntrySpeed,
        MU_MARS,
        R_MARS + MARS_ENTRY_INTERFACE_ALTITUDE,
      ) / 1000
    : Infinity;
  let low = Infinity;
  for (let i = 0; i < need.length; i++) {
    const v = outboundDeltaV(
      { vInfDeparture: Math.sqrt(grid.c3[i]) * 1000, vInfArrival: grid.vInfArrival[i] * 1000 },
      aero ? 'aerocapture' : 'propulsive',
    );
    need[i] = grid.vInfArrival[i] > maxV ? NaN : v.total / 1000;
    if (need[i] < low) low = need[i];
  }
  return { ...grid, need, low };
}
