import { beforeEach, describe, expect, it } from 'vitest';
import { actions, initialState, isDefaultPlan, missionReducer } from '../missionReducer.js';
import { rememberPlan, restorePlan, savedPlan } from '../savedPlan.js';

const run = (...acts) => acts.reduce(missionReducer, initialState);
const build = {
  name: 'ARES',
  color: '#00BCD4',
  engine: 'rl10b2',
  tank: 'lrg',
  shield: 'water',
  hab: 'bigelow',
};

describe('the plan survives a visit', () => {
  beforeEach(() => window.localStorage.clear());

  it('comes back exactly as it was left', () => {
    const s = run(
      actions.setField('windowId', '2033-03'),
      actions.setField('crewSize', 6),
      actions.pickDates('2033-04-10', '2033-10-20'),
      actions.toggleVehicle('nuclear'),
      actions.saveCustomRocket(build),
    );
    rememberPlan(s);
    const back = restorePlan(JSON.parse(JSON.stringify(savedPlan())));
    expect(back.config).toEqual(s.config);
    expect(back.ui.shipKey).toBe('player');
    expect(back.phase).toBe('setup');
  });

  it('ignores anything damaged, old or unknown', () => {
    for (const junk of [
      null,
      undefined,
      7,
      'x',
      {},
      { config: null },
      { config: 'x' },
      { config: [] },
    ]) {
      expect(restorePlan(junk)).toEqual(initialState);
    }
    const s = restorePlan({
      config: {
        windowId: '1999-01',
        crewSize: 'many',
        riskTolerance: 99,
        launchVehicleId: 'saturn-v',
        transferChoice: 'warp',
        customDates: { departure: 'x' },
        vehicleIds: ['warpship'],
        customRocket: { ...build, engine: 'warp' },
      },
      shipKey: 'player',
    });
    expect(s.config).toEqual({ ...initialState.config, riskTolerance: 10 });
    expect(s.ui.shipKey).toBeNull();
  });

  it('can be put back to the start', () => {
    const s = run(actions.setField('crewSize', 7), actions.setShip('starship'));
    expect(isDefaultPlan(s.config)).toBe(false);
    const back = missionReducer(s, actions.resetPlan());
    expect(isDefaultPlan(back.config)).toBe(true);
    expect(back.ui.shipKey).toBeNull();
  });
});
