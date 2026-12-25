export const WIND_STEP = 20; // seconds between changes of the wind
/** From this strength. */
const WIND_LEVELS: [string, number][] = [["Calm", 0], ["Breezy", 0.28], ["Gusty", 0.6]];

/** The value of a line of weather at race time `t`. */
export const windAt = (line: readonly number[], t: number): number => line[Math.min(line.length - 1, Math.floor(Math.max(0, t) / WIND_STEP))];
export const windLevel = (w: number): string => WIND_LEVELS.findLast(([, from]) => Math.abs(w) >= from)![0];
