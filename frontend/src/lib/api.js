/**
 * Optional server cross-check. The UI computes everything locally with the JS
 * physics engine; this call never blocks or changes what the user sees.
 * It uses the RELATIVE /api path (same origin in production; the Vite dev
 * server proxies it to the FastAPI backend on :8000).
 */
import { toDays } from '../physics/index.js';
import { STATIC_COPY } from './host.js';

export const API_TIMEOUT_MS = 4000;

/**
 * Request body for POST /api/mission (backend/app/schemas.py MissionRequest,
 * strict: unknown fields are rejected). Built from the inputs the local engine
 * really used, so the server flies the same launcher on the same dates.
 * @param {object} rocket A feasible fleet DisplayRocket.
 */
export function missionRequestBody({ mission: { inputs } }) {
  const { kind, timeOfFlight, departure, arrival } = inputs.transferChoice;
  const transfer = { kind };
  if (kind === 'timeOfFlight') transfer.time_of_flight = timeOfFlight;
  if (kind === 'dates') Object.assign(transfer, { departure, arrival });
  return {
    vehicle: inputs.vehicleId,
    launch_vehicle: inputs.launchVehicleId,
    crew_size: inputs.crewSize,
    risk_tolerance: inputs.riskTolerance,
    window_id: inputs.windowId,
    orbit_model: inputs.orbitModel,
    transfer,
    seed: inputs.seed,
  };
}

/**
 * Asks the backend to fly the same mission and compares outbound transit time.
 * Resolves to 'agrees' | 'differs' | 'offline'; never rejects.
 * @param {object} rocket A feasible fleet DisplayRocket computed locally.
 * @param {{signal?: AbortSignal}} [opts]
 */
export async function crossCheckMission(rocket, opts = {}) {
  if (STATIC_COPY || !rocket || rocket.failed || rocket.key === 'player') return 'offline';
  try {
    // Loaded on demand so axios stays out of the initial bundle.
    const { default: axios } = await import('axios');
    const res = await axios.post('/api/mission', missionRequestBody(rocket), {
      timeout: API_TIMEOUT_MS,
      signal: opts.signal,
    });
    const serverTransit = Number(res?.data?.transitTime);
    if (!Number.isFinite(serverTransit)) return 'offline';
    const localTransit = rocket.mission.transitTime;
    return Math.abs(serverTransit - localTransit) <= 1e-6 * Math.max(1, localTransit) ||
      Math.abs(toDays(serverTransit) - rocket.transit) < 0.05
      ? 'agrees'
      : 'differs';
  } catch {
    return 'offline';
  }
}
