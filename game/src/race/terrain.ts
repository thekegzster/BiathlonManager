// What a course is like: how hilly it is and where its big climb stands, how the lap comes to the
// range, how high it lies, how much it blows, and whether the snow gets soft. It is the same for
// everyone, but it changes when it pays to go hard.
import type { Course } from "./home_venues.ts";

type Level = -1 | 0 | 1;
/** Short and brutal, long and steady, or steep stretches with places to breathe. */
export type Hill = "wall" | "grind" | "steps";
export interface Terrain {
  /** Flat and fast, usual, or steep. */
  hills: Level;
  /** Downhill to the range, usual, or a climb just before it. */
  approach: Level;
  /** Sheltered, usual, or often windy. */
  wind: Level;
  /** Thin air. */
  high: boolean;
  /** The snow gets soft during the race. */
  soft: boolean;
  /** The big climb: in which quarter of every lap, from which share of it, how many seconds it takes, and what it is like. */
  climb: { part: number; from: number; seconds: number; kind: Hill };
}

/** hills, approach, wind, high, soft, quarter of the lap with the big climb. */
const PLACES: Record<string, [Level, Level, Level, 0 | 1, 0 | 1, number]> = {
  OST: [0, 0, 1, 0, 0, 2], HOC: [-1, -1, 0, 0, 0, 1], LGB: [-1, 1, 0, 0, 0, 3], OBE: [1, 0, 1, 0, 1, 2], RUH: [0, -1, -1, 0, 1, 3], NMS: [0, -1, 0, 0, 0, 2], ANT: [0, 0, -1, 1, 0, 1], OSL: [1, 1, 0, 0, 0, 3],
  KON: [1, -1, 1, 0, 0, 2], POK: [0, 1, -1, 0, 0, 3], LEN: [-1, -1, 0, 1, 0, 1], OTE: [1, -1, 0, 0, 0, 2], CAN: [0, 1, 0, 1, 0, 3], SOL: [1, 0, 0, 1, 0, 1], LKP: [0, -1, 1, 0, 0, 2], BEI: [0, 0, 1, 1, 0, 2],
  PYE: [0, 1, 1, 0, 0, 3], MART: [-1, 0, 0, 1, 0, 1], RIDN: [1, 0, -1, 0, 0, 2], MAD: [-1, 0, -1, 0, 0, 3], SJU: [0, 0, 1, 0, 0, 1], PRE: [-1, 0, 0, 0, 1, 2], IDR: [0, 1, 0, 0, 0, 3], ARB: [0, -1, -1, 0, 1, 1],
  BRZO: [0, 1, -1, 0, 0, 3], OBR: [-1, -1, 0, 1, 0, 2], GOM: [-1, 0, 1, 0, 0, 1], JAK: [0, 0, 0, 0, 1, 2], IMA: [-1, 1, 0, 0, 0, 3],
};
/** Places not named here have steps. */
const HILLS: Record<Exclude<Hill, "steps">, string[]> = {
  wall: ["OST", "LGB", "NMS", "POK", "LEN", "SOL", "LKP", "RIDN", "PRE", "ARB", "GOM", "IMA"],
  grind: ["OBE", "OSL", "RUH", "KON", "CAN", "BEI", "PYE", "SJU", "IDR"],
};
const CLIMB_SEC: Record<Hill, number> = { wall: 17, steps: 23, grind: 28 };

const build = ([hills, approach, wind, high, soft, part]: typeof PLACES[string], kind: Hill = "steps"): Terrain => ({
  hills, approach, wind, high: !!high, soft: !!soft,
  climb: { part, from: approach === 1 ? 0.42 : 0.3, seconds: CLIMB_SEC[kind], kind },
});
export const PLAIN: Terrain = build([0, 0, 0, 0, 0, 3]);

/** `id` as in the calendar, with a course of the player's own at the end ("OSL+climb"). */
export function terrainOf(id: string): Terrain {
  const [plain, course] = id.split("+") as [string, Course | undefined];
  let place = PLACES[plain];
  if (!place) {
    if (!plain.endsWith("_HOME")) return PLAIN; // the summer races
    // Where nobody has raced yet: always the same for a place
    const luck = [...plain].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7), level = (x: number) => (x % 3 - 1) as Level;
    place = [level(luck), level(Math.floor(luck / 3)), level(Math.floor(luck / 9)), 0, luck % 7 === 0 ? 1 : 0, 1 + luck % 3];
  }
  const [hills, approach, wind, ...rest] = place;
  const kind = course === "climb" || HILLS.wall.includes(plain) ? "wall" : HILLS.grind.includes(plain) ? "grind" : "steps";
  return build([course === "climb" ? 1 : course === "flat" ? -1 : hills, approach, course === "range" ? 1 : wind, ...rest], kind);
}

/** The strong skiers get away where it is steep. */
export const SPREAD = { "-1": 0.93, "0": 1, "1": 1.07 };
/** How much of the legs a race takes. */
export const LEGS_TAKEN = { "-1": 0.95, "0": 1, "1": 1.05 };
/** Going hard: how much it wins, takes out of the legs, and shakes on the mat. */
const HARD = { speed: { "-1": 0.72, "0": 1, "1": 1.3 }, drain: { "-1": 0.75, "0": 1, "1": 1.35 }, aim: { "-1": 0.5, "0": 1, "1": 1.6 } };
const THIN_AIR = { drain: 1.45, aim: 1.25, rest: 0.8 };
/** Share of the ski speed that soft snow has cost after an hour. */
export const SOFT_SLOW = 0.009;

export const speedOn = (t: Terrain | undefined, speed: number): number => t && speed > 0 ? speed * HARD.speed[t.hills] : speed;
export const drainOn = (t: Terrain | undefined, drain: number): number => !t ? drain : drain > 0 ? drain * HARD.drain[t.hills] * (t.high ? THIN_AIR.drain : 1) : drain * (t.high ? THIN_AIR.rest : 1);
export const aimOn = (t: Terrain | undefined, aim: number): number => t && aim > 0 ? aim * HARD.aim[t.approach] * (t.high ? THIN_AIR.aim : 1) : aim;
/** What makes it special, in a few words, and what that means for a race. */
export function traits(t: Terrain): { label: string; means: string }[] {
  const all: [boolean, string, string][] = [
    [t.hills === 1, "Steep climbs", "Hard laps win more time, but cost more legs"], [t.hills === -1, "Fast and flat", "Hard laps win less time, but cost fewer legs"],
    [t.approach === 1, "Climb before the range", "After a hard lap they shoot out of breath"], [t.approach === -1, "Downhill to the range", "A hard lap hardly hurts the shooting"],
    [t.high, "Thin air", "Hard laps cost far more legs, and easy ones give less back"], [t.wind === 1, "Often windy", "Fast shooting is risky"], [t.wind === -1, "Sheltered range", "Good for fast shooting"],
    [t.soft, "Soft snow", "The track gets slower during the race"],
  ];
  return all.filter(([on]) => on).map(([, label, means]) => ({ label, means }));
}
