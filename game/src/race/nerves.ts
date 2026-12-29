// Nerves at the big moments. Most shootings are like any other. But with something to lose, those who
// have been there often shoot better, and those who haven't shake. Experience comes from racing: the
// real seasons, and those played in a career.
import { clamp, count, groupBy, hash, level, sum } from "../core/util.ts";
import realSeasons from "../../data/seasons.json" with { type: "json" };

/** What a season of racing teaches, in World Cup starts. */
const WORTH: Record<string, number> = { wc_starts: 1, ibu_starts: 0.35, junior_starts: 0.15, champs_starts: 2, relays: 1.5, gold: 6, silver: 6, bronze: 6 };
export type Season = { fullName: string } & Record<string, unknown>;
export const lessons = (line: Record<string, unknown>): number => sum(Object.entries(WORTH).map(([what, worth]) => worth * ((line[what] as number | undefined) ?? 0)));
const real = new Map([...groupBy(realSeasons as unknown as Season[], (s) => s.fullName)].map(([name, all]) => [name, sum(all.map(lessons))]));
export const realLessons = (name: string): number => real.get(name) ?? 0;

const ENOUGH = 60; // after so many two thirds of what there is to learn is learnt
/** From 0 (never raced) to 1 (has seen it all). */
export const experienced = (learnt: number): number => 1 - Math.exp(-learnt / ENOUGH);
export const realExperience = (name: string): number => experienced(realLessons(name));
export const experienceWord = (experience: number): string => ["Rookie", "Learning", "Seasoned", "Veteran"][level(experience, [0.2, 0.5, 0.8])];

/** What a race is about: `event` for the race itself, `home` on top of it for athletes of the `host`, both only for those with something to lose, and `lead` for how much a good place means. */
export interface Stakes {
  event: number;
  home: number;
  host: string;
  lead: number;
}
export const PLAIN_RACE: Stakes = { event: 0, home: 0, host: "", lead: 1 };
export const ANCHOR = 0.2; // the last leg of a relay

const FEELS = 0.75, USUAL = 0.62; // at this experience, pressure changes nothing
const TEMPER = 0.13; // some are born calm, whatever they have raced
/** Extra misses, as a share, under pressure from 0 to 1; negative for those who are at their best then. */
export function nervesOf(name: string, experience: number, pressure: number): number {
  const temper = TEMPER * (2 * hash(`${name} nerves`) - 1);
  return clamp(clamp(pressure, 0, 1) * FEELS * (USUAL - experience - temper), -0.28, 0.5);
}

export const EARLIER = 0.5; // what a good place is worth before the last shooting, in a big race
const NEAR = 15; // seconds to the podium that can still be made up at the range
const FIELD = 10; // against the clock a place means something once so many have come by
const SURPRISE = { places: 6, share: 0.5, top: 15 }; // so much better than expected, and good enough to matter
export interface Arrival {
  /** When they come to the range, and the time that counts. */
  at: number;
  time: number;
  /** How strong they are. */
  rating: number;
}
/** What an athlete has to lose at a shooting: the lead, the podium, or the race of their life. Mostly nothing. */
export function atStake(me: Arrival, all: Arrival[], together: boolean): number {
  const before = all.filter((o) => o !== me && o.at <= me.at);
  if (!together && before.length < FIELD) return 0;
  const ahead = before.filter((o) => o.time < me.time).map((o) => o.time).sort((a, b) => a - b), place = ahead.length + 1;
  if (place <= 3) return place === 1 ? 0.6 : 0.5;
  const expected = 1 + count(together ? all : before, (o) => o.rating > me.rating);
  if (place <= SURPRISE.top && expected - place >= Math.max(SURPRISE.places, SURPRISE.share * expected)) return 0.45;
  return place <= 6 && me.time - ahead[2] < NEAR ? 0.35 : 0;
}
