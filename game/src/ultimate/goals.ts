// What the player's club is paid for: three tasks every weekend, goals for the season, and
// milestones that count once in the life of a club.
import { shuffle } from "../core/rng.ts";
import type { Gender } from "../core/types.ts";
import { clamp, count, ordinal, round, sortBy, sum } from "../core/util.ts";
import type { Result, SoloResult } from "../race/results.ts";
import { baseOf, mine, overall, squadOf, upgradesOf } from "./cards.ts";
import { MOVES } from "./clubs.ts";
import { beatGiant, cupRun } from "./cup.ts";
import { lineupFor, placesOf, racesOn, starters } from "./season.ts";
import type { Goal, League, PackKind, Raced, Ultimate } from "./types.ts";

export const soloOf = (results: Result[]): SoloResult[] => results.filter((r): r is SoloResult => "fullName" in r);
const sexes: [Gender, string][] = [["M", "men"], ["W", "women"]];

// ---- This weekend ------------------------------------------------------------

/** Where an athlete would finish going by the ratings of everyone who starts in this league. */
function expected(st: Ultimate, g: Gender): number[] {
  const field = st.clubs.filter((c) => c.league === mine(st).league).flatMap((c) => starters(st, c.code, g)).map((n) => overall(st, n)).sort((a, b) => b - a);
  return lineupFor(st, g).map((n) => 1 + count(field, (x) => x > overall(st, n)));
}
const ladder = (n: number) => clamp(n <= 3 ? round(n) : n <= 10 ? round(n) : 5 * round(n / 5), 1, 40);
export function drawTasks(st: Ultimate): Goal[] {
  const races = racesOn(st.weekend), has = (type: string) => races.some((r) => r.type === type), scale = mine(st).league === "wc" ? 2.6 : 1, pay = (n: number) => 10 * round(n * scale), all: Goal[] = [];
  for (const [g, who] of sexes) {
    const [best = 40, second = 40] = expected(st, g).sort((a, b) => a - b), n = ladder(best * 0.75);
    all.push({ id: `top-${g}`, text: `Top ${n} in a ${who}'s race`.replace("Top 1 ", "Win "), n, who: g, coins: pay(14) });
    if (second <= 34) all.push({ id: `two-${g}`, text: `Two ${who} in the top ${ladder(second * 0.85)} of one race`, n: ladder(second * 0.85), who: g, coins: pay(16) });
    if (has("SP")) all.push({ id: `clean-${g}`, text: `Clean shooting in the ${who}'s sprint`, n: 0, who: g, coins: pay(15) });
    if (has("IN")) all.push({ id: `sharp-${g}`, text: `At most 2 misses in the ${who}'s individual`, n: 2, who: g, coins: pay(15) });
    const low = sortBy(squadOf(st, st.me, g), (n) => overall(st, n))[0];
    if (low && best > 8) all.push({ id: `any-${g}`, text: `All your ${who} in the top ${ladder(Math.min(40, Math.max(...expected(st, g), 20) * 0.95))}`, n: ladder(Math.min(40, Math.max(...expected(st, g), 20) * 0.95)), who: g, coins: pay(18) });
  }
  const place = placesOf(st).get(st.me)!, relay = races.find((r) => ["RL", "MX", "SMX"].includes(r.type));
  if (relay) all.push({ id: "relay", text: `Top ${clamp(place - 2, 2, 8)} in a relay`, n: clamp(place - 2, 2, 8), coins: pay(16) });
  all.push({ id: "rival", text: "Score more than your rival", n: 0, who: st.rival, coins: pay(14) }, { id: "clubs", text: `Top ${clamp(place - 2, 1, 8)} club of the weekend`, n: clamp(place - 2, 1, 8), coins: pay(18) });
  // Never two of a kind
  const kinds = new Set<string>();
  return shuffle(all).filter((t) => { const k = t.id.split("-")[0]; return !kinds.has(k) && !!kinds.add(k); }).slice(0, 3);
}
/** Whether a task is done after these races. `over`: the weekend is. */
export function taskDone(st: Ultimate, t: Goal, races: Raced[], over: boolean): boolean {
  const [kind] = t.id.split("-"), own = races.filter((r) => r.gender === t.who).map((r) => soloOf(r.results).filter((x) => x.nation === st.me)), sheet = (type: string) => races.filter((r) => r.type === type && r.gender === t.who).flatMap((r) => soloOf(r.results).filter((x) => x.nation === st.me && x.race_seconds !== null));
  if (kind === "top") return own.some((r) => r.some((x) => x.rank <= t.n));
  if (kind === "two") return own.some((r) => count(r, (x) => x.rank <= t.n) >= 2);
  if (kind === "any") return own.some((r) => r.length >= 4 && r.every((x) => x.rank <= t.n));
  if (kind === "clean") return sheet("SP").some((x) => x.total_misses === 0);
  if (kind === "sharp") return sheet("IN").some((x) => x.total_misses <= t.n);
  if (kind === "relay") return races.some((r) => r.results.some((x) => "legs" in x && x.nation === st.me && x.rank <= t.n));
  if (!over) return false;
  if (kind === "rival") return (st.week[st.me] ?? 0) > (st.week[st.rival] ?? 0);
  return 1 + count(Object.values(st.week), (p) => p > (st.week[st.me] ?? 0)) <= t.n;
}

// ---- This season -------------------------------------------------------------

export function drawGoals(st: Ultimate): Goal[] {
  const wc = mine(st).league === "wc", scale = wc ? 2.6 : 1, pay = (n: number) => 50 * round(n * scale / 5);
  const clubs = st.clubs.filter((c) => c.league === mine(st).league), power = (code: string) => sum(sexes.flatMap(([g]) => starters(st, code, g).map((n) => overall(st, n))));
  const own = power(st.me), rank = 1 + count(clubs, (c) => power(c.code) > own), aim = clamp(rank - 2, 1, 9), best = Math.min(...sexes.flatMap(([g]) => expected(st, g)), 40), podiums = best <= 4 ? 10 : best <= 10 ? 4 : best <= 20 ? 2 : 1;
  return [
    { id: "league", text: aim <= MOVES && !wc ? "Win promotion" : aim === 1 ? "Win the World Cup" : `Finish in the top ${aim}`, n: aim <= MOVES && !wc ? MOVES : aim, coins: pay(70), pack: "standard" },
    { id: "podiums", text: podiums === 1 ? "A podium" : `${podiums} podiums`, n: podiums, coins: pay(60) },
    { id: "rivalry", text: "Finish ahead of your rival", n: 0, who: st.rival, coins: pay(50) },
    { id: "star", text: `An athlete in the overall top ${ladder(best * 0.7)}`, n: ladder(best * 0.7), coins: pay(60) },
  ];
}
export function goalNow(st: Ultimate, g: Goal): { done: boolean; now: string } {
  const place = placesOf(st);
  if (g.id === "league") return { done: place.get(st.me)! <= g.n, now: ordinal(place.get(st.me)!) };
  if (g.id === "rivalry") return { done: place.get(st.me)! < (place.get(g.who!) ?? 99), now: "" };
  if (g.id === "podiums") { const n = sum(squadPodiums(st)); return { done: n >= g.n, now: `${n} / ${g.n}` }; }
  const best = Math.min(...sexes.flatMap(([x]) => ranking(st, x).flatMap((l) => st.cards[l.name].club === st.me ? [l.place] : [])), 99);
  return { done: best <= g.n, now: best < 99 ? ordinal(best) : "" };
}
const squadPodiums = (st: Ultimate) => st.races.map((r) => count(r.results, (x) => x.nation === st.me && x.rank <= 3));
/** The overall of the men or women in a league. */
export const ranking = (st: Ultimate, g: Gender, league: League = mine(st).league) => sortBy(Object.entries(st.solo).filter(([n]) => baseOf(st, n).gender === g && st.clubs.some((c) => c.league === league && c.code === st.cards[n].club)), ([, l]) => -l.points, ([, l]) => -l.wins, ([n]) => n).map(([name, l], i) => ({ name, ...l, place: i + 1 }));

// ---- For good ----------------------------------------------------------------

interface Milestone {
  id: string;
  text: string;
  coins?: number;
  pack?: PackKind;
  done: (st: Ultimate) => boolean;
}
const ownBest = (st: Ultimate) => Math.max(0, ...st.races.flatMap((r) => r.results.filter((x) => x.nation === st.me).map((x) => 100 - x.rank)));
const has = (st: Ultimate, rating: number, n = 1) => count(squadOf(st, st.me), (x) => !st.cards[x].loan && Math.round(overall(st, x)) >= rating) >= n;
export const MILESTONES: Milestone[] = [
  { id: "top10", text: "First top 10", coins: 250, done: (st) => ownBest(st) >= 90 },
  { id: "podium", text: "First podium", coins: 500, done: (st) => ownBest(st) >= 97 },
  { id: "win", text: "First win", pack: "standard", done: (st) => ownBest(st) >= 99 },
  { id: "relay", text: "Relay on the podium", coins: 600, done: (st) => st.races.some((r) => r.results.some((x) => "legs" in x && x.nation === st.me && x.rank <= 3)) },
  { id: "giant", text: "Knock a World Cup club out of the cup", coins: 700, done: beatGiant },
  { id: "cup", text: "Win the cup", coins: 3000, done: (st) => cupRun(st, st.me) === "Winner" },
  { id: "silver", text: "Sign a 70", coins: 300, done: (st) => has(st, 70) },
  { id: "gold", text: "Sign an 80", coins: 600, done: (st) => has(st, 80) },
  { id: "plat", text: "Sign a 90", coins: 1500, done: (st) => has(st, 90) },
  { id: "deal", text: "First trade", coins: 200, done: (st) => st.count.trades >= 1 },
  { id: "dealer", text: "Ten trades", pack: "standard", done: (st) => st.count.trades >= 10 },
  { id: "packs", text: "Open 20 packs", pack: "rare", done: (st) => st.count.packs >= 20 },
  { id: "grown", text: "Five upgrades on one card", pack: "standard", done: (st) => squadOf(st, st.me).some((n) => upgradesOf(st.cards[n]) >= 5) },
  { id: "eight", text: "Eight athletes rated 70", pack: "standard", done: (st) => has(st, 70, 8) },
  { id: "up", text: "Reach the World Cup", pack: "rare", done: (st) => mine(st).league === "wc" },
  { id: "wcwin", text: "Win a World Cup race", pack: "rare", done: (st) => mine(st).league === "wc" && ownBest(st) >= 99 },
  { id: "eighty", text: "Eight athletes rated 80", pack: "rare", done: (st) => has(st, 80, 8) },
  { id: "title", text: "Win the World Cup", pack: "ultimate", done: (st) => st.past.some((p) => p.league === "wc" && p.place === 1) },
];
/** Pays for what is new; returns it. */
export function checkMilestones(st: Ultimate): Milestone[] {
  const fresh = MILESTONES.filter((m) => !st.milestones.includes(m.id) && m.done(st));
  for (const m of fresh) {
    st.milestones.push(m.id);
    if (m.coins) { st.coins += m.coins; st.book.goals = (st.book.goals ?? 0) + m.coins; }
    if (m.pack) st.packs.push(m.pack);
  }
  return fresh;
}
