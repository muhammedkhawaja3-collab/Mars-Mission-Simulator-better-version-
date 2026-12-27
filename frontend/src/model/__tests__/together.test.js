import { describe, expect, it } from 'vitest';
import { buildMissionResults, computePlayerStats } from '../fleet.js';
import { lineUp } from '../lineup.js';
import { missionPath } from '../path.js';
import { shipOn, tripsOf } from '../trips.js';
import { explainResults } from '../explain.js';
import { TRANSFER_OPTIONS } from '../catalog.js';
import { initialState } from '../../state/missionReducer.js';
import { WINDOW_IDS, planetVectors } from '../../physics/index.js';
import { norm, sub } from '../../physics/ephemeris3d.js';

const config = initialState.config;
const parts = {
  name: 'ARES',
  color: '#00BCD4',
  engine: 'bimodal',
  tank: 'lrg',
  shield: 'poly',
  hab: 'standard',
};

describe('all ships leave on one day', () => {
  it.each(TRANSFER_OPTIONS.map((o) => [o.label, o.id]))('%s', (_, transferChoice) => {
    const { fleet, player } = buildMissionResults({
      ...config,
      transferChoice,
      customRocket: parts,
    });
    const days = new Set([...fleet, player].filter((r) => !r.failed).map((r) => r.departureDate));
    expect(days.size).toBe(1);
  });

  it('a hand-picked trip is for one ship; the others fly as fast as they can that day', () => {
    const fly = (ship) =>
      buildMissionResults({
        ...config,
        transferChoice: 'dates',
        customDates: { departure: '2028-12-15', arrival: '2029-07-10', ship },
      }).fleet;
    const days = (list) => list.map((r) => r.transit);
    const [chemical, nuclear, starship] = days(fly('chemical'));
    expect(chemical).toBe(207);
    expect(nuclear).toBeLessThan(starship);
    expect(starship).toBeLessThan(207);
    // For every ship on purpose (the fair test), or for none: then all of them hurry.
    expect(new Set(days(fly('all')))).toEqual(new Set([207]));
    expect(new Set(days(fly(undefined))).size).toBe(3);
    // Nobody could have been a day faster.
    for (const r of fly(undefined)) {
      const arrival = new Date(Date.parse(r.arrivalDate) - 86_400_000).toISOString().slice(0, 10);
      const sooner = buildMissionResults({
        ...config,
        transferChoice: 'dates',
        customDates: { departure: '2028-12-15', arrival, ship: r.key },
      }).fleet.find((q) => q.key === r.key);
      expect(sooner.failed).toBe(true);
    }
  });

  it('the rocket builder previews exactly what will fly', () => {
    const { player } = buildMissionResults({ ...config, customRocket: parts });
    const preview = computePlayerStats(parts, config);
    expect(preview.transit).toBe(player.transit);
    expect(preview.departureDate).toBe(player.departureDate);
  });

  it('says what the shared day costs a ship', () => {
    const { rockets } = buildMissionResults(config);
    const { text } = explainResults(rockets).find((p) => p.id === 'day');
    const starship = rockets.find((r) => r.key === 'starship');
    expect(text).toContain('Starship gives up the most');
    expect(text).toContain(`${starship.alone.days} days instead of ${starship.transit}`);
    expect(explainResults(rockets.slice(0, 1)).some((p) => p.id === 'day')).toBe(false);
  });
});

describe('who flies', () => {
  it('the ships being compared, and always the one you picked', () => {
    const results = buildMissionResults({ ...config, vehicleIds: ['chemical', 'starship'] });
    const keys = (key) => lineUp(results, key).flying.map((r) => r.key);
    expect(keys(null)).toEqual(['chemical', 'starship']);
    expect(keys('nuclear')).toEqual(['chemical', 'nuclear', 'starship']);
    expect(lineUp(results, 'starship').start.key).toBe('starship');
  });

  it('without a pick, starts in a ship of the comparison and leaves the others out', () => {
    const results = buildMissionResults({ ...config, vehicleIds: ['starship'] });
    const { start, flying } = lineUp(results, null);
    expect(start.key).toBe('starship');
    expect(flying.map((r) => r.key)).toEqual(['starship']);
    const own = buildMissionResults({ ...config, vehicleIds: ['nuclear'], customRocket: parts });
    expect(lineUp(own, null).start.key).toBe('player'); // your own rocket first
  });

  it('leaves out ships that cannot fly', () => {
    const results = buildMissionResults({
      ...config,
      customRocket: { ...parts, engine: 'vasimr' },
    });
    const { start, flying } = lineUp(results, 'player');
    expect(start.key).toBe('chemical');
    expect(flying).toHaveLength(3);
  });
});

describe('paths around the Sun', () => {
  it('ride with Earth before launch and with Mars after arrival', () => {
    const [trip] = tripsOf(buildMissionResults(config).fleet);
    const day = 86_400_000;
    const off = (planet, ms) => norm(sub(shipOn(trip, ms), planetVectors(planet, ms).r));
    expect(off('earth', trip.departureMs - day)).toBe(0);
    expect(off('earth', trip.departureMs)).toBeLessThan(1e3);
    expect(off('mars', trip.arrivalMs)).toBeLessThan(1e3);
    expect(off('mars', trip.arrivalMs + 30 * day)).toBe(0);
  });

  it.each(WINDOW_IDS)(
    '%s: the textbook half-ellipse is drawn flat and still ends at Mars',
    (windowId) => {
      const { mission } = buildMissionResults({ ...config, windowId, transferChoice: 'hohmann' })
        .fleet[0];
      const path = missionPath(mission);
      const mars = planetVectors('mars', path.arrivalMs);
      expect(norm(sub(path.at(path.timeOfFlight).r, mars.r))).toBeLessThan(1e3);
      for (let i = 0; i <= 20; i++) {
        const { r } = path.at((i / 20) * path.timeOfFlight);
        expect(Math.abs(r[2]) / norm(r)).toBeLessThan(0.04); // never more than about 2° off the plane
      }
      const v0 = norm(sub(path.at(0).v, planetVectors('earth', path.departureMs).v));
      expect(v0 / mission.vInfDeparture).toBeGreaterThan(0.99);
      expect(v0 / mission.vInfDeparture).toBeLessThan(1.01);
    },
  );
});
