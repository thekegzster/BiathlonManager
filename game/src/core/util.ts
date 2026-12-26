// Small helpers used everywhere.

export const clamp = (x: number, low: number, high: number): number => Math.max(low, Math.min(high, x));
export const sum = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0);
export const mean = (xs: readonly number[]): number => sum(xs) / xs.length;
export const last = <T>(xs: readonly T[]): T | undefined => xs[xs.length - 1];
export const unique = <T>(xs: readonly T[]): T[] => [...new Set(xs)];
export const count = <T>(xs: readonly T[], test: (x: T) => boolean): number => xs.reduce((n, x) => n + (test(x) ? 1 : 0), 0);

export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Rounds halves to the even number, so that they don't push everything up. */
export function round(x: number, digits = 0): number {
  const f = 10 ** digits, y = x * f, low = Math.floor(y), rest = y - low;
  return (rest > 0.5 || (rest === 0.5 && low % 2 !== 0) ? low + 1 : low) / f;
}

/** Sort by one or more keys, smallest first; put a minus in front of a number to turn it round. Null and NaN go last. */
export function sortBy<T>(xs: readonly T[], ...keys: ((x: T) => number | string | null | undefined)[]): T[] {
  const missing = (v: unknown) => v === null || v === undefined || Number.isNaN(v);
  return [...xs].sort((p, q) => {
    for (const key of keys) {
      const a = key(p), b = key(q);
      if (missing(a) || missing(b)) {
        if (missing(a) !== missing(b)) return missing(a) ? 1 : -1;
      } else if (a! < b!) return -1;
      else if (a! > b!) return 1;
    }
    return 0;
  });
}

/** The `n` with the most. */
export const top = <T>(xs: readonly T[], n: number, value: (x: T) => number | null | undefined): T[] => sortBy(xs, (x) => { const v = value(x); return v == null ? v : -v; }).slice(0, n);
/** The one with the most; undefined for an empty list. */
export const best = <T>(xs: readonly T[], value: (x: T) => number): T | undefined => top(xs, 1, value)[0];
/** The numbers from 0, or `from`. */
export const range = (n: number, from = 0): number[] => Array.from({ length: Math.max(0, n) }, (_, i) => from + i);
export const mapValues = <K extends string, V, W>(from: Record<K, V>, to: (value: V, key: K) => W): Record<K, W> =>
  Object.fromEntries(Object.entries(from).map(([k, v]) => [k, to(v as V, k as K)])) as Record<K, W>;
export const sumBy = <T>(xs: readonly T[], value: (x: T) => number): number => xs.reduce((s, x) => s + value(x), 0);
export const without = <T>(xs: readonly T[], ...out: T[]): T[] => xs.filter((x) => !out.includes(x));
export const toggle = <T>(xs: readonly T[], x: T): T[] => xs.includes(x) ? without(xs, x) : [...xs, x];

export function groupBy<T, K>(xs: readonly T[], key: (x: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const x of xs) {
    const k = key(x), group = out.get(k);
    if (group) group.push(x);
    else out.set(k, [x]);
  }
  return out;
}

/** The number at `at` on the line through the points; outside of them the nearest end. */
export function interpolate(xs: readonly number[], ys: readonly number[], at: number): number {
  if (at <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) {
    if (at <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (at - xs[i - 1]) / (xs[i] - xs[i - 1]);
  }
  return ys[ys.length - 1];
}

/** How many of the limits (small to large) `x` has reached. */
export const level = (x: number, limits: readonly number[]): number => count(limits, (l) => x >= l);

// ---- Text --------------------------------------------------------------------

const two = (n: number) => String(n).padStart(2, "0");

export function formatHMS(seconds: number): string {
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds % 3600 / 60))}:${two(Math.floor(seconds % 60))}`;
}
export function formatMS(seconds: number): string {
  const s = round(seconds);
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
}
/** 1234.56 -> "20:34.6" */
export function formatTenths(seconds: number): string {
  const tenths = round(seconds * 10), minutes = Math.floor(tenths / 600);
  const start = tenths >= 36000 ? `${Math.floor(minutes / 60)}:${two(minutes % 60)}` : String(minutes);
  return `${start}:${(tenths % 600 / 10).toFixed(1).padStart(4, "0")}`;
}
export const formatGap = (rank: number, gap: number): string => rank === 1 ? "\u2014" : `+${formatMS(gap)}`;

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
}
export const surname = (name: string): string => name.slice(name.lastIndexOf(" ") + 1);

/** One of these texts. It is only talk, so it leaves the luck of the career alone. */
export const pickLine = (from: readonly string[]): string => from[Math.floor(Math.random() * from.length)] ?? "";

/** Places people set themselves as a goal. */
export const PLACE_LADDER = [1, 2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100];
/** Between 0 and 1, always the same for a text. */
export function hash(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Those of a team who race without orders from the player count as another nation; this marks them. */
const SPARRING = "*";
export const sparring = (nation: string): string => nation + SPARRING;
export const realNation = (nation: string): string => nation.replace(SPARRING, "");
