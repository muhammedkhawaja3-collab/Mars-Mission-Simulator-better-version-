import { describe, expect, it } from 'vitest';
import { captionAt } from '../plan.js';
import { buildRace, finish, leadOver, raceBoard, raceCurves, sayDistance } from '../race.js';
import { buildMissionResults } from '../../model/fleet.js';
import { TRANSFER_OPTIONS } from '../../model/catalog.js';
import { initialState } from '../../state/missionReducer.js';
import { WINDOW_IDS, eclipticToEquatorial } from '../../physics/index.js';
import { dot, norm, sub } from '../../physics/ephemeris3d.js';

const config = initialState.config;
const build = {
  name: 'ARES',
  color: '#00BCD4',
  engine: 'bimodal',
  tank: 'lrg',
  shield: 'none',
  hab: 'standard',
};
const raceFor = (c = {}) =>
  buildRace(buildMissionResults({ ...config, ...c }).rockets.filter((r) => !r.failed));
const race = raceFor();
const DAY = 86_400_000;

describe('every ship in one flight', () => {
  it('leaves Earth in the same second, from the same place', () => {
    const [first, ...rest] = race.plans;
    for (const p of rest) {
      expect(p.departureMs).toBe(first.departureMs);
      for (const t of [-1200, -60, 0])
        expect(norm(sub(p.earthState(t).r, first.earthState(t).r))).toBeLessThan(0.01);
    }
  });

  it('pulls apart by half the difference in acceleration times time squared', () => {
    const push = (p) => (p.engines.count * p.engines.thrust) / p.mission.mass.initialMassInLEO; // m/s²
    const [chemical, nuclear, starship] = ['chemical', 'nuclear', 'starship'].map(race.get);
    for (const other of [nuclear, starship]) {
      const t = 4;
      const gap = leadOver(chemical, other, chemical.departureMs + t * 1000, 'departure');
      const ideal = 0.5 * (push(other) - push(chemical)) * t * t;
      expect(gap / ideal).toBeGreaterThan(0.97);
      expect(gap / ideal).toBeLessThan(1.03);
    }
  });

  it('still sends every ship off in the direction its own trip needs', () => {
    for (const windowId of WINDOW_IDS) {
      for (const p of raceFor({ windowId }).plans) {
        const need = eclipticToEquatorial(
          sub(p.transfer.state.v1, p.transfer.state.departurePlanetVelocity),
        );
        const far = p.earthState(60 * 86400).v;
        expect(dot(far, need) / norm(far) / norm(need)).toBeGreaterThan(0.9999);
      }
    }
  });

  it('takes as long on screen as the real trip, compared with the others', () => {
    const cruise = (p) => p.phases.find((q) => q.id === 'cruise').seconds;
    const slowest = race.order.at(-1);
    for (const p of race.plans) {
      expect(cruise(p) / cruise(slowest)).toBeCloseTo(p.rocket.transit / slowest.rocket.transit, 2);
      if (p !== slowest) expect(p.total).toBeLessThan(slowest.total);
    }
    expect(new Set(race.plans.map((p) => p.total)).size).toBe(3);
  });

  it('finds the replay time for a calendar moment, and back', () => {
    for (const p of race.plans)
      for (let c = 0.3; c < p.total; c += 1.7) expect(p.clockAt(p.at(c).utc)).toBeCloseTo(c, 1);
    const p = race.get('nuclear');
    const between = p.arrivalMs + DAY; // waiting in Mars orbit
    expect(p.at(p.clockAt(between)).phase).toBe('landing');
    expect(p.at(p.clockAt(p.touchdownMs + 40 * DAY)).phase).toBe('landing');
  });

  it('switching ships keeps the date', () => {
    const [from, to] = [race.get('chemical'), race.get('starship')];
    for (const c of [2, 11, 14, 20, 35, 50, 60]) {
      const { utc } = from.at(c);
      expect(Math.abs(to.at(to.clockAt(utc)).utc - utc)).toBeLessThan(2000);
    }
  });
});

describe('the live board', () => {
  const at = (key, c) => raceBoard(race, key, race.get(key).at(c));
  const row = (b, key) => b.rows.find((r) => r.key === key);

  it('starts level, then Starship shoots ahead and the nuclear ship drops behind', () => {
    expect(at('chemical', 1).rows.map((r) => r.rank)).toEqual([1, 1, 1]);
    const b = at('chemical', 16);
    expect(row(b, 'starship').rank).toBe(1);
    expect(row(b, 'nuclear').rank).toBe(3);
    expect(row(b, 'starship').faster).toBeGreaterThan(100);
    expect(row(b, 'nuclear').faster).toBeLessThan(0);
    expect(row(b, 'starship').note).toMatch(/km ahead, engines on/);
    expect(row(b, 'chemical').note).toMatch(/You ride here, \d+ min of burn left/);
  });

  it('gives the lead to the ship closest to Mars, and compares speeds', () => {
    const b = at('chemical', 60);
    expect(b.seenFrom).toBe('sun');
    expect(['nuclear', 'starship', 'chemical'].map((k) => row(b, k).rank)).toEqual([1, 2, 3]);
    const [me, lead] = [row(b, 'chemical'), row(b, 'nuclear')];
    expect(lead.faster).toBeCloseTo(lead.speed - me.speed, 6);
    expect(lead.note).toMatch(/^\d+\.\d million km ahead$/);
    expect(me.share).toBeGreaterThan(0.4);
    expect(lead.share).toBeGreaterThan(me.share);
  });

  it('keeps the order in which ships got there', () => {
    const p = race.get('chemical');
    const b = at('chemical', p.total);
    expect(b.rows.map((r) => r.value)).toEqual(['On Mars', 'On Mars', 'On Mars']);
    expect(row(b, 'nuclear').rank).toBe(1);
    expect(row(b, 'chemical').rank).toBe(3);
    expect(finish(race).map((o) => o.key)).toEqual(['nuclear', 'starship', 'chemical']);
    expect(finish(race)[0].behind).toBe(0);
  });

  it('never shows a broken number: every plan, every ship, every moment', () => {
    for (const { id } of TRANSFER_OPTIONS) {
      const r = raceFor({ transferChoice: id, customRocket: build });
      expect(r.plans).toHaveLength(4);
      for (const seenFrom of ['earth', 'sun'])
        for (const l of raceCurves(r, seenFrom).lines)
          for (const p of l.points) expect(p.every(Number.isFinite)).toBe(true);
      for (const p of r.plans) {
        for (let c = 0; c <= p.total; c += 2.9) {
          const s = p.at(c);
          const { title, text } = captionAt(p, s);
          const said = raceBoard(r, p.rocket.key, s).rows.map((q) => `${q.value} ${q.note}`);
          expect(`${title} ${text} ${said.join(' ')}`).not.toMatch(/NaN|undefined|Infinity|null/);
        }
      }
    }
  });

  it('says so when ships fly the same path', () => {
    const r = raceFor({ transferChoice: 'tof200' });
    const p = r.get('chemical');
    const b = raceBoard(r, 'chemical', p.at(60));
    expect(b.rows.map((q) => q.rank)).toEqual([1, 1, 1]);
    expect(b.rows[1].note).toBe('Side by side with you');
    expect(raceCurves(r, 'sun').measure).toBe('left');
    expect(captionAt(p, p.at(50)).title).toBe('Same path, same speed');
  });

  it('writes distances people can read', () => {
    expect([12.4, 640, 2430, 48_700, 1_234_567, 281_400_000, 7.62e9].map(sayDistance)).toEqual([
      '12 m',
      '640 m',
      '2.4 km',
      '49 km',
      '1,230 km',
      '281,000 km',
      '7.6 million km',
    ]);
  });
});
