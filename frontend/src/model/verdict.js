/** The answer in one line, and what holds this mission back most. */
export function verdict(ship) {
  if (ship.failed) return { ok: false, title: 'This plan does not work.', text: ship.failReason };
  const m = ship.mission;
  const spare = ship.abortDv;
  const dose = m.dose.careerFraction;
  const weak =
    dose > 1
      ? `The crew’s radiation dose is the weak point: ${Math.round(dose * 100)}% of NASA’s career limit.`
      : ship.launches > 8
        ? `It takes ${ship.launches} launches before the crew can leave.`
        : 'Dose, mass and speed all stay within their limits.';
  return { ok: true, title: `It works, with ${spare.toFixed(2)} km/s to spare.`, text: weak };
}
