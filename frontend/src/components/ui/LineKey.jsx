/** Line swatch: each ship keeps its colour and its line style everywhere. */
const DASH = { nuclear: '7 4', starship: '2 3', player: '8 3 2 3' };

export default function LineKey({ ship }) {
  return (
    <svg className="line-key" viewBox="0 0 24 8" aria-hidden="true" focusable="false">
      <path d="M1 4h22" stroke={ship.color} strokeWidth="3" strokeDasharray={DASH[ship.key]} />
    </svg>
  );
}
