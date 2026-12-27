/**
 * Static UI catalogs: rocket-builder parts, transfer strategies, fleet display
 * metadata and the debrief metrics. All mission numbers come from the physics
 * engine (src/physics); these tables only describe choices and labels.
 */
import { fromDays } from '../physics/index.js';

/**
 * Builder engines. `thrust` is in kN for every engine (electric thrusters are
 * well under 1 kN; see fmtThrust). Sources are in each description.
 * @type {ReadonlyArray<{id:string, name:string, family:string, isp:number, thrust:number, trl:number, electric:boolean, desc:string}>}
 */
export const ENGINE_CATALOG = Object.freeze([
  // LH₂/LOX
  {
    id: 'rl10b2',
    name: 'RL-10B-2',
    family: 'LH₂/LOX',
    isp: 465.5,
    thrust: 110,
    trl: 9,
    electric: false,
    desc: 'Delta IV upper stage. 465.5 s vacuum Isp (Aerojet Rocketdyne data sheet), the highest of any chemical engine flown. The RL10 family also powers the SLS upper stage.',
  },
  {
    id: 'vinci',
    name: 'Vinci',
    family: 'LH₂/LOX',
    isp: 457,
    thrust: 180,
    trl: 9,
    electric: false,
    desc: 'European expander-cycle engine, the upper stage of Ariane 6. Can restart several times in space.',
  },
  {
    id: 'rl10c3',
    name: 'RL-10C-3',
    family: 'LH₂/LOX',
    isp: 460,
    thrust: 108.3,
    trl: 8,
    electric: false,
    desc: 'Newest RL10 built for crews. It was made for the SLS Exploration Upper Stage, which was cancelled in 2026 before it flew.',
  },
  // CH₄/LOX
  {
    id: 'raptor2v',
    name: 'Raptor 2 Vac',
    family: 'CH₄/LOX',
    isp: 380,
    thrust: 2200,
    trl: 7,
    electric: false,
    desc: 'SpaceX full-flow staged combustion, ≈ 300 bar chamber pressure. Isp is a commonly cited figure, not published by SpaceX.',
  },
  {
    id: 'be4vac',
    name: 'BE-4 Vac',
    family: 'CH₄/LOX',
    isp: 365,
    thrust: 1320,
    trl: 6,
    electric: false,
    desc: 'Hypothetical vacuum variant of Blue Origin’s oxygen-rich staged-combustion BE-4. Figures are estimates.',
  },
  // RP-1/LOX
  {
    id: 'merlin1d',
    name: 'Merlin 1D Vac',
    family: 'RP-1/LOX',
    isp: 348,
    thrust: 981,
    trl: 9,
    electric: false,
    desc: 'Falcon 9 upper stage. The most-flown vacuum engine in service. Pintle injector.',
  },
  {
    id: 'rd180',
    name: 'RD-180',
    family: 'RP-1/LOX',
    isp: 338,
    thrust: 3830,
    trl: 9,
    electric: false,
    desc: 'Energomash staged combustion, Atlas V first stage (100+ flights). A booster engine, shown for comparison.',
  },
  // Nuclear thermal: ≈ 2× the Isp of chemical (more Δv per tonne of propellant) but heavier engines and tanks.
  {
    id: 'nerva_xe',
    name: 'NERVA XE Prime',
    family: 'NTR (LH₂)',
    isp: 841,
    thrust: 223,
    trl: 6,
    electric: false,
    desc: 'NASA and Atomic Energy Commission engine, ground-tested in 1969. 841 s is its design value in vacuum. Never flown.',
  },
  {
    id: 'pewee',
    name: 'Pewee-1',
    family: 'NTR (LH₂)',
    isp: 875,
    thrust: 111,
    trl: 5,
    electric: false,
    desc: 'Los Alamos reactor, 1968. About 875 s, the best any nuclear rocket has reached in a ground test. Never flown.',
  },
  {
    id: 'bimodal',
    name: 'Bimodal NTR',
    family: 'NTR (LH₂)',
    isp: 900,
    thrust: 270,
    trl: 4,
    electric: false,
    desc: 'NASA GRC concept with propulsion and power modes (Borowski et al., AIAA-2012-5144). 900 s is a design target.',
  },
  // Electric: high Isp but thrust far too low for crewed impulsive burns.
  {
    id: 'vasimr',
    name: 'VASIMR VX-200',
    family: 'Electric (Ar)',
    isp: 5000,
    thrust: 0.0057,
    trl: 4,
    electric: true,
    desc: 'Ad Astra Rocket, 200 kW plasma, ≈ 5.7 N of thrust. Far too little thrust for the impulsive burns of a crewed transfer.',
  },
  {
    id: 'nextc',
    name: 'NEXT-C Ion',
    family: 'Electric (Xe)',
    isp: 4190,
    thrust: 0.000236,
    trl: 8,
    electric: true,
    desc: 'NASA ion thruster (DART heritage), ≈ 0.236 N of thrust. Suited to cargo and robotic missions only.',
  },
]);

export const TANK_OPTIONS = Object.freeze([
  {
    id: 'sm',
    name: 'Small tank',
    capacity: 80000,
    structMass: 4000,
    desc: '80 t propellant. Compact and light, limited Δv.',
  },
  {
    id: 'med',
    name: 'Medium tank',
    capacity: 200000,
    structMass: 8000,
    desc: '200 t propellant. Typical interplanetary stage sizing.',
  },
  {
    id: 'lrg',
    name: 'Large tank',
    capacity: 400000,
    structMass: 14000,
    desc: '400 t propellant. More Δv, heavier structure.',
  },
  {
    id: 'depot',
    name: 'Depot-fed',
    capacity: 600000,
    structMass: 9000,
    desc: '600 t filled from an orbital depot. Lighter structure than a monolithic tank of the same size (estimate).',
  },
]);

export const SHIELD_OPTIONS = Object.freeze([
  {
    id: 'none',
    name: 'Hull only',
    mass: 0,
    factor: 1.0,
    desc: 'About 0.3 g/cm² aluminium. No dedicated shielding.',
  },
  {
    id: 'poly',
    name: 'Polyethylene panels',
    mass: 1500,
    factor: 0.85,
    desc: 'Hydrogen-rich polymer, ISS-derived. 15 % GCR dose reduction (estimate).',
  },
  {
    id: 'water',
    name: 'Water wall',
    mass: 4000,
    factor: 0.75,
    desc: 'Dual use: 4 t of water as a radiation barrier. 25 % reduction (estimate).',
  },
  {
    id: 'lh2',
    name: 'LH₂ shadow shield',
    mass: 4000,
    factor: 0.7,
    desc: 'Hydrogen tank placed between the reactor and the crew. 30 % reduction (estimate).',
  },
  {
    id: 'borated',
    name: 'Borated polyethylene',
    mass: 6000,
    factor: 0.6,
    desc: 'Boron-10 + polyethylene composite. 40 % reduction (estimate).',
  },
  {
    id: 'mag',
    name: 'Active magnetic shield',
    mass: 12000,
    factor: 0.45,
    desc: 'Superconducting magnet concept (ESA/NASA studies). 55 % reduction is a concept target, never demonstrated.',
  },
]);

export const HAB_OPTIONS = Object.freeze([
  {
    id: 'capsule',
    name: 'Orion-class capsule',
    dryMass: 8000,
    desc: 'Cramped crew capsule. Light, but a hard place to spend 200+ days.',
  },
  {
    id: 'standard',
    name: 'NASA transit hab',
    dryMass: 20000,
    desc: 'NASA DRA 5.0 reference transit habitat. No centrifuge.',
  },
  {
    id: 'bigelow',
    name: 'Bigelow BA-330',
    dryMass: 24000,
    desc: 'Inflatable 330 m³ module. More crew volume.',
  },
  {
    id: 'centrifuge',
    name: 'Centrifuge hab',
    dryMass: 35000,
    desc: 'Rotating section at 0.38 g. Artificial gravity is expected to reduce bone and muscle loss, but it has never been tested on a crewed spacecraft and the model does not credit it.',
  },
]);

/** Builder colours, each ≥ 3:1 against the dark surfaces, with a spoken name. */
export const PLAYER_COLORS = Object.freeze([
  { value: '#E91E8C', name: 'Magenta' },
  { value: '#00BCD4', name: 'Cyan' },
  { value: '#C77DFF', name: 'Violet' },
  { value: '#FF5722', name: 'Orange' },
  { value: '#CDDC39', name: 'Lime' },
  { value: '#FFD700', name: 'Gold' },
]);

export const DEFAULT_BUILD = Object.freeze({
  name: 'MY ROCKET',
  color: PLAYER_COLORS[0].value,
  engine: null,
  tank: 'med',
  shield: 'none',
  hab: 'standard',
});

/** Structure allowance for the bus and engine on a custom stage (estimate). */
export const BUS_MASS = 3000;

/**
 * How the trip is chosen. Every option but the last flies the real, tilted,
 * oval orbits of both planets ('3d'); the last is the textbook version.
 */
/** In hand-picked dates: the arrival day is meant for every ship, not for one. */
export const ALL_SHIPS = 'all';

export const TRANSFER_OPTIONS = Object.freeze([
  {
    id: 'fastest',
    label: 'Fastest each ship can fly',
    orbitModel: '3d',
    choice: { kind: 'fastest' },
    hint: 'All ships leave on one day, the one that gives the shortest trips on average. Each then flies as fast as its tanks and heat shield allow.',
  },
  {
    id: 'cheapest',
    label: 'Least propellant',
    orbitModel: '3d',
    choice: { kind: 'cheapest' },
    hint: 'The slow, cheap way: the trip that needs the smallest burns. The planets set that path, not the engines, so every ship needs nearly the same time.',
  },
  {
    id: 'tof200',
    label: 'Fair test: 200 days for all',
    orbitModel: '3d',
    choice: { kind: 'timeOfFlight', timeOfFlight: fromDays(200) },
    hint: 'A test, not a race: every ship gets the same 200 days, so you see what each one has to carry for the same trip.',
  },
  {
    id: 'dates',
    label: 'My own launch day',
    orbitModel: '3d',
    choice: { kind: 'dates' },
    hint: 'Click a point on the launch-date chart. The ship you picked flies that trip; the others leave the same day and fly as fast as they can.',
  },
  {
    id: 'hohmann',
    label: 'Textbook Hohmann transfer',
    orbitModel: 'planar',
    choice: { kind: 'hohmann' },
    hint: 'The classroom version: flat orbits and one half-ellipse, so the same time for every ship. Compare it with “Least propellant” to see what the real orbits change.',
  },
]);

/** Display metadata for the reference fleet (numbers come from the engine). */
export const FLEET_DISPLAY = Object.freeze({
  chemical: {
    label: 'Chemical',
    brief: 'Chemical',
    spoken: 'the chemical ship',
    shortLabel: 'CHEM',
    color: '#3F97DE',
    dash: null,
    engineType: 'Hydrogen and oxygen, RL10-class engines',
    status: 'Engines flown since 1963',
    source: 'Isp 460 s · 300 t stage, assembled in orbit from several launches',
  },
  nuclear: {
    label: 'Nuclear Thermal',
    brief: 'Nuclear',
    spoken: 'the nuclear ship',
    shortLabel: 'NTR',
    color: '#D9608F',
    dash: [0.05, 0.025],
    engineType: 'Reactor-heated hydrogen',
    status: 'Concept, never flown',
    source:
      'Isp 900 s is NASA’s design value (DRA 5.0); ground tests reached about 875 s · 300 t stage',
  },
  starship: {
    label: 'Starship',
    brief: 'Starship',
    spoken: 'Starship',
    shortLabel: 'SHIP',
    color: '#B39B25',
    dash: [0.018, 0.02],
    engineType: 'Methane and oxygen, refilled in orbit',
    status: 'Refilling not shown yet',
    source:
      'Isp 380 s, widely quoted, not published by SpaceX · 1,200 t tanks filled by tanker flights · brakes with its heat shield at Mars (entry up to 7.5 km/s, est.)',
  },
});

/**
 * Metrics in the debrief comparison table. `lo` = lower is better.
 * Every key exists on the display rocket built by toDisplayRocket().
 */
export const METRICS = Object.freeze([
  {
    key: 'transit',
    label: 'Flight to Mars',
    unit: 'days',
    lo: true,
    src: 'Lambert solution between real planet positions (JPL elements)',
  },
  {
    key: 'avgVelocity',
    label: 'Average speed around the Sun',
    unit: 'km/s',
    lo: false,
    src: 'Transfer arc length ÷ transit time',
  },
  {
    key: 'radiation',
    label: 'Radiation on the way out',
    unit: 'mSv',
    lo: true,
    src: 'Curiosity RAD 1.84 mSv/day (Zeitlin et al., Science 2013)',
  },
  {
    key: 'missionDose',
    label: 'Radiation, whole mission',
    unit: 'mSv',
    lo: true,
    src: 'RAD cruise + surface 0.64 mSv/day (Hassler et al. 2014) + seeded solar particle events',
  },
  {
    key: 'careerRadPct',
    label: 'Share of the career limit',
    unit: '%',
    lo: true,
    src: 'NASA-STD-3001, 600 mSv career limit',
  },
  {
    key: 'deltaV',
    label: 'Push needed (Δv)',
    unit: 'km/s',
    lo: true,
    src: 'TMI from 400 km LEO + Mars capture',
  },
  {
    key: 'abortDv',
    label: 'Push to spare (Δv)',
    unit: 'km/s',
    lo: false,
    src: 'Full-tank Δv − required Δv (rocket equation)',
  },
  {
    key: 'propellantT',
    label: 'Propellant',
    unit: 't',
    lo: true,
    src: 'Tsiolkovsky rocket equation',
  },
  {
    key: 'imleo',
    label: 'Weight in Earth orbit',
    unit: 't',
    lo: true,
    src: 'Stage + crew payload + propellant',
  },
  {
    key: 'launches',
    label: 'Launches',
    unit: '×',
    lo: true,
    src: 'ceil(mass in LEO ÷ launcher payload); Starship: ship + tankers',
  },
  {
    key: 'cost',
    label: 'Transport cost (est.)',
    unit: '$B',
    lo: true,
    src: 'Hardware + launches + expected re-flights; estimates, see physics/README',
  },
  {
    key: 'success',
    label: 'Chance of success (est.)',
    unit: '%',
    lo: false,
    src: 'Product of mission-critical factors; uncrewed launch failures are re-flown',
  },
  {
    key: 'crewHealth',
    label: 'Crew health score (est.)',
    unit: '/100',
    lo: false,
    src: 'Illustrative: dose + zero-g time',
  },
  {
    key: 'isp',
    label: 'Engine efficiency (Isp)',
    unit: 's',
    lo: false,
    src: 'Engine test data / manufacturer spec',
  },
]);

/** Metrics drawn as bar charts in the debrief. */
export const CHART_METRIC_KEYS = Object.freeze([
  'transit',
  'missionDose',
  'imleo',
  'cost',
  'launches',
  'success',
]);

/** Duration of the flight replay. The longest transfer is compressed into this. */
export const FLIGHT_REPLAY_MS = 60000;
