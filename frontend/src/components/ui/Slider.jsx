import './Field.css';

/**
 * Labelled range input. `valueText` is spoken by screen readers
 * (aria-valuetext), `display` is shown, `hint` is linked with aria-describedby.
 */
export default function Slider({
  id,
  label,
  min,
  max,
  step = 1,
  value,
  onChange,
  valueText,
  display,
  hint,
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <div className="field__top">
        <label className="field__label" htmlFor={id}>
          {label}
        </label>
        <output className="field__output" htmlFor={id} aria-hidden="true">
          {display ?? value}
        </output>
      </div>
      <input
        id={id}
        className="slider"
        style={{ '--fill': `${((value - min) / (max - min)) * 100}%` }}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={valueText}
        aria-describedby={hintId}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      )}
    </div>
  );
}
