/**
 * Mission store: one reducer for configuration, flow phase and UI state.
 * Derived mission results are NOT stored here; components compute them with
 * useMemo(buildMissionResults(config)) so they can never go stale.
 */
import {
  DEFAULT_WINDOW_ID,
  WINDOW_IDS,
  VEHICLE_IDS,
  LAUNCH_VEHICLE_IDS,
  getWindow,
} from '../physics/index.js';
import { ALL_SHIPS, TRANSFER_OPTIONS } from '../model/catalog.js';

/**
 * @typedef {object} BuildParts
 * @property {string} name
 * @property {string} color
 * @property {string|null} engine
 * @property {string} tank
 * @property {string} shield
 * @property {string} hab
 */

/**
 * @typedef {object} MissionConfig
 * @property {string[]} vehicleIds      Fleet vehicles in the comparison (≥ 1).
 * @property {BuildParts|null} customRocket Builder parts for the custom rocket, or null.
 * @property {string} launchVehicleId   Lifts assembled stacks (Starship always flies on Starship).
 * @property {number} crewSize          2–8.
 * @property {number} riskTolerance     1–10.
 * @property {string} windowId          Fixed launch-window id, e.g. '2028-12'.
 * @property {string} transferChoice    Id from TRANSFER_OPTIONS.
 * @property {{departure:string, arrival:string, ship?:string}} customDates Used when transferChoice is
 *   'dates' ('YYYY-MM-DD'). `ship`: whose arrival day it is, or 'all'. The other ships leave on the
 *   same day and fly as fast as they can.
 * @property {number} seed              uint32 seed for the engine's gameplay events.
 */

/** @typedef {'setup'|'flight'|'debrief'|'map'} Phase */

/**
 * @typedef {object} UiState
 * @property {boolean} builderOpen
 * @property {'route'|'dates'|'ship'} stageTab  What the big picture on the plan page shows.
 * @property {string|null} shipKey     Ship picked to look at and fly.
 * @property {'race'|'cockpit'} flightView      Views of the 2D replay (used when 3D is not available).
 * @property {'table'|'charts'|'insights'} debriefTab
 * @property {number} missionsFlown    Completed missions this session (gates the install prompt).
 * @property {number} launchId         Increments on every launch (keys flight state).
 * @property {{from: 'setup'|'debrief', place: string|null}} [map] Where the map was opened from, and what it shows first.
 */

/** @typedef {{config: MissionConfig, phase: Phase, ui: UiState}} MissionState */

export const DEFAULT_SEED = 42;
export const MAX_SEED = 0xffffffff;

/** @type {MissionState} */
export const initialState = Object.freeze({
  config: Object.freeze({
    vehicleIds: [...VEHICLE_IDS],
    customRocket: null,
    launchVehicleId: 'sls-block1',
    crewSize: 4,
    riskTolerance: 5,
    windowId: DEFAULT_WINDOW_ID,
    transferChoice: 'fastest',
    customDates: Object.freeze({ departure: '2028-12-15', arrival: '2029-07-10' }),
    seed: DEFAULT_SEED,
  }),
  phase: 'setup',
  ui: Object.freeze({
    builderOpen: false,
    stageTab: 'route',
    shipKey: null,
    flightView: 'race',
    debriefTab: 'table',
    missionsFlown: 0,
    launchId: 0,
  }),
});

const ISO_DAY = /^20\d\d-\d\d-\d\d$/;
/** Real calendar days between 2026 and 2050, arrival after launch; undefined if not. */
function sanitizeDates(value) {
  const { departure, arrival, ship } = value ?? {};
  if (!ISO_DAY.test(departure ?? '') || !ISO_DAY.test(arrival ?? '')) return undefined;
  const a = Date.parse(departure);
  const b = Date.parse(arrival);
  if (!(a < b) || a < Date.parse('2026-01-01') || b > Date.parse('2050-12-31')) return undefined;
  const known = ship === ALL_SHIPS || ship === 'player' || VEHICLE_IDS.includes(ship);
  return { departure, arrival, ...(known && { ship }) };
}

const clampInt = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v))));

/** A sensible starting pair of dates for a window: its cheapest classroom trip, a little faster. */
export function datesFor(windowId) {
  const w = getWindow(windowId);
  const day = 86_400_000;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const dep = Date.parse(w.departureDate) + 9 * day;
  return { departure: iso(dep), arrival: iso(dep + 207 * day) };
}

/** Validates one config field; returns the sanitised value or undefined to reject. */
function sanitize(field, value) {
  switch (field) {
    case 'crewSize':
      return Number.isFinite(Number(value)) ? clampInt(value, 2, 8) : undefined;
    case 'riskTolerance':
      return Number.isFinite(Number(value)) ? clampInt(value, 1, 10) : undefined;
    case 'seed':
      return Number.isFinite(Number(value)) ? clampInt(value, 0, MAX_SEED) : undefined;
    case 'windowId':
      return WINDOW_IDS.includes(value) ? value : undefined;
    case 'launchVehicleId':
      return LAUNCH_VEHICLE_IDS.includes(value) ? value : undefined;
    case 'transferChoice':
      return TRANSFER_OPTIONS.some((o) => o.id === value) ? value : undefined;
    case 'customDates':
      return sanitizeDates(value);
    default:
      return undefined;
  }
}

/** Action creators (plain objects; also used directly in tests). */
export const actions = {
  setField: (field, value) => ({ type: 'config/set', field, value }),
  toggleVehicle: (id) => ({ type: 'config/toggleVehicle', id }),
  saveCustomRocket: (parts) => ({ type: 'config/saveCustomRocket', parts }),
  removeCustomRocket: () => ({ type: 'config/removeCustomRocket' }),
  resetPlan: () => ({ type: 'config/reset' }),
  openBuilder: () => ({ type: 'ui/openBuilder' }),
  closeBuilder: () => ({ type: 'ui/closeBuilder' }),
  /** @param {string} [ship] Whose arrival day this is, or 'all'. */
  pickDates: (departure, arrival, ship) => ({
    type: 'config/pickDates',
    dates: { departure, arrival, ship },
  }),
  launch: (shipKey) => ({ type: 'flow/launch', shipKey }),
  flightDone: () => ({ type: 'flow/flightDone' }),
  reset: () => ({ type: 'flow/reset' }),
  /** @param {string} [place] Id of a landing to fly to at once. */
  openMap: (place = null) => ({ type: 'flow/openMap', place }),
  closeMap: () => ({ type: 'flow/closeMap' }),
  setFlightView: (view) => ({ type: 'ui/setFlightView', view }),
  setShip: (key) => ({ type: 'ui/setShip', key }),
  setStageTab: (tab) => ({ type: 'ui/setStageTab', tab }),
  setDebriefTab: (tab) => ({ type: 'ui/setDebriefTab', tab }),
};

/**
 * @param {MissionState} state
 * @param {{type:string, [k:string]:any}} action
 * @returns {MissionState}
 */
export function missionReducer(state, action) {
  switch (action.type) {
    case 'config/set': {
      if (state.phase !== 'setup') return state;
      const value = sanitize(action.field, action.value);
      if (value === undefined || state.config[action.field] === value) return state;
      const config = { ...state.config, [action.field]: value };
      // A new launch window moves hand-picked dates with it.
      if (action.field === 'windowId') config.customDates = datesFor(value);
      return { ...state, config };
    }
    case 'config/pickDates': {
      const dates = sanitizeDates(action.dates);
      if (state.phase !== 'setup' || !dates) return state;
      return { ...state, config: { ...state.config, transferChoice: 'dates', customDates: dates } };
    }
    case 'config/toggleVehicle': {
      if (state.phase !== 'setup' || !VEHICLE_IDS.includes(action.id)) return state;
      const selected = state.config.vehicleIds;
      const has = selected.includes(action.id);
      // Keep at least one fleet vehicle in the comparison.
      if (has && selected.length === 1) return state;
      const vehicleIds = has
        ? selected.filter((id) => id !== action.id)
        : VEHICLE_IDS.filter((id) => id === action.id || selected.includes(id));
      return { ...state, config: { ...state.config, vehicleIds } };
    }
    case 'config/saveCustomRocket':
      if (!action.parts?.engine) return state;
      return {
        ...state,
        config: { ...state.config, customRocket: { ...action.parts } },
        ui: { ...state.ui, builderOpen: false, shipKey: 'player' },
      };
    case 'config/removeCustomRocket':
      return {
        ...state,
        config: { ...state.config, customRocket: null },
        ui: { ...state.ui, shipKey: state.ui.shipKey === 'player' ? null : state.ui.shipKey },
      };
    case 'config/reset':
      return state.phase === 'setup'
        ? { ...state, config: initialState.config, ui: { ...state.ui, shipKey: null } }
        : state;
    case 'ui/openBuilder':
      return state.phase === 'setup' ? { ...state, ui: { ...state.ui, builderOpen: true } } : state;
    case 'ui/closeBuilder':
      return { ...state, ui: { ...state.ui, builderOpen: false } };
    case 'flow/launch':
      if (state.phase !== 'setup') return state;
      return {
        ...state,
        phase: 'flight',
        ui: {
          ...state.ui,
          builderOpen: false,
          flightView: 'race',
          shipKey: action.shipKey ?? state.ui.shipKey,
          debriefTab: 'table',
          launchId: state.ui.launchId + 1,
        },
      };
    case 'flow/flightDone':
      return state.phase === 'flight'
        ? {
            ...state,
            phase: 'debrief',
            ui: { ...state.ui, missionsFlown: state.ui.missionsFlown + 1 },
          }
        : state;
    case 'flow/reset':
      return { ...state, phase: 'setup' };
    case 'flow/openMap':
      if (state.phase !== 'setup' && state.phase !== 'debrief') return state;
      return {
        ...state,
        phase: 'map',
        ui: { ...state.ui, map: { from: state.phase, place: action.place ?? null } },
      };
    case 'flow/closeMap':
      return state.phase === 'map' ? { ...state, phase: state.ui.map?.from ?? 'setup' } : state;
    case 'ui/setFlightView':
      return ['race', 'cockpit'].includes(action.view)
        ? { ...state, ui: { ...state.ui, flightView: action.view } }
        : state;
    case 'ui/setShip':
      return { ...state, ui: { ...state.ui, shipKey: action.key } };
    case 'ui/setStageTab':
      return ['route', 'dates', 'ship'].includes(action.tab)
        ? { ...state, ui: { ...state.ui, stageTab: action.tab } }
        : state;
    case 'ui/setDebriefTab':
      return ['table', 'charts', 'insights'].includes(action.tab)
        ? { ...state, ui: { ...state.ui, debriefTab: action.tab } }
        : state;
    default:
      return state;
  }
}

/** Whether the plan is still the one the app starts with. */
export const isDefaultPlan = (config) =>
  JSON.stringify(config) === JSON.stringify(initialState.config);
