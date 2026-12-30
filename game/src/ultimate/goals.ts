// What the player's club is paid for: three tasks every weekend, goals for the season, and
// milestones that count once in the life of a club.
import { shuffle } from "../core/rng.ts";
import type { Gender } from "../core/types.ts";
import { clamp, count, ordinal, round, sortBy } from "../core/util.ts";
import { raceTitle } from "../race/formats.ts";
import { baseOf, everybody, mine, overall, squadOf, upgradesOf } from "./cards.ts";
import { alive, clubsIn, cupOf, duelOf, groupOf, inKnockout, other, placesOf, powerOf, racesOn, reached } from "./cup.ts";
import { isClean, legsOf, teamsOf } from "./legs.ts";
import { lineupFor, starters } from "./season.ts";
import type { Goal, League, PackKind, Raced, Ultimate } from "./types.ts";

const sexes: [Gender, string][] = [["M", "men"], ["W", "women"]];

// ---- This weekend ------------------------------------------------------------

/** Where the club would finish a relay going by the ratings. */
const rankNow = (st: Ultimate): number => { const own = powerOf(st, st.me); return 1 + count(clubsIn(st, mine(st).league), (c) => powerOf(st, c) > own); };
/** Where its best would be among everyone who starts in this league. */
function expected(st: Ultimate, g: Gender): number {
  const field = clubsIn(st, mine(st).league).flatMap((c) => starters(st, c, g)).map((n) => overall(st, n));
  return 1 + count(field, (x) => x > Math.max(0, ...lineupFor(st, g).map((n) => overall(st, n))));
}
export function drawTasks(st: Ultimate): Goal[] {
  if (!alive(st, st.me)) return [];
  const wc = mine(st).league === "wc", pay = (n: number) => 10 * round(n * (wc ? 3.2 : 1.3)), races = racesOn(st.weekend), all: Goal[] = [], rank = rankNow(st);
  const foe = duelOf(st, st.me), aim = clamp(rank - 2, 1, 9), who = (g: Gender) => g === "M" ? "men" : "women";
  for (const [g] of sexes) {
    all.push({ id: `clean-${g}`, text: `A leg without a miss by one of your ${who(g)}`, n: 0, who: g, coins: pay(15) });
    const n = clamp(round(expected(st, g) / 5 + 1), 1, 5);
    if (!foe) all.push({ id: `leg-${g}`, text: n === 1 ? `The fastest leg by one of your ${who(g)}` : `One of your ${who(g)} in the top ${n} of a leg`, n, who: g, coins: pay(15) });
  }
  all.push({ id: "loops", text: "A relay without a penalty loop", n: 0, coins: pay(14) });
  if (foe) all.push({ id: "sweep", text: `Beat ${st.clubs.find((c) => c.code === other(foe, st.me))!.name} 2\u20130`, n: 0, coins: pay(18) }, { id: "opener", text: "Win the first race", n: 0, coins: pay(14) }, { id: "spares", text: "A relay with at most 6 spare rounds", n: 6, coins: pay(14) });
  else {
    const r = races[Math.floor(st.weekend * 7 + st.season) % races.length];
    all.push({ id: `race-${r.slot}`, text: `${aim === 1 ? "Win" : `Top ${aim} in`} the ${raceTitle(r.type, r.gender).toLowerCase()}`, n: aim, coins: pay(16) }, { id: "clubs", text: `Top ${aim} club of the weekend`, n: aim, coins: pay(18) });
    if (clubsIn(st, mine(st).league).includes(st.rival)) all.push({ id: "rival", text: "Score more than your rival", n: 0, who: st.rival, coins: pay(14) });
    if (st.weekend > 1) all.push({ id: "group", text: "Win a race in your group", n: 1, coins: pay(15) });
  }
  // Never two of a kind
  const kinds = new Set<string>();
  return shuffle(all).filter((t) => { const k = t.id.split("-")[0]; return !kinds.has(k) && !!kinds.add(k); }).slice(0, 3);
}
/** Whether a task is done after these races. `over`: the weekend is. */
export function taskDone(st: Ultimate, t: Goal, races: Raced[], over: boolean): boolean {
  const [kind, slot] = t.id.split("-"), legs = races.flatMap((r) => legsOf(r.results)).filter((l) => l.nation === st.me && (!t.who || baseOf(st, l.name)?.gender === t.who)), own = races.flatMap((r) => teamsOf(r.results).filter((x) => x.nation === st.me));
  if (kind === "clean") return legs.some(isClean);
  if (kind === "leg") return legs.some((l) => l.place <= t.n);
  if (kind === "loops") return own.some((r) => r.penalty_loops === 0 && r.finish_time_abs !== null);
  if (kind === "spares") return own.some((r) => r.extra_rounds <= t.n && r.finish_time_abs !== null);
  if (kind === "race") return races.some((r) => r.slot === +slot && teamsOf(r.results).some((x) => x.nation === st.me && x.rank <= t.n));
  if (kind === "group") { const cup = cupOf(st, mine(st).league)!, group = cup.groups[groupOf(cup, st.me)]; return races.some((r) => teamsOf(r.results).find((x) => group.includes(x.nation))?.nation === st.me); }
  const d = duelOf(st, st.me);
  if (kind === "opener") return d?.races[0]?.winner === st.me;
  if (kind === "sweep") return d?.winner === st.me && d.races.length === 2;
  if (!over) return false;
  if (kind === "rival") return (st.week[st.me] ?? 0) > (st.week[st.rival] ?? 0);
  return 1 + count(Object.values(st.week), (p) => p > (st.week[st.me] ?? 0)) <= t.n;
}

// ---- This season -------------------------------------------------------------

export function drawGoals(st: Ultimate): Goal[] {
  const wc = mine(st).league === "wc", pay = (n: number) => 50 * round(n * (wc ? 3 : 1.2) / 5), rank = rankNow(st), best = Math.min(...sexes.map(([g]) => expected(st, g)));
  const far = rank === 1 && wc ? 4 : rank <= 2 ? 3 : rank <= 5 ? 2 : 1, podiums = rank <= 2 ? 4 : rank <= 5 ? 2 : 1, star = clamp(best <= 3 ? best : best <= 12 ? round(best * 0.8) : 5 * round(best * 0.8 / 5), 1, 30);
  return [
    { id: "league", text: far === 4 ? "Win the World Cup" : far === 3 ? wc ? "Reach the final" : "Reach the final and move up" : far === 2 ? "Reach the semi-finals" : "Get out of the group", n: far, coins: pay(70), pack: "standard" },
    { id: "podiums", text: podiums === 1 ? "A podium in the seeding or the groups" : `${podiums} podiums in the seeding and the groups`, n: podiums, coins: pay(60) },
    { id: "rivalry", text: "Finish ahead of your rival", n: 0, who: st.rival, coins: pay(50) },
    { id: "star", text: star === 1 ? "The best athlete of the season" : `An athlete in the top ${star} of the season`, n: star, coins: pay(60) },
  ];
}
export function goalNow(st: Ultimate, g: Goal): { done: boolean; now: string } {
  if (g.id === "league") return { done: reached(cupOf(st, mine(st).league), st.me) >= g.n, now: "" };
  if (g.id === "rivalry") { const place = placesOf(st); return { done: place.get(st.me)! < (place.get(g.who!) ?? 99), now: "" }; }
  if (g.id === "podiums") { const n = podiumsOf(st); return { done: n >= g.n, now: `${n} / ${g.n}` }; }
  const best = Math.min(...sexes.flatMap(([x]) => ranking(st, x).flatMap((l) => st.cards[l.name].club === st.me ? [l.place] : [])), 99);
  return { done: best <= g.n, now: best < 99 ? ordinal(best) : "" };
}
/** Places in the races with every club in them. */
const placesIn = (st: Ultimate): number[] => st.races.filter((r) => !inKnockout(r.weekend)).flatMap((r) => r.results.filter((x) => x.nation === st.me).map((x) => x.rank));
const podiumsOf = (st: Ultimate): number => count(placesIn(st), (p) => p <= 3);
/** The men or women of a league, by how they did on their legs. */
export const ranking = (st: Ultimate, g: Gender, league: League = mine(st).league) => sortBy(Object.entries(st.solo).filter(([n]) => baseOf(st, n).gender === g && st.clubs.some((c) => c.league === league && c.code === (st.cards[n].club ?? st.market?.lots[n]?.from))), ([, l]) => -l.points, ([, l]) => -l.wins, ([n]) => n).map(([name, l], i) => ({ name, ...l, place: i + 1 }));

// ---- For good ----------------------------------------------------------------

interface Milestone {
  id: string;
  text: string;
  coins?: number;
  pack?: PackKind;
  done: (st: Ultimate) => boolean;
}
const ownBest = (st: Ultimate) => Math.min(99, ...placesIn(st));
const has = (st: Ultimate, rating: number, n = 1) => count(squadOf(st, st.me), (x) => !st.cards[x].loan && Math.round(overall(st, x)) >= rating) >= n;
export const MILESTONES: Milestone[] = [
  { id: "top5", text: "First top 5", coins: 250, done: (st) => ownBest(st) <= 5 },
  { id: "podium", text: "First podium", coins: 500, done: (st) => ownBest(st) <= 3 },
  { id: "win", text: "First win", pack: "standard", done: (st) => ownBest(st) === 1 },
  { id: "leg", text: "First fastest leg", coins: 300, done: (st) => squadOf(st, st.me).some((n) => (st.solo[n]?.wins ?? 0) > 0) },
  { id: "group", text: "Get out of the group", coins: 500, done: (st) => reached(cupOf(st, mine(st).league), st.me) >= 1 },
  { id: "final", text: "Reach a final", coins: 1000, done: (st) => reached(cupOf(st, mine(st).league), st.me) >= 3 },
  { id: "ibu", text: "Win the IBU Cup", pack: "rare", done: (st) => mine(st).league === "ibu" && reached(cupOf(st, "ibu"), st.me) === 4 },
  { id: "silver", text: "Sign a 70", coins: 300, done: (st) => has(st, 70) },
  { id: "gold", text: "Sign an 80", coins: 600, done: (st) => has(st, 80) },
  { id: "plat", text: "Sign a 90", coins: 1500, done: (st) => has(st, 90) },
  { id: "deal", text: "First trade", coins: 200, done: (st) => st.count.trades >= 1 },
  { id: "dealer", text: "Ten trades", pack: "standard", done: (st) => st.count.trades >= 10 },
  { id: "packs", text: "Open 20 packs", pack: "rare", done: (st) => st.count.packs >= 20 },
  { id: "grown", text: "Five upgrades on one card", pack: "standard", done: (st) => everybody(st, st.me).some((n) => upgradesOf(st.cards[n]) >= 5) },
  { id: "eight", text: "Eight athletes rated 70", pack: "standard", done: (st) => has(st, 70, 8) },
  { id: "allstar", text: "Win an all-star race", pack: "standard", done: (st) => !!st.starWins?.some((w) => w.club === st.me) },
  { id: "up", text: "Reach the World Cup", pack: "rare", done: (st) => mine(st).league === "wc" },
  { id: "wcwin", text: "Win a World Cup race", pack: "rare", done: (st) => mine(st).league === "wc" && ownBest(st) === 1 },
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
