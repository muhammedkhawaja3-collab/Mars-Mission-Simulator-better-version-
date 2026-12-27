/**
 * Every ship in one flight. They leave Earth in the same second; this answers
 * who is where at any moment of the calendar, how fast each one is, and how far
 * they are apart.
 *
 * No graphics and no React, so all of it can be tested.
 */
import { G0 } from '../physics/index.js';
import { norm } from '../physics/ephemeris3d.js';
import { cap, list } from '../model/format.js';
import {
  CUTOFF,
  IGNITION,
  LEAVE_SHOT,
  MAP_SHOT,
  buildFlightPlan,
  laps,
  minutes,
  origin,
} from './plan.js';

const DAY_MS = 86_400_000;
const name = (p) => p.rocket.spoken ?? p.rocket.label;
const days = (p) => Math.round(p.rocket.transit);
const kms = (v, d = 1) => (v / 1000).toFixed(d);
const NUMBER = ['No', 'One', 'Two', 'Three', 'Four'];

/**
 * @param {import('../model/fleet.js').DisplayRocket[]} rockets Ships that can fly and leave together.
 * @returns {{plans: object[], order: object[], get: (key:string) => object}} `order`: first to land first.
 */
export function buildRace(rockets) {
  const longest = Math.max(...rockets.map((r) => r.transit));
  const plans = rockets.map((r) => buildFlightPlan(r, { longest }));
  const race = {
    plans,
    order: [...plans].sort((a, b) => a.touchdownMs - b.touchdownMs),
    get: (key) => plans.find((p) => p.rocket.key === key) ?? plans[0],
  };
  if (plans.length > 1) {
    // They wait in one orbit: the one that suits the ship in the middle, which turns the others the least.
    const byAngle = [...plans].sort((a, b) => a.burn.asymptoteAngle - b.burn.asymptoteAngle);
    const { orbit } = byAngle[Math.floor((plans.length - 1) / 2)];
    plans.forEach((p) => {
      p.shareOrbit(orbit);
      addFleetCaptions(p, race);
    });
  }
  return race;
}

/** A distance the way people say it, steady enough to read while it changes. */
export function sayDistance(m) {
  const d = Math.abs(m);
  if (d < 995) return `${Math.round(d)} m`;
  if (d < 9950) return `${(d / 1000).toFixed(1)} km`;
  if (d < 0.995e9) {
    const km = d / 1000;
    const step = 10 ** Math.max(0, Math.floor(Math.log10(km)) - 2);
    return `${(Math.round(km / step) * step).toLocaleString('en-US')} km`;
  }
  return `${(d / 1e9).toFixed(1)} million km`;
}

const brief = (sec) => (sec < 90 ? `${Math.round(sec)} s` : `${Math.round(sec / 60)} min`);
const count = (d) => `${d} day${d === 1 ? '' : 's'}`;
const ago = (ms) => (ms < DAY_MS ? 'today' : `${count(Math.floor(ms / DAY_MS))} ago`);
const ahead = (ms) => (ms < DAY_MS ? 'today' : `in ${count(Math.round(ms / DAY_MS))}`);

const HERE = new Set(['orbit', 'landing', 'landed']);

/**
 * How far one ship is ahead of another [m, negative if behind], or null when one
 * of them is at Mars. Near Earth: the straight distance between them. Between the
 * planets: how much closer to Mars it is.
 * @param {object} me Plan of the ship you ride in. @param {object} other Plan of the other ship.
 */
export function leadOver(me, other, utc, phase) {
  const from = phase === 'departure' ? 'earth' : 'sun';
  const [a, b] = [me.where(utc, from), other.where(utc, from)];
  if (HERE.has(a.stage) || HERE.has(b.stage)) return null;
  if (from === 'sun') return a.marsDistance - b.marsDistance;
  const [p, q] = [me.planar(a.t), other.planar(b.t)];
  return Math.hypot(p.x - q.x, p.y - q.y) * (b.flown < a.flown ? -1 : 1);
}

/** "2.4 km ahead", or null when they are as good as side by side. */
export function sayLead(lead, phase) {
  if (lead === null || Math.abs(lead) < (phase === 'departure' ? 1 : 1e6)) return null;
  return `${sayDistance(lead)} ${lead > 0 ? 'ahead' : 'behind'}`;
}

/**
 * The live comparison for one moment.
 * @param {ReturnType<typeof buildRace>} race
 * @param {string} key The ship you ride in.
 * @param {{utc:number, phase:string}} state From that ship's plan.at().
 * @returns {{seenFrom:'earth'|'sun', top:number, rows: Array<{key:string, label:string, brief:string, color:string, dash:?number[],
 *   you:boolean, stage:string, rank:number, days:number, speed:number|null, faster:number|null, share:number,
 *   marsDistance:number, value:string, note:string}>}}
 *   speed and faster [m/s]; faster is against your ship. top: the highest speed on the board, for the bars.
 */
export function raceBoard(race, key, { utc, phase }) {
  const seenFrom = phase === 'departure' ? 'earth' : 'sun';
  const all = race.plans.map((plan) => ({ plan, ...plan.where(utc, seenFrom) }));
  const me = all.find((r) => r.plan.rocket.key === key) ?? all[0];
  const t = me.t;
  // Near Earth the one that has flown furthest leads; later the one closest to Mars; at Mars the first to get there.
  const lead = (r) =>
    HERE.has(r.stage)
      ? 1e15 - r.plan.arrivalMs / 1e3
      : seenFrom === 'earth'
        ? r.flown
        : -r.marsDistance;
  const rows = all.map((r) => {
    const { plan, stage } = r;
    const { rocket } = plan;
    const you = r === me;
    const rank = 1 + all.filter((q) => lead(q) > lead(r) + (HERE.has(q.stage) ? 0 : 1)).length;
    const compare = !you && t > 0 && r.speed !== null && me.speed !== null;
    const faster = compare && Math.abs(r.speed - me.speed) >= 5 ? r.speed - me.speed : null;
    const row = {
      key: rocket.key,
      label: rocket.label,
      brief: rocket.brief ?? rocket.label,
      color: rocket.color,
      dash: rocket.dash ?? null,
      you,
      stage,
      rank,
      days: days(plan),
      speed: r.speed,
      faster,
      share: r.share,
      marsDistance: r.marsDistance,
    };
    if (stage === 'landed')
      return {
        ...row,
        value: 'On Mars',
        note: `Landed ${ago(utc - plan.touchdownMs)}, day ${Math.round((plan.touchdownMs - plan.departureMs) / DAY_MS)}`,
      };
    if (stage === 'landing') return { ...row, value: 'Landing', note: 'On the way down to Jezero' };
    if (stage === 'orbit')
      return { ...row, value: 'Mars orbit', note: `Got there on day ${days(plan)}` };
    const value = stage === 'arriving' ? 'Arriving' : `${kms(r.speed, 2)} km/s`;
    if (stage === 'parked')
      return { ...row, value, note: you ? 'You ride here' : 'Parked beside you' };
    const where = sayLead(leadOver(me.plan, plan, utc, phase), phase) ?? 'Side by side with you';
    const left = plan.burn.burnTime - t;
    if (you)
      return {
        ...row,
        value,
        note:
          seenFrom === 'sun'
            ? `You ride here, ${sayDistance(r.marsDistance)} to go`
            : `You ride here, ${left > 0 ? `${brief(left)} of burn left` : 'engines off'}`,
      };
    if (HERE.has(me.stage) || me.stage === 'arriving')
      return {
        ...row,
        value,
        note: `Lands ${ahead(plan.touchdownMs - utc)}`,
      };
    return {
      ...row,
      value,
      note: seenFrom === 'earth' ? `${where}, engines ${left > 0 ? 'on' : 'off'}` : where,
    };
  });
  return { seenFrom, top: Math.max(...rows.map((r) => r.speed ?? 0)), rows };
}

/** The stretch of time around ignition that the speed chart covers [s]. */
export const CHART_TIME = Object.freeze({ from: -20, to: 3 * 3600 });
/** Seconds after ignition, spread out so the first minute and the last hour both have room. */
export const chartTime = (t) => Math.asinh(t / 20);

/**
 * Lines for the live chart, one per ship.
 * Near Earth: speed [m/s] against seconds since ignition.
 * After that: how far ahead of the last ship to arrive [m] against days since
 * launch, so the steeper line is the faster ship. When every ship flies the same
 * path nobody is ahead, and the lines show the distance left to Mars instead.
 * @param {ReturnType<typeof buildRace>} race @param {'earth'|'sun'} seenFrom
 * @returns {{measure:'speed'|'lead'|'left', last:object, lines:Array<{key:string, points:Array<[number, number]>}>}}
 */
export function raceCurves(race, seenFrom) {
  const n = 90;
  const last = race.order.at(-1);
  const line = (plan, f) => ({ key: plan.rocket.key, points: Array.from({ length: n + 1 }, f) });
  const at = (plan, sec) => plan.where(plan.departureMs + sec * 1000, seenFrom);
  if (seenFrom === 'earth') {
    const [a, b] = [chartTime(CHART_TIME.from), chartTime(CHART_TIME.to)];
    const lines = race.plans.map((plan) =>
      line(plan, (_, i) => {
        const t = 20 * Math.sinh(a + ((b - a) * i) / n);
        return [t, at(plan, t).speed];
      }),
    );
    return { measure: 'speed', last, lines };
  }
  const left = (plan, t) => (t >= plan.transfer.timeOfFlight - 1 ? 0 : at(plan, t).marsDistance);
  const level = race.plans.every((p) => days(p) === days(last));
  const lines = race.plans.map((plan) =>
    line(plan, (_, i) => {
      const t = plan.transfer.timeOfFlight * (i / n);
      return [t / 86400, level ? left(plan, t) : left(last, t) - left(plan, t)];
    }),
  );
  return { measure: level ? 'left' : 'lead', last, lines };
}

/** Who landed when, for the end of the flight. */
export function finish(race) {
  const first = race.order[0];
  return race.order.map((p, i) => ({
    key: p.rocket.key,
    label: p.rocket.label,
    place: i + 1,
    days: days(p),
    behind: Math.round((p.touchdownMs - first.touchdownMs) / DAY_MS),
    touchdownMs: p.touchdownMs,
  }));
}

/** Captions that compare the ships, in place of the ones about a ship flying alone. */
function addFleetCaptions(plan, race) {
  const others = race.plans.filter((p) => p !== plan);
  const { rocket, mission: m, burn, isShip, captions, transfer } = plan;
  const caption = (phase, u, title, text) => {
    const row = captions[phase].find((c) => Math.abs(c.u - u) < 1e-6);
    if (row) Object.assign(row, { title, text });
    else {
      captions[phase].push({ u, title, text });
      captions[phase].sort((a, b) => a.u - b.u);
    }
  };
  const push = (p) =>
    Math.min(3, (p.engines.count * p.engines.thrust) / p.mission.mass.initialMassInLEO / G0);
  const byPush = [...race.plans].sort((a, b) => push(b) - push(a));

  caption(
    'departure',
    0,
    `${NUMBER[race.plans.length] ?? race.plans.length} ships, side by side`,
    `They circle Earth 400 km up, once every 92 minutes. You ride in ${name(plan)}. ${origin(m, isShip, 'It')} Pick another ship to switch, any time.`,
  );
  caption(
    'departure',
    IGNITION,
    'Engines on, all in the same second',
    `They do not push equally hard: ${list(byPush.map((p) => `${name(p)} at ${push(p).toFixed(push(p) < 1 ? 2 : 1)} g`))}. That is why they pull apart so fast.`,
  );
  const reserve = m.deltaV.planned - m.deltaV.total;
  caption(
    'departure',
    0.43,
    `${cap(minutes(burn.burnTime))} of thrust`,
    `${plan.engines.count} engine${plan.engines.count > 1 ? 's' : ''} add ${kms(burn.idealDeltaV, 2)} km/s. ${cap(list(others.map((p) => `${name(p)} burns for ${minutes(p.burn.burnTime)}`)))}.${
      burn.gravityLoss > reserve
        ? ` A burn this slow wastes ${kms(burn.gravityLoss, 2)} km/s on gravity, so a real mission would split it up.`
        : ''
    }`,
  );
  const kept = (p) => kms(p.transfer.vInfDeparture);
  caption(
    'departure',
    CUTOFF + 0.01,
    'Escape',
    `Engines off at ${kms(burn.cutoffSpeed)} km/s. Earth’s pull takes part of that back. Far out, ${name(plan)} keeps ${kept(plan)} km/s, ${list(others.map((p) => `${name(p)} ${kept(p)}`))}.`,
  );

  // The map around Earth: strong engines are done at once, weak ones take most of a lap.
  const byBurn = [...race.plans].sort((a, b) => a.burn.burnTime - b.burn.burnTime);
  const [quick, slow] = [byBurn[0], byBurn.at(-1)];
  caption(
    'departure',
    LEAVE_SHOT.from,
    'The way out, from above',
    `${cap(name(quick))} pushed for ${minutes(quick.burn.burnTime)}, ${name(slow)} for ${minutes(slow.burn.burnTime)}, ${laps(slow.burnLaps)} around Earth. The dots on each path are 10 minutes apart: the wider the gaps, the faster the ship.`,
  );

  // The map: who needs how long, and why everyone slows down.
  const byTime = [...race.plans].sort((a, b) => a.rocket.transit - b.rocket.transit);
  const [first, last] = [byTime[0], byTime.at(-1)];
  const million = (p) => Math.round(p.transfer.pathLength / 1e9);
  if (days(last) - days(first) < 1) {
    caption(
      'cruise',
      MAP_SHOT.from,
      'Same path, same speed',
      `On this plan every ship flies the same ${million(plan)} million km in ${days(plan)} days, so nobody gets ahead. Choose “Fastest each ship can fly” to see them race.`,
    );
  } else {
    const [a, ...rest] = byTime;
    caption(
      'cruise',
      MAP_SHOT.from,
      'The race to Mars',
      `${cap(name(a))} needs ${days(a)} days, ${list(rest.map((p) => `${name(p)} ${days(p)}`))}. ${
        million(first) < million(last) - 2
          ? `A faster start also means a shorter way: ${million(first)} million km instead of ${million(last)}. `
          : ''
      }The small dots are 5 days apart.`,
    );
    // Just before the leader arrives: is it the slowest by then? (Climbing further from the Sun costs more speed.)
    const late = first.arrivalMs - 3 * DAY_MS;
    const speed = (p) => p.where(late).speed;
    const slowest = race.plans.every((p) => p === first || speed(p) >= speed(first));
    caption(
      'cruise',
      0.45,
      'Uphill, away from the Sun',
      `Like balls thrown upwards, all ships slow down as they climb: yours from ${kms(norm(transfer.state.v1), 0)} to ${kms(norm(transfer.state.v2), 0)} km/s.${
        slowest
          ? ' The leader has climbed furthest, so by the end it is the slowest of all, and still arrives first.'
          : ''
      }`,
    );
  }

  // On the ground: who is here already, and who is still coming.
  const apart = (p) => Math.abs(p.touchdownMs - plan.touchdownMs);
  const here = race.order.filter((p) => p !== plan && p.touchdownMs < plan.touchdownMs);
  const coming = race.order.filter((p) => p !== plan && p.touchdownMs >= plan.touchdownMs);
  const parts = [];
  if (others.every((p) => apart(p) < DAY_MS)) parts.push('Every ship lands on the same day.');
  else {
    if (here.length)
      parts.push(
        `${cap(list(here.map((p) => `${name(p)} came ${ago(apart(p))}`)))}${coming.length ? '' : ', so now everyone is here'}.`,
      );
    if (coming.length)
      parts.push(
        `${here.length ? '' : `${cap(name(plan))} is first. `}${cap(list(coming.map((p) => `${name(p)} lands ${ahead(apart(p))}`)))}.`,
      );
  }
  caption(
    'surface',
    0,
    'Jezero Crater, Mars',
    `${parts.join(' ')} Perseverance landed 1.5 km south-east of here in 2021, on the floor of a lake that dried up about 3.5 billion years ago.`,
  );
  return rocket;
}
