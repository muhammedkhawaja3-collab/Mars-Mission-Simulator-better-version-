import { describe, expect, it } from 'vitest';
import { commonLaunch } from '../commonLaunch.js';
import { simulateMission } from '../mission.js';
import { VEHICLES, createCustomVehicle } from '../vehicles.js';
import { WINDOW_IDS } from '../windows.js';
import { DAY } from '../constants.js';

const KEYS = ['chemical', 'nuclear', 'starship'];
const ship = (key) => ({ vehicle: VEHICLES[key], crewSize: 4, riskTolerance: 5 });
const ships = KEYS.map(ship);
const fly = (key, windowId, departure, arrival) =>
  simulateMission({ vehicle: key, crewSize: 4, riskTolerance: 5, windowId, orbitModel: '3d', transferChoice: { kind: 'dates', departure, arrival } });
const later = (iso, days) => new Date(Date.parse(iso) + days * DAY * 1000).toISOString().slice(0, 10);

describe('one launch day for every ship', () => {
  it.each(WINDOW_IDS)('%s: everyone leaves together, and a day less would be too short', (windowId) => {
    const { departure, trips } = commonLaunch({ ships, windowId, transferChoice: { kind: 'fastest' } });
    trips.forEach((t, i) => {
      expect(t.departure).toBe(departure);
      expect(later(departure, t.days)).toBe(t.arrival);
      expect(fly(KEYS[i], windowId, departure, t.arrival).feasible).toBe(true);
      expect(fly(KEYS[i], windowId, departure, later(departure, t.days - 1)).feasible).toBe(false);
      expect(t.alone.days).toBeLessThanOrEqual(t.days); // its own best day can only be better
    });
  });

  it('agrees with the engine about what each ship could do alone', () => {
    const { trips } = commonLaunch({ ships, windowId: '2028-12', transferChoice: { kind: 'fastest' } });
    KEYS.forEach((key, i) => {
      const own = simulateMission({ vehicle: key, crewSize: 4, windowId: '2028-12', orbitModel: '3d', transferChoice: { kind: 'fastest' } });
      expect(trips[i].alone.days).toBeGreaterThan(own.transitTime / DAY - 0.5);
      expect(trips[i].alone.days).toBeLessThan(own.transitTime / DAY + 1.1);
      expect(Math.abs(Date.parse(trips[i].alone.departure) - Date.parse(own.departureDate)) / (DAY * 1000)).toBeLessThan(6);
    });
  });

  it('no other day of the window gives a shorter total', () => {
    const best = commonLaunch({ ships, windowId: '2028-12', transferChoice: { kind: 'fastest' } });
    const total = (r) => r.trips.reduce((a, t) => a + t.days, 0);
    // Whole days hide up to one day per ship.
    for (const shift of [-14, -7, -3, 3, 7, 14]) {
      const dep = later(best.departure, shift);
      const days = KEYS.map((key) => {
        for (let d = 100; d <= 350; d++) if (fly(key, '2028-12', dep, later(dep, d)).feasible) return d;
        return 999;
      });
      expect(days.reduce((a, d) => a + d, 0)).toBeGreaterThan(total(best) - 3);
    }
  });

  it('handles slow and fixed-length trips too', () => {
    const slow = commonLaunch({ ships, windowId: '2028-12', transferChoice: { kind: 'cheapest' } });
    const cheap = simulateMission({ vehicle: 'chemical', windowId: '2028-12', orbitModel: '3d', transferChoice: { kind: 'cheapest' } });
    const mine = fly('chemical', '2028-12', slow.departure, slow.trips[0].arrival);
    expect(mine.deltaV.total).toBeLessThan(cheap.deltaV.total * 1.01);
    const same = commonLaunch({ ships, windowId: '2028-12', transferChoice: { kind: 'timeOfFlight', timeOfFlight: 200 * DAY } });
    expect(same.trips.map((t) => t.days)).toEqual([200, 200, 200]);
  });

  it('leaves out a ship that cannot fly, without holding up the rest', () => {
    const weak = createCustomVehicle({ name: 'Weak', isp: 340, stageDryMass: 12_000, propellantCapacity: 60_000, trl: 9, gcrShieldingFactor: 1, color: '#fff' });
    const { departure, trips } = commonLaunch({
      ships: [...ships, { vehicle: weak, crewSize: 8, riskTolerance: 1 }],
      windowId: '2028-12',
      transferChoice: { kind: 'fastest' },
    });
    expect(trips[3]).toBeNull();
    expect(departure).toBe(commonLaunch({ ships, windowId: '2028-12', transferChoice: { kind: 'fastest' } }).departure);
  });

  it('refuses choices that already name their dates', () => {
    expect(() => commonLaunch({ ships, windowId: '2028-12', transferChoice: { kind: 'dates' } })).toThrow(TypeError);
  });
});
