import { describe, it, expect, vi, beforeEach } from 'vitest';

const post = vi.fn();
vi.mock('axios', () => ({ default: { post: (...args) => post(...args) } }));

import { crossCheckMission, missionRequestBody } from '../api.js';
import { initialState } from '../../state/missionReducer.js';
import { buildMissionResults } from '../../model/fleet.js';

const config = initialState.config;
const rocket = buildMissionResults(config).rockets.find((r) => r.key === 'nuclear');

describe('optional API cross-check', () => {
  beforeEach(() => post.mockReset());

  it('posts the inputs the engine really used to the relative /api/mission path', async () => {
    post.mockResolvedValue({ data: { transitTime: rocket.mission.transitTime } });
    await expect(crossCheckMission(rocket)).resolves.toBe('agrees');
    const [url, body, opts] = post.mock.calls[0];
    expect(url).toBe('/api/mission');
    expect(body).toEqual({
      vehicle: 'nuclear',
      launch_vehicle: 'sls-block1',
      crew_size: 4,
      risk_tolerance: 5,
      window_id: '2028-12',
      orbit_model: '3d',
      transfer: {
        kind: 'dates',
        departure: rocket.departureDate.slice(0, 10),
        arrival: rocket.arrivalDate.slice(0, 10),
      },
      seed: 42,
    });
    expect(opts.timeout).toBeGreaterThan(0);
  });

  it('sends Starship on its own launcher', () => {
    const { fleet } = buildMissionResults({ ...config, transferChoice: 'tof200' });
    const body = missionRequestBody(fleet.find((r) => r.key === 'starship'));
    expect(body.launch_vehicle).toBe('starship');
    expect(Date.parse(body.transfer.arrival) - Date.parse(body.transfer.departure)).toBe(
      200 * 86400e3,
    );
    expect(body).not.toHaveProperty('year');
  });

  it('sends hand-picked dates, and the flat orbit model for the textbook transfer', () => {
    const chemical = (c) => missionRequestBody(buildMissionResults({ ...config, ...c }).fleet[0]);
    const customDates = { departure: '2028-12-10', arrival: '2029-07-20', ship: 'chemical' };
    expect(chemical({ transferChoice: 'dates', customDates }).transfer).toEqual({
      kind: 'dates',
      departure: '2028-12-10',
      arrival: '2029-07-20',
    });
    const textbook = chemical({ transferChoice: 'hohmann' });
    expect(textbook.orbit_model).toBe('planar');
    expect(textbook.transfer).toEqual({ kind: 'hohmann' });
  });

  it('never rejects: offline or malformed responses resolve to "offline"', async () => {
    post.mockRejectedValue(new Error('network'));
    await expect(crossCheckMission(rocket)).resolves.toBe('offline');
    post.mockResolvedValue({ data: {} });
    await expect(crossCheckMission(rocket)).resolves.toBe('offline');
  });

  it('flags a disagreement', async () => {
    post.mockResolvedValue({ data: { transitTime: rocket.mission.transitTime * 1.5 } });
    await expect(crossCheckMission(rocket)).resolves.toBe('differs');
  });

  it('skips custom or infeasible rockets without a request', async () => {
    await expect(crossCheckMission({ key: 'player', failed: false })).resolves.toBe('offline');
    await expect(crossCheckMission({ key: 'chemical', failed: true })).resolves.toBe('offline');
    expect(post).not.toHaveBeenCalled();
  });
});
