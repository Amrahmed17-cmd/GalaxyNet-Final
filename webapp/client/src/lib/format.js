export const pct = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;
export const num = (v, digits = 3) => Number(v).toFixed(digits);
export const int = (v) => Math.round(v).toLocaleString('en-US');

export function compact(v) {
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 2)}M`;
  if (v >= 1e4) return `${(v / 1e3).toFixed(0)}K`;
  return int(v);
}

export function bytes(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)} MB`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)} KB`;
  return `${n} B`;
}

/** Signed percentage-point difference, e.g. +12.2 pts */
export const pts = (d, digits = 1) => `${d >= 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(digits)} pts`;
