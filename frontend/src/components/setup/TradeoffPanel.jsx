import Card from '../ui/Card.jsx';
import Charts from '../debrief/Charts.jsx';
import './TradeoffPanel.css';

/** Side-by-side trade-offs for the vehicles in the comparison. */
export default function TradeoffPanel({ rockets }) {
  if (!rockets.some((r) => !r.failed)) return null;
  const failed = rockets.filter((r) => r.failed);
  return (
    <Card className="tradeoffs" aria-labelledby="tradeoffs-title">
      <h3 id="tradeoffs-title" className="tradeoffs__title">
        What you gain and what it costs
      </h3>
      <Charts rockets={rockets} />
      <p className="tradeoffs__why">
        <strong>Why they differ.</strong> A nuclear engine pushes its exhaust out about twice as
        fast, so each tonne of propellant goes further. But the reactors are heavy, and liquid
        hydrogen needs huge tanks. Starship&apos;s engines are the least efficient of the three. It
        makes up for that with enormous tanks, filled in orbit by tanker flights, and by braking
        with its heat shield. A faster trip out also means a longer wait on Mars for the way home,
        so the total radiation dose hardly changes.
      </p>
      {failed.length > 0 && (
        <p className="text-danger small">
          {failed.map((r) => `${r.label}: ${r.failReason}.`).join(' ')}
        </p>
      )}
    </Card>
  );
}
