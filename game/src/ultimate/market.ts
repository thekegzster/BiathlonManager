// The summer auction: everybody whose contract has run out, from all 24 clubs, in two rounds. The
// highest fee wins; the wage goes by how good they are. Lots come up one after the other, the best
// first. The player only deals with those who want to join. Whoever nobody wants starts at a lower price in the second round.
import { chance, normal, pickOne, uniform } from "../core/rng.ts";
import { clamp, count, mean, round, sortBy, sum } from "../core/util.ts";
import { askOf, baseOf, bestFirst, CONTRACTS, clubOf, leagueOf, overall, priceOf, squadOf, wageDeal, wageLimit, wagesOf } from "./cards.ts";
import { CLUBS_PER_LEAGUE, MOVES, SQUAD } from "./clubs.ts";
import { pull } from "./mix.ts";
import { cupOf, placesOf, reached } from "./cup.ts";
import { release } from "./season.ts";
import { isLegend } from "./retired.ts";
import type { Gender } from "../core/types.ts";
import { beginContracts } from "./talks.ts";
import type { League, Market, Ultimate } from "./types.ts";

const START = [0, 0.4, 0.2]; // share of the usual price the bidding starts at, by round
const EAGER = [0, 0.8, 0.55]; // and what a club goes up to if it needs somebody
/** What clubs put aside for the summer. */
const SAVED: Record<League, number> = { wc: 7000, ibu: 2400 };

const RESERVE: Record<League, number> = { wc: 150, ibu: 45 }; // wages kept back for every place still open, so that stars don't eat up all of it
const TOO_BIG = 82; // athletes this good don't go to the IBU Cup

const LEGEND_START = 0.25;
const tens = (x: number) => Math.max(10, 10 * round(x / 10));
/** Everybody without a contract for next season, and the leagues as they will be. */
export function openMarket(st: Ultimate): void {
  const order = (l: League) => [...placesOf(st, l).keys()], up = order("ibu").slice(0, MOVES), down = order("wc").slice(CLUBS_PER_LEAGUE - MOVES);
  const m: Market = st.market = { round: 1, lots: {}, marked: [], queue: null, sold: [], leagues: Object.fromEntries(st.clubs.map((c) => [c.code, up.includes(c.code) ? "wc" : down.includes(c.code) ? "ibu" : c.league])) };
  const offer = (name: string) => {
    m.lots[name] = { from: st.cards[name].club!, start: tens(START[1] * priceOf(overall(st, name))) };
    release(st, name);
  };
  beginContracts(st);
  for (const [name, c] of Object.entries(st.cards)) if (c.club && c.until <= st.season) offer(name);
  // Who went down can't pay all of its stars any more
  for (const c of st.clubs) if (c.code !== st.me) {
    while (wagesOf(st, c.code) > wageLimit(st, c.code)) offer(bestFirst(st, squadOf(st, c.code))[0]);
    c.coins = Math.max(c.coins, 0.3 * c.coins + SAVED[m.leagues[c.code]] * uniform(0.7, 1.4));
  }
  // One of the greats comes back every summer, for whoever pays the most
  const back = Object.keys(st.cards).filter((n) => isLegend(n) && !st.cards[n].club && !(n in m.lots) && !st.open?.left.includes(n));
  if (back.length) { const name = pickOne(back); m.lots[name] = { from: "", start: tens(LEGEND_START * priceOf(overall(st, name))) }; }
  m.marked = Object.keys(m.lots).filter((n) => m.lots[n].from === st.me);
  // The first team came without contracts to think about; it can stay without an auction
  if (st.season === 1 && m.marked.length) {
    m.keep = [];
    for (const n of bestFirst(st, m.marked)) if (!cantKeep(st, n)) m.keep.push(n);
  }
}
/** Everybody the player could keep, and what that would cost in wages. */
export const stayers = (st: Ultimate): string[] => bestFirst(st, Object.keys(st.market!.lots).filter((n) => st.market!.lots[n].from === st.me));
export const keepWages = (st: Ultimate): number => wagesOf(st, st.me) + sum(st.market!.keep!.map((n) => wageDeal(askOf(st, n), 1)));
/** Why somebody can't stay; null when they can. */
export function cantKeep(st: Ultimate, name: string): string | null {
  const g = baseOf(st, name).gender, team = squadOf(st, st.me, g).length + count(st.market!.keep!, (n) => baseOf(st, n).gender === g);
  if (team >= SQUAD.most) return `You already have ${SQUAD.most} ${g === "M" ? "men" : "women"}`;
  return keepWages(st) + wageDeal(askOf(st, name), 1) > wageLimit(st) ? "Over your wage limit" : null;
}
/** They sign for the next season; the others are in the auction. */
export function keepTeam(st: Ultimate): void {
  const m = st.market!;
  for (const n of m.keep ?? []) {
    delete m.lots[n];
    Object.assign(st.cards[n], { club: st.me, until: st.season + 1, wage: wageDeal(askOf(st, n), 1) });
  }
  m.keep = m.keen = undefined;
  m.marked = m.marked.filter((n) => n in m.lots);
}
export const lotsNow = (st: Ultimate): string[] => bestFirst(st, Object.keys(st.market?.lots ?? {}));
const KEEN = [0, 7, 5]; // men and women from other clubs who are interested, by round
const MORE = 1; // of each after the first season
/** Who would like to join: legends listen to everybody. Besides them, athletes about as good as the team, better ones after a good season, and those from the club's country. Everybody whose contract with the player ran out would stay. */
function whoIsKeen(st: Ultimate): string[] {
  const m = st.market!, me = clubOf(st, st.me), names = Object.keys(m.lots), was = m.keen ?? [], run = 2 * clamp(reached(cupOf(st, me.league), st.me), 0, 3) + (m.leagues[st.me] === "wc" ? 2 : 0);
  const greats = names.filter((n) => isLegend(n) && m.lots[n].from !== st.me);
  return greats.concat((["M", "W"] as Gender[]).flatMap((g) => {
    const all = names.filter((n) => !greats.includes(n) && baseOf(st, n).gender === g), own = all.filter((n) => m.lots[n].from === st.me), team = bestFirst(st, [...squadOf(st, st.me, g), ...own]).slice(0, 4);
    const goal = (team.length ? mean(team.map((n) => overall(st, n))) : 60) + run;
    const pull = new Map(all.map((n) => { const off = overall(st, n) - goal; return [n, -Math.abs(off) / (off > 0 ? 6 : 8) + (baseOf(st, n).nation === me.country ? 1 : 0) + (was.includes(n) ? 9 : 0) + normal(0, 0.6)]; }));
    return [...own, ...sortBy(all.filter((n) => !own.includes(n)), (n) => -pull.get(n)!).slice(0, KEEN[m.round] + (st.season === 1 ? MORE : 0))];
  }));
}
/** The lots the player can bid for, the best first. */
export function lotsForMe(st: Ultimate): string[] {
  const m = st.market!;
  if (m.round > 2) return [];
  m.keen ??= whoIsKeen(st);
  return bestFirst(st, m.keen.filter((n) => n in m.lots));
}
export const stepOf = (price: number): number => price < 200 ? 10 : price < 500 ? 25 : price < 1200 ? 50 : price < 3000 ? 100 : 250;
/** The next bid that can be made for the lot that is up. */
export const nextBid = (st: Ultimate): number => { const l = st.market!.live!; return l.leader ? l.price + stepOf(l.price) : l.price; };

/** Whether the player can take somebody at all, and why not. */
export function cantTake(st: Ultimate, name: string, coins = st.market!.lots[name]?.start ?? 0): string | null {
  const g = baseOf(st, name).gender;
  if (squadOf(st, st.me, g).length >= SQUAD.most) return `You already have ${SQUAD.most} ${g === "M" ? "men" : "women"}`;
  if (wagesOf(st, st.me) + wageDeal(askOf(st, name), 1) > wageLimit(st)) return "Over your wage limit";
  if (coins > st.coins) return "Not enough coins";
  return null;
}
/** The most another club would pay. */
function limitOf(st: Ultimate, code: string, name: string): number {
  const c = clubOf(st, code), a = baseOf(st, name), rating = overall(st, name), team = squadOf(st, code, a.gender), better = count(team, (n) => overall(st, n) >= rating), m = st.market!, league = m.leagues[code], open = 2 * SQUAD.most - squadOf(st, code).length - 1;
  if (team.length >= SQUAD.most || (league === "ibu" && rating >= TOO_BIG) || wagesOf(st, code) + askOf(st, name) + open * RESERVE[league] > wageLimit(st, code)) return 0;
  let x = priceOf(rating) * EAGER[m.round] * uniform(0.75, 1.2) * (better < 2 ? 1.1 : better < 4 ? 1 : league === "wc" ? 0.9 : 0.65);
  if (c.style === "spender") x *= rating >= 80 ? 1.2 : 0.85;
  if (c.style === "young") x *= (a.age ?? 27) < 24 ? 1.3 : 0.95;
  x *= [0.6, 1, 1.4][pull(st, c, name, team) + 1];
  if (c.style === "bargain") x *= 0.85;
  if (m.lots[name].from === code) x *= 1.15; // they would like to keep them
  return Math.min(x, c.coins * (rating >= 88 ? 0.9 : 0.6));
}
function limitsFor(st: Ultimate, name: string): Record<string, number> {
  const { start } = st.market!.lots[name];
  return Object.fromEntries(st.clubs.filter((c) => c.code !== st.me).map((c) => [c.code, limitOf(st, c.code, name)] as const).filter(([, x]) => x >= start));
}
function award(st: Ultimate, name: string, to: string, price: number): void {
  const m = st.market!, seasons = to === st.me ? 1 : pickOne([1, 2, 3]);
  m.sold.unshift({ name, from: m.lots[name].from, to, price, round: m.round });
  delete m.lots[name];
  m.marked = m.marked.filter((n) => n !== name);
  Object.assign(st.cards[name], { club: to, since: m.sold[0].from === to ? st.cards[name].since : st.season + 1, until: st.season + seasons, wage: wageDeal(askOf(st, name), seasons) });
  if (to !== st.me) { clubOf(st, to).coins -= price; return; }
  st.coins -= price;
  st.book.auction = (st.book.auction ?? 0) - price;
  st.count.signed++;
}
/** Sold among the others: the last one in pays a step more than the one before was ready to. */
function settle(st: Ultimate, name: string, limits: Record<string, number>, from: number): void {
  const [first, second] = sortBy(Object.entries(limits), ([, x]) => -x);
  if (first && first[1] >= from) award(st, name, first[0], tens(Math.min(first[1], Math.max(from, second ? second[1] + stepOf(second[1]) : 0))));
}

/** Runs through the lots until one comes up the player has marked. Ends the round after the last. */
export function runOn(st: Ultimate): void {
  const m = st.market!;
  if (m.keep) keepTeam(st);
  m.live = undefined;
  m.queue ??= lotsNow(st);
  while (m.queue.length) {
    const name = m.queue.shift()!, limits = limitsFor(st, name), { start } = m.lots[name];
    if (!m.marked.includes(name) || cantTake(st, name)) { settle(st, name, limits, start); continue; }
    m.live = { name, price: start, leader: null, limits };
    raise(st);
    return;
  }
  m.queue = null;
  m.marked = [];
  m.round++;
  if (m.round === 2) for (const [n, lot] of Object.entries(m.lots)) lot.start = tens(START[2] * priceOf(overall(st, n)));
  if (m.round === 2) m.keen = whoIsKeen(st);
  if (m.round > 2 || !Object.keys(m.lots).length) Object.assign(m, { round: 3, lots: {} });
}
/** Clubs that would still go higher. */
export const stillIn = (st: Ultimate): string[] => { const l = st.market!.live!, next = nextBid(st); return Object.keys(l.limits).filter((c) => c === l.leader || l.limits[c] >= next); };
/** Another club bids, now and then a bit more than it has to. False when nobody does: then the leader has it. */
export function raise(st: Ultimate): boolean {
  const l = st.market!.live!, able = stillIn(st).filter((c) => c !== l.leader), next = nextBid(st);
  if (!able.length) return false;
  const who = pickOne(able), jump = next + stepOf(next) * 2;
  l.price = l.leader && l.limits[who] >= jump && chance(0.25) ? jump : next;
  l.leader = who;
  return true;
}
export function bid(st: Ultimate, price: number): boolean {
  const l = st.market?.live;
  if (!l || l.sold || l.leader === st.me || price < nextBid(st) || cantTake(st, l.name, price)) return false;
  l.price = price;
  l.leader = st.me;
  return true;
}
/** After a bid of the player: somebody goes higher, or it is sold. */
export function answer(st: Ultimate): void {
  const l = st.market?.live;
  if (!l || l.sold || l.leader !== st.me || raise(st)) return;
  award(st, l.name, st.me, l.price);
  l.sold = true;
}
/** The player is out; the others settle it between them. */
export function pass(st: Ultimate): void {
  const l = st.market?.live;
  if (!l || l.sold || l.leader === st.me) return;
  if (l.leader) {
    const others = Object.fromEntries(Object.entries(l.limits).map(([c, x]) => [c, c === l.leader ? Math.max(x, l.price) : x]));
    settle(st, l.name, others, l.price);
  }
  l.sold = true;
}
/** For how long somebody who was just won signs. */
export function signFor(st: Ultimate, name: string, seasons: number): boolean {
  const c = st.cards[name], wage = wageDeal(askOf(st, name), seasons);
  if (c.club !== st.me || !CONTRACTS[seasons - 1] || wagesOf(st, st.me) - c.wage + wage > wageLimit(st)) return false;
  Object.assign(c, { until: st.season + seasons, wage });
  return true;
}
/** The rest of the auction without the player. */
export function finishMarket(st: Ultimate): void {
  const m = st.market!;
  if (m.live) {
    if (m.live.leader === st.me) answer(st);
    pass(st);
  }
  m.marked = [];
  while (m.round < 3) { runOn(st); m.marked = []; }
}
export const inMarket = (st: Ultimate, name: string): boolean => name in (st.market?.lots ?? {});
export { leagueOf };
