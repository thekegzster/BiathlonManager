// Where the time went: the gap between two at the finish, split into what made it, and the one
// thing that cost the most. Works for athletes and for relay teams.
import { count, groupBy, ordinal, PLACE_LADDER, sortBy, sum, sumBy, surname } from "../core/util.ts";
import type { RaceType } from "../core/types.ts";
import { FORMATS } from "./formats.ts";
import type { RaceEvent } from "./simulate.ts";

/** Seconds, in the order they are shown. `start`: the gap a pursuit begins with; `trouble`: falls, broken poles, a dropped round. */
export interface Split { start: number; ski: number; penalty: number; range: number; trouble: number }
export type Part = keyof Split;
/** Somebody who finished, and when. */
export interface Home { id: string; rank: number; total: number; own: RaceEvent[]; split: Split }
export interface Compared { to: Home; gap: number; parts: Split; said: string }

const isShot = (e: RaceEvent) => e.checkpointType === "SHOOT", extra = (e: RaceEvent) => e.mishap?.seconds ?? 0, skiing = (e: RaceEvent) => isShot(e) ? 0 : e.segmentSeconds - extra(e);

/** All who finished, the first one first. */
export function homeOnes(events: readonly RaceEvent[], type: RaceType): Home[] {
  const { penalty } = FORMATS[type];
  const all = [...groupBy(events, (e) => e.id)].flatMap(([id, own]) => {
    const end = own.reduce((a, b) => b.checkpointIndex > a.checkpointIndex ? b : a);
    if (!end.isFinish || own.some((e) => e.lapped)) return [];
    const shots = own.filter(isShot), lost = penalty * sumBy(shots, (e) => e.misses!);
    const split = { ski: sumBy(own, skiing), penalty: lost, range: sumBy(shots, (e) => e.segmentSeconds - extra(e)) - lost, trouble: sumBy(own, extra) };
    // What the skiing and shooting don't explain was there before they started
    return [{ id, own, total: end.raceTime, split: { start: end.raceTime - sum(Object.values(split)), ...split } }];
  });
  return sortBy(all, (h) => h.total).map((h) => ({ ...h, rank: 1 + count(all, (o) => o.total < h.total) }));
}

/** With whom to compare: the winner, or the next place worth talking about. The winner is compared with the second. */
export function comparedWith(home: readonly Home[], me: Home, step: boolean): Home | undefined {
  if (me.rank === 1) return home.find((h) => h !== me);
  const at = step ? PLACE_LADDER.findLast((p) => p < me.rank)! : 1;
  return home.findLast((h) => h.rank <= at && h !== me);
}

const seconds = (x: number) => x >= 59.5 ? `${Math.floor(Math.round(x) / 60)}:${String(Math.round(x) % 60).padStart(2, "0")}` : `${Math.round(x)} sec`;
/** "the second standing" */
function shootingName(e: RaceEvent, type: RaceType): string {
  const { shoots } = FORMATS[type], at = e.lap - 1, same = shoots.filter((s) => s === shoots[at]).length, stance = shoots[at] === "prone" ? "prone" : "standing";
  return same > 1 ? `the ${count(shoots.slice(0, at), (s) => s === shoots[at]) ? "second" : "first"} ${stance}` : stance;
}
const MISHAPS = { fall: "A fall", tangle: "A tangle", pole: "A broken pole", round: "A dropped round" };

const SMALL = 4; // seconds that aren't worth a word
const TELLS = 0.5; // a single mistake is worth more words than being slower all day, unless that cost this much more
/** What cost the most, or what won it. */
function saying(home: readonly Home[], me: Home, to: Home, parts: Split, type: RaceType): string {
  const team = me.own[0].leg !== undefined, them = team ? to.id : surname(to.id), who = (e: RaceEvent) => team ? `${surname(e.fullName)}: ` : "";
  if (me.rank === 1) {
    const [part, won] = sortBy((["ski", "penalty", "range", "start"] as const).map((p) => [p, -parts[p]] as const), ([, by]) => -by)[0];
    return won < SMALL ? "" : { ski: `Won on the skis: ${seconds(won)} faster than ${them}`, penalty: `Won with the shooting: ${seconds(won)} less for misses than ${them}`, range: `Won on the mat: ${seconds(won)} faster there than ${them}`, start: `The head start won it: ${seconds(won)} on ${them}` }[part];
  }
  // One mistake, and where they would have been without it
  const { penalty } = FORMATS[type], loops = penalty < 45, slips = me.own.flatMap((e) => [
    ...e.misses ? [{ cost: e.misses * penalty, text: `${who(e)}${e.misses} ${team && loops ? e.misses > 1 ? "penalty loops" : "penalty loop" : e.misses > 1 ? "misses" : "miss"} in ${shootingName(e, type)}`, it: e.misses > 1 ? "them" : "it" }] : [],
    ...extra(e) > 0 ? [{ cost: extra(e), text: `${who(e)}${MISHAPS[e.mishap!.kind]}`, it: "it" }] : [],
  ]), worst = sortBy(slips, (s) => -s.cost)[0], misses = sumBy(me.own, (e) => e.misses ?? 0);
  // No shooting stands out: then it is all of them together
  const spread = !team && misses > 1 && worst.cost * 2 <= misses * penalty, slip = spread ? { cost: misses * penalty, text: `${misses} misses`, it: "them" } : worst, slow = Math.max(parts.ski, parts.range);
  if (slip && slip.cost >= SMALL && slip.cost >= slow * TELLS) {
    const could = 1 + count(home, (h) => h !== me && h.total < me.total - slip.cost);
    return `${slip.text} cost ${seconds(slip.cost)}${could === 1 ? `. Without ${slip.it}: maybe the win` : could < me.rank ? `. Without ${slip.it}: about ${ordinal(could)}` : ""}`;
  }
  if (slow < SMALL) return "";
  if (parts.range > parts.ski) return `${seconds(parts.range)} slower on the mat than ${them}`;
  // Slower on the skis: where most of all
  const key = (e: RaceEvent) => team ? e.leg! : e.lap, theirs = groupBy(to.own, key), by = [...groupBy(me.own, key)].map(([k, own]) => ({ k, own, lost: sumBy(own, skiing) - sumBy(theirs.get(k) ?? [], skiing) })), most = sortBy(by, (b) => -b.lost)[0];
  return `${seconds(parts.ski)} slower on the skis than ${them}, most of all ${team ? `on leg ${most.k} (${surname(most.own[0].fullName)})` : most.k === FORMATS[type].laps ? "on the last lap" : `on lap ${most.k}`}`;
}

export function compare(home: readonly Home[], me: Home, to: Home, type: RaceType): Compared {
  const gap = Math.round(me.total - to.total), exact = Object.fromEntries((Object.keys(me.split) as Part[]).map((p) => [p, me.split[p] - to.split[p]])) as unknown as Split;
  // Whole seconds that add up to the gap: what is left over goes to the skiing, the biggest part of the race
  const parts = Object.fromEntries(Object.entries(exact).map(([p, x]) => [p, Math.round(x)])) as unknown as Split;
  parts.ski += gap - sum(Object.values(parts));
  return { to, gap, parts, said: saying(home, me, to, parts, type) };
}
