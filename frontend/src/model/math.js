/** The calculation behind one mission, step by step, with its own numbers filled in. */
import { G0, exhaustVelocity, toDays } from '../physics/index.js';

const km = (v, d = 2) => `${(v / 1000).toFixed(d)} km/s`;
const t = (kg, d = 0) => `${(kg / 1000).toFixed(d)} t`;
const day = (iso) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** @param {import('./fleet.js').DisplayRocket} rocket @returns {Array<{id:string,title:string,why:string,formula:string,numbers:string,result:string}>} */
export function mathSteps(rocket) {
  const m = rocket.mission;
  if (!m) return [];
  const ve = exhaustVelocity(m.vehicle.isp);
  const flat = m.inputs.orbitModel === 'planar';
  const aero = m.vehicle.marsCapture === 'aerocapture';
  const m0 = m.mass.dry + m.mass.propellant;
  return [
    {
      id: 'path',
      title: 'Find the path',
      why: flat
        ? 'The classroom version: both planets on flat orbits, joined by part of an ellipse.'
        : 'Where will Earth be on launch day, and Mars on arrival day? Only one orbit joins those two points in exactly that time (Lambert’s problem).',
      formula: flat ? 'a = (r₁ + r₂) / 2' : 'r₁(launch), r₂(arrival), Δt → v₁, v₂',
      numbers: `${day(m.departureDate)} → ${day(m.arrivalDate)}, ${toDays(m.transitTime).toFixed(0)} days`,
      result: `Leave Earth with ${km(m.vInfDeparture)} to spare, reach Mars with ${km(m.vInfArrival)}`,
    },
    {
      id: 'departure',
      title: 'Leave Earth orbit',
      why: 'Burning low and fast, deep in Earth’s gravity, gives the most speed for the propellant (the Oberth effect).',
      formula: 'Δv₁ = √(v∞² + 2μ/r) − √(μ/r)',
      numbers: 'r = 6,771 km (400 km up), μ = 398,600 km³/s²',
      result: km(m.deltaV.departure),
    },
    {
      id: 'capture',
      title: 'Stop at Mars',
      why: aero
        ? 'The ship brakes in the thin air with its heat shield, so the engines are not needed. This has never been done.'
        : 'One burn at 250 km turns the fly-by into a long loop around Mars that takes one Martian day.',
      formula: aero ? 'Δv₂ = 0' : 'Δv₂ = √(v∞² + 2μ/r) − √(2μ/r − μ/a)',
      numbers: aero
        ? `Speed at the top of the air must stay under 7.5 km/s`
        : 'r = 3,640 km, one-sol orbit',
      result: aero ? 'No engine burn' : km(m.deltaV.capture),
    },
    {
      id: 'rocket',
      title: 'How much propellant?',
      why: 'The rocket equation. A higher specific impulse (Isp) means faster exhaust, so less propellant for the same push. The reserve covers mistakes.',
      formula: 'mₚ = m(dry) · (e^(Δv/vₑ) − 1),  vₑ = Isp · g₀',
      numbers: `vₑ = ${m.vehicle.isp} s × ${G0.toFixed(3)} = ${km(ve)} · Δv with reserve ${km(m.deltaV.planned)} · dry ${t(m.mass.dry, 1)}`,
      result: `${t(m.mass.propellant)} of propellant, ${t(m0)} in orbit`,
    },
    {
      id: 'launches',
      title: 'Get it off the ground',
      why: 'The ship is too heavy for one launch, so it goes up in pieces or gets filled in orbit.',
      formula: 'launches = mass in orbit ÷ payload per launch, rounded up',
      numbers: `${t(m.mass.initialMassInLEO)} with ${m.launchVehicle.name}`,
      result: `${m.launches} launches`,
    },
    {
      id: 'dose',
      title: 'Radiation for the crew',
      why: 'Measured by the Curiosity rover: 1.84 mSv a day on the way, 0.64 mSv a day on the surface. Solar storms add to it.',
      formula: 'dose = days × rate × shielding',
      numbers: `${toDays(m.duration.outbound).toFixed(0)} d out + ${toDays(m.duration.surfaceStay).toFixed(0)} d on Mars + ${toDays(m.duration.return).toFixed(0)} d back`,
      result: `${(m.dose.total * 1000).toFixed(0)} mSv, ${(m.dose.careerFraction * 100).toFixed(0)}% of NASA’s 600 mSv career limit`,
    },
  ];
}
