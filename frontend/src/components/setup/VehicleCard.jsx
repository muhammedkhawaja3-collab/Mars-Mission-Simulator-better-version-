import Card from '../ui/Card.jsx';
import Stat, { StatGrid } from '../ui/Stat.jsx';
import { doseTone } from '../../model/format.js';
import LineKey from '../ui/LineKey.jsx';
import SuccessFactors from './SuccessFactors.jsx';
import './VehicleCard.css';

const spareTone = (dv) => (dv > 2 ? 'success' : dv < 0.5 ? 'danger' : undefined);

/**
 * One vehicle's engine results for the current mission.
 * `actions` renders buttons in the card footer (include toggle, redesign…).
 */
export default function VehicleCard({ rocket, actions, dimmed = false, headingLevel = 3 }) {
  const H = `h${headingLevel}`;
  const titleId = `vehicle-${rocket.key}-title`;
  return (
    <Card
      as="article"
      className={['vehicle-card', dimmed && 'vehicle-card--dimmed'].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
    >
      <div className="vehicle-card__head">
        <div>
          <H id={titleId} className="vehicle-card__title">
            <LineKey ship={rocket} />
            {rocket.label}
          </H>
          <p className="vehicle-card__engine">{rocket.engineType}</p>
        </div>
        <span className="tag">{rocket.status}</span>
      </div>

      {rocket.failed ? (
        <p className="vehicle-card__fail" role="note">
          <strong>Cannot fly this mission:</strong> {rocket.failReason}
        </p>
      ) : (
        <StatGrid className="vehicle-card__stats">
          <Stat label="Flight to Mars" value={`${rocket.transit} d`} />
          <Stat label="Engine efficiency (Isp)" value={`${rocket.isp} s`} />
          <Stat label="Push needed (Δv)" value={`${rocket.deltaV} km/s`} />
          <Stat
            label="Dose on the way out"
            value={`${rocket.radiation} mSv`}
            tone={doseTone(rocket.radiation)}
          />
          <Stat label="Cost (est.)" value={`$${rocket.cost}B`} />
          <Stat label="Launches" value={rocket.launches} />
          <Stat
            label="Push to spare"
            value={`${rocket.abortDv} km/s`}
            tone={spareTone(rocket.abortDv)}
            note={rocket.abortDv < 0.5 ? '(little)' : undefined}
          />
          <Stat label="Weight in orbit" value={`${rocket.imleo.toLocaleString('en-US')} t`} />
          <Stat
            label="Dose, whole mission"
            value={`${rocket.careerRadPct}% of limit`}
            tone={rocket.careerRadPct > 100 ? 'danger' : 'warning'}
          />
          <Stat label="Chance of success (est.)" value={`${rocket.success}%`} />
        </StatGrid>
      )}

      <SuccessFactors rocket={rocket} />
      <p className="vehicle-card__source">{rocket.source}</p>
      {actions && <div className="vehicle-card__actions">{actions}</div>}
    </Card>
  );
}
