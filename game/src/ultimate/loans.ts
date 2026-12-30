// Loans: World Cup clubs lend out reserves who hardly ever race for them, until the summer.
import { shuffle } from "../core/rng.ts";
import type { Gender } from "../core/types.ts";
import { count, round, sortBy } from "../core/util.ts";
import { relayLegs } from "../race/formats.ts";
import { baseOf, bestFirst, clubOf, mine, overall, squadOf, wageLimit, wagesOf } from "./cards.ts";
import { SQUAD, WEEKENDS } from "./clubs.ts";
import { say, STARTERS } from "./season.ts";
import { tradesOpen } from "./trades.ts";
import type { Ultimate } from "./types.ts";

const COVER = 1; // a club keeps its starters and one more
const TOO_GOOD = 75, OFTEN = 0.34; // nobody lends out somebody this good, or who races this often
const EACH = 3, LIST = 5; // of each gender, and altogether: one row on the screen
const WAGE_SHARE = 1;

/** How often somebody raced this season, and how often they could have. */
export function action(st: Ultimate, name: string): { starts: number; of: number } {
  const g = baseOf(st, name).gender, races = mine(st).league === clubOf(st, st.cards[name].club!).league ? st.races : st.elsewhere;
  return { starts: st.solo[name]?.starts ?? 0, of: count(races, (r) => r.gender === g || (r.gender === "X" && relayLegs(r.type as "MX", "M").some(([x]) => x === g))) };
}
/** Whether their club would do without them. */
function spare(st: Ultimate, name: string): boolean {
  const club = st.cards[name]?.club;
  if (!club || club === st.me || clubOf(st, club).league !== "wc" || st.cards[name].until < st.season) return false;
  const { starts, of } = action(st, name), rank = bestFirst(st, squadOf(st, club, baseOf(st, name).gender)).indexOf(name);
  return rank >= STARTERS + COVER && overall(st, name) < TOO_GOOD && starts <= of * OFTEN;
}
/** Who can be borrowed this season. */
export function drawLoans(st: Ultimate): void {
  const all = Object.keys(st.cards).filter((n) => spare(st, n));
  st.loans = shuffle<Gender>(["M", "W"]).flatMap((g) => shuffle(all.filter((n) => baseOf(st, n).gender === g)).slice(0, EACH)).slice(0, LIST);
}
/** World Cup clubs help a small club, never one they race against. One loan a season. */
export const loansOpen = (st: Ultimate): boolean => mine(st).league === "ibu" && st.weekend <= WEEKENDS && tradesOpen(st) && st.loaned !== st.season;
export const lendable = (st: Ultimate): string[] => loansOpen(st) ? sortBy((st.loans ?? []).slice(0, LIST).filter((n) => spare(st, n)), (n) => -overall(st, n)) : [];
export const loanWage = (st: Ultimate, name: string): number => round(WAGE_SHARE * st.cards[name].wage);
export const borrowed = (st: Ultimate): string | undefined => squadOf(st, st.me).find((n) => st.cards[n].loan);
/** Why it doesn't work; null when it does. */
export function cantBorrow(st: Ultimate, name: string): string | null {
  const g = baseOf(st, name).gender;
  if (!lendable(st).includes(name)) return "Their club needs them now";
  if (squadOf(st, st.me, g).length >= SQUAD.most) return `Your squad is full: ${SQUAD.most} ${g === "M" ? "men" : "women"} at most. Trade or release one first.`;
  const over = wagesOf(st, st.me) + loanWage(st, name) - wageLimit(st);
  if (over > 0) return `Their wage is ${over} over your limit. Free up ${over} in wages first.`;
  return null;
}
export function borrow(st: Ultimate, name: string): string | null {
  const why = cantBorrow(st, name), c = st.cards[name];
  if (why) return why;
  const from = c.club!;
  c.loan = { from, wage: c.wage, since: c.since };
  Object.assign(c, { club: st.me, wage: loanWage(st, name), since: st.season });
  delete st.solo[name];
  st.loaned = st.season;
  say(st, `${name} joins on loan from ${clubOf(st, from).name}`, from);
  return null;
}
/** Back to their own club. */
export function sendBack(st: Ultimate, name: string): void {
  const c = st.cards[name];
  if (!c.loan) return;
  const { from, wage, since } = c.loan;
  Object.assign(c, { club: from, wage, since });
  delete c.loan;
  delete st.solo[name];
  say(st, `${name} goes back to ${clubOf(st, from).name}`, from);
}
