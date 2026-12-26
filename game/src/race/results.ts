// Final results. They are stored in saves, so the names stay as they are.
import { count, formatGap, groupBy, sortBy, sum } from "../core/util.ts";
import { isTeamRace } from "./formats.ts";
import { lappedAt } from "./lapping.ts";
import type { Race, RaceEvent, SeedLine } from "./simulate.ts";

export interface SoloResult {
  rank: number;
  /** Start number; not in older saves. */
  bib?: number;
  nation: string;
  fullName: string;
  /** Misses stage by stage, like "0+1+0+2". */
  shooting: string;
  total_misses: number;
  /** "LAP" for those who were lapped; they have no times. */
  gap: string;
  race_seconds: number | null;
  ski_seconds: number | null;
}
export interface LegResult {
  fullName: string;
  /** Penalty loops + spare rounds, stage by stage. */
  shooting: string;
  /** Behind the leaders at the handover. */
  gap: string;
}
export interface TeamResult {
  rank: number;
  /** Start number; not in older saves. */
  bib?: number;
  nation: string;
  shooting: string;
  penalty_loops: number;
  extra_rounds: number;
  gap: string;
  finish_time_abs: number | null;
  legs: LegResult[];
}
export type Result = SoloResult | TeamResult;

export const spares = (e: RaceEvent): number => Math.max(0, (e.shotTimes?.length ?? 0) - 5);

const shoots = (events: RaceEvent[]) => events.filter((e) => e.checkpointType === "SHOOT");

function legResults(events: RaceEvent[]): Map<string, LegResult[]> {
  const out = new Map<string, LegResult[]>();
  for (const [, inLeg] of [...groupBy(events, (e) => e.leg!)].sort(([a], [b]) => a - b)) {
    const teams = [...groupBy(inLeg, (e) => e.nation)].map(([nation, own]) => {
      const home = own.find((e) => e.isFinish);
      return { nation, own, time: home ? home.tEnd : null };
    });
    const times = teams.flatMap((t) => t.time ?? []), best = Math.min(...times);
    for (const { nation, own, time } of teams) {
      const line: LegResult = {
        fullName: own[0].fullName,
        shooting: shoots(own).map((e) => `${e.misses}+${spares(e)}`).join("  "),
        gap: time === null ? "LAP" : formatGap(1 + count(times, (t) => t < time), time - best),
      };
      out.set(nation, [...out.get(nation) ?? [], line]);
    }
  }
  return out;
}

/**
 * One line per athlete, or per nation for relays. In a pursuit, places are decided by who
 * crosses the line first, so the start gap counts. Whoever was lapped comes after those who
 * finished, by how far they got.
 */
export function computeResults({ events, engine }: Race, raceType: string, isPursuit = false): Result[] {
  const team = isTeamRace(raceType), out = lappedAt(events), legs = team ? legResults(events) : null;
  const lines = [...groupBy(events, (e) => e.id)].map(([id, own]) => {
    const far = own.reduce<RaceEvent | null>((f, e) => !e.lapped && e.checkpointIndex > (f?.checkpointIndex ?? 0) ? e : f, null);
    const home = out.has(id) ? null : far!;
    return { own, time: home ? home.tEnd - (team || isPursuit ? 0 : home.startOffset) : null, far: far?.checkpointIndex ?? 0, farAt: far?.tEnd ?? Infinity };
  });
  const ranked = sortBy(lines, (l) => l.time, (l) => -l.far, (l) => l.farAt), best = ranked[0]?.time ?? 0;

  return ranked.map(({ own, time }, i): Result => {
    const rank = i + 1, { nation, fullName, id } = own[0], bib = engine.bibs?.[id], gap = time === null ? "LAP" : formatGap(rank, time - best), shot = shoots(own);
    const misses = sum(shot.map((e) => e.misses!));
    if (team) {
      const extra = sum(shot.map(spares));
      return { rank, bib, nation, shooting: `${misses}+${extra}`, penalty_loops: misses, extra_rounds: extra, gap, finish_time_abs: time, legs: legs!.get(nation)! };
    }
    const ski = sum(own.filter((e) => e.checkpointType !== "SHOOT").map((e) => e.segmentSeconds));
    return { rank, bib, nation, fullName, shooting: shot.map((e) => e.misses).join("+"), total_misses: misses, gap, race_seconds: time, ski_seconds: time === null ? null : ski };
  });
}

/** Top 60 of a sprint: the pursuit field and its start gaps. */
export const sprintTop60 = (results: SoloResult[]): SeedLine[] =>
  sortBy(results, (r) => r.rank).slice(0, 60).map(({ fullName, rank, race_seconds }) => ({ fullName, rank, race_seconds: race_seconds! }));
