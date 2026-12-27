import Button from '../ui/Button.jsx';
import LineKey from '../ui/LineKey.jsx';
import './ShipPicker.css';

/** Choose the ship that the pictures, the numbers and the flight are about. */
export default function ShipPicker({ ships, value, onChange, onBuild, onRemove, hasCustom }) {
  return (
    <fieldset className="ship-picker">
      <legend className="field__label">Ship</legend>
      <div className="ship-picker__list">
        {ships.map((s) => (
          <label key={s.key} className="ship-picker__row">
            <input
              type="radio"
              name="ship"
              value={s.key}
              checked={s.key === value}
              onChange={() => onChange(s.key)}
            />
            <LineKey ship={s} />
            <span className="ship-picker__name">
              {s.label}
              <span>{s.failed ? 'Cannot fly this plan' : s.status}</span>
            </span>
            <span className="ship-picker__days">
              {s.failed ? '' : `${Math.round(s.transit)} d`}
            </span>
          </label>
        ))}
      </div>
      <div className="ship-picker__own">
        <Button size="sm" variant="ghost" onClick={onBuild}>
          {hasCustom ? 'Change your rocket' : 'Build your own rocket'}
        </Button>
        {hasCustom && (
          <Button size="sm" variant="ghost" onClick={onRemove}>
            Remove it
          </Button>
        )}
      </div>
    </fieldset>
  );
}
