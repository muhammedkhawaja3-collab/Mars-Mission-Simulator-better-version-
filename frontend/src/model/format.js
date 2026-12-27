/** Display formatting helpers (no physics). */

/** Round to `digits` decimals and return a number. */
export const round = (v, digits = 1) => +Number(v).toFixed(digits);

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** "Dec 2028" from an ISO date string (UTC). */
export const fmtMonth = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Thrust in kN → readable string (electric thrusters are shown in N). */
export const fmtThrust = (kN) => {
  if (kN >= 1000) return `${(kN / 1000).toFixed(1)} MN`;
  if (kN >= 1) return `${kN} kN`;
  return `${+(kN * 1000).toPrecision(3)} N`;
};

/** Compact number for tables and bars. */
export const fmtValue = (v) => {
  const n = Number(v) || 0;
  if (Math.abs(n) > 99999) return `${(n / 1000).toFixed(0)}k`;
  if (Math.abs(n) > 999) return Math.round(n).toLocaleString('en-US');
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};

/** Value with its unit, written the way people write it. */
export const withUnit = (v, unit) => {
  const n = fmtValue(v);
  if (unit === '$B') return `$${n}B`;
  if (unit === '%') return `${n}%`;
  if (unit === '×') return n;
  if (unit === '/100') return `${n} of 100`;
  return `${n} ${unit}`;
};

/** Status tone for a dose in mSv (used for text colour plus a word, never colour alone). */
export const doseTone = (mSv) => (mSv < 200 ? 'success' : mSv < 350 ? 'warning' : 'danger');

export const riskLabel = (risk) =>
  risk <= 3 ? 'Conservative' : risk <= 6 ? 'Balanced' : 'Aggressive';
