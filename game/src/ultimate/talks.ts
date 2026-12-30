// Contract talks in the second half of a season: athletes in their last year say what they want to
// stay, and the player can agree, try once with less, or let them go to the auction.
import { chance } from "../core/rng.ts";
import { clamp, count, round, sum } from "../core/util.ts";
import { askOf, baseOf, bestFirst, chemistryOf, CONTRACTS, everybody, overall, wageDeal, wageLimit } from "./cards.ts";
import { KNOCKOUT } from "./cup.ts";
import { WEEKENDS } from "./clubs.ts";
import { ranking } from "./goals.ts";
import type { Ultimate } from "./types.ts";

export const LESS = 0.88; // what a lower offer is of the asking wage
const EXTRA = 1.08; // without the auction nobody else can bid, and they know
const IDLE = 0.3; // share of the races of the busiest teammate; those who race less than this mind

/** In the first summer the whole team can stay anyway. */
export const talksOpen = (st: Ultimate): boolean => st.season > 1 && st.weekend >= KNOCKOUT && st.weekend <= WEEKENDS;
/** Whose contract runs out this summer. */
export const lastYear = (st: Ultimate): string[] => bestFirst(st, everybody(st, st.me).filter((n) => !st.cards[n].loan && st.cards[n].until <= st.season));

export type Mood = "idle" | "proud" | "home" | "open";
/** What they want on top of the usual wage, and why. */
function wish(st: Ultimate, name: string): { more: number; mood: Mood; leaves: boolean } {
  const g = baseOf(st, name).gender, team = everybody(st, st.me).filter((n) => baseOf(st, n).gender === g), starts = (n: string) => st.solo[n]?.starts ?? 0, most = Math.max(1, ...team.map(starts)), idle = starts(name) < IDLE * most && st.lab?.name !== name;
  const all = ranking(st, g), at = all.find((l) => l.name === name)?.place, hoped = 1 + count(all, (l) => overall(st, l.name) > overall(st, name)), better = at ? clamp((hoped - at) / 15, -0.6, 1) : 0;
  const chemistry = chemistryOf(st, st.me).get(name) ?? 1, more = clamp(EXTRA + 0.1 * better + (idle ? 0.1 : 0) - 0.03 * chemistry, 0.95, 1.3);
  return { more, mood: idle ? "idle" : better > 0.3 ? "proud" : chemistry >= 2 ? "home" : "open", leaves: idle && count(team, (n) => overall(st, n) > overall(st, name)) < 4 };
}
export const moodOf = (st: Ultimate, name: string): Mood => wish(st, name).mood;
/** What they ask for a weekend from the next season on, before it is known for how long. */
export const wants = (st: Ultimate, name: string): number => round(askOf(st, name) * wish(st, name).more);
/** "over": they would rather see what the auction brings. "final": they turned a lower offer down. */
export function talkState(st: Ultimate, name: string): "open" | "final" | "over" {
  const t = st.cards[name].talk;
  return t?.season === st.season ? t.over ? "over" : "final" : wish(st, name).leaves ? "over" : "open";
}
/** Wages of everybody who is still here next season. */
export const wagesAfter = (st: Ultimate): number => sum(everybody(st, st.me).filter((n) => !st.cards[n].loan && st.cards[n].until > st.season).map((n) => st.cards[n].later ?? st.cards[n].wage));
/** Why they can't stay for this; null when they can. */
export const cantExtend = (st: Ultimate, wage: number): string | null => wagesAfter(st) + wage > wageLimit(st) ? "Over your wage limit for next season" : null;

/** The player's offer. `less`: under what they ask, which only works once and may end it all. */
export function offerContract(st: Ultimate, name: string, seasons: number, less = false): "signed" | "no" | "over" | null {
  const c = st.cards[name], state = talkState(st, name), wage = wageDeal(wants(st, name) * (less ? LESS : 1), seasons);
  if (!talksOpen(st) || !CONTRACTS[seasons - 1] || c.club !== st.me || c.loan || c.until > st.season || state === "over" || (less && state === "final") || cantExtend(st, wage)) return null;
  if (less) {
    const { mood } = wish(st, name), keen = 0.35 + { home: 0.25, open: 0.1, proud: -0.1, idle: -0.15 }[mood];
    if (!chance(keen)) {
      const over = chance(0.35);
      c.talk = { season: st.season, over };
      return over ? "over" : "no";
    }
  }
  Object.assign(c, { until: st.season + seasons, later: wage });
  delete c.talk;
  return "signed";
}
/** In the summer the new contracts begin. */
export function beginContracts(st: Ultimate): void {
  for (const c of Object.values(st.cards)) {
    if (c.later !== undefined && c.club && c.until > st.season) c.wage = c.later;
    delete c.later;
    delete c.talk;
  }
}
