// The all-star race between the groups and the quarter-finals: the thirty best men and women of
// each league's season in a mass start, everybody for themselves.
import type { Gender } from "../core/types.ts";
import { clamp, sortBy } from "../core/util.ts";
import { computeResults, type Result, type SoloResult } from "../race/results.ts";
import { clubOf, mine, nowMark } from "./cards.ts";
import { KNOCKOUT } from "./cup.ts";
import { ranking } from "./goals.ts";
import { athletesOf, type RaceSetup, say, simulate } from "./season.ts";
import type { League, Ultimate } from "./types.ts";

const FIELD = 30;
export const STAR_ENERGY = 25;
const PRIZES: Record<League, { podium: number[]; ten: number }> = { ibu: { podium: [500, 300, 200], ten: 80 }, wc: { podium: [1500, 900, 600], ten: 250 } };
const XP = { start: 6, place: 14, others: 0.65 };
export const starPrize = (league: League, place: number): number => PRIZES[league].podium[place - 1] ?? (place <= 10 ? PRIZES[league].ten : 0);

/** The race still to be run; none when both are over. */
export const starsNext = (st: Ultimate): Gender | null => !st.stars || st.weekend !== KNOCKOUT ? null : !st.stars.podiums.M ? "M" : !st.stars.podiums.W ? "W" : null;
/** The best of the season so far who can race. */
const able = (st: Ultimate, g: Gender) => ranking(st, g).map((l) => l.name).filter((n) => st.cards[n].club && n !== st.lab?.name);
/** The player's who have earned a place, and where they are in the ranking. */
export function ownStars(st: Ultimate, g: Gender): { name: string; place: number }[] {
  return able(st, g).slice(0, FIELD).flatMap((name, i) => st.cards[name].club === st.me ? [{ name, place: i + 1 }] : []);
}
/** On the start line, the best first; for whoever rests the next one comes. */
export const starField = (st: Ultimate, g: Gender): string[] => able(st, g).filter((n) => !st.stars!.resting.includes(n)).slice(0, FIELD);
export function setupStars(st: Ultimate, g: Gender): RaceSetup {
  const names = starField(st, g), clubs = [...new Set(names.map((n) => st.cards[n].club!))], racers = new Map(athletesOf(st, clubs).map((a) => [a.fullName, a])), field = names.map((n) => racers.get(n)!);
  return { field, roster: field.map((a, i) => ({ fullName: a.fullName, nation: a.nation, gender: g, order: i + 1 })), seed: null, venue: st.venues[st.weekend - 1], type: "MS" };
}
/** The winner goes into the quarter-finals in form. */
export function finishStars(st: Ultimate, g: Gender, results: Result[]): void {
  const lines = results.filter((r): r is SoloResult => "fullName" in r), { league } = mine(st);
  for (const r of lines) {
    const c = st.cards[r.fullName], own = c.club === st.me;
    c.energy = clamp(c.energy - STAR_ENERGY, 0, 100);
    c.xp += (own ? 1 : XP.others) * (XP.start + XP.place * (1 - (r.rank - 1) / Math.max(1, lines.length - 1)));
    if (!own) continue;
    const coins = starPrize(league, r.rank);
    st.coins += coins;
    st.book.prizes = (st.book.prizes ?? 0) + coins;
  }
  const podium = sortBy(lines, (r) => r.rank).slice(0, 3).map((r) => ({ name: r.fullName, club: st.cards[r.fullName].club! })), [winner] = podium;
  st.stars!.podiums[g] = podium;
  if (!winner) return;
  st.cards[winner.name].hot = nowMark(st);
  (st.starWins ??= []).push({ season: st.season, league, gender: g, ...winner });
  say(st, `${winner.name} of ${clubOf(st, winner.club).name} wins the ${g === "M" ? "men's" : "women's"} all-star race.`, winner.club);
}
/** Whatever of it the player did not want to see. */
export function simulateStars(st: Ultimate): void {
  for (let g = starsNext(st); g; g = starsNext(st)) finishStars(st, g, computeResults(simulate(setupStars(st, g)), "MS", false));
}
/** Rests, or races after all. */
export const restStar = (st: Ultimate, name: string): void => {
  const { resting } = st.stars!;
  st.stars!.resting = resting.includes(name) ? resting.filter((n) => n !== name) : [...resting, name];
};
