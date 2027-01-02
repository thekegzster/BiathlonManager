// What the live race screen shows at a moment in time: who is where on the course, the
// coaching calls, how fast the clock runs, the standings that matter and the live feed.
import { PACK_REACH, REACH, SPRINT_SEC } from "./aiming.ts";
import { climbTime, hasClimb } from "./climb.ts";
import { count, formatMS, groupBy, interpolate, ordinal, round, sortBy, sum, surname, unique } from "../core/util.ts";
import type { Starter } from "../core/types.ts";
import { FOLLOW } from "./follow.ts";
import { FORMATS, RANGE_AT } from "./formats.ts";
import { lappedAt, lappedBy } from "./lapping.ts";
import { spares } from "./results.ts";
import { LAP_PARTS, type Move, type Race, type RaceEvent, RANGE_EXIT_SEC } from "./simulate.ts";

export type Events = readonly RaceEvent[];
export { RANGE_AT };
const isShoot = (e: RaceEvent) => e.checkpointType === "SHOOT";
const isRelay = (events: Events) => events[0]?.leg !== undefined;
const isProne = (e: RaceEvent) => e.checkpointLabel.includes("prone");
/** The last one of every group, by checkpoint. */
const latest = (events: RaceEvent[], key: (e: RaceEvent) => string): RaceEvent[] => {
  const out = new Map<string, RaceEvent>();
  for (const e of events) if ((out.get(key(e))?.checkpointIndex ?? 0) < e.checkpointIndex) out.set(key(e), e);
  return [...out.values()];
};
/** Several parts of the screen ask the same of the same moment: it is worked out once. */
function once<T>(f: (events: Events, t: number) => T): (events: Events, t: number) => T {
  let of: Events | null = null, at = NaN, was: T;
  return (events, t) => { if (of !== events || at !== t) [of, at, was] = [events, t, f(events, t)]; return was; };
}
/** Who has passed which checkpoint. */
const passedBy = once((events, t) => { const done = events.filter((e) => e.tEnd <= t && !e.lapped); return { done, at: groupBy(done, (e) => e.checkpointIndex) }; });
const highest = (xs: number[], none = 0) => xs.reduce((a, b) => Math.max(a, b), none);
const lowest = (xs: number[], none = Infinity) => xs.reduce((a, b) => Math.min(a, b), none);

// ---- Checkpoints -------------------------------------------------------------

/** "L2 Shoot 1 (prone)" -> "Leg 2 · After prone shooting" */
export function checkpointName(events: Events, k: number): string {
  const e = events.find((e) => e.checkpointIndex === k)!, label = e.checkpointLabel.replace(/^L\d+ /, "");
  let shoot = isProne(e) ? "prone shooting" : "standing shooting";
  if (events.some((e) => e.checkpointLabel.includes("Shoot 3"))) shoot += ` (${label.match(/Shoot (\d)/)?.[1]})`;
  const name = e.isFinish ? "Finish" : isShoot(e) ? `After ${shoot}` : e.checkpointType === "SPLIT" ? `Lap ${e.lap} \u00b7 ${label}` : `Into the range, lap ${e.lap}`;
  if (e.leg === undefined) return name;
  return `Leg ${e.leg} \u00b7 ${name === "Finish" && events.some((x) => x.leg! > e.leg!) ? "Handover" : name}`;
}

export interface Place {
  id: string;
  fullName: string;
  place: number;
  gap: number;
}

/** Place and gap of each athlete at the last checkpoint they passed by time `t`. */
export function latestPlaces(events: Events, names: string[], t: number): Place[] {
  const { done, at } = passedBy(events, t), wanted = new Set(names);
  return latest(done.filter((e) => wanted.has(e.fullName)), (e) => e.fullName).map((mine) => {
    const times = at.get(mine.checkpointIndex)!.map((e) => e.raceTime);
    return { id: mine.id, fullName: mine.fullName, place: count(times, (x) => x < mine.raceTime) + 1, gap: mine.raceTime - lowest(times) };
  });
}

/**
 * The order out on the course at time `t` when the first across the line wins: place and gap
 * (in time) to the leader for everyone who has started.
 */
export const livePlaces = once((events, t): Place[] => {
  const gone = lappedBy(events, t);
  const now = latest(events.filter((e) => e.tStart < t && e.startOffset < t - 20), (e) => e.id) // the first metres say nothing
    .filter((e) => !(e.tEnd <= t && (e.lapped || gone.has(e.id)))) // out of the race, and not going on
    .map((e) => ({ e, dist: e.checkpointIndex - 1 + Math.min(1, (t - e.tStart) / e.segmentSeconds) })); // how far they are, in checkpoints
  if (!now.length) return [];
  const order = sortBy(now, (x) => -x.dist, (x) => x.e.tEnd), lead = events.filter((e) => e.id === order[0].e.id);
  const at = [0, ...lead.map((e) => e.checkpointIndex)], times = [lead[0].tStart, ...lead.map((e) => e.tEnd)];
  return order.map(({ e, dist }, i) => (
    { id: e.id, fullName: e.fullName, place: i + 1, gap: Math.max(0, Math.min(t, e.tEnd) - interpolate(at, times, dist)) } // when the leader was there
  ));
});

/** Seconds until the leader catches this one, at the pace the leader has had so far. */
export function lapMargin(events: Events, places: Place[], who: string, t: number): number {
  const me = places.find((p) => p.id === who), end = highest(events.map((e) => e.checkpointIndex));
  // On the last lap, or with the leader home, nobody is lapped any more
  const next = events.find((e) => e.id === who && e.tEnd > t), last = events.find((e) => e.id === who && e.checkpointIndex === end);
  if (!me || !next || (last && next.leg === last.leg && next.lap === last.lap) || events.some((e) => e.id === places[0].id && e.checkpointIndex === end && e.tEnd <= t)) return Infinity;
  const lead = events.filter((e) => e.id === places[0].id && e.tEnd <= t), laps = count(lead, (e) => !isShoot(e)) / LAP_PARTS;
  return laps < 1 ? Infinity : (highest(lead.map((e) => e.tEnd)) - lowest(events.map((e) => e.startOffset))) / laps - me.gap;
}

/**
 * The checkpoint whose standings matter most to the player, and whose athlete it is about. Where
 * the first across the line wins: the furthest point any of their athletes has reached. In
 * interval starts: the latest shooting, point on the last lap or finish. A shooting counts from
 * when a few rivals have left the range.
 */
export function focusCheckpoint(events: Events, nation: string, firstWins: boolean, t: number): { k: number; name: string } {
  const gone = lappedBy(events, t), left = new Map<number, number>();
  let passed = 0, laps = 0;
  for (const e of events) {
    if (e.lapped) continue;
    laps = Math.max(laps, e.lap);
    if (e.tEnd > t) continue;
    left.set(e.checkpointIndex, (left.get(e.checkpointIndex) ?? 0) + 1);
    passed = Math.max(passed, e.checkpointIndex);
  }
  let known = events.filter((e) => e.nation === nation && e.tStart <= t && !gone.has(e.id) && !e.lapped)
    .map((e) => ({ e, since: isShoot(e) && (left.get(e.checkpointIndex) ?? 0) >= 3 ? e.tStart : e.tEnd }))
    .filter((x) => x.since <= t);
  if (firstWins) {
    const k = highest(known.map((x) => x.e.checkpointIndex));
    known = known.filter((x) => x.e.checkpointIndex === k);
  } else {
    const key = known.filter(({ e }) => isShoot(e) || e.isFinish || (e.checkpointType === "SPLIT" && e.lap === laps));
    if (key.length) known = key;
  }
  if (!known.length) return { k: passed || 1, name: "" };
  const { e } = known.reduce((a, b) => b.since > a.since ? b : a);
  return { k: e.checkpointIndex, name: e.fullName };
}

export interface BoardLine extends Place {
  nation: string;
  /** Athlete, or the nation where teams change over or finish. */
  label: string;
  raceTime: number;
  seconds: number;
  misses: number;
  /** Misses so far; in relays penalty loops + spare rounds. */
  total: string;
  /** Places gained since the previous checkpoint. */
  moved: number;
}

/** Standings at checkpoint `k` at race time `t`. */
export function leaderboardAt(events: Events, k: number, t: number): BoardLine[] {
  const done = events.filter((e) => e.tEnd <= t && !e.lapped), relay = isRelay(events);
  const here = sortBy(done.filter((e) => e.checkpointIndex === k), (e) => e.raceTime);
  if (!here.length) return [];
  const who = (e: RaceEvent) => relay && here[0].isFinish ? e.nation : e.fullName;
  const shots = groupBy(done.filter((e) => isShoot(e) && e.checkpointIndex <= k), who);
  const before = new Map(sortBy(done.filter((e) => e.checkpointIndex === k - 1 && here.some((h) => h.id === e.id)), (e) => e.raceTime).map((e, i) => [e.id, i + 1]));
  return here.map((e, i) => {
    const own = shots.get(who(e)) ?? [], misses = sum(own.map((s) => s.misses!));
    return {
      id: e.id, fullName: e.fullName, nation: e.nation, label: who(e), place: i + 1, gap: e.raceTime - here[0].raceTime, raceTime: e.raceTime, seconds: e.segmentSeconds,
      misses: e.misses ?? 0, total: relay ? `${misses}+${sum(own.map(spares))}` : String(misses), moved: (before.get(e.id) ?? i + 1) - (i + 1),
    };
  });
}

// ---- Coaching calls ----------------------------------------------------------

export const CALL_LEAD = 25; // seconds before the range that its call is made
const CALL_WAIT = 3; // seconds after the range before the next one, to look at the targets
/** Athletes this close together (seconds) are handled in one stop. */
const CALL_GROUP = { pole: 0, sprint: SPRINT_SEC, climb: 0, shoot: 20, pace: 15, moment: 5, strain: 3, chase: 3, caught: 3 };

/**
 * The player decides how each athlete skis every lap and shoots every stage, what to do with
 * the second half of the last lap, and what happens when an athlete struggles to stay with
 * someone or is passed.
 */
export interface Call {
  key: string;
  name: string;
  kind: keyof typeof CALL_GROUP;
  /** When it is due. */
  at: number;
  title: string;
  /** Something to show with the athlete. */
  note: string;
  /** Who it is about (athlete, or nation in relays). */
  target: string;
  lap: number;
  /** Climbs: only one of the team is asked for each of these. */
  slot?: string;
}
const call = (e: RaceEvent, kind: Call["kind"], at: number, title: string, note = "", target = ""): Call => (
  { key: [e.fullName, kind, e.lap, round(e.startOffset)].join("|"), name: e.fullName, kind, at, title, note, target, lap: e.lap }
);

export function coachCalls({ events, engine }: Race, nation: string): Call[] {
  const mine = events.filter((e) => e.nation === nation), moves = engine.moves ?? [], laps = highest(events.map((e) => e.lap));
  return [
    ...mine.filter(isShoot).map((e) => call(e, "shoot", e.tStart - CALL_LEAD, `${isProne(e) ? "Prone" : "Standing"} shooting`)),
    ...mine.filter((e) => !isShoot(e) && e.part === 1)
      .map((e) => call(e, "pace", e.tStart + (e.lap > 1 ? CALL_WAIT : 0), e.lap === laps ? "The last lap" : `Lap ${e.lap} of ${e.laps}`)),
    ...halfLapCalls(events, nation),
    ...mine.filter((e) => e.mishap?.kind === "pole" && !e.lapped).map((e) => call(e, "pole", e.mishap!.t, "Broken pole", `${toGo(events, e, engine)}, a stop takes about ${round(poleWait(engine, e))} s`)),
    ...strainCalls(mine, moves),
    ...caughtCalls(events, nation, moves),
  ];
}

/** From where it broke to the range, or to the end of the race. */
function toGo(events: Events, e: RaceEvent, { draws }: Race["engine"]): string {
  const km = FORMATS[draws[0]!.raceType].skiKm[e.gender], x = 1 - (e.part - 1 + (e.mishap!.t - e.tStart) / (e.segmentSeconds - e.mishap!.seconds)) / LAP_PARTS, shoots = events.some((o) => o.fullName === e.fullName && o.startOffset === e.startOffset && o.lap === e.lap && isShoot(o));
  return `${(km * x).toFixed(1)} km to the ${shoots ? "range" : "line"}`;
}
const poleWait = ({ troubles }: Race["engine"], e: RaceEvent): number => troubles!.find((x) => x.kind === "pole" && x.name === e.fullName && x.lap === e.lap && x.turn === (e.leg ?? 1) - 1)!.seconds;

/**
 * The player's athletes come to the line with somebody close enough to catch, or to be caught by,
 * and the player can ski it. In relays only the last one. Where the first across the line wins it
 * is enough to be close at the start of the sprint or at the line. Against the clock only the times
 * that are there already count.
 */
export function sprintCalls({ events }: Race, nation: string, firstWins: boolean): Call[] {
  const end = highest(events.map((e) => e.checkpointIndex));
  const home = events.filter((e) => e.isFinish && e.checkpointIndex === end && !e.lapped), who = (e: RaceEvent) => e.leg === undefined ? surname(e.fullName) : e.nation;
  return home.filter((e) => e.nation === nation && e.segmentSeconds > SPRINT_SEC).flatMap((e) => {
    const others = home.filter((r) => r !== e && (firstWins || r.tEnd <= e.tEnd - SPRINT_SEC)).map((r) => {
      const home = e.raceTime - r.raceTime, there = firstWins ? home - SPRINT_SEC * (1 - r.segmentSeconds / e.segmentSeconds) : home;
      return { r, ahead: Math.abs(there) < Math.abs(home) ? there : home };
    }), reach = firstWins ? { ahead: PACK_REACH, behind: PACK_REACH } : REACH;
    const [front] = sortBy(others.filter((x) => x.ahead >= 0 && x.ahead <= reach.ahead), (x) => x.ahead), [back] = sortBy(others.filter((x) => x.ahead < 0 && -x.ahead <= reach.behind), (x) => -x.ahead);
    if (!front && !back) return [];
    const note = [front && `${who(front.r)} just ahead`, back && `${who(back.r)} just behind`].filter(Boolean).join(", ");
    return [call(e, "sprint", e.tEnd - SPRINT_SEC, "The final sprint", note)];
  });
}

/** Rivals this many seconds ahead or behind at the bottom of the climb make it a duel. */
const HILL_COMPANY = { ahead: 3, behind: 2 };
/**
 * The big climb, where it matters: twice in a race, around the middle and on the last lap, for the
 * one of the player's athletes with rivals close by who has the most to win there.
 */
export function climbCalls({ events, engine }: Race, nation: string, alone: ReadonlySet<string>): Call[] {
  const at = events.filter((e) => hasClimb(e, engine.course) && !e.lapped).map((e) => ({ e, foot: climbTime(e, engine.course).at })), before = groupBy(events, (e) => e.checkpointIndex);
  const laps = sortBy([...groupBy(at, (x) => `${x.e.leg ?? 1}|${x.e.lap}`).values()], (here) => here[0].e.checkpointIndex), last = laps.length - 1, middle = 0.55 * laps.length;
  const offer = (here: typeof at, slot: string): Call[] => {
    const ranked = here.filter(({ e }) => e.nation === nation && !alone.has(e.fullName)).flatMap(({ e, foot }) => {
      if (!at.some((x) => x.e.nation !== nation && foot - x.foot < HILL_COMPANY.ahead && x.foot - foot < HILL_COMPANY.behind)) return [];
      const then = before.get(e.checkpointIndex - 1)!, me = then.find((x) => x.id === e.id), place = me ? count(then, (x) => x.raceTime < me.raceTime) + 1 : Infinity;
      return place <= 40 ? [{ e, foot, place }] : [];
    });
    const [best] = sortBy(ranked, (x) => x.place);
    return best ? [{ ...call(best.e, "climb", best.foot, "The big climb"), slot }] : [];
  };
  // Without company in the middle of the race, the lap closest to it
  const between = sortBy(laps.slice(1, last), (here) => Math.abs(laps.indexOf(here) - Math.floor(middle)));
  return [...between.map((here) => offer(here, "middle")).find((c) => c.length) ?? [], ...last >= 0 ? offer(laps[last], "last") : []];
}

/** Halfway round the last lap of every athlete; in a close fight for a medal it says so. */
function halfLapCalls(events: Events, nation: string): Call[] {
  const medals = ["gold", "silver", "bronze"], legs = highest(events.map((e) => e.leg ?? 0));
  const half = events.filter((e) => !e.lapped && e.checkpointType === "SPLIT" && e.part === LAP_PARTS / 2 && e.lap === e.laps);
  const secs = (gap: number) => { const n = Math.max(1, round(gap)); return `${n} ${n === 1 ? "second" : "seconds"}`; };
  const fight = (own: RaceEvent): string => {
    if (own.leg !== undefined && own.leg < legs) return "";
    const here = half.filter((e) => e.checkpointIndex === own.checkpointIndex);
    const times = here.filter((e) => e.tEnd <= own.tEnd).map((e) => e.raceTime).sort((a, b) => a - b), place = times.indexOf(own.raceTime) + 1;
    if (place >= 2 && place <= 4) {
      const ahead = times[place - 1] - times[place - 2];
      if (ahead <= 10) return `${secs(ahead)} to ${medals[place - 2]}`;
    }
    // The next one may still be on the way, but not have shown up yet
    const chasers = here.filter((e) => e.tEnd > own.tEnd).map((e) => e.raceTime - own.raceTime).filter((x) => x > 0);
    const behind = lowest([...chasers, place < times.length ? times[place] - times[place - 1] : Infinity]);
    return place <= 3 && behind <= 6 ? `${medals[place - 1][0].toUpperCase()}${medals[place - 1].slice(1)} by ${secs(behind)}` : "";
  };
  return half.filter((e) => e.nation === nation).map((e) => {
    const note = fight(e);
    return call(e, "moment", e.tEnd, note ? "Fight for the medals" : "Half a lap to go", note);
  });
}

/** Told to stay with or to catch someone who is too fast for them: after the first split. */
function strainCalls(mine: RaceEvent[], moves: Move[]): Call[] {
  return moves.flatMap((m) => {
    const e = mine.find((e) => m.strain !== null && e.fullName === m.name && e.checkpointIndex === m.strain);
    if (!e) return [];
    return [m.tactic === "Catch" ? call(e, "chase", e.tEnd, "The gap isn't closing", "", m.target) : call(e, "strain", e.tEnd, "Struggling to keep up", "", m.target)];
  });
}

/** Someone faster came past in the first half of a lap (not the last one, which has a call there). */
function caughtCalls(events: Events, nation: string, moves: Move[]): Call[] {
  const steps = LAP_PARTS / 2, busy = new Set(moves.filter((m) => m.tactic in FOLLOW).map((m) => `${m.name}|${m.k}`)); // these have their own plans
  const at = groupBy(events, (e) => e.checkpointIndex);
  return events.filter((e) => e.nation === nation && e.checkpointType === "SPLIT" && e.part === steps && e.lap > 1 && e.lap < e.laps && !busy.has(`${e.fullName}|${e.checkpointIndex + steps}`))
    .flatMap((half) => {
      const then = new Map((at.get(half.checkpointIndex - steps) ?? []).map((e) => [e.id, e.tEnd])), me = then.get(half.id);
      let by = "", most = 2;
      for (const e of at.get(half.checkpointIndex) ?? []) {
        const was = then.get(e.id)! - me!; // how far behind they were
        if (e.nation !== nation && was > most && Math.abs(e.tEnd - half.tEnd) <= 2) [by, most] = [e.id, was];
      }
      return by ? [call(half, "caught", half.tEnd, "Caught from behind", "", by)] : [];
    });
}

/** The next stop among the calls still open. */
export function nextStop(calls: Call[]): { at: number; calls: Call[] } | null {
  if (!calls.length) return null;
  const first = calls.reduce((a, b) => b.at < a.at ? b : a);
  const group = calls.filter((c) => c.kind === first.kind && c.lap === first.lap && c.at <= first.at + CALL_GROUP[first.kind]);
  // A shooting call has to come before the range, a pace call once they have left it
  return { at: first.kind === "shoot" || first.kind === "sprint" ? first.at : highest(group.map((c) => c.at), -Infinity) + 0.01, calls: sortBy(group, (c) => c.at) };
}

// ---- Range -------------------------------------------------------------------

export const MATS = 30;
const MAT_FREE = 6; // seconds after the last shot until someone else can take the mat

/** A shooting, with when they leave the range and the mat they shoot from. */
export interface Shoot extends RaceEvent {
  shootEnd: number;
  mat: number;
  /** Surname, with an initial where two athletes share one. */
  short: string;
}

export function shortNames(names: string[]): Map<string, string> {
  const all = unique(names), same = groupBy(all, surname);
  return new Map(all.map((n) => [n, same.get(surname(n))!.length > 1 ? `${n[0]}. ${surname(n)}` : surname(n)]));
}

/**
 * All shootings of a race. Where the first across the line wins, mats fill up in the order they
 * arrive: the leader takes the first. When everybody starts together (`bibs`), the first shooting
 * is on the mat with their own number. Otherwise athletes choose: the first half of the range is for prone, the second for
 * standing, and they have a favourite there.
 */
export function shootings(events: Events, firstWins: boolean, bibs?: Record<string, number>): Shoot[] {
  const own = events.filter(isShoot), names = shortNames(own.map((e) => e.fullName)), half = MATS / 2;
  const out: Shoot[] = own.map((e) => ({ ...e, shootEnd: e.tStart + sum(e.shotTimes!) + RANGE_EXIT_SEC, mat: 0, short: names.get(e.fullName)! }));
  const opening = Math.min(...own.map((e) => e.checkpointIndex));
  const free = Array(MATS + 1).fill(-Infinity) as number[], arrived = new Map<number, number>(); // when each mat is free again
  for (const s of sortBy(out, (s) => s.tStart)) {
    const nth = arrived.get(s.checkpointIndex) ?? 0;
    arrived.set(s.checkpointIndex, nth + 1);
    const first = firstWins || isProne(s) ? 1 : half + 1, size = firstWins ? MATS : half;
    const bib = s.checkpointIndex === opening ? bibs?.[s.id] : undefined;
    const wish = firstWins ? (bib ? bib - 1 : nth) % MATS : sum([...s.fullName].map((c, i) => c.codePointAt(0)! * (i + 1))) % half;
    // From their wish on to the higher numbers, then round again
    const order = Array.from({ length: size }, (_, i) => first + (wish + i) % size);
    s.mat = order.find((m) => free[m] <= s.tStart) ?? order.reduce((a, b) => free[b] < free[a] ? b : a);
    free[s.mat] = s.shootEnd + MAT_FREE;
  }
  return out;
}

/** Shots fired by time `t`. */
export function firedBy(e: RaceEvent, t: number): number {
  let end = e.tStart;
  return count(e.shotTimes!, (s) => t >= (end += s));
}

/**
 * Seconds of the race for which athletes stay on screen after they have left the range: long
 * enough to see how they did, however fast the clock runs.
 */
export const hangTime = (speed: number): number => Math.min(50, 5 + 3 * speed);

export interface OnRange {
  shoot: Shoot;
  fired: number;
  /** The place they leave in if every shot still to come hits. */
  place: number;
}

/** Athletes on the range at time `t` (and `linger` seconds after). */
export function rangeNow(shoots: Shoot[], t: number, linger: number | ((s: Shoot) => number) = hangTime(1)): OnRange[] {
  const leaves = (s: Shoot) => {
    if (s.tEnd <= t) return s.raceTime;
    const fired = firedBy(s, t), down = count(s.shotHits!.slice(0, fired), (h) => h);
    // Shots that had to hit to clear the targets but didn't; spares make up for them
    const owed = fired >= 5 ? 5 - down : fired - down;
    return s.raceTime - s.segmentSeconds + (s.shootEnd - s.tStart) + owed * (s.tEnd - s.shootEnd) / Math.max(1, s.misses!);
  };
  const there = shoots.filter((s) => s.tStart <= t), all = groupBy(there.map((s) => ({ k: s.checkpointIndex, leaves: leaves(s) })), (x) => x.k);
  return there.filter((s) => t <= s.shootEnd + (typeof linger === "number" ? linger : linger(s))).map((shoot) => {
    const mine = leaves(shoot);
    return { shoot, fired: firedBy(shoot, t), place: count(all.get(shoot.checkpointIndex)!, (x) => x.leaves < mine) + 1 };
  });
}

export type TargetState = "pending" | "hit" | "spare" | "miss";

/** What the five targets look like at time `t`; "spare": missed, but there are spare rounds to clear it. */
export function targetStates(e: RaceEvent, t: number): TargetState[] {
  const hits = e.shotHits!, fired = firedBy(e, t);
  let cleared = count(hits.slice(5, Math.max(5, fired)), (h) => h);
  return hits.slice(0, 5).map((hit, i) => {
    if (i >= fired) return "pending";
    if (hit || cleared-- > 0) return "hit";
    return hits.length > 5 && fired < hits.length ? "spare" : "miss";
  });
}

/** Which of the five targets each shot was aimed at: spares go to the first one left. */
export function aimedAt(hits: boolean[]): number[] {
  const open = [0, 1, 2, 3, 4].filter((i) => !hits[i]);
  return hits.map((hit, s) => {
    if (s < 5) return s;
    const at = open[0];
    if (hit) open.shift();
    return at;
  });
}

// ---- Clock -------------------------------------------------------------------

/** How fast the clock runs while something goes on; the first one that does counts. */
const AUTO_SPEED = { shooting: 1, trouble: 1, exit: 2, loop: 2, finish: 2, approach: 4, leaders: 5, line: 5, last_lap: 10, trickle: 20, course: 14, away: 40, over: 60 };
export interface Span {
  what: keyof typeof AUTO_SPEED;
  from: number;
  to: number;
}

/**
 * When the athletes at the front shoot: the first five into the range, while the player's are
 * still to come. In interval starts nobody is at the front, so the clock only slows down for
 * the player's athletes.
 */
export function leadersShooting(shoots: Shoot[], nation: string, firstWins: boolean): Span[] {
  if (!firstWins) return [];
  return [...groupBy(shoots, (s) => s.checkpointIndex).values()].flatMap((here) => {
    const own = lowest(here.filter((s) => s.nation === nation).map((s) => s.tStart));
    return sortBy(here.filter((s) => s.nation !== nation), (s) => s.tStart).slice(0, 5).filter((s) => s.tStart < own)
      .map((s): Span => ({ what: "leaders", from: s.tStart, to: s.shootEnd }));
  });
}

const OVER_LINE = 3; // seconds the clock takes its time after the line; the picture is a little behind it
/** The player's athletes on their way from the mat to the timing line, until they are seen to be over it; of several penalty loops only the last. `seen`: with the times at that line. */
export const leavingRange = (shoots: Shoot[], seen: Events, nation: string, loops: boolean): Span[] =>
  shoots.filter((s) => s.nation === nation && !s.lapped).flatMap((s) => {
    const over = seen.find((e) => e.fullName === s.fullName && e.startOffset === s.startOffset && e.checkpointIndex === s.checkpointIndex);
    return over ? [{ what: "exit" as const, from: loops && s.misses! > 1 ? s.tEnd - (s.tEnd - s.shootEnd) / s.misses! : s.shootEnd, to: over.tEnd + OVER_LINE }] : [];
  });

/**
 * How fast the clock runs by itself at `t`, and until when. `known`: times worth slowing down for that were worked out before. With the finish line on screen
 * (`watch`) it slows down for those who matter there.
 */
export function autoSpeed(events: Events, shoots: Shoot[], nation: string, known: Span[], t: number, watch?: FinishRun[], loops = false): { speed: number; until: number } {
  const mine = events.filter((e) => e.nation === nation), laps = highest(mine.map((e) => e.lap)), end = highest(mine.map((e) => e.tEnd));
  if (!watch && (!mine.length || t >= end + 4)) return { speed: AUTO_SPEED.over, until: Infinity };
  const spans: Span[] = [...known];
  const add = (what: Span["what"], from: number, to: number) => spans.push({ what, from, to });
  for (const s of shoots) {
    if (s.nation !== nation) continue;
    const first = s.tStart + s.shotTimes![0]; // the first shot
    add("shooting", first - 4, s.shootEnd + 2);
    add("approach", s.tStart - 10, first - 4);
    // The last round of the penalty loop, until they are out of it: others may come past
    if (loops && s.misses && !s.lapped) add("loop", s.tEnd - (s.tEnd - s.shootEnd) / s.misses, s.tEnd + 7);
  }
  for (const e of mine) {
    if (e.isFinish || e.lapped) add("finish", e.tEnd - 12, e.tEnd + 4);
    if (!isShoot(e) && e.lap === laps) add("last_lap", e.tStart, e.tEnd);
    add("course", e.tStart, e.tEnd);
    if (e.mishap && !isShoot(e)) add("trouble", e.mishap.t - 3, e.mishap.t + e.mishap.seconds + 3);
  }
  for (const r of watch ?? []) add(r.key ? "line" : "trickle", r.fin - 14, r.fin + 3);
  const now = new Set(spans.filter((s) => s.from <= t && s.to > t).map((s) => s.what));
  const what = (Object.keys(AUTO_SPEED) as Span["what"][]).find((w) => now.has(w)) ?? (t >= end + 4 ? "over" : "away");
  return { speed: AUTO_SPEED[what], until: lowest(spans.flatMap((s) => [s.from, s.to]).filter((x) => x > t)) };
}

// ---- Course ------------------------------------------------------------------

export interface Position {
  fullName: string;
  nation: string;
  id: string;
  /** Within their leg. */
  lap: number;
  laps: number;
  /** Along the lap, 0-1. */
  x: number;
}

/** Everyone on the course at time `t`. */
export const coursePositions = once((events, t): Position[] =>
  events.filter((e) => e.tStart <= t && e.tEnd > t).map((e) => {
    const part = (t - e.tStart) / e.segmentSeconds, from = (e.part - 1) / LAP_PARTS * RANGE_AT;
    // The last part of a lap ends at the range, or on the last lap at the line beyond it
    const to = e.isFinish ? 1 : e.part / LAP_PARTS * RANGE_AT;
    const x = isShoot(e) ? RANGE_AT + (0.2 + 0.6 * part) * (1 - RANGE_AT) : from + part * (to - from);
    return { fullName: e.fullName, nation: e.nation, id: e.id, lap: e.lap, laps: e.laps, x };
  })
);

/**
 * The rivals to follow. Where the first across the line wins: the top ten at the latest
 * checkpoint, and until then the favourites. In interval starts: the favourites, and those out
 * on the course who were in the top five at the last checkpoint they passed. So the flags only
 * change at checkpoints.
 */
export function rivalsToFollow(events: Events, nation: string, favourites: string[], firstWins: boolean, t: number, n = 10): string[] {
  if (!firstWins) {
    const out = unique(events.filter((e) => e.tStart <= t && e.tEnd > t && e.nation !== nation && !favourites.includes(e.fullName)).map((e) => e.fullName));
    return [...favourites, ...sortBy(latestPlaces(events, out, t).filter((p) => p.place <= 5), (p) => p.place, (p) => p.gap).slice(0, n).map((p) => p.fullName)];
  }
  const passed = [...passedBy(events, t).at].filter(([, here]) => here.length >= n);
  if (!passed.length) return favourites;
  const [, here] = passed.reduce((a, b) => b[0] > a[0] ? b : a);
  return sortBy(here, (e) => e.raceTime).slice(0, n).filter((e) => e.nation !== nation).map((e) => e.id);
}

// ---- Finish line -------------------------------------------------------------

/** Someone who comes to the line, in relays also to hand over. */
export interface FinishRun {
  id: string;
  name: string;
  nation: string;
  /** Which line: the finish or a changeover. */
  stop: number;
  /** When they cross it. */
  fin: number;
  /** Their time there. */
  time: number;
  place: number;
  /** Whether the clock should slow down for them. */
  key: boolean;
}

export function finishRuns(events: Events, nation: string, firstWins: boolean, alone: ReadonlySet<string>): FinishRun[] {
  const runs = sortBy(events.filter((e) => e.isFinish), (e) => e.tEnd), relay = isRelay(events);
  return runs.map((e, i) => {
    const place = count(runs.slice(0, i), (r) => r.checkpointIndex === e.checkpointIndex && r.raceTime < e.raceTime) + 1;
    return { id: `${e.fullName} ${e.checkpointIndex}`, name: e.fullName, nation: e.nation, stop: e.checkpointIndex, fin: e.tEnd, time: e.raceTime, place, key: (e.nation === nation && !alone.has(e.fullName)) || (firstWins && place <= (relay ? 4 : 10)) };
  });
}

export interface FinishBoard {
  title: string;
  rows: { place: number; nation: string; name: string; who: string; shooting: string; time: number; gap: number; own: boolean; new: boolean }[];
}

/** The times so far; in relays also at the changeovers. */
export function finishBoard(events: Events, t: number, nation: string): FinishBoard | null {
  const done = events.filter((e) => e.isFinish && e.tEnd <= t), k = highest(done.map((e) => e.checkpointIndex));
  if (!k) return null;
  const home = sortBy(done.filter((e) => e.checkpointIndex === k), (e) => e.raceTime), relay = isRelay(events);
  const shots = groupBy(events.filter((e) => isShoot(e) && e.checkpointIndex <= k), (e) => e.id), newest = highest(home.map((e) => e.tEnd));
  return {
    title: checkpointName(events, k),
    rows: home.map((e, i) => {
      const own = shots.get(e.id) ?? [];
      return {
        place: i + 1, nation: e.nation, name: e.id, who: e.fullName, time: e.raceTime, gap: e.raceTime - home[0].raceTime, own: e.nation === nation, new: e.tEnd === newest,
        shooting: relay ? `${sum(own.map((s) => s.misses!))}+${sum(own.map(spares))}` : own.map((s) => s.misses).join("+"),
      };
    }),
  };
}

// ---- Athletes ----------------------------------------------------------------

export type Status = "Finished" | "On course" | "Not started" | "Lapped" | "Resting";

/** Where every athlete is at time `t`. */
export function statusAt({ events, engine }: Race, t: number): (Pick<Starter, "fullName" | "nation"> & { status: Status })[] {
  const gone = lappedBy(events, t), own = groupBy(events, (e) => e.fullName), turns = groupBy(engine.draws.flatMap((d) => d?.athletes ?? []), (a) => a.fullName);
  return [...turns].map(([fullName, mine]) => {
    const all = own.get(fullName) ?? [], done = count(all, (e) => e.isFinish && e.tEnd <= t), { nation } = mine[0];
    const status = done >= mine.length ? "Finished"
      : all.some((e) => e.tStart <= t && e.tEnd > t) ? "On course"
      : !all.some((e) => e.tStart <= t) ? "Not started"
      : gone.has(fullName) || gone.has(nation) ? "Lapped"
      : done > 0 ? "Resting" : "Not started";
    return { fullName, nation, status };
  });
}

// ---- Live feed ---------------------------------------------------------------

export interface Story {
  t: number;
  id: string;
  nation: string;
  name: string;
  text: string;
  tone: "good" | "bad" | "gold" | "";
  own: boolean;
}

// In a time trial the first ones through lead by themselves, so a place only counts once so many have passed
const TELLS = { lead: 6, podium: 12, topTen: 25 };
// A favourite further back than this has lost the race, and is no news any more
const IN_IT = 10;

/** Everything worth telling about the race, in order. Only uses what is known at that time. */
export function raceStory(all: Events, nation: string, favourites: string[], firstWins: boolean): Story[] {
  const out: Story[] = [], events = all.filter((e) => !e.lapped), laps = highest(events.map((e) => e.lap)), legs = highest(events.map((e) => e.leg ?? 0));
  const told = events.filter((e) => isShoot(e) || e.isFinish || (e.checkpointType === "SPLIT" && e.part === LAP_PARTS / 2 && e.lap === laps));
  const before = new Map<string, number>(), lastShoot = highest(told.filter(isShoot).map((e) => e.checkpointIndex));
  for (const [, here] of [...groupBy(told, (e) => e.checkpointIndex)].sort(([a], [b]) => a - b)) {
    sortBy(here, (e) => e.tEnd).forEach((e, i, inOrder) => {
      const passed = inOrder.slice(0, i + 1), place = count(passed, (p) => p.raceTime < e.raceTime) + 1, nth = i + 1;
      const who = `${e.fullName}|${e.startOffset}`, was = before.get(who);
      before.set(who, place);
      const own = e.nation === nation, shot = isShoot(e), home = e.isFinish && (e.leg ?? 0) === legs, misses = e.misses ?? 0, extra = spares(e);
      // Rivals only make the feed when they change the race. Against the clock that is hard to see on the course, so more is told
      const high = !firstWins && ((place === 1 && nth >= TELLS.lead) || (place <= 3 && nth >= TELLS.podium)
        || (shot && nth >= TELLS.lead && place <= IN_IT && favourites.includes(e.id)) || (place <= 10 && nth >= TELLS.topTen && e.checkpointIndex === lastShoot));
      const tell = own ||
        (shot && place === 1 && firstWins && nth === 1) || high ||
        (shot && misses >= 2 && place > 3 && ((firstWins && was !== undefined && was <= 3) || (favourites.includes(e.id) && (was ?? 1) <= IN_IT))) ||
        (home && (firstWins ? place <= 3 : place <= 10 && nth >= TELLS.topTen));
      if (!tell) return;
      const result = misses > 0 ? e.leg === undefined ? `${misses} ${misses === 1 ? "miss" : "misses"}` : `${misses} ${misses === 1 ? "penalty" : "penalties"}` : extra > 0 ? `${extra} ${extra === 1 ? "spare" : "spares"}` : "Clean";
      const at = place === 1 ? "in the lead" : `in ${ordinal(place)}`;
      const spot = e.isFinish ? "at the handover" : shot ? checkpointName(all, e.checkpointIndex).replace(/^.*After/, "after") : "halfway round the last lap";
      const where = `${spot}${e.leg === undefined ? "" : `, leg ${e.leg}`}`; // where somebody goes in front
      const behind = place === 1 ? "" : ` \u00b7 +${formatMS(Math.max(0, e.raceTime - lowest(passed.map((p) => p.raceTime))))}`;
      const text = shot
        ? own ? `${result}, ${e.isFinish ? "hands over" : "leaves"} ${at}${place > 1 ? behind : e.isFinish ? `, leg ${e.leg}` : ` ${where}`}` : place === 1 ? `${result}, takes the lead ${where}` : high && (place <= 3 || misses < 2) ? `${result}, goes ${ordinal(place)}${behind}` : `${result}, drops to ${ordinal(place)}`
        : home ? place > 1 ? `Finishes ${ordinal(place)}${behind}` : firstWins ? "Wins the race" : "Best time at the finish"
        : e.isFinish ? `Hands over ${at}${place === 1 && e.leg !== undefined ? `, leg ${e.leg}` : behind}`
        : place === 1 && was !== undefined && was > 1 ? `Takes the lead ${where}`
        : was !== undefined && place !== was ? `${place < was ? "Up" : "Down"} to ${ordinal(place)} on the last lap`
        : `Halfway round the last lap ${at}`;
      out.push({ t: e.tEnd, id: e.id, nation: e.nation, name: e.fullName, text, own, tone: home && place <= 3 ? "gold" : shot && misses === 0 ? "good" : shot && misses >= 2 ? "bad" : "" });
    });
  }
  // What goes wrong, for the player's athletes and for those everybody has an eye on
  const at = groupBy(events, (e) => e.checkpointIndex);
  for (const e of events) {
    if (!e.mishap) continue;
    const { kind, t, other, down } = e.mishap, own = e.nation === nation, then = at.get(e.checkpointIndex - 1)?.filter((o) => o.tEnd <= t) ?? [], me = then.find((o) => o.id === e.id), ahead = me ? count(then, (o) => o.raceTime < me.raceTime) : 0;
    if (!own && (ahead >= IN_IT || !(favourites.includes(e.id) || (firstWins && kind !== "round" && me)))) continue;
    const text = kind === "fall" ? "Falls on the way down" : kind === "pole" ? "Breaks a pole" : kind === "round" ? "Drops a round" : down ? `Falls after a tangle with ${surname(other)}` : `Held up by ${surname(other)}`;
    out.push({ t, id: e.id, nation: e.nation, name: e.fullName, text, tone: "bad", own });
  }
  for (const [id, t] of lappedAt(all)) {
    const from = all.find((e) => e.id === id)!.nation;
    out.push({ t, id, nation: from, name: id, text: "Lapped and out of the race", tone: "bad", own: from === nation });
  }
  return sortBy(out, (s) => s.t);
}
