import { mathSteps } from '../../model/math.js';
import './MathPanel.css';

/** "Show the math": the same calculation the app just did, with the numbers filled in. */
export default function MathPanel({ ship }) {
  const steps = mathSteps(ship);
  if (!steps.length) return null;
  return (
    <details className="math panel">
      <summary>Show the math for {ship.spoken}</summary>
      <ol className="math__steps">
        {steps.map((s) => (
          <li key={s.id}>
            <h3>{s.title}</h3>
            <p>{s.why}</p>
            <p className="math__formula mono">{s.formula}</p>
            <p className="math__numbers">{s.numbers}</p>
            <p className="math__result">{s.result}</p>
          </li>
        ))}
      </ol>
    </details>
  );
}
