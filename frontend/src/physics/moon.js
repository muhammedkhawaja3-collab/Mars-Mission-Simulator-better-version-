/**
 * Where the Moon is.
 *
 * The largest terms of the lunar theory in Meeus, Astronomical Algorithms (2nd
 * ed.), chapter 47: good to about 0.05° and 100 km, far finer than anyone can see
 * in a picture. Result: Earth to Moon, ecliptic J2000, metres.
 */
const DEG = Math.PI / 180;
/** [D, M, M', F, longitude ×1e-6 °, distance ×1e-3 km] */
const LR = [
  [0, 0, 1, 0, 6288774, -20905355],
  [2, 0, -1, 0, 1274027, -3699111],
  [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925],
  [0, 1, 0, 0, -185116, 48888],
  [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158],
  [2, -1, -1, 0, 57066, -152138],
  [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586],
  [0, 1, -1, 0, -40923, -129620],
  [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755],
  [2, 0, 0, -2, 15327, 10321],
  [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661],
  [4, 0, -1, 0, 10675, -34782],
  [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636],
  [2, 1, -1, 0, -7888, 24208],
  [2, 1, 0, 0, -6766, 30824],
];
/** [D, M, M', F, latitude ×1e-6 °] */
const B = [
  [0, 0, 0, 1, 5128122],
  [0, 0, 1, 1, 280602],
  [0, 0, 1, -1, 277693],
  [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413],
  [2, 0, -1, -1, 46271],
  [2, 0, 0, 1, 32573],
  [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266],
  [0, 0, 2, -1, 8822],
  [2, -1, 0, -1, 8216],
];

/** @param {number} ms Unix time [ms] @returns {{lon:number, lat:number, distance:number}} Of date: radians, metres. */
export function moonOfDate(ms) {
  const T = (ms / 86_400_000 + 2440587.5 - 2451545) / 36525;
  const L = 218.3164477 + 481267.88123421 * T;
  const D = (297.8501921 + 445267.1114034 * T) * DEG;
  const M = (357.5291092 + 35999.0502909 * T) * DEG;
  const Mp = (134.9633964 + 477198.8675055 * T) * DEG;
  const F = (93.272095 + 483202.0175233 * T) * DEG;
  const E = 1 - 0.002516 * T;
  let l = 0;
  let r = 0;
  let b = 0;
  for (const [d, m, mp, f, a, c] of LR) {
    const x = d * D + m * M + mp * Mp + f * F;
    const e = E ** Math.abs(m);
    l += a * e * Math.sin(x);
    r += c * e * Math.cos(x);
  }
  for (const [d, m, mp, f, a] of B)
    b += a * E ** Math.abs(m) * Math.sin(d * D + m * M + mp * Mp + f * F);
  return { lon: (L + l * 1e-6) * DEG, lat: b * 1e-6 * DEG, distance: 385000560 + r };
}

/** Earth to Moon [m], ecliptic J2000 like planetVectors(). */
export function moonVector(ms) {
  const { lon, lat, distance } = moonOfDate(ms);
  const T = (ms / 86_400_000 + 2440587.5 - 2451545) / 36525;
  const l = lon - 1.396971 * T * DEG; // take out the slow turn of the equinox since 2000
  return [
    distance * Math.cos(lat) * Math.cos(l),
    distance * Math.cos(lat) * Math.sin(l),
    distance * Math.sin(lat),
  ];
}
