import {
  WINDOWS,
  LAUNCH_VEHICLES,
  LAUNCH_VEHICLE_IDS,
  deltaVMargin,
  getWindow,
} from '../../physics/index.js';
import { TRANSFER_OPTIONS } from '../../model/catalog.js';
import { fmtMonth, riskLabel } from '../../model/format.js';
import { transferOptionFor } from '../../model/fleet.js';
import { actions, MAX_SEED } from '../../state/missionReducer.js';
import { useMissionDispatch, useMissionState } from '../../state/context.js';
import Slider from '../ui/Slider.jsx';
import Select from '../ui/Select.jsx';
import Button from '../ui/Button.jsx';
import Tooltip from '../ui/Tooltip.jsx';
import '../ui/Field.css';
import './MissionConfig.css';

const WINDOW_OPTIONS = WINDOWS.map((w) => ({
  value: w.id,
  label: `${w.label} (around ${fmtMonth(w.departureDate)})`,
}));

const LAUNCHER_OPTIONS = LAUNCH_VEHICLE_IDS.map((id) => {
  const lv = LAUNCH_VEHICLES[id];
  const status =
    lv.status !== 'operational' && !lv.name.includes('cancelled') ? `, ${lv.status}` : '';
  return { value: id, label: `${lv.name}, ${(lv.payloadLeoKg / 1000).toFixed(0)} t${status}` };
});

const TRANSFER_SELECT = TRANSFER_OPTIONS.map((o) => ({ value: o.id, label: o.label }));

const randomSeed = () => Math.floor(Math.random() * MAX_SEED);

/** Mission settings. Every control has a label and a hint. */
export default function MissionConfig() {
  const { config } = useMissionState();
  const dispatch = useMissionDispatch();
  const set = (field) => (value) => dispatch(actions.setField(field, value));
  const win = getWindow(config.windowId);
  const reservePct = Math.round(deltaVMargin(config.riskTolerance) * 100);

  return (
    <form className="config" onSubmit={(e) => e.preventDefault()}>
      <Slider
        id="crew-size"
        label="Crew size"
        min={2}
        max={8}
        value={config.crewSize}
        display={`${config.crewSize} people`}
        valueText={`${config.crewSize} crew`}
        onChange={set('crewSize')}
        hint="Each person adds room, food, water and air to carry."
      />
      <Select
        id="launch-window"
        label="Launch window"
        value={config.windowId}
        onChange={set('windowId')}
        options={WINDOW_OPTIONS}
        hint={`Earth and Mars line up every 26 months. This one is named after ${win.oppositionYear}, when Mars passes closest.`}
      />
      <Select
        id="transfer-strategy"
        label="How to fly there"
        value={config.transferChoice}
        onChange={set('transferChoice')}
        options={TRANSFER_SELECT}
        hint={transferOptionFor(config.transferChoice).hint}
      />
      <Select
        id="launch-vehicle"
        label="Launch rocket"
        value={config.launchVehicleId}
        onChange={set('launchVehicleId')}
        options={LAUNCHER_OPTIONS}
        hint="Lifts the parts of the ship into orbit; tonnes per launch are shown. Starship always lifts itself."
      />
      <Slider
        id="risk-tolerance"
        label="Risk tolerance"
        min={1}
        max={10}
        value={config.riskTolerance}
        display={`${reservePct}% reserve`}
        valueText={`${config.riskTolerance} of 10, ${riskLabel(config.riskTolerance)}, ${reservePct} percent reserve`}
        onChange={set('riskTolerance')}
        hint={`${riskLabel(config.riskTolerance)}. Less reserve means a faster trip and less room for mistakes.`}
      />
      <details className="config__more">
        <summary>Random events</summary>
        <div className="field">
          <label className="field__label" htmlFor="event-seed">
            Event seed
          </label>
          <div className="field__row">
            <input
              id="event-seed"
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={MAX_SEED}
              value={config.seed}
              aria-describedby="event-seed-hint"
              onChange={(e) => e.target.value !== '' && set('seed')(e.target.value)}
            />
            <Button size="sm" onClick={() => set('seed')(randomSeed())}>
              New seed
            </Button>
          </div>
          <p id="event-seed-hint" className="field__hint">
            Same seed, same{' '}
            <Tooltip term="events">
              Solar storms, engine faults, tiny meteoroids and radio blackouts, drawn at random like
              in a game. They add dose or use up reserve, but never change the route.
            </Tooltip>
            .
          </p>
        </div>
      </details>
    </form>
  );
}
