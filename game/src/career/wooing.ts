// Juniors choose, too. The best ones have something else they could do: ski without a rifle, study,
// or race for somebody else. Whoever is watched, taken aside and given a tryout is more likely to
// say yes when the season is over. A promise helps the most, and has to be kept.
import { chance, pickOne, uniform } from "../core/rng.ts";
import { clamp, groupBy, hash, sortBy } from "../core/util.ts";
import type { Career, Keen, Prospect } from "./types.ts";

export type Other = "ski" | "school" | "abroad";
export const OTHERS: Record<Other, { label: string; gone: string }> = {
  ski: { label: "Thinks about cross-country", gone: "Chose cross-country skiing" }, school: { label: "Thinks about school", gone: "Chose school" }, abroad: { label: "Another country has called", gone: "Will race for another country" },
};
/** What they say when they are taken aside. */
const WORRIES: Record<Other | "none", string[]> = {
  ski: ["My ski coach says I'm wasting my legs on a rifle.", "The cross-country team has offered me three pairs of skis."],
  school: ["I have exams in spring. My parents are nervous about this.", "What do I do if it doesn't work out? I'd have nothing."],
  abroad: ["Another country has called. They'd let me race next winter.", "They have watched me five times. You came today."],
  none: ["Do you really think I'm good enough?", "I've never been away from home for long.", "I've wanted this since I was eight.", "Tell me what to work on, and I'll do it."],
};
export const worryOf = (st: Career, name: string): string => { const all = WORRIES[st.scouting.keen[name]?.other ?? "none"]; return all[Math.floor(hash(`${name} ${st.season}`) * all.length)]; };
export const PROMISE = "World Cup start by week 8", PROMISE_WEEK = 8;
const PROMISE_GAIN = 34, TRYOUT_GAIN = 20, ASIDE_GAIN = 24, SEEN_GAIN = 5, SCOUT_GAIN = 14;
const WANTED = 0.3, HAS_OTHER = 0.8; // the best share of the juniors, and how many of them could do something else
const COOLS = 0.9; // a week, for those with something else to do

export const LEVELS: [word: string, from: number, tone: string][] = [["Not keen", 0, "bad"], ["Unsure", 32, "low"], ["Interested", 52, "fine"], ["Keen", 72, "good"]];
export const keenLevel = (k: Keen) => LEVELS.findLast(([, from]) => k.value >= from)!;

/** For those who are new: what they think of the team, and what else they could do. */
export function setKeen(st: Career, prospects: Prospect[]): void {
  const { keen } = st.scouting;
  for (const own of groupBy(prospects, (p) => p.gender).values()) {
    const rank = new Map(sortBy(own, (p) => -(p.potential + p.overall_rating / 3)).map((p, i) => [p.fullName, i / own.length]));
    for (const p of own) {
      if (keen[p.fullName]) continue;
      const other = rank.get(p.fullName)! < WANTED && chance(HAS_OTHER) ? pickOne<Other>(["ski", "school", "abroad"], [4, 4, 3]) : null;
      keen[p.fullName] = { value: other ? uniform(18, 46) : uniform(66, 96), other };
    }
  }
}
const lift = (st: Career, name: string, by: number): void => {
  const k = st.scouting.keen[name];
  if (k) k.value = clamp(k.value + by, 0, 100);
};
/** Every week. */
export function coolDown(st: Career): void {
  for (const k of Object.values(st.scouting.keen)) if (k.other && !k.promised) k.value = Math.max(8, k.value - COOLS);
}
/** They saw who was standing there. */
export const noticedYou = (st: Career, name: string): void => lift(st, name, SEEN_GAIN);
export const takenAside = (st: Career, name: string): void => lift(st, name, ASIDE_GAIN);
/** The scout was there without the player. */
export const scoutTalked = (st: Career, name: string): void => lift(st, name, SCOUT_GAIN);
export const triedOut = (st: Career, name: string): void => lift(st, name, TRYOUT_GAIN);

/** Only to somebody the player has met. */
export const canPromise = (st: Career, name: string): boolean => {
  const k = st.scouting.keen[name];
  return !!k?.other && !k.promised && !k.answer && !st.offseason?.team && (!!st.scouting.notes[name]?.story || !!st.scouting.tests[name]?.length);
};
export function promise(st: Career, name: string): void {
  if (!canPromise(st, name)) return;
  st.scouting.keen[name].promised = true;
  lift(st, name, PROMISE_GAIN);
}

// ---- When the season is over -------------------------------------------------

/** They answer once, when they are asked to join. */
export function askToJoin(st: Career, name: string): boolean {
  const k = st.scouting.keen[name];
  if (!k) return true;
  k.answer ??= !k.other || chance(clamp((k.value - 12) / 60, 0.08, 1)) ? "yes" : "no";
  return k.answer === "yes";
}
