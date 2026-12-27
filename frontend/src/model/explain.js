/**
 * The results in plain words, built from this mission's own numbers. No ship is
 * assumed to win, and nothing is said that the numbers do not show.
 */
import { cap, fmtDay, fmtValue, list, withUnit } from './format.js';
import { NOW_CHECKED } from './now.js';

const name = (r) => r.spoken ?? r.label;
const by = (key) => (a, b) => a[key] - b[key];
const lower = (a, b) => Math.round((1 - a / b) * 100);
const price = (usd) =>
  usd >= 1e9 ? `$${+(usd / 1e9).toFixed(1)} billion` : `$${Math.round(usd / 1e6)} million`;

function time(ships) {
  const s = [...ships].sort(by('transit'));
  const fast = s[0];
  const slow = s.at(-1);
  const ahead = Math.round(slow.transit) - Math.round(fast.transit);
  if (s.length === 1) return `${cap(name(fast))} reaches Mars in ${Math.round(fast.transit)} days.`;
  if (ahead < 1)
    return `All of them take about ${Math.round(fast.transit)} days, because they fly the same path.`;
  const less = lower(fast.radiation, slow.radiation);
  const whole = lower(fast.missionDose, slow.missionDose);
  const wait = fast.surfaceStay - slow.surfaceStay;
  const shrink =
    whole >= less - 1
      ? ''
      : ` Over the whole mission ${whole > 0 ? `the gap shrinks to ${whole}%` : 'that advantage is gone'}${
          wait > 3
            ? `, because this crew then waits longer on Mars for the planets to line up: ${fast.surfaceStay} days instead of ${slow.surfaceStay}`
            : ''
        }.`;
  return `${cap(name(fast))} gets there first, in ${Math.round(fast.transit)} days, ${ahead} ahead of ${name(slow)}. That cuts the radiation on the way out by ${less}%.${shrink}`;
}

/** What a ship loses by leaving with the others instead of on its own best day [days]. */
export const daysLost = (r) => (r.alone ? Math.round(r.transit) - r.alone.days : 0);

function launchDay(ships) {
  const days = new Set(ships.map((r) => r.departureDate));
  if (ships.length < 2 || days.size > 1) return null;
  const most = [...ships].sort((a, b) => daysLost(b) - daysLost(a))[0];
  const alone =
    daysLost(most) < 3
      ? ''
      : ` ${cap(name(most))} gives up the most for that: on its own best day, ${fmtDay(most.alone.departure)}, it would need ${most.alone.days} days instead of ${Math.round(most.transit)}.`;
  return `All of them leave on ${fmtDay(ships[0].departureDate)}, with the planets in the same places, so any difference comes from the ship.${alone}`;
}

function radiation(ships) {
  const s = [...ships].sort(by('missionDose'));
  const span =
    s.length > 1 && s[0].missionDose !== s.at(-1).missionDose
      ? `${fmtValue(s[0].missionDose)} to ${withUnit(s.at(-1).missionDose, 'mSv')}`
      : withUnit(s[0].missionDose, 'mSv');
  const safe = s.filter((r) => r.careerRadPct <= 100);
  const limit = 'NASA’s career limit of 600 mSv';
  if (safe.length === 0) {
    return `${s.length > 1 ? 'No ship here keeps' : `${cap(name(s[0]))} does not keep`} its crew under ${limit}. The whole mission adds up to ${span}, and most of it comes from cosmic rays that ordinary shielding barely stops.`;
  }
  if (safe.length === s.length) return `The whole mission adds up to ${span}, under ${limit}.`;
  return `Only ${list(safe.map(name))} ${safe.length > 1 ? 'keep' : 'keeps'} the crew under ${limit}. Whole-mission doses run from ${span}.`;
}

function launches(ships) {
  const s = [...ships].sort(by('launches'));
  const few = s.filter((r) => r.launches === s[0].launches);
  const many = s.at(-1);
  const count = (n) => `${n} launch${n === 1 ? '' : 'es'}`;
  const tankers =
    many.key === 'starship'
      ? `, most of them tankers that fill it up in orbit. SpaceX had not shown that yet in ${NOW_CHECKED}`
      : '';
  if (many.launches === s[0].launches) {
    return `${s.length > 1 ? 'Each ship needs' : `${cap(name(many))} needs`} ${count(many.launches)}${tankers}.`;
  }
  return `${cap(name(many))} needs ${count(many.launches)}${tankers}. ${cap(list(few.map(name)))} ${few.length > 1 ? `need ${few[0].launches} each` : `needs ${few[0].launches}`}.`;
}

function cost(ships) {
  const s = [...ships].sort(by('cost'));
  const first = `${cap(name(s[0]))} comes to ${withUnit(s[0].cost, '$B')}`;
  const rest = s.slice(1).map((r) => `${withUnit(r.cost, '$B')} for ${name(r)}`);
  const rockets = new Map(
    s.map(({ mission: { launchVehicle: v } }) => [
      v.name.replace(/ \(.*\)/, ''),
      v.costPerLaunchUsd,
    ]),
  );
  const prices = [...rockets].map(([n, usd]) => `${price(usd)} for ${n}`);
  return `${first}${rest.length ? `, against ${list(rest)}` : ''}. Most of the difference is the price per launch, which this app takes as ${list(prices)}. Development and the way home are not in the sum.`;
}

function odds(ships) {
  const s = [...ships].sort(by('success'));
  const text = `${cap(name(s.at(-1)))} scores ${Math.round(s.at(-1).success)}%${s.length > 1 ? ` and ${name(s[0])} ${Math.round(s[0].success)}%` : ''}.`;
  return `${text} The score multiplies assumed odds for each step that has to work, so more launches and untried steps pull it down. Use it to compare ships, not as a forecast.`;
}

/**
 * @param {import('./fleet.js').DisplayRocket[]} rockets
 * @returns {Array<{id: string, title: string, text: string, bad?: boolean}>}
 */
export function explainResults(rockets) {
  const ships = rockets.filter((r) => !r.failed);
  const out = rockets
    .filter((r) => r.failed)
    .map((r) => ({
      id: `fail-${r.key}`,
      title: `${cap(name(r))} cannot fly this`,
      text: r.failReason,
      bad: true,
    }));
  if (ships.length === 0) return out;
  const day = launchDay(ships);
  return [
    ...out,
    { id: 'time', title: 'Time', text: time(ships) },
    ...(day ? [{ id: 'day', title: 'Launch day', text: day }] : []),
    { id: 'radiation', title: 'Radiation', text: radiation(ships) },
    { id: 'launches', title: 'Launches', text: launches(ships) },
    { id: 'cost', title: 'Cost', text: cost(ships) },
    { id: 'odds', title: 'Odds', text: odds(ships) },
  ];
}
