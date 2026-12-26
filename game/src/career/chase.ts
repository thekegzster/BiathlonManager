// The chase for the globes, live: in the last rounds, a race in which one of the player's athletes
// can still win something shows the standings as they would be if it ended now. Teams at the edge
// of the World Cup see the line they have to reach instead.
import { ordinal, range, sortBy, surname } from "../core/util.ts";
import { isTeamRace } from "../race/formats.ts";
import { pendingRaces, ROUNDS } from "./calendar.ts";
import { ownSpots } from "./squads.ts";
import { globeTable, pointsFor, standingsKey } from "./standings.ts";
import type { Career, RaceInfo, Standing } from "./types.ts";
import type { Gender } from "../core/types.ts";
import { KEEP_PLACE, PROMOTION_PLACE } from "./world.ts";

const LAST_ROUNDS = 3;
const CATCH_UP = 25; // points a race an athlete can realistically win back
const SMALL_RACES = 2; // a small globe is decided in the last races of its kind
const SAFE = 30;
const AROUND = 12; // places from the line where it still matters

export interface Chase {
  title: string;
  /** The standings before this race. */
  table: Standing[];
  /** Races left that count for it, with this one. */
  left: number;
  /** The place to reach, when it isn't about winning. */
  line: number | null;
  /** Those it is about. */
  names: string[];
}
/** What is at stake for the player in this race, the most important first. */
export function chases(st: Career, info: RaceInfo): Chase[] {
  if (!["World Cup", "IBU Cup"].includes(info.series) || isTeamRace(info.race_type) || info.gender === "X") return [];
  const g = info.gender as Gender, left = pendingRaces(st, info.series).filter((r) => r.gender === g && !isTeamRace(r.race_type)), out: Chase[] = [];
  const overall = st.standings[standingsKey(info)] ?? [], late = info.round > ROUNDS - LAST_ROUNDS;
  const lead = (title: string, table: Standing[], races: number) => {
    const own = table.find((s) => s.nation === st.nation);
    if (!own || table.length < 3 || table[0].points - own.points > CATCH_UP * races) return;
    const foes = table.filter((s, i) => i < 8 && table[0].points - s.points <= CATCH_UP * races);
    if (foes.length > 1 || own.rank > 1) out.push({ title, table, left: races, line: null, names: foes.map((s) => s.fullName) });
  };
  if (late) lead(info.series === "World Cup" ? "Overall globe" : "IBU Cup overall", overall, left.length);
  const small = info.series === "World Cup" ? globeTable(st, info) : null, same = small ? left.filter((r) => small.types.includes(r.race_type)).length : 0;
  if (small && same > 0 && same <= SMALL_RACES) lead(`${small.globe} globe`, small.table, same);
  const line = info.series === "IBU Cup" && ownSpots(st, g) === 0 ? PROMOTION_PLACE : info.series === "World Cup" && ownSpots(st, g) === 1 ? KEEP_PLACE : null;
  const best = overall.find((s) => s.nation === st.nation);
  if (late && !out.length && line && best && Math.abs(best.rank - line) <= AROUND) {
    out.push({ title: "World Cup spot", table: overall, left: left.length, line, names: overall.filter((s) => s.nation === st.nation || Math.abs(s.rank - line) <= AROUND).map((s) => s.fullName) });
  }
  // A globe that goes to somebody today comes first
  return sortBy(out, (c) => c.left === 1 ? 0 : 1);
}

export interface ChaseLine extends Standing {
  /** Points from this race, as it stands. */
  won: number;
  /** Places gained since the start. */
  up: number;
}
/** The standings if the race ended now. `places`: where everyone in it is. */
export function liveTable({ table, names }: Chase, places: ReadonlyMap<string, number>): ChaseLine[] {
  const about = new Set(names), lines = table.map((s) => {
    const won = about.has(s.fullName) ? pointsFor(places.get(s.fullName) ?? Infinity) : 0;
    return { ...s, won, points: s.points + won };
  });
  return sortBy(lines, (s) => -s.points, (s) => -s.wins, (s) => s.rank).map((s, i) => ({ ...s, rank: i + 1, up: s.rank - (i + 1) }));
}
/** The lines worth showing: the front, or those around the line, and the player's best. */
export function chaseLines(chase: Chase, live: ChaseLine[], nation: string): ChaseLine[] {
  const own = live.find((s) => s.nation === nation && chase.names.includes(s.fullName)), { line } = chase;
  if (line === null) return live.filter((s) => s.rank <= 3 || s === own);
  return live.filter((s) => (s.rank >= line - 1 && s.rank <= line + 1) || s === own);
}

/** The worst place in this race that is enough for the lead as things stand; 0 if not even a win is, Infinity if any is. */
export function placeNeeded(chase: Chase, live: ChaseLine[], name: string): number {
  const me = chase.table.find((s) => s.fullName === name), best = Math.max(...live.filter((s) => s.fullName !== name).map((s) => s.points));
  if (!me) return 0;
  if (me.points > best) return Infinity;
  return range(40, 1).findLast((p) => me.points + pointsFor(p) > best) ?? 0;
}
/** What the coach should know before sending them after somebody. */
export function stakes(chase: Chase, live: ChaseLine[], name: string): string {
  if (chase.line !== null || !chase.names.includes(name)) return "";
  const place = placeNeeded(chase, live, name), foe = live.find((s) => s.fullName !== name)!, last = chase.left === 1, what = last ? "the globe" : "the lead";
  if (place === 0) return `Needs ${surname(foe.fullName)} to slip`;
  if (place > SAFE) return last ? "The globe is safe" : ""; // far ahead
  return place === 1 ? `Only a win is enough for ${what}` : `${ordinal(place)} is enough for ${what}`;
}
/** Whom an athlete is up against: the leader, or the one chasing them. Teammates are left alone. */
export function chaseFoe(chase: Chase, name: string): string {
  if (chase.line !== null || !chase.names.includes(name)) return "";
  const nation = chase.table.find((s) => s.fullName === name)!.nation, foe = chase.table.find((s) => s.fullName !== name);
  return foe && foe.nation !== nation ? foe.fullName : "";
}
