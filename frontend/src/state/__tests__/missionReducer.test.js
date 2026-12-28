import { describe, it, expect } from 'vitest';
import { initialState, missionReducer, actions, DEFAULT_SEED } from '../missionReducer.js';

const run = (...acts) => acts.reduce(missionReducer, initialState);

describe('missionReducer', () => {
  it('starts in setup with the documented defaults', () => {
    expect(initialState.phase).toBe('setup');
    expect(initialState.config).toMatchObject({
      vehicleIds: ['chemical', 'nuclear', 'starship'],
      launchVehicleId: 'sls-block1',
      crewSize: 4,
      riskTolerance: 5,
      windowId: '2028-12',
      transferChoice: 'fastest',
      seed: DEFAULT_SEED,
      customRocket: null,
    });
  });

  it('sets and clamps numeric fields, rejects unknown ids', () => {
    let s = run(actions.setField('crewSize', 6));
    expect(s.config.crewSize).toBe(6);
    s = missionReducer(s, actions.setField('crewSize', 99));
    expect(s.config.crewSize).toBe(8);
    s = missionReducer(s, actions.setField('riskTolerance', 0));
    expect(s.config.riskTolerance).toBe(1);
    s = missionReducer(s, actions.setField('seed', '123'));
    expect(s.config.seed).toBe(123);
    const before = s;
    expect(missionReducer(s, actions.setField('windowId', '1999-01'))).toBe(before);
    expect(missionReducer(s, actions.setField('launchVehicleId', 'saturn-v'))).toBe(before);
    expect(missionReducer(s, actions.setField('crewSize', 'abc'))).toBe(before);
    expect(missionReducer(s, actions.setField('unknown', 1))).toBe(before);
  });

  it('toggles fleet vehicles but always keeps at least one, in catalog order', () => {
    let s = run(actions.toggleVehicle('nuclear'));
    expect(s.config.vehicleIds).toEqual(['chemical', 'starship']);
    s = missionReducer(s, actions.toggleVehicle('nuclear'));
    expect(s.config.vehicleIds).toEqual(['chemical', 'nuclear', 'starship']);
    s = run(actions.toggleVehicle('chemical'), actions.toggleVehicle('nuclear'));
    expect(s.config.vehicleIds).toEqual(['starship']);
    expect(missionReducer(s, actions.toggleVehicle('starship'))).toBe(s);
  });

  it('saves a custom rocket only with an engine and closes the builder', () => {
    let s = run(actions.openBuilder());
    expect(s.ui.builderOpen).toBe(true);
    expect(missionReducer(s, actions.saveCustomRocket({ name: 'X', engine: null }))).toBe(s);
    s = missionReducer(
      s,
      actions.saveCustomRocket({
        name: 'X',
        engine: 'rl10b2',
        tank: 'med',
        shield: 'none',
        hab: 'standard',
        color: '#E91E8C',
      }),
    );
    expect(s.config.customRocket.engine).toBe('rl10b2');
    expect(s.ui.builderOpen).toBe(false);
    s = missionReducer(s, actions.removeCustomRocket());
    expect(s.config.customRocket).toBeNull();
  });

  it('walks setup → flight → debrief → setup and counts missions', () => {
    let s = run(actions.launch('nuclear'));
    expect(s.phase).toBe('flight');
    expect(s.ui.shipKey).toBe('nuclear');
    expect(s.ui.launchId).toBe(1);
    expect(missionReducer(s, actions.launch('starship'))).toBe(s); // already flying: ignored
    s = missionReducer(s, actions.flightDone());
    expect(s.phase).toBe('debrief');
    expect(s.ui.missionsFlown).toBe(1);
    s = missionReducer(s, actions.reset());
    expect(s.phase).toBe('setup');
    expect(s.ui.missionsFlown).toBe(1);
  });

  it('locks the configuration outside setup', () => {
    const s = run(actions.launch());
    expect(missionReducer(s, actions.setField('crewSize', 2))).toBe(s);
    expect(missionReducer(s, actions.toggleVehicle('nuclear'))).toBe(s);
    expect(missionReducer(s, actions.openBuilder())).toBe(s);
  });

  it('validates UI enums', () => {
    let s = run(actions.setDebriefTab('charts'), actions.setFlightView('cockpit'));
    expect(s.ui.debriefTab).toBe('charts');
    expect(s.ui.flightView).toBe('cockpit');
    expect(missionReducer(s, actions.setDebriefTab('bogus'))).toBe(s);
    expect(missionReducer(s, actions.setFlightView('bogus'))).toBe(s);
    expect(missionReducer(s, { type: 'nope' })).toBe(s);
    expect(missionReducer(s, actions.setStageTab('bogus'))).toBe(s);
    s = missionReducer(s, actions.setShip('starship'));
    expect(s.ui.shipKey).toBe('starship');
  });

  it('takes hand-picked dates only if they are real days in the right order', () => {
    const s = run(actions.pickDates('2028-12-10', '2029-07-20'));
    expect(s.config.transferChoice).toBe('dates');
    expect(s.config.customDates).toEqual({ departure: '2028-12-10', arrival: '2029-07-20' });
    for (const ship of ['nuclear', 'all'])
      expect(
        run(actions.pickDates('2028-12-10', '2029-07-20', ship)).config.customDates,
      ).toHaveProperty('ship', ship);
    expect(
      run(actions.pickDates('2028-12-10', '2029-07-20', 'ufo')).config.customDates,
    ).not.toHaveProperty('ship');
    for (const [a, b] of [
      ['2029-07-20', '2028-12-10'],
      ['x', '2029-01-01'],
      ['1999-01-01', '1999-09-01'],
      [null, null],
    ]) {
      expect(missionReducer(s, actions.pickDates(a, b))).toBe(s);
    }
    const moved = missionReducer(s, actions.setField('windowId', '2033-03'));
    expect(moved.config.customDates.departure).toMatch(/^2033-/);
  });

  it('opens the map from planning and from the results, and goes back where it came from', () => {
    let s = run(actions.openMap());
    expect(s.phase).toBe('map');
    expect(missionReducer(s, actions.closeMap()).phase).toBe('setup');
    s = run(actions.launch('nuclear'));
    expect(missionReducer(s, actions.openMap())).toBe(s); // not during the flight
    s = missionReducer(missionReducer(s, actions.flightDone()), actions.openMap('crew'));
    expect(s.ui.map).toEqual({ from: 'debrief', place: 'crew' });
    expect(missionReducer(s, actions.closeMap()).phase).toBe('debrief');
    expect(missionReducer(s, actions.reset()).phase).toBe('setup');
    expect(missionReducer(initialState, actions.closeMap())).toBe(initialState);
  });
});
