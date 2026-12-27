import { describe, expect, it } from 'vitest';
import { rightNow } from '../now.js';
import { mathSteps } from '../math.js';
import { readings } from '../telemetry.js';
import { chosenShip, tripsOf } from '../trips.js';
import { buildMissionResults } from '../fleet.js';
import { TRANSFER_OPTIONS } from '../catalog.js';
import { withUnit } from '../format.js';
import { explainResults } from '../explain.js';
import { summarizeEvents } from '../eventDisplay.js';
import { initialState } from '../../state/missionReducer.js';
import { buildFlightPlan } from '../../flight/plan.js';
import { verdict } from '../verdict.js';
import { dateGrid } from '../dateGrid.js';
import { AU } from '../../physics/index.js';

const config = initialState.config;
const { fleet } = buildMissionResults(config);

describe('right now', () => {
  it('agrees with a known opposition: 12 Jan 2025, Mars 0.6423 AU away at closest approach', () => {
    const n = rightNow(Date.parse('2025-01-12T13:32Z'));
    expect(n.distance / AU).toBeCloseTo(0.6423, 3);
    expect(n.lightMinutes).toBeCloseTo(5.34, 1);
    expect(n.jezeroTime).toMatch(/^\d\d:\d\d$/);
  });
  it('always points at a launch window that is still ahead', () => {
    const n = rightNow(Date.parse('2026-12-26T00:00Z'));
    expect(n.window.id).toBe('2028-12');
    expect(n.windowInDays).toBeGreaterThan(700);
  });
});

describe('explanations carry real numbers', () => {
  it.each(fleet.map((r) => [r.label, r]))('%s', (_, r) => {
    const steps = mathSteps(r);
    expect(steps.map((s) => s.id)).toEqual([
      'path',
      'departure',
      'capture',
      'rocket',
      'launches',
      'dose',
    ]);
    for (const s of steps)
      for (const v of Object.values(s)) expect(v).not.toMatch(/NaN|undefined|Infinity/);
    expect(verdict(r).title).toMatch(/It works, with \d\.\d\d km\/s to spare/);
    const plan = buildFlightPlan(r);
    for (let c = 0; c <= plan.total; c += 2)
      for (const [k, v] of readings(plan, plan.at(c)))
        expect(`${k} ${v}`).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe('ships and trips', () => {
  it('a trip starts at Earth and ends at Mars', () => {
    for (const t of tripsOf(fleet)) expect(t.arrivalMs).toBeGreaterThan(t.departureMs);
  });
  it('falls back to a ship that can fly', () => {
    expect(chosenShip(fleet, 'starship').key).toBe('starship');
    expect(chosenShip([{ ...fleet[0], failed: true }, fleet[1]], null).key).toBe('nuclear');
  });
  it('every transfer option gives a result or a reason for every ship', () => {
    for (const o of TRANSFER_OPTIONS) {
      for (const r of buildMissionResults({ ...config, transferChoice: o.id }).fleet) {
        expect(r.failed ? r.failReason : r.transit).toBeTruthy();
      }
    }
  });
  it('the launch-date chart agrees with the planner about the easiest trip', () => {
    const cheap = buildMissionResults({ ...config, transferChoice: 'cheapest' }).fleet[0];
    expect(dateGrid(config.windowId, cheap).low).toBeCloseTo(cheap.mission.deltaV.total / 1000, 1);
  });
});

describe('the results in words', () => {
  const said = (c) => explainResults(buildMissionResults(c).rockets);
  it('uses this mission’s numbers', () => {
    const by = Object.fromEntries(said(config).map((p) => [p.id, p.text]));
    const { time, radiation: dose, launches } = by;
    const s = Object.fromEntries(fleet.map((r) => [r.key, r]));
    expect(time).toContain(
      `The nuclear ship gets there first, in ${Math.round(s.nuclear.transit)} days`,
    );
    expect(time).toContain(`${s.nuclear.surfaceStay} days instead of ${s.chemical.surfaceStay}`);
    expect(dose).toContain('No ship here keeps its crew under NASA’s career limit');
    expect(launches).toContain(`Starship needs ${s.starship.launches} launches`);
  });
  it('makes sense for every plan, one ship or many, and for ships that cannot fly', () => {
    const build = {
      name: 'ARES',
      color: '#00BCD4',
      engine: 'vasimr',
      tank: 'lrg',
      shield: 'water',
      hab: 'bigelow',
    };
    for (const transferChoice of TRANSFER_OPTIONS.map((o) => o.id)) {
      for (const vehicleIds of [
        ['chemical'],
        ['nuclear', 'starship'],
        ['chemical', 'nuclear', 'starship'],
      ]) {
        for (const customRocket of [null, build]) {
          for (const p of said({ ...config, transferChoice, vehicleIds, customRocket })) {
            expect(`${p.title}: ${p.text}`).not.toMatch(/undefined|NaN|null|Infinity|\$0B|-\d+%/);
          }
        }
      }
    }
    expect(said({ ...config, customRocket: build })[0]).toMatchObject({
      title: 'ARES cannot fly this',
      bad: true,
    });
    expect(said({ ...config, transferChoice: 'hohmann' })[0].text).toMatch(
      /All of them take about 2\d\d days/,
    );
  });
  it('sums up random events, one line per kind', () => {
    const storm = (day, extraDose) => ({
      type: 'solarParticleEvent',
      day,
      label: 'Solar particle event',
      effects: { extraDose, deltaVPenalty: 0, commsLoss: 0 },
    });
    const kind = fleet[0].events.find((e) => e.effects.extraDose > 0).type;
    const storms = [
      { ...storm(159, 0.02), type: kind },
      { ...storm(166, 0.0117), type: kind },
      { ...storm(844, 0.0146), type: kind },
    ];
    expect(summarizeEvents(storms)).toEqual(['3 solar storms, +46.3 mSv (days 159, 166 and 844)']);
    expect(summarizeEvents(fleet[0].events).length).toBeLessThanOrEqual(4);
    expect(summarizeEvents([])).toEqual([]);
  });
});

it('writes units the way people do', () => {
  expect([
    withUnit(10, '$B'),
    withUnit(91.3, '%'),
    withUnit(4, '×'),
    withUnit(41, '/100'),
    withUnit(1098, 'mSv'),
  ]).toEqual(['$10B', '91.3%', '4', '41 of 100', '1,098 mSv']);
});
