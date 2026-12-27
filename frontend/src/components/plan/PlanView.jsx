import { useCallback, useMemo } from 'react';
import { actions, isDefaultPlan } from '../../state/missionReducer.js';
import { useMissionDispatch, useMissionResults, useMissionState } from '../../state/context.js';
import { chosenShip } from '../../model/trips.js';
import MissionConfig from '../setup/MissionConfig.jsx';
import RocketBuilder from '../setup/RocketBuilder.jsx';
import Button from '../ui/Button.jsx';
import StagePanel from './StagePanel.jsx';
import ShipPicker from './ShipPicker.jsx';
import Outcome from './Outcome.jsx';
import MissionTimeline from './MissionTimeline.jsx';
import MathPanel from './MathPanel.jsx';
import './PlanView.css';

/** Settings on the left, the picture in the middle, the answer on the right. */
export default function PlanView({ onFly, count }) {
  const { config, ui } = useMissionState();
  const { fleet, player, rockets } = useMissionResults();
  const dispatch = useMissionDispatch();
  const ships = useMemo(() => (player ? [...fleet, player] : fleet), [fleet, player]);
  const ship = chosenShip(ships, ui.shipKey, rockets);
  const pick = useCallback((key) => dispatch(actions.setShip(key)), [dispatch]);
  // The picked ship cannot make this trip, but the rest can.
  const others =
    ship.failed && count > 0 && `Launch the other ${count > 1 ? `${count} ships` : 'ship'}`;
  return (
    <section id="plan" className="plan container" aria-labelledby="config-title">
      <div className="section-head">
        <h2 id="config-title">Mission parameters</h2>
        <p className="section-head__sub">
          Change anything. Every number on this page is worked out again at once.
        </p>
        {!isDefaultPlan(config) && (
          <Button size="sm" onClick={() => dispatch(actions.resetPlan())}>
            Start over
          </Button>
        )}
      </div>
      <div className="plan__grid">
        <div className="plan__config panel">
          <MissionConfig />
        </div>
        <div className="plan__stage">
          <StagePanel ships={ships} ship={ship} onPick={pick} />
          <MissionTimeline ship={ship} />
        </div>
        <div className="plan__result panel">
          <ShipPicker
            ships={ships}
            value={ship.key}
            onChange={pick}
            onBuild={() => dispatch(actions.openBuilder())}
            hasCustom={Boolean(player)}
            onRemove={() => dispatch(actions.removeCustomRocket())}
          />
          <Outcome ship={ship} />
          <div className="plan__fly">
            <Button variant="primary" size="lg" block onClick={onFly} disabled={!count}>
              {others || (count > 1 ? `Launch all ${count} ships` : `Fly ${ship.spoken}`)}
            </Button>
            {count > 1 && !ship.failed && (
              <p>
                They leave in the same second. You start in {ship.spoken} and can switch any time.
              </p>
            )}
          </div>
        </div>
      </div>
      <MathPanel ship={ship} />
      <div className="plan__bar" role="group" aria-label="Fly the chosen ship">
        <p>
          <strong>{ship.label}</strong>
          <span>
            {ship.failed ? 'Cannot fly this plan' : `${Math.round(ship.transit)} days to Mars`}
          </span>
        </p>
        <Button variant="primary" onClick={onFly} disabled={!count}>
          {others || (count > 1 ? `Launch ${count} ships` : 'Fly mission')}
        </Button>
      </div>
      <RocketBuilder />
    </section>
  );
}
