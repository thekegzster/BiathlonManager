// The season of a league. Four seeding races for all twelve clubs; three groups of four, where a
// race counts by the order within the group; then a knockout, best of three. Clubs share the
// races of a round: what counts is only who is ahead of whom.
import { shuffle } from "../core/rng.ts";
import type { Gender, RaceType } from "../core/types.ts";
import { sortBy, sum } from "../core/util.ts";
import type { Result } from "../race/results.ts";
import { overall } from "./cards.ts";
import { secondsOf, teamsOf } from "./legs.ts";
import { starters } from "./season.ts";
import type { Cup, Duel, League, PackKind, Ultimate } from "./types.ts";

export const STAGES = ["Seeding", "Groups", "Quarter-finals", "Semi-finals", "Final"];
/** Which of them a weekend belongs to. */
export const stageOf = (weekend: number): number => weekend <= 1 ? 0 : weekend <= 3 ? 1 : weekend - 2;
export const KNOCKOUT = 4; // the first weekend of it
export const inKnockout = (weekend: number): boolean => weekend >= KNOCKOUT;

export interface Slot {
  type: RaceType;
  gender: Gender | "X";
  slot: number;
}
const men = { type: "RL", gender: "M" } as const, women = { type: "RL", gender: "W" } as const, mixed = { type: "MX", gender: "X" } as const, single = { type: "SMX", gender: "X" } as const;
const PROGRAMME: Omit<Slot, "slot">[][] = [[men, women, mixed, single], [women, mixed], [men, single], [men, women, single], [women, men, single], [men, women, single]];
/** In the knockout the third race is only run where it stands 1-1. */
export const racesOn = (weekend: number): Slot[] => (PROGRAMME[weekend - 1] ?? []).map((r, slot) => ({ ...r, slot }));

export const SEED_POINTS = [15, 12, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1];
const GROUP_POINTS = [3, 2, 1, 0];
export const GROUP_NAMES = ["A", "B", "C"];
const THROUGH = 2, BEST_THIRDS = 2;

export const cupOf = (st: Ultimate, league: League): Cup | undefined => st.cups?.[league];
const has = (code: string) => (d: Duel) => d.a === code || d.b === code;
export const other = (d: Duel, code: string): string => d.a === code ? d.b : d.a;
export const winsIn = (d: Duel, code: string): number => d.races.filter((r) => r.winner === code).length;
export const clubsIn = (st: Ultimate, league: League): string[] => st.clubs.filter((c) => c.league === league).map((c) => c.code);
/** The duel of a club this weekend. */
export const duelOf = (st: Ultimate, code: string, weekend = st.weekend): Duel | undefined => {
  const { league } = st.clubs.find((c) => c.code === code)!;
  return inKnockout(weekend) ? cupOf(st, league)?.rounds[weekend - KNOCKOUT]?.find(has(code)) : undefined;
};
/** Who is on the start line. */
export function fieldOf(st: Ultimate, league: League, r: Slot): string[] {
  if (!inKnockout(st.weekend)) return clubsIn(st, league);
  const duels = cupOf(st, league)?.rounds[st.weekend - KNOCKOUT] ?? [];
  return (r.slot === 2 ? duels.filter((d) => !d.winner) : duels).flatMap((d) => [d.a, d.b]);
}

// ---- Where everybody stands --------------------------------------------------

export function groupTable(cup: Cup, group: number): string[] {
  return sortBy(cup.groups[group], (c) => -(cup.points[c] ?? 0), (c) => -(cup.wins[c] ?? 0), (c) => cup.seeds.indexOf(c));
}
export const groupOf = (cup: Cup, code: string): number => cup.groups.findIndex((g) => g.includes(code));
/** Everybody by how the groups went: winners, seconds, thirds. */
const byGroups = (cup: Cup): string[] => {
  const place = new Map(cup.groups.flatMap((_, i) => groupTable(cup, i).map((c, p) => [c, p] as const)));
  return sortBy(cup.seeds, (c) => place.get(c)!, (c) => -(cup.points[c] ?? 0), (c) => -(cup.wins[c] ?? 0), (c) => cup.seeds.indexOf(c));
};
/** The eight who go on, or would if the groups ended now. */
export const goingOn = (cup: Cup): string[] => byGroups(cup).slice(0, cup.groups.length * THROUGH + BEST_THIRDS);
/** How far a club came: 1 quarter-final, 2 semi-final, 3 final, 4 won it. */
export function reached(cup: Cup | undefined, code: string): number {
  if (!cup) return 0;
  const [quarter, semi, last] = cup.rounds;
  if (last?.[0].winner === code) return 4;
  return last && has(code)(last[0]) ? 3 : semi?.some(has(code)) ? 2 : quarter?.some(has(code)) ? 1 : 0;
}
/** The places of a league as they are now: by the seeding races, then by the groups and the knockout. */
export function placesOf(st: Ultimate, league: League = st.clubs.find((c) => c.code === st.me)!.league): Map<string, number> {
  const cup = cupOf(st, league), clubs = clubsIn(st, league);
  if (!cup) {
    const strength = new Map(clubs.map((c) => [c, powerOf(st, c)]));
    return new Map(sortBy(clubs, (c) => -(st.table[c] ?? 0), (c) => -strength.get(c)!).map((c, i) => [c, i + 1]));
  }
  const bronze = cup.rounds[2]?.[1]?.winner, order = byGroups(cup);
  return new Map(sortBy(order, (c) => -reached(cup, c), (c) => c === bronze ? 0 : 1, (c) => order.indexOf(c)).map((c, i) => [c, i + 1]));
}
/** How strong a club is in relays: its four best of each. */
export const powerOf = (st: Ultimate, code: string): number => sum((["M", "W"] as const).flatMap((g) => starters(st, code, g).map((n) => overall(st, n))));
/** Whether a club still has something to race for. */
export const alive = (st: Ultimate, code: string): boolean => {
  const { league } = st.clubs.find((c) => c.code === code)!;
  return st.weekend < KNOCKOUT || st.weekend <= 6 && !!cupOf(st, league)?.rounds[st.weekend - KNOCKOUT]?.some(has(code));
};
export function runOf(st: Ultimate, code: string): string {
  const { league } = st.clubs.find((c) => c.code === code)!, cup = cupOf(st, league), far = reached(cup, code), third = cup?.rounds[2]?.[1];
  return far === 4 ? "Winner" : far === 3 ? "Final" : third?.winner ? third.winner === code ? "Third" : third.a === code || third.b === code ? "Fourth" : far ? "Quarter-final" : "Groups" : ["Groups", "Quarter-final", "Semi-final"][far];
}

// ---- What a race does --------------------------------------------------------

/** Books a race for the season of a league: seeding points, group points, or a win in a duel. */
export function bookRace(st: Ultimate, league: League, r: { type: string; gender: string }, results: Result[]): void {
  const teams = teamsOf(results), rank = new Map(teams.map((t) => [t.nation, t.rank])), cup = cupOf(st, league);
  for (const t of teams) if (!inKnockout(st.weekend)) st.week[t.nation] = (st.week[t.nation] ?? 0) + (SEED_POINTS[t.rank - 1] ?? 0);
  if (stageOf(st.weekend) === 0) for (const t of teams) st.table[t.nation] = (st.table[t.nation] ?? 0) + (SEED_POINTS[t.rank - 1] ?? 0);
  else if (cup && !inKnockout(st.weekend)) for (const group of cup.groups) {
    sortBy(group, (c) => rank.get(c) ?? 99).forEach((c, i) => {
      cup.points[c] = (cup.points[c] ?? 0) + GROUP_POINTS[i];
      if (i === 0) cup.wins[c] = (cup.wins[c] ?? 0) + 1;
    });
  }
  else if (cup) for (const d of cup.rounds[st.weekend - KNOCKOUT]) {
    if (d.winner || !rank.has(d.a) || !rank.has(d.b)) continue;
    const winner = rank.get(d.a)! < rank.get(d.b)! ? d.a : d.b, [won, lost] = [winner, other(d, winner)].map((c) => secondsOf(teams.find((t) => t.nation === c)!.gap));
    d.races.push({ type: r.type, gender: r.gender, winner, gap: won === null || lost === null ? null : Math.max(0, lost - won) });
    if (winsIn(d, winner) === 2) d.winner = winner;
  }
}
const duel = (a: string, b: string): Duel => ({ a, b, races: [] });
/** After the last race of a weekend: the draw, or who meets whom next. */
export function moveOn(st: Ultimate, league: League): void {
  if (st.weekend === 1) {
    const seeds = [...placesOf(st, league).keys()], pots = [0, 3, 6, 9].map((i) => i ? shuffle(seeds.slice(i, i + 3)) : seeds.slice(0, 3));
    st.cups = { ...st.cups, [league]: { seeds, groups: [0, 1, 2].map((g) => pots.map((p) => p[g])), points: {}, wins: {}, rounds: [] } };
    return;
  }
  const cup = cupOf(st, league)!;
  if (st.weekend === 3) {
    // The best meets the last who came through, but nobody from its own group
    const q = goingOn(cup), g = (i: number) => groupOf(cup, q[i]);
    if (g(0) === g(7) || g(1) === g(6)) [q[6], q[7]] = [q[7], q[6]];
    if (g(2) === g(5)) [q[4], q[5]] = [q[5], q[4]];
    cup.rounds.push([duel(q[0], q[7]), duel(q[3], q[4]), duel(q[1], q[6]), duel(q[2], q[5])]);
  } else if (st.weekend === 4 || st.weekend === 5) {
    const last = cup.rounds.at(-1)!, pairs = (of: (d: Duel) => string) => last.flatMap((d, i) => i % 2 ? [] : [duel(of(d), of(last[i + 1]))]);
    cup.rounds.push(st.weekend === 4 ? pairs((d) => d.winner!) : [...pairs((d) => d.winner!), ...pairs((d) => other(d, d.winner!))]);
  }
}
/** The duels as far as they can be known: sides are missing while nobody knows who it will be. */
export type Side = Partial<Duel>;
export function bracket(cup: Cup): Side[][] {
  const [quarter = [{}, {}, {}, {}], semi, last] = cup.rounds as Side[][], next = (from: Side[]) => from.flatMap((d, i) => i % 2 ? [] : [{ a: d.winner, b: from[i + 1].winner }]);
  const s = semi ?? next(quarter), lost = (d: Side) => d.winner && (d.a === d.winner ? d.b : d.a);
  return [quarter, s, last ?? [...next(s), { a: lost(s[0]), b: lost(s[1]) }]];
}

// ---- What it pays ------------------------------------------------------------

export const PAY: Record<League, { base: number; seed: number; point: number; duel: { coins: number; pack?: PackKind }[]; bronze: number; home: number; promotion: number }> = {
  ibu: { base: 750, seed: 45, point: 70, duel: [{ coins: 600, pack: "standard" }, { coins: 900, pack: "standard" }, { coins: 1500, pack: "rare" }], bronze: 400, home: 240, promotion: 1500 },
  wc: { base: 2300, seed: 150, point: 250, duel: [{ coins: 2400, pack: "standard" }, { coins: 3600, pack: "rare" }, { coins: 6500, pack: "ultimate" }], bronze: 1500, home: 700, promotion: 0 },
};
/** What winning the duel of this weekend is worth. */
export const duelPrize = (st: Ultimate, code: string): { coins: number; pack?: PackKind } => {
  const { league } = st.clubs.find((c) => c.code === code)!, round = st.weekend - KNOCKOUT;
  return round === 2 && cupOf(st, league)?.rounds[2]?.[1] === duelOf(st, code) ? { coins: PAY[league].bronze } : PAY[league].duel[round];
};
