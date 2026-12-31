export const WIND_STEP = 20; // seconds between changes of the wind
/** From this strength. */
const WIND_LEVELS: [string, number][] = [["Calm", 0], ["Breezy", 0.2], ["Gusty", 0.6]];

/** The value of a line of weather at race time `t`. */
export const windAt = (line: readonly number[], t: number): number => line[Math.min(line.length - 1, Math.floor(Math.max(0, t) / WIND_STEP))];
/** As it is told to the player everywhere. */
export const shownWind = (w: number): number => Math.round(10 * w) / 10;
export const windLevel = (w: number): string => WIND_LEVELS.findLast(([, from]) => Math.abs(w) >= from)![0];

// Between two values of the line it never stands still: it swells and drops within seconds, more so on a windy day
const STIR = 0.05, STIR_WIND = 0.42, BURST = 0.7;
const drawn = (i: number, seed: number) => { const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return 2 * (x - Math.floor(x)) - 1; };
function wave(t: number, seed: number): number {
  const i = Math.floor(t), x = t - i, k = x * x * (3 - 2 * x);
  return drawn(i, seed) * (1 - k) + drawn(i + 1, seed) * k;
}
/** The wind at the very moment `t`, with its gusts. */
export function gustAt(line: readonly number[], t: number): number {
  const at = Math.max(0, t) / WIND_STEP, i = Math.min(line.length - 1, Math.floor(at)), next = line[Math.min(line.length - 1, i + 1)], seed = 1 + Math.abs(line[0]);
  const base = line[i] + (next - line[i]) * (at - i), burst = Math.max(0, wave(t / 5, seed + 2) - 0.35) * BURST * base;
  return Math.max(-1.25, Math.min(1.25, base + burst + (STIR + STIR_WIND * Math.abs(base)) * (0.75 * wave(t / 6.5, seed) + 0.4 * wave(t / 2.4, seed + 1))));
}
/** The least and the most of it from one time to another. */
export function windBetween(line: readonly number[], from: number, to: number): { low: number; high: number; mean: number } {
  const all = Array.from({ length: 30 }, (_, i) => gustAt(line, from + (to - from) * i / 29));
  return { low: Math.min(...all), high: Math.max(...all), mean: all.reduce((a, b) => a + b, 0) / all.length };
}
