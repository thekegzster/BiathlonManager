// Who suits a club by where they come from: a core from its own country, and the rest from anywhere.
import { chance, pickOne, shuffle } from "../core/rng.ts";
import { count, hash, sortBy } from "../core/util.ts";
import type { Gender } from "../core/types.ts";
import { baseOf, clubOf, overall, squadOf, wageLimit, wagesOf } from "./cards.ts";
import { SQUAD } from "./clubs.ts";
import { freeReal } from "./packs.ts";
import { isLegend, pastOf } from "./retired.ts";
import type { Club, Ultimate } from "./types.ts";

/** How many of the six men or women a club would like to have from its own country. */
export const coreOf = (c: Club, g: Gender): number => c.style === "loyal" || hash(`${c.code} ${g}`) < 0.5 ? 4 : 3;
/** How far a team is from that; more than two from the same other country don't suit it either. */
function off(st: Ultimate, c: Club, g: Gender, team: string[]): number {
  const from: Record<string, number> = {};
  for (const n of team) { const { nation } = baseOf(st, n); from[nation] = (from[nation] ?? 0) + 1; }
  const { [c.country]: own = 0, ...others } = from, core = coreOf(c, g);
  return Math.max(0, core - own - (SQUAD.most - team.length)) + Math.max(0, own - core) + Object.values(others).reduce((sum, n) => sum + Math.max(0, n - 2), 0);
}
/** Whether a club with this team (of one gender) is after somebody for where they come from: 1 for its own while it needs them, below 0 for one too many. */
export function pull(st: Ultimate, c: Club, name: string, team: string[]): number {
  const { gender, nation } = baseOf(st, name);
  if (nation === c.country) return ownIn(st, c, team) < coreOf(c, gender) ? 1 : -1;
  return off(st, c, gender, [...team, name]) > off(st, c, gender, team) ? -1 : 0;
}
const ownIn = (st: Ultimate, c: Club, team: string[]): number => count(team, (n) => baseOf(st, n).nation === c.country);
/** Whether the next one a club looks for should be from its own country, so that the core is spread over the strong and the weak. */
export const wantsOwn = (st: Ultimate, c: Club, g: Gender, team: string[]): boolean => chance((coreOf(c, g) - ownIn(st, c, team)) / Math.max(1, SQUAD.most - team.length));
/** How much closer a team gets to what the club would like when one replaces another. */
function gain(st: Ultimate, c: Club, team: string[], out: string, into: string): number {
  const g = baseOf(st, out).gender;
  return off(st, c, g, team) - off(st, c, g, team.map((n) => n === out ? into : n));
}
/** Whether two clubs suit each other at least as well after swapping these two. */
export function suits(st: Ultimate, a: string, x: string, b: string, y: string): boolean {
  const g = baseOf(st, x).gender;
  return gain(st, clubOf(st, a), squadOf(st, a, g), x, y) + gain(st, clubOf(st, b), squadOf(st, b, g), y, x) >= 0;
}
/** Rivals from before there were enough real athletes: those for the ones who were made up. */
export function realOnly(st: Ultimate): void {
  const lent = new Set([...st.offers.flatMap((o) => o.theirs), ...(st.sheet ? [...st.sheet.team, ...st.sheet.real] : [])]);
  for (const { fullName, gender } of st.made) {
    const card = st.cards[fullName];
    if (!card?.club || card.club === st.me || card.loan || lent.has(fullName)) continue;
    const { country } = clubOf(st, card.club), rating = overall(st, fullName), { club, since, until, wage } = card;
    const [best] = sortBy(freeReal(st).filter((n) => baseOf(st, n).gender === gender && !isLegend(n)), (n) => Math.abs(overall(st, n) - rating) - (baseOf(st, n).nation === country ? 4 : 0) + (pastOf(n) ? 3 : 0));
    if (!best || Math.abs(overall(st, best) - rating) > 14) continue;
    Object.assign(st.cards[best], { club, since, until, wage });
    Object.assign(card, { club: null, until: 0, wage: 0 });
  }
}
const CLOSE = 3; // rating points
/** For teams from before clubs had a core: rivals swap athletes of the same strength with each other, or with those without a club, until they come close to it. */
export function evenOut(st: Ultimate): void {
  const busy = new Set([...st.offers.flatMap((o) => o.theirs), ...(st.sheet ? [...st.sheet.team, ...st.sheet.real] : [])]);
  const able = (n: string) => !st.cards[n].loan && !isLegend(n) && !busy.has(n), rivals = st.clubs.filter((c) => c.code !== st.me), wages = new Map(rivals.map((c) => [c.code, wagesOf(st, c.code)]));
  const room = (c: Club, out: string, into: string) => wages.get(c.code)! - st.cards[out].wage + st.cards[into].wage <= wageLimit(st, c.code);
  for (const g of ["M", "W"] as const) {
    const teams = new Map(rivals.map((c) => [c.code, squadOf(st, c.code, g)])), pool = freeReal(st).filter((n) => able(n) && baseOf(st, n).gender === g), rating = new Map([...pool, ...[...teams.values()].flat()].map((n) => [n, overall(st, n)]));
    const swapIn = (c: Club, out: string, into: string) => { const team = teams.get(c.code)!; team[team.indexOf(out)] = into; wages.set(c.code, wages.get(c.code)! + st.cards[into].wage - st.cards[out].wage); };
    for (let turn = 0; turn < 3; turn++) for (const a of shuffle(rivals)) for (const x of shuffle(teams.get(a.code)!.filter(able))) {
      const team = teams.get(a.code)!, near = (n: string) => Math.abs(rating.get(n)! - rating.get(x)!) < CLOSE;
      if (!off(st, a, g, team)) break;
      const swaps = rivals.filter((b) => b !== a && b.league === a.league).flatMap((b) => { const theirs = teams.get(b.code)!; return theirs.filter((y) => near(y) && able(y) && room(a, x, y) && room(b, y, x) && gain(st, a, team, x, y) + gain(st, b, theirs, y, x) > 0).map((y) => ({ b, y })); });
      const { cards } = st, { club, since, until, wage } = cards[x];
      if (swaps.length) {
        const { b, y } = pickOne(swaps);
        swapIn(a, x, y);
        swapIn(b, y, x);
        Object.assign(cards[x], { club: b.code, since: st.season });
        Object.assign(cards[y], { club, since: st.season });
        continue;
      }
      const free = pool.filter((n) => near(n) && gain(st, a, team, x, n) > 0);
      if (!free.length) continue;
      const y = pickOne(free);
      team[team.indexOf(x)] = y;
      pool[pool.indexOf(y)] = x;
      Object.assign(cards[y], { club, since, until, wage });
      Object.assign(cards[x], { club: null, until: 0, wage: 0 });
    }
  }
}
