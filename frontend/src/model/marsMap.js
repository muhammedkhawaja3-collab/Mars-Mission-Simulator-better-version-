/**
 * What is on the map of Mars, and the geometry of looking at it.
 *
 * Landings: positions from the NASA PDS Orbital Data Explorer's list of landing
 * sites (Viking 1 and 2, Pathfinder, Spirit, Opportunity, Phoenix, Curiosity),
 * Golombek et al. 2019 (InSight), Bridges et al. 2017 (Beagle 2), NASA (Mars
 * 2020) and the Planetary Society's map of every attempt (the lost ones).
 * Names of places: IAU/USGS Gazetteer of Planetary Nomenclature
 * (public/scene/mars_places.json). Latitudes are planetocentric, longitudes east.
 */
import { LANDING_SITE } from '../flight/plan.js';

/** Mean radius of Mars [km], as in the 3D scenes. */
export const RADIUS = 3389.5;
const DEG = Math.PI / 180;

/**
 * Every craft that came down on Mars. `result`: 'worked', 'silent' (it reached the
 * ground whole, or nearly, but did no work) or 'lost'. `about`: the spot is an estimate.
 */
export const LANDINGS = Object.freeze(
  [
    {
      id: 'crew',
      name: 'Your crew',
      result: 'crew',
      lat: LANDING_SITE.lat,
      lon: LANDING_SITE.lon,
      by: 'This app',
      when: 'In your plan',
      text: 'Where every ship in this app comes down: flat ground on the floor of Jezero Crater, just east of the old river delta. The first rover here, Perseverance, landed 1.5 km to the east.',
    },
    {
      id: 'perseverance',
      name: 'Perseverance',
      result: 'worked',
      lat: 18.4447,
      lon: 77.4508,
      by: 'NASA',
      when: '18 February 2021',
      text: 'Came down at Octavia E. Butler Landing. It drills and stores rock samples from an ancient lake and river delta. The small helicopter it carried, Ingenuity, made the first powered flight on another planet.',
    },
    {
      id: 'zhurong',
      name: 'Zhurong',
      result: 'worked',
      lat: 25.066,
      lon: 109.925,
      by: 'China',
      when: '14 May 2021',
      text: 'China’s first rover on Mars. It drove about 1.9 km across the plain of Utopia Planitia until dust and winter cold stopped it in May 2022.',
    },
    {
      id: 'insight',
      name: 'InSight',
      result: 'worked',
      lat: 4.502,
      lon: 135.623,
      by: 'NASA',
      when: '26 November 2018',
      text: 'A lander with a seismometer. It felt more than 1,300 marsquakes, which showed how thick the crust is and how big the core is. Dust covered its solar panels in December 2022.',
    },
    {
      id: 'schiaparelli-lander',
      name: 'Schiaparelli',
      result: 'lost',
      lat: -2.05,
      lon: 353.79,
      by: 'ESA and Roscosmos',
      when: '19 October 2016',
      text: 'A test lander. Its computer thought it was already on the ground, dropped the parachute too early, and it crashed.',
    },
    {
      id: 'curiosity',
      name: 'Curiosity',
      result: 'worked',
      lat: -4.5895,
      lon: 137.4417,
      by: 'NASA',
      when: '6 August 2012',
      text: 'The first rover lowered on cables from a hovering rocket stage. It found that Gale Crater once held lakes that microbes could have lived in, and climbs the mountain in its middle.',
    },
    {
      id: 'phoenix',
      name: 'Phoenix',
      result: 'worked',
      lat: 68.22,
      lon: 234.25,
      by: 'NASA',
      when: '25 May 2008',
      text: 'Landed in the arctic plains and dug down to water ice a few centimetres under the soil. It fell silent in November 2008, as winter came.',
    },
    {
      id: 'opportunity',
      name: 'Opportunity',
      result: 'worked',
      lat: -1.9462,
      lon: 354.4734,
      by: 'NASA',
      when: '25 January 2004',
      text: 'Built for 90 days, it worked for more than 14 years and drove 45 km, further than a marathon. A dust storm across the whole planet ended it in June 2018.',
    },
    {
      id: 'spirit',
      name: 'Spirit',
      result: 'worked',
      lat: -14.5692,
      lon: 175.4729,
      by: 'NASA',
      when: '4 January 2004',
      text: 'Opportunity’s twin. It climbed the Columbia Hills in Gusev Crater and drove 7.7 km before its wheels sank into soft sand. Last heard from in March 2010.',
    },
    {
      id: 'beagle2',
      name: 'Beagle 2',
      result: 'silent',
      lat: 11.53,
      lon: 90.43,
      by: 'United Kingdom and ESA',
      when: '25 December 2003',
      text: 'It never called home. Eleven years later, photos from orbit showed that it had landed safely, but some of its solar panels had not opened and still covered the antenna.',
    },
    {
      id: 'polar-lander',
      name: 'Mars Polar Lander',
      result: 'lost',
      about: true,
      lat: -76.57,
      lon: 165.2,
      by: 'NASA',
      when: '3 December 1999',
      text: 'Lost on the way down near the south pole. Its engines most likely shut off too early. It has never been found.',
    },
    {
      id: 'pathfinder',
      name: 'Pathfinder',
      result: 'worked',
      lat: 19.095,
      lon: 326.747,
      by: 'NASA',
      when: '4 July 1997',
      text: 'It bounced to a stop inside airbags and set down Sojourner, the first rover to drive on Mars.',
    },
    {
      id: 'viking2',
      name: 'Viking 2',
      result: 'worked',
      lat: 47.668,
      lon: 134.28,
      by: 'NASA',
      when: '3 September 1976',
      text: 'Took pictures, weather readings and soil tests on the northern plains until April 1980, and saw frost on the ground in winter.',
    },
    {
      id: 'viking1',
      name: 'Viking 1',
      result: 'worked',
      lat: 22.269,
      lon: 312.049,
      by: 'NASA',
      when: '20 July 1976',
      text: 'The first landing on Mars that fully worked. It sent the first clear photos from the ground and kept going for more than six years.',
    },
    {
      id: 'mars6',
      name: 'Mars 6',
      result: 'lost',
      about: true,
      lat: -23.9,
      lon: 340.58,
      by: 'Soviet Union',
      when: '12 March 1974',
      text: 'It measured the air on its way down. The signal stopped moments before it reached the ground.',
    },
    {
      id: 'mars3',
      name: 'Mars 3',
      result: 'silent',
      about: true,
      lat: -45,
      lon: 202,
      by: 'Soviet Union',
      when: '2 December 1971',
      text: 'The first soft landing on Mars. It came down in a great dust storm and sent a signal for about 20 seconds.',
    },
    {
      id: 'mars2',
      name: 'Mars 2',
      result: 'lost',
      about: true,
      lat: -45,
      lon: 47,
      by: 'Soviet Union',
      when: '27 November 1971',
      text: 'It entered too steeply and crashed: the first thing made by people to touch Mars.',
    },
  ].map(Object.freeze),
);

/** Places worth knowing, in the order the list shows them. The rest of the names come from the gazetteer. */
export const HIGHLIGHTS = Object.freeze({
  'Olympus Mons':
    'The tallest volcano known: its top stands about 21 km above the reference level, more than twice the height of Everest, and its base is about as big as Poland.',
  'Valles Marineris':
    'A system of canyons about 4,000 km long and up to 7 km deep. On Earth it would reach from Vancouver to beyond Montréal.',
  Jezero:
    'A crater that held a lake more than 3 billion years ago. The river that filled it left the fan of mud and stone at its western edge, a good place to look for signs of ancient life. The missions in this app land here.',
  'Hellas Planitia':
    'One of the largest impact craters in the Solar System, 2,300 km wide. Its floor is the lowest ground on Mars, more than 7 km below the reference level, so the air is thickest there.',
  'Tharsis Montes':
    'Three giant volcanoes in a row on a bulge of the crust: Arsia, Pavonis and Ascraeus. Pavonis stands on the equator.',
  'Planum Boreum':
    'The north polar cap: layers of water ice and dust up to about 3 km thick. In winter a coat of frozen carbon dioxide covers it.',
  'Planum Australe':
    'The south polar cap. Here some of the carbon dioxide ice lasts all year, on top of thick water ice.',
  Gale: 'The crater Curiosity explores. The mountain in the middle, Aeolis Mons, rises more than 5 km from the floor and is built of layers laid down by water and wind.',
  'Syrtis Major Planum':
    'A dark plain of old lava. Christiaan Huygens drew it in 1659: the first landmark ever drawn on another planet.',
  'Utopia Planitia':
    'The widest impact basin known on Mars. Viking 2 and Zhurong landed on it, and radar found a buried sheet of ice in its southwest that holds about as much water as Lake Superior.',
  'Elysium Planitia':
    'A wide lava plain near the equator, some of it young by the standards of Mars. InSight listened for marsquakes here.',
  'Elysium Mons': 'A volcano that stands alone, rising more than 12 km above the plains around it.',
  'Arcadia Planitia':
    'Smooth plains with water ice close under the surface, which is why planners like it for landing people.',
  'Noctis Labyrinthus':
    'The Labyrinth of Night: a maze of canyons where thin ice fog gathers in the morning.',
  Korolev:
    'A crater 81 km wide that is filled all year with a mound of water ice about 1.8 km thick.',
  'Argyre Planitia':
    'A basin blasted out by a giant impact about 4 billion years ago, ringed by rugged mountains.',
  'Isidis Planitia':
    'An old impact basin. Jezero Crater sits on its western edge, and Beagle 2 lies on its floor.',
  'Chryse Planitia': 'The Golden Plain, where great floods once ran out. Viking 1 landed here.',
  'Meridiani Planum':
    'The plain where Opportunity found small round stones that formed in water. The line of longitude 0° runs close by.',
  'Kasei Valles': 'One of the largest flood channels known, cut by sudden bursts of water.',
  'Acidalia Planitia':
    'Dark northern plains, known to readers of The Martian as the place where the story begins.',
  Huygens: 'One of the largest craters with a clear rim, 467 km wide.',
});

/* ── Geometry ───────────────────────────────────────────────────────────── */

const mod = (a, b) => ((a % b) + b) % b;
/** Longitude in 0–360. */
export const east = (lon) => mod(lon, 360);

/** Great-circle distance on Mars [km]. */
export function distanceKm(a, b) {
  const s1 = Math.sin(((b.lat - a.lat) * DEG) / 2);
  const s2 = Math.sin(((b.lon - a.lon) * DEG) / 2);
  const h = s1 * s1 + Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * s2 * s2;
  return 2 * RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Outward unit vector at a place, planet axes: x to 0° longitude, z to the north pole. */
export const upAt = (lat, lon) => {
  const c = Math.cos(lat * DEG);
  return [c * Math.cos(lon * DEG), c * Math.sin(lon * DEG), Math.sin(lat * DEG)];
};
/** Local east, north and up at a place. */
export function axesAt(lat, lon) {
  const up = upAt(lat, lon);
  const e = [-Math.sin(lon * DEG), Math.cos(lon * DEG), 0];
  const n = [up[1] * e[2] - up[2] * e[1], up[2] * e[0] - up[0] * e[2], up[0] * e[1] - up[1] * e[0]];
  return { up, east: e, north: n };
}
/** Latitude and longitude [°] of a direction from the centre. */
export function placeOf([x, y, z]) {
  return { lat: Math.atan2(z, Math.hypot(x, y)) / DEG, lon: east(Math.atan2(y, x) / DEG) };
}

/**
 * Where the camera is and which way it looks.
 * @param {{lat:number, lon:number, distance:number, tilt:number, heading:number, ground?:number}} v
 *   Looks at a point `ground` km above the mean radius from `distance` km away. Tilt [rad]: 0 is
 *   straight down. Heading [rad]: the direction at the top of the picture, 0 is north.
 * @returns {{eye:number[], forward:number[], up:number[], right:number[]}} Planet axes; eye in km from the centre.
 */
export function cameraAt({ lat, lon, distance, tilt, heading, ground = 0 }) {
  const f = axesAt(lat, lon);
  const ch = Math.cos(heading);
  const sh = Math.sin(heading);
  const ahead = f.north.map((q, i) => q * ch + f.east[i] * sh);
  const right = f.east.map((q, i) => q * ch - f.north[i] * sh);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const back = f.up.map((q, i) => q * ct - ahead[i] * st);
  return {
    eye: f.up.map((q, i) => q * (RADIUS + ground) + back[i] * distance),
    forward: back.map((q) => -q),
    up: ahead.map((q, i) => q * ct + f.up[i] * st),
    right,
  };
}

/** Where a ray meets the globe: latitude and longitude, or null in the sky. @param {number} radius [km] */
export function hitGlobe(eye, dir, radius = RADIUS) {
  const b = eye[0] * dir[0] + eye[1] * dir[1] + eye[2] * dir[2];
  const c = eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2 - radius * radius;
  const h = b * b - c;
  if (h < 0) return null;
  const t = -b - Math.sqrt(h);
  if (t < 0) return null;
  return placeOf(eye.map((q, i) => q + dir[i] * t));
}

/**
 * The smoothest way from one view to another: out, across and in again
 * (van Wijk and Nuij, "Smooth and efficient zooming and panning", 2003).
 * @param {number} from Distance of the first view [km] @param {number} to Of the last
 * @param {number} far Way along the ground [km]
 * @returns {{length:number, at:(k:number)=>{share:number, distance:number}}} share: part of the way done
 */
export function smoothPath(from, to, far) {
  const RHO = 1.35;
  if (far < 1e-3 * Math.min(from, to)) {
    const length = Math.abs(Math.log(to / from)) / RHO;
    return { length, at: (k) => ({ share: k, distance: from * (to / from) ** k }) };
  }
  const r2 = RHO * RHO;
  const b = (sign, w) => (to * to - from * from + sign * r2 * r2 * far * far) / (2 * w * r2 * far);
  const r = (x) => Math.log(Math.sqrt(x * x + 1) - x);
  const r0 = r(b(1, from));
  const r1 = r(b(-1, to));
  const length = (r1 - r0) / RHO;
  return {
    length,
    at: (k) => {
      const q = RHO * length * k + r0;
      return {
        share: Math.min(
          1,
          Math.max(0, ((from / r2) * (Math.cosh(r0) * Math.tanh(q) - Math.sinh(r0))) / far),
        ),
        distance: (from * Math.cosh(r0)) / Math.cosh(q),
      };
    },
  };
}

/** A round length for the scale bar: the longest of 1, 2, 5 × 10ⁿ that fits. */
export function scaleBar(kmPerPixel, room = 120) {
  const most = kmPerPixel * room;
  const ten = 10 ** Math.floor(Math.log10(most));
  const km = [5, 2, 1].map((k) => k * ten).find((k) => k <= most) ?? ten;
  return {
    km,
    width: km / kmPerPixel,
    text: km >= 1 ? `${km.toLocaleString('en-US')} km` : `${Math.round(km * 1000)} m`,
  };
}

/** Height between contour lines [km] that gives a readable picture at this scale. */
export function contourStep(kmPerPixel) {
  if (kmPerPixel > 5) return 2;
  if (kmPerPixel > 1.2) return 1;
  if (kmPerPixel > 0.3) return 0.5;
  if (kmPerPixel > 0.09) return 0.2;
  if (kmPerPixel > 0.03) return 0.1;
  if (kmPerPixel > 0.01) return 0.05;
  return 0.02;
}
/** Degrees between grid lines. */
export const gridStep = (kmPerPixel) =>
  kmPerPixel > 4
    ? 30
    : kmPerPixel > 1
      ? 10
      : kmPerPixel > 0.35
        ? 5
        : kmPerPixel > 0.07
          ? 1
          : kmPerPixel > 0.015
            ? 0.2
            : 0.05;

/** '18.46° N, 77.43° E' */
export function coordinates({ lat, lon }, digits = 2) {
  const e = east(lon);
  return `${Math.abs(lat).toFixed(digits)}° ${lat >= 0 ? 'N' : 'S'}, ${(Number(e.toFixed(digits)) % 360).toFixed(digits)}° E`;
}
/** '2,550 m below' for a height [m] against the reference level. */
export const heightText = (m) => {
  const v = Math.abs(m) < 5 ? 0 : Math.round(m / 10) * 10;
  return `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US')} m`;
};
export const kmText = (km) =>
  km < 1
    ? `${Math.round(km * 1000)} m`
    : km < 20
      ? `${km.toFixed(1)} km`
      : `${Math.round(km).toLocaleString('en-US')} km`;

/** What the two-letter codes in the gazetteer mean, in plain words. */
export const KINDS = Object.freeze({
  AA: 'Crater',
  CA: 'Chain of craters',
  CB: 'Hollow',
  CH: 'Broken ground',
  CM: 'Canyon',
  CO: 'Small hills',
  DO: 'Ridge',
  FL: 'Lava flow',
  FO: 'Long, narrow valley',
  LA: 'Landslide',
  LB: 'Maze of valleys',
  LN: 'Tongue of ice',
  MA: 'Dark spot',
  MN: 'Flat-topped hill',
  MO: 'Mountain',
  PA: 'Low plain',
  PE: 'Irregular crater',
  PL: 'Low plain',
  PM: 'High plain',
  RU: 'Cliff',
  SC: 'Ragged cliff',
  SE: 'Winding ridge',
  SU: 'Furrows and ridges',
  TA: 'Wide land',
  TH: 'Dome',
  UN: 'Dunes',
  VA: 'Valley',
  VS: 'Wide plain',
});
const WIDE_KINDS = ['TA', 'PL', 'PM', 'VS'];

/** Turns one row of mars_places.json into a place. */
export const placeFrom = ([name, code, lat, lon, km, origin]) => ({
  id: `${code}:${name}:${lat}`,
  name,
  code,
  lat,
  lon,
  km,
  origin,
  wide: WIDE_KINDS.includes(code),
  text: HIGHLIGHTS[name] ?? null,
});

const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Places and landings whose name fits what someone typed, best first. */
export function findPlaces(query, places, most = 12) {
  const q = plain(query.trim());
  if (!q) return [];
  const score = (p) => {
    const n = plain(p.name);
    if (n === q) return 4;
    if (n.startsWith(q)) return 3;
    if (n.split(/[\s-]/).some((w) => w.startsWith(q))) return 2;
    return n.includes(q) ? 1 : 0;
  };
  return places
    .map((p) => [score(p), p.result ? 1e5 : p.km + (p.text ? 1e4 : 0), p])
    .filter(([s]) => s)
    .sort((a, b) => b[0] - a[0] || b[1] - a[1])
    .slice(0, most)
    .map(([, , p]) => p);
}

/**
 * Chooses which names to draw: landings and famous places first, then by size,
 * leaving out whatever would cover something already there. The name of a wide
 * plain may move about inside it (`room`: how far, in pixels) to find a free spot.
 * @param {Array<{x:number, y:number, w:number, weight:number, centered?:boolean, room?:number}>} candidates
 *   Pixels; x, y: the marker, or the middle of the plain.
 * @param {number[][]} [blocked] Corners [left, top, right, bottom] of what already covers the map.
 */
const ELSEWHERE = [
  [0, 0],
  [0, -22],
  [0, 22],
  [-0.4, 0],
  [0.4, 0],
  [0, -44],
  [0, 44],
  [-0.4, -22],
  [0.4, -22],
  [-0.4, 22],
  [0.4, 22],
  [0, 66],
  [0, -66],
];
export function placeNames(candidates, width, height, most, blocked = [], line = 20) {
  const boxes = [...blocked];
  const kept = [];
  const free = (b) => boxes.every((o) => b[2] < o[0] || b[0] > o[2] || b[3] < o[1] || b[1] > o[3]);
  for (const c of [...candidates].sort((a, b) => b.weight - a.weight)) {
    if (kept.length >= most) break;
    if (c.x < -20 || c.y < 6 || c.x > width + 20 || c.y > height - 6) continue;
    const options = c.centered
      ? ELSEWHERE.map(([a, dy]) => [a * c.w, dy])
          .filter(([dx, dy]) => Math.hypot(dx, dy) <= (c.room ?? 0))
          .map(([dx, dy]) => [c.x - c.w / 2 + dx, 'middle', dx, dy])
      : [
          [c.x + 9, 'right', 0, 0],
          [c.x - 9 - c.w, 'left', 0, 0],
        ];
    for (const [left, side, dx, dy] of options) {
      const box = [left - 3, c.y + dy - line / 2, left + c.w + 3, c.y + dy + line / 2];
      if (box[0] < 2 || box[2] > width - 2 || !free(box)) continue;
      boxes.push(box);
      if (!c.centered) boxes.push([c.x - 7, c.y - 7, c.x + 7, c.y + 7]);
      kept.push({ ...c, side, dx, dy });
      break;
    }
  }
  return kept;
}
