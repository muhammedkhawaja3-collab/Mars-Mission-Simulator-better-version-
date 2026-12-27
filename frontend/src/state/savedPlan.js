/**
 * Keeps the plan between visits, in this browser only. Whatever comes back is
 * checked field by field through the reducer, so an old or damaged save can
 * never break the page.
 */
import { VEHICLE_IDS } from '../physics/index.js';
import {
  ENGINE_CATALOG,
  HAB_OPTIONS,
  PLAYER_COLORS,
  SHIELD_OPTIONS,
  TANK_OPTIONS,
} from '../model/catalog.js';
import { actions, initialState, missionReducer } from './missionReducer.js';

const KEY = 'mars-plan';
let latest = null;

const known = (list, id) => list.some((o) => o.id === id);

/** A rocket from the builder whose parts all still exist. */
function validBuild(b) {
  return (
    b &&
    typeof b.name === 'string' &&
    known(ENGINE_CATALOG, b.engine) &&
    known(TANK_OPTIONS, b.tank) &&
    known(SHIELD_OPTIONS, b.shield) &&
    known(HAB_OPTIONS, b.hab) &&
    PLAYER_COLORS.some((c) => c.value === b.color)
  );
}

/** The start state for a saved plan; anything missing or wrong keeps its default. */
export function restorePlan(saved) {
  const c = saved?.config;
  if (!c || typeof c !== 'object') return initialState;
  let s = initialState;
  const send = (a) => {
    s = missionReducer(s, a);
  };
  // The window goes first: choosing one also moves the hand-picked dates.
  for (const f of [
    'windowId',
    'customDates',
    'crewSize',
    'riskTolerance',
    'seed',
    'launchVehicleId',
    'transferChoice',
  ]) {
    if (c[f] !== undefined && c[f] !== null) send(actions.setField(f, c[f]));
  }
  if (Array.isArray(c.vehicleIds) && c.vehicleIds.some((id) => VEHICLE_IDS.includes(id))) {
    for (const id of VEHICLE_IDS) if (!c.vehicleIds.includes(id)) send(actions.toggleVehicle(id));
  }
  if (validBuild(c.customRocket)) {
    const { name, color, engine, tank, shield, hab } = c.customRocket;
    send(actions.saveCustomRocket({ name: name.slice(0, 14), color, engine, tank, shield, hab }));
  }
  const ship = saved.shipKey;
  send(
    actions.setShip(
      VEHICLE_IDS.includes(ship) || (ship === 'player' && s.config.customRocket) ? ship : null,
    ),
  );
  return s;
}

export function rememberPlan({ config, ui }) {
  latest = { config, shipKey: ui.shipKey };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(latest));
  } catch {
    /* private window: the plan lasts until the tab closes */
  }
}

export function savedPlan() {
  if (latest) return latest;
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
}
