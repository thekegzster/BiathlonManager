// What a team can expect from the season ahead: the whole calendar played through many times with
// a much simpler race than the real one (ski speed, misses and a good or a bad day). The federation
// uses it to set goals of the right difficulty.
import type { Athlete, Gender, Nation, RaceType } from "../core/types.ts";
import { binomial, normal } from "../core/rng.ts";
import { count, groupBy, mean, range, sortBy, sum, top } from "../core/util.ts";
import { fieldCap, FORMATS, isMassStart, isTeamRace, relayLegs } from "../race/formats.ts";
import { IBU_SPOTS, worldCupTeam } from "../race/startlists.ts";
import { CHAMPS } from "./calendar.ts";
import { CHAMPS_SPOTS, GENDERS } from "./squads.ts";
import { NATION_BEST, nationPoints, pointsFor, relayPoints } from "./standings.ts";
import type { CalendarRace, Career } from "./types.ts";

export const OUTLOOK_RUNS = 150;
const DAY_SPREAD = 0.018; // share of ski time, race to race
const SEASON_SPREAD = 0.011; // share of ski time, all season
const RELAY_SPREAD = 0.011; // share of a relay team's time
const OUTLOOK_MISSES = 1.05; // misses compared with the athletes' hit rates

export interface Finish {
  run: number;
  series: string;
  round: number;
  race_type: string;
  gender: string;
  /** Null for a relay team. */
  fullName: string | null;
  rank: number;
  misses: number | null;
}
export interface OverallPlace {
  run: number;
  series: string;
  gender: string;
  fullName: string;
  rank: number;
}
/** One or many seasons of the player's nation. */
export interface Season {
  runs: number;
  finishes: Finish[];
  overall: OverallPlace[];
  /** The IBU Cup as if every nation sent a full team. */
  full?: Pick<Season, "finishes" | "overall">;
  /** World Cup points of every nation, by run. */
  nations: Map<string, number[]>;
  /** The nation's place in the Nations Cup, by run. */
  cup: number[];
  /** Nations Cup points each nation can expect. */
  expected?: Map<string, Record<"all" | "men" | "women", number>>;
}

/** Places of these values, 1 = lowest; the first of two equal ones comes first. Called very often. */
function ranksOf(values: readonly number[]): number[] {
  const n = values.length, sorted = Float64Array.from(values, (x) => x + 0).sort(), next = new Map<number, number>();
  for (let i = n - 1; i >= 0; i--) next.set(sorted[i], i + 1);
  const out = Array<number>(n);
  for (let i = 0; i < n; i++) {
    const rank = next.get(values[i])!;
    out[i] = rank;
    next.set(values[i], rank + 1);
  }
  return out;
}

/** Who races where if every nation enters its best, in the order of their ratings. The player's nation (`own`) may send anybody. `full`: every nation has all the places there can be in the IBU Cup. */
export function outlookField<T extends Athlete>(athletes: readonly T[], nations: Nation[], series: string, own = "", full = false): T[] {
  const nationOf = new Map(nations.map((n) => [n.nat + n.gender, n])), fields = new Set<T>();
  for (const [team, all] of groupBy(athletes, (a) => a.nation + a.gender)) {
    const { wc_spots: places, spots, holder } = nationOf.get(team) ?? { wc_spots: 0, spots: 0 }, best = sortBy(all, (a) => a.fullName === holder && series !== CHAMPS ? 0 : 1, (a) => -a.overall_rating), wc = all[0].nation === own ? places : worldCupTeam(best, places, holder).length;
    const [from, to] = series === "World Cup" ? [0, wc] : series === "IBU Cup" ? [wc, wc + (full || all[0].nation === own ? IBU_SPOTS : Math.min(IBU_SPOTS, spots))] : [0, Math.max(2, Math.min(CHAMPS_SPOTS, places))];
    for (const a of best.slice(from, to)) fields.add(a);
  }
  return athletes.filter((a) => fields.has(a));
}

/** Points of a nation: its best few count. */
function bestSum(own: number[], ranks: number[]): number {
  const points = own.map((i) => nationPoints(ranks[i]));
  return sum(points.length > NATION_BEST ? points.sort((a, b) => b - a).slice(0, NATION_BEST) : points);
}
export function seasonOutlook(st: Career, runs = OUTLOOK_RUNS): Season {
  const { nation } = st, { nations, athletes } = st.world, all = { finishes: [] as Finish[], overall: [] as OverallPlace[] }, out: Season = { full: all, runs, finishes: [], overall: [], nations: new Map(), cup: [] };
  const points = (table: Map<string, number[]>, n: string) => {
    if (!table.has(n)) table.set(n, Array(runs).fill(0));
    return table.get(n)!;
  };
  const cup = new Map(nations.map((n) => [n.nat, Array<number>(runs).fill(0)])), parts = new Map(nations.map((n) => [n.nat, { all: 0, men: 0, women: 0 }]));

  for (const g of GENDERS) {
    for (const [series, full] of [["World Cup", false], ["IBU Cup", false], [CHAMPS, false], ["IBU Cup", true]] as const) {
      const to = full ? all : out, field = outlookField(athletes, nations, series, nation, full).filter((a) => a.gender === g), mine = range(field.length).filter((i) => field[i].nation === nation);
      const races = sortBy(st.calendar.races.filter((r) => r.series === series && r.gender === g && !isTeamRace(r.race_type)), (r) => r.round, (r) => r.race_no);
      if (!races.length || (!mine.length && series === "IBU Cup")) continue;
      const teams = [...groupBy(range(field.length), (i) => field[i].nation)];
      const plan = races.map((r) => {
        const type = r.race_type as RaceType, format = FORMATS[type], prone = 5 * count(format.shoots, (s) => s === "prone");
        return { r, type, penalty: format.penalty, prone, stand: 5 * format.shoots.length - prone, ski: field.map((a) => 3600 * format.skiKm[g] * format.laps / a.skiSpeedKPH) };
      });
      for (let run = 0; run < runs; run++) {
        const form = field.map(() => normal(0, SEASON_SPREAD)), total = field.map(() => 0);
        let sprint: number[] = [];
        for (const { r, type, penalty, prone, stand, ski } of plan) {
          const misses = field.map((a) => binomial(prone, OUTLOOK_MISSES * (1 - a.prone)) + binomial(stand, OUTLOOK_MISSES * (1 - a.stand)));
          let time = ski.map((t, i) => t * (1 + form[i] + normal(0, DAY_SPREAD)) + misses[i] * penalty);
          let out_: boolean[] | null = null;
          if (type === "PU") {
            time = time.map((t, i) => t + sprint[i]);
            out_ = ranksOf(sprint).map((p) => p > 60);
          } else if (isMassStart(type)) out_ = ranksOf(total.map((p, i) => -p - field[i].overall_rating / 1000)).map((p) => p > fieldCap(type));
          if (out_) time = time.map((t, i) => out_![i] ? Infinity : t);
          if (type === "SP") sprint = time;
          const ranks = ranksOf(time).map((p, i) => out_?.[i] ? NaN : p);
          if (series !== CHAMPS) ranks.forEach((p, i) => { total[i] += pointsFor(p); });
          if (series !== "IBU Cup") {
            for (const [n, own] of teams) {
              const table = cup.get(n), won = bestSum(own, ranks);
              if (!table) continue;
              table[run] += won;
              parts.get(n)![g === "M" ? "men" : "women"] += won / runs;
            }
          }
          for (const i of mine) {
            if (ranks[i] > 0) to.finishes.push({ run, series, round: r.round, race_type: type, gender: g, fullName: field[i].fullName, rank: ranks[i], misses: misses[i] });
          }
        }
        if (series === CHAMPS) continue;
        if (series === "World Cup") field.forEach((a, i) => { points(out.nations, a.nation)[run] += total[i]; });
        const places = ranksOf(total.map((p) => -p));
        for (const i of mine) if (total[i] > 0) to.overall.push({ run, series, gender: g, fullName: field[i].fullName, rank: places[i] });
      }
    }
  }
  for (const r of st.calendar.races.filter((r) => isTeamRace(r.race_type))) outlookRelay(st, r, runs, cup, out.finishes);
  for (const n of nations) points(out.nations, n.nat);
  for (const [n, part] of parts) part.all = mean(cup.get(n)!);
  out.expected = parts;
  const tables = [...cup.entries()], own = tables.findIndex(([n]) => n === nation);
  out.cup = range(runs).map((run) => ranksOf(tables.map(([, p]) => -p[run]))[own]);
  return out;
}

function outlookRelay(st: Career, race: CalendarRace, runs: number, cup: Map<string, number[]>, finishes: Finish[]): void {
  const { series, round, race_type, gender } = race, legs = relayLegs(race_type, gender === "X" ? "M" : gender as Gender), size = sum(legs.map(([, n]) => n));
  const { nations, athletes } = st.world, strong = new Set(nations.filter((n) => n.wc_spots > 1).map((n) => n.nat + n.gender));
  const pool = series === "IBU Cup" ? outlookField(athletes, nations, series, st.nation) : athletes.filter((a) => strong.has(a.nation + a.gender) || (race_type === "SMX" && series === "World Cup" && nations.some((n) => n.nat === a.nation && n.wc_spots > 0)));
  const teams = [...groupBy(pool, (a) => a.nation)].map(([nation, own]) => ({ nation, all: legs.flatMap(([g, n]) => top(own.filter((a) => a.gender === g), n, (a) => a.overall_rating)) }))
    .filter((t) => t.all.length === size).map((t) => ({ nation: t.nation, seconds: mean(t.all.map((a) => 3600 * 7.5 / a.skiSpeedKPH + 25 * 1.2 * 5 * (2 - a.prone - a.stand))) }));
  for (let run = 0; run < runs; run++) {
    ranksOf(teams.map((t) => t.seconds * (1 + normal(0, RELAY_SPREAD)))).forEach((rank, i) => {
      const table = cup.get(teams[i].nation);
      if (series !== "IBU Cup" && table) table[run] += relayPoints(rank);
      if (teams[i].nation === st.nation) finishes.push({ run, series, round, race_type, gender, fullName: null, rank, misses: null });
    });
  }
}
