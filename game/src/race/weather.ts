// The weather of a race: wind and snow that can come or go on the way. In a sprint or individual
// it differs for athletes who start early, in the middle or late, so the forecast is worth a look
// before choosing who starts when. In the other races everyone gets the same.
// The forecast is right most of the time.
import type { Starter } from "../core/types.ts";
import { chance, pickOne, shuffle } from "../core/rng.ts";
import { interpolate, mean } from "../core/util.ts";
import type { RaceType } from "../core/types.ts";
import { FORMATS, isTeamRace } from "./formats.ts";
import { type Engine, WIND_ODDS, WIND_STEPS } from "./simulate.ts";
import { PLAIN, type Terrain } from "./terrain.ts";
import { WIND_STEP, windAt } from "./wind.ts";

/** One value per start group, or per third of the race. Wind is the usual strength from -1 to 1; snow 0 (none), 1 (snow) or 2 (heavy). */
export interface Conditions {
  wind: number[];
  snow: number[];
  /** The track gets slower: better to start early. */
  soft?: boolean;
}
export interface Weather extends Conditions {
  says: Conditions & { sure: boolean };
  /** The wind while they zero, before the start. */
  before?: number;
}

export const START_GROUPS = ["Early", "Middle", "Late"];
/** For a race that everyone starts together. */
export const RACE_PARTS = ["Start", "Halfway", "Finish"];
const SNOW_CHANCE = 0.3;
// Share of ski speed lost per level of snow. It counts for a little more where the start group decides who gets it
const SNOW_SLOW = { groups: 0.018, together: 0.014 };
export const snowSlow = (raceType: string): number => SNOW_SLOW[hasStartGroups(raceType) ? "groups" : "together"];
const FORECAST_RIGHT = { sure: 0.9, unsure: 0.6 };
const LIKE_BEFORE = 0.4; // chance that the wind they zeroed in is that of the start as well
const TURNS_ROUND = 0.2; // or comes from the other side
const RIVALS_FOLLOW = 0.35; // share of other nations' athletes who start when the forecast is good

export const hasStartGroups = (raceType: string): boolean => ["SP", "IN", "SI"].includes(raceType);

export function drawWeather(course: Terrain = PLAIN): Weather {
  const steps = WIND_STEPS, odds = WIND_ODDS[course.wind];
  // The wind of the whole day, or one that picks up or drops during the race
  const usual = pickOne(steps, odds);
  let wind = [usual, usual, usual];
  if (!chance(0.45)) {
    const other = pickOne(steps.filter((s) => s !== usual), odds.filter((_, i) => steps[i] !== usual));
    wind = chance(0.5) ? [usual, other, other] : [usual, usual, other];
  }
  let snow = [0, 0, 0];
  if (chance(SNOW_CHANCE)) {
    const heavy = pickOne([1, 2], [0.65, 0.35]);
    snow = pickOne([[0, 0, 1], [0, 1, 1], [1, 0, 0], [1, 1, 0], [0, 1, 0], [1, 1, 1]], [3, 2, 2, 2, 1, 1]).map((s) => s * heavy);
  }
  const side = pickOne([-1, 1]), says = { wind: wind.map((w) => w * side), snow, sure: chance(0.5), ...course.soft && { soft: true } };
  // It comes sooner or later than expected, or not at all
  const surprise = (x: number[]) => pickOne([() => [x[0], x[0], x[1]], () => [x[1], x[2], x[2]], () => Array(3).fill(pickOne([x[0], x[2]])) as number[]])();
  const right = chance(FORECAST_RIGHT[says.sure ? "sure" : "unsure"]);
  // Before the start it often blows differently from what is expected later. When the forecast is wrong it may just stay like that
  const before = chance(LIKE_BEFORE) ? says.wind[0] : pickOne(steps.filter((s) => s !== wind[0]), odds.filter((_, i) => steps[i] !== wind[0])) * side * (chance(TURNS_ROUND) ? -1 : 1);
  if (right) return { wind: says.wind, snow, says, before };
  const blows = surprise(says.wind);
  return { wind: chance(0.5) ? [before, ...blows.slice(1)] : blows, snow: surprise(snow), says, before };
}
/** On grass and asphalt. */
export const withoutSnow = (w: Weather): Weather => ({ ...w, snow: [0, 0, 0], says: { ...w.says, snow: [0, 0, 0] } });

/** About how long a race takes, in seconds. */
function lengthOf(raceType: RaceType): number {
  const { skiKm, laps, shoots } = FORMATS[raceType], turns = raceType === "SMX" ? 9 / 2 : isTeamRace(raceType) ? 4 : 1;
  return turns * (laps * mean([skiKm.M, skiKm.W]) * 145 + shoots.length * 45);
}

/** A value for every step of the race clock. In the middle of a group's race it is that group's weather. `n`: starters. */
export function weatherLine(values: number[], n: number, raceType: RaceType): number[] {
  const half = raceType === "IN" ? 1500 : 720, group = n * 30 / 3, long = lengthOf(raceType);
  const at = [0.5, 1.5, 2.5].map((g) => hasStartGroups(raceType) ? half + group * g : long * g / 3);
  return Array.from({ length: 900 }, (_, i) => interpolate(at, values, i * WIND_STEP));
}

export const snowAt = (engine: Engine, t: number): number => engine.snow ? windAt(engine.snow, t) : 0;
export const snowWord = (level: number): string | null => level >= 1.5 ? "Heavy snow" : level >= 0.4 ? "Snow" : null;

/** How bad the conditions are for each group, in seconds or so. */
export const weatherCost = (c: Conditions): number[] => c.wind.map((w, i) => 45 * Math.abs(w) + 22 * c.snow[i] + (c.soft ? 5 * i : 0));

// ---- Who starts when ---------------------------------------------------------

/** The most athletes of one nation in a group. */
export const groupSize = (n: number): number => Math.ceil(n / 3);

/**
 * A group (0-2) for each of these athletes. `wish`: by athlete, the most recent one first;
 * whoever finds their group full gets one with room.
 */
export function settleGroups(names: string[], wish: Map<string, number> = new Map()): Map<string, number> {
  const room = Array(3).fill(groupSize(names.length)) as number[], out = new Map<string, number>();
  for (const [who, group] of wish) {
    if (!names.includes(who) || room[group] <= 0) continue;
    out.set(who, group);
    room[group]--;
  }
  for (const who of names.filter((n) => !out.has(n))) {
    // Usually the best start in the middle or late
    const group = [1, 2, 0].reduce((best, g) => room[g] > room[best] ? g : best);
    out.set(who, group);
    room[group]--;
  }
  return out;
}

/**
 * Moves athletes to their start group: they swap bibs with someone of another nation. `groups`:
 * of the player's athletes. Some of the others follow the forecast.
 */
export function useStartGroups(roster: Starter[], groups: Map<string, number>, weather: Weather | null, nation: string): Starter[] {
  const n = roster.length;
  if (n < 6 || !weather) return roster;
  const third = roster.map((_, i) => Math.ceil((i + 1) * 3 / n) - 1), mine = roster.map((s) => s.nation === nation);
  const cost = weatherCost(weather.says), best = Math.min(...cost), good = [0, 1, 2].filter((g) => cost[g] === best);
  const wish = roster.map((s, i) => {
    if (Math.max(...cost) - best > 5 && !mine[i] && chance(RIVALS_FOLLOW) && !good.includes(third[i])) return pickOne(good);
    return groups.get(s.fullName) ?? null;
  });
  const place = roster.map((_, i) => i); // who starts at every bib
  const rows = (own: boolean) => place.filter((i) => mine[i] === own && wish[i] !== null);
  for (const i of [...shuffle(rows(false)), ...rows(true)]) {
    const at = place.indexOf(i);
    if (third[at] === wish[i]) continue;
    // Nobody with a wish of their own has to make way, except for the player's athletes
    const free = place.map((_, p) => p).filter((p) => third[p] === wish[i] && !(wish[place[p]] !== null && (mine[place[p]] || !mine[i])));
    if (!free.length) continue;
    const to = pickOne(free);
    [place[at], place[to]] = [place[to], place[at]];
  }
  return place.map((i, p) => ({ ...roster[i], order: p + 1 }));
}
