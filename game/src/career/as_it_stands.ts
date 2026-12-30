// What a race would change if it ended now. From the middle of the season there is one line about
// the closest thing in reach: a globe, a World Cup spot, a place among the best three, ten or 25, or
// one in the Nations Cup.
import { count, groupBy, sortBy, sum } from "../core/util.ts";
import type { Gender } from "../core/types.ts";
import { isTeamRace } from "../race/formats.ts";
import type { RaceEvent } from "../race/simulate.ts";
import { ROUNDS } from "./calendar.ts";
import { ownSpots } from "./squads.ts";
import { countsForNations, globeTable, NATION_BEST, nationPoints, nationsCup, pointsFor, relayPoints, standingsKey } from "./standings.ts";
import type { Career, RaceInfo } from "./types.ts";
import { KEEP_PLACE, PROMOTION_PLACE } from "./world.ts";

const MIDDLE = Math.ceil(ROUNDS / 2);
const CLOSE = { globe: 40, podium: 25, spot: 25, top: 15, nations: 40, nations_relay: 90 }; // points one race can turn round

type Kind = "people" | "teams" | "nations";
interface Line { id: string; nation: string; points: number }
export interface AtStake {
  /** "the overall", "the Nations Cup". */
  what: string;
  kind: Kind;
  /** Whom it is about: an athlete, or the player's nation. */
  who: string;
  /** Between this place and the next one down. */
  line: number;
  /** The place before this race. */
  before: number;
  /** A World Cup spot for the nation depends on it. */
  spot: boolean;
  table: Line[];
}
/** A place to reach or keep, how close it has to be, and how much it matters (0 is the most). */
type Prize = [line: number, close: number, rank: number];
/** The one worth showing in this race, or null. `starters`: who is in it. */
export function atStake(st: Career, info: RaceInfo, starters: ReadonlySet<string>): AtStake | null {
  const relay = isTeamRace(info.race_type), found: (AtStake & { rank: number; gap: number })[] = [];
  const look = (what: string, kind: Kind, table: Line[], prizes: Prize[], spotOf = "") => {
    table.forEach((own, i) => {
      if (own.nation !== st.nation || own.points <= 0 || (kind === "people" && !starters.has(own.id)) || (spotOf && own.id !== spotOf)) return;
      for (const [line, close, rank] of prizes) {
        const other = table[i < line ? line : line - 1], gap = other ? Math.abs(own.points - other.points) : Infinity;
        // Nothing to win from somebody of the own team
        if (gap <= close && other.nation !== own.nation) found.push({ what, kind, who: own.id, line, before: i + 1, table, spot: !!spotOf, rank, gap });
      }
    });
  };
  if (info.round >= MIDDLE && ["World Cup", "IBU Cup"].includes(info.series)) {
    const top = info.series === "World Cup", what = relay ? "the relays" : top ? "the overall" : "the IBU Cup";
    const all = (st.standings[standingsKey(info)] ?? []).map((s) => ({ id: s.fullName || s.nation, nation: s.nation, points: s.points }));
    look(what, relay ? "teams" : "people", all, [[1, CLOSE.globe, 0], [3, CLOSE.podium, 3], ...top && !relay ? [[10, CLOSE.top, 5], [25, CLOSE.top, 6]] as Prize[] : []]);
    const small = top && !relay ? globeTable(st, info) : null;
    if (small && small.table.some((s) => s.starts > 1)) look(`the ${small.globe.toLowerCase()} globe`, "people", small.table.map((s) => ({ id: s.fullName, nation: s.nation, points: s.points })), [[1, CLOSE.globe, 1]]);
    // Only the best athlete of a nation can win or lose its place
    const spots = relay ? null : ownSpots(st, info.gender as Gender), line = !top && spots === 0 ? PROMOTION_PLACE : top && spots === 1 ? KEEP_PLACE : null, best = all.find((s) => s.nation === st.nation);
    if (line && best) look(what, "people", all, [[line, CLOSE.spot, 2]], best.id);
  }
  if (countsForNations(info.series) && st.week >= MIDDLE) {
    const table = nationsCup(st.history).map((n) => ({ id: n.nation, nation: n.nation, points: n.points })), i = table.findIndex((n) => n.id === st.nation), close = relay ? CLOSE.nations_relay : CLOSE.nations;
    // The next one up, or the next one down
    if (i >= 0) look("the Nations Cup", "nations", table, i ? [[i, close, 4], [i + 1, close, 4]] : [[1, close, 4]]);
  }
  return sortBy(found, (x) => x.rank, (x) => x.gap)[0] ?? null;
}

export interface Stands {
  who: string;
  what: string;
  place: number;
  /** Places won since the start of the race. */
  up: number;
  /** Points ahead of `foe`, or behind when negative. */
  ahead: number;
  foe: string;
}
/** `places`: of everyone in the race now, as athlete or nation, best first. */
export function asItStands({ what, kind, who, line, before, table }: AtStake, places: readonly { id: string; nation: string; place: number }[]): Stands | null {
  const won = new Map<string, number>(), relay = places.length > 0 && places[0].id === places[0].nation;
  if (kind === "nations") for (const [nation, own] of groupBy(places, (p) => p.nation)) won.set(nation, relay ? relayPoints(own[0].place) : sum(own.slice(0, NATION_BEST).map((p) => nationPoints(p.place))));
  else for (const p of places) won.set(p.id, pointsFor(p.place));
  const live = sortBy(table.map((s, i) => ({ id: s.id, points: s.points + (won.get(s.id) ?? 0), i })), (s) => -s.points, (s) => s.i), at = live.findIndex((s) => s.id === who), foe = live[at < line ? line : line - 1];
  return foe ? { who, what, place: at + 1, up: before - (at + 1), ahead: live[at].points - foe.points, foe: foe.id } : null;
}

const SOME = 5; // so many must have come by before a place there says something
const USUAL = 10; // with so many, a place says as much as the rating
/**
 * Against the clock: where everybody is heading. Whoever is third of ten at a checkpoint won't be
 * third of ninety; whoever hasn't been anywhere yet is expected where their rating puts them.
 * With everyone home these are the real places. `sure`: those who have been somewhere already.
 */
export function onCourseFor(events: readonly RaceEvent[], rating: (name: string) => number, t: number): { all: { id: string; nation: string; place: number }[]; sure: Set<string> } {
  const last = new Map<string, RaceEvent>(), times = new Map<number, number[]>(), nations = new Map<string, string>();
  for (const e of events) {
    nations.set(e.fullName, e.nation);
    if (e.tEnd > t) continue;
    if ((last.get(e.fullName)?.checkpointIndex ?? 0) < e.checkpointIndex) last.set(e.fullName, e);
    const own = times.get(e.checkpointIndex);
    if (own) own.push(e.raceTime); else times.set(e.checkpointIndex, [e.raceTime]);
  }
  const sure = new Set<string>(), size = nations.size, usual = sortBy([...nations.keys()], (n) => -rating(n));
  const all = usual.map((id, i) => {
    const e = last.get(id), there = e ? times.get(e.checkpointIndex)! : [];
    if (there.length < Math.min(SOME, size)) return { id, nation: nations.get(id)!, place: i + 1 };
    sure.add(id);
    // Of those still to come, a part will be faster: as many as so far, or as their rating says while few have come by
    const n = there.length, place = 1 + count(there, (x) => x < e!.raceTime), trust = n / (n + USUAL), faster = trust * (place - 0.5) / n + (1 - trust) * i / size;
    return { id, nation: nations.get(id)!, place: Math.round(place + (size - n) * faster) };
  });
  return { all: sortBy(all, (x) => x.place), sure };
}
