// The real athletes and nations, from data/*.json.
import type { Athlete, Gender, Nation } from "./types.ts";
import athletesJson from "../../data/athletes.json" with { type: "json" };
import nationsJson from "../../data/nations.json" with { type: "json" };

export const SEASON_YEAR = 2026;
export const athletes = athletesJson as Athlete[];
export const nations = nationsJson as Nation[];

const byName = new Map(athletes.map((a) => [a.fullName, a]));
export const athlete = (name: string): Athlete | undefined => byName.get(name);

/** World Cup start places a nation has earned; 0 means it only races the IBU Cup. */
export const nationSpots = (nation: string, gender: Gender, from: Nation[] = nations): number =>
  from.find((n) => n.nat === nation && n.gender === gender)?.wc_spots ?? 0;
