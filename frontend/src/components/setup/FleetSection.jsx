import { actions } from '../../state/missionReducer.js';
import { useMissionDispatch, useMissionResults, useMissionState } from '../../state/context.js';
import Button from '../ui/Button.jsx';
import VehicleCard from './VehicleCard.jsx';
import './FleetSection.css';

/** The three reference vehicles; each can be included in or left out of the comparison. */
export default function FleetSection() {
  const { config } = useMissionState();
  const { fleet, player } = useMissionResults();
  const dispatch = useMissionDispatch();
  return (
    <section aria-labelledby="fleet-title">
      <div className="section-head">
        <h2 id="fleet-title">Compare the ships</h2>
        <p className="section-head__sub">
          The same mission for each, on the same launch day. No ship wins at everything. The ones in
          the comparison all fly.
        </p>
      </div>
      <ul className="fleet-grid">
        {fleet.map((r) => {
          const included = config.vehicleIds.includes(r.key);
          const onlyOne = included && config.vehicleIds.length === 1;
          return (
            <li key={r.key}>
              <VehicleCard
                rocket={r}
                dimmed={!included}
                actions={
                  <Button
                    size="sm"
                    aria-pressed={included}
                    aria-label={`${included ? 'In comparison' : 'Add to comparison'}: ${r.label}`}
                    disabled={onlyOne}
                    onClick={() => dispatch(actions.toggleVehicle(r.key))}
                  >
                    {included ? 'In comparison' : 'Add to comparison'}
                  </Button>
                }
              />
            </li>
          );
        })}
        {player && (
          <li>
            <VehicleCard rocket={player} />
          </li>
        )}
      </ul>
    </section>
  );
}
