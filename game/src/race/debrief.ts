// The story of a finished race: where it was won and lost against the place that was in reach, what
// turned it, and how it would have gone with another plan and the same luck.
import { clamp, count, mean, ordinal, round, sortBy, sum, surname } from "../core/util.ts";
import { FORMATS } from "./formats.ts";
import { type Pace, PACES, usualPlan } from "./plan.ts";
import { computeResults, spares } from "./results.ts";
import { effectOf, LAP_PARTS, LEGS_LOW, type Race, type RaceEvent, reorder } from "./simulate.ts";

/** A lap or a shooting of the whole race, with everybody of a relay team one after the other. */
export type Done = { name: string; turn: number; lap: number; events: RaceEvent[]; hand: boolean } & ({ kind: "ski"; pace: Pace; last: boolean } | { kind: "shoot"; prone: boolean; style: number });
export interface Point {
  /** Which step it belongs to, and how far into it (0-1). */
  step: number;
  share: number;
  /** Seconds ahead of the one they are measured against. */
  ahead: number;
  place: number;
}
export interface Turn {
  step: number;
  text: string;
  /** Won against the other one; lost below 0. */
  seconds: number;
  /** 0 at the start of an interval race, where nobody has a place yet. */
  from: number;
  to: number;
}
export interface Debrief {
  id: string;
  rank: number;
  headline: string;
  steps: Done[];
  line: Point[];
  /** Who holds the place that was in reach. */
  against: { id: string; name: string; rank: number };
  turns: Turn[];
}
/** What to do differently, by step: a pace or a shooting style, as a number from 0 to 2. */
export type Changes = ReadonlyMap<number, number>;

const isShoot = (e: RaceEvent) => e.checkpointType === "SHOOT";
const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five"];
const TARGETS = [3, 10, 20, 40]; // places worth reaching for
const LITTLE = 4; // seconds that aren't worth a word

/** What an athlete or a team did, lap by lap. */
export function stepsOf(race: Race, id: string): Done[] {
  const own = race.events.filter((e) => e.id === id), { draws, course } = race.engine, names = [...new Set(own.map((e) => e.fullName))];
  const all = sortBy(names.flatMap((name) => usualPlan(race, name).map((s) => ({ s, name }))), (x) => x.s.turn);
  const home = all.findLastIndex((x) => x.s.kind === "ski");
  return all.map(({ s, name }, at): Done => {
    const { orders, athletes } = draws[s.turn]!, i = athletes.findIndex((a) => a.fullName === name);
    const events = own.filter((e) => (e.leg ?? 1) === s.turn + 1 && e.lap === s.lap && isShoot(e) === (s.kind === "shoot")), base = { name, turn: s.turn, lap: s.lap, events };
    if (s.kind === "shoot") return { ...base, kind: "shoot", prone: s.prone, style: clamp(round(orders.shoot[i][s.lap - 1]), -1, 1), hand: !!orders.own?.[i]?.[s.lap - 1] };
    const speed = mean(orders.speed[i].slice(LAP_PARTS * (s.lap - 1), LAP_PARTS * s.lap));
    return { ...base, kind: "ski", hand: false, last: at === home, pace: sortBy(PACES, (p) => Math.abs(effectOf(p, course).speed - speed))[0] };
  }).filter((s) => s.events.length > 0);
}
/** "the last lap", "the second prone". */
function whereOf(steps: Done[], i: number): string {
  const s = steps[i], own = steps.filter((x) => x.turn === s.turn && x.kind === "shoot");
  if (s.kind === "ski") return s.last ? "the last lap" : `lap ${s.lap}`;
  const same = own.filter((x) => x.kind === "shoot" && x.prone === s.prone), what = s.prone ? "prone" : "standing";
  return same.length < 2 ? `the ${what} shooting` : `the ${same.indexOf(s) ? "last" : "first"} ${what}`;
}
const bit = (s: number) => s < 1 ? "Less than a second" : s < 1.5 ? "One second" : `${round(s)} seconds`;
const plural = (n: number, word: string) => `${NUMBERS[n] ?? n} ${word}${n === 1 ? "" : word === "miss" ? "es" : "s"}`;

/** `firstWins`: whoever crosses the line first wins, start gaps included. `usual`: the place that could be expected. */
export function debrief(race: Race, type: string, id: string, firstWins: boolean, usual?: number, against?: string): Debrief | null {
  const { events, engine } = race, results = computeResults(race, type, firstWins && type === "PU").map((r) => ({ id: "legs" in r ? r.nation : r.fullName, rank: r.rank, out: r.gap === "LAP" }));
  const mine = results.find((r) => r.id === id), steps = stepsOf(race, id);
  if (!mine || !steps.length) return null;
  const { rank } = mine, wanted = rank === 1 ? 2 : rank <= 3 ? 1 : TARGETS.findLast((t) => t < rank)!, other = against ? results.find((r) => r.id === against) : results.find((r) => r.rank === wanted);
  if (!other) return null;
  const clock = (e: RaceEvent) => e.tEnd - (firstWins ? 0 : e.startOffset), team = steps[0].events[0].leg !== undefined;
  const theirs = new Map(events.filter((e) => e.id === other.id && !e.lapped).map((e) => [e.checkpointIndex, e]));

  // The line: how far ahead at every split
  const start = (e: RaceEvent) => clock(e) - e.segmentSeconds, line: Point[] = [], first = events.find((e) => e.id === other.id)!;
  line.push({ step: 0, share: 0, ahead: start(first) - start(steps[0].events[0]), place: 1 + count(engine.offsets && firstWins ? engine.offsets : [], (o) => o < steps[0].events[0].startOffset) });
  steps.forEach((s, step) => s.events.forEach((e, j) => {
    const them = theirs.get(e.checkpointIndex);
    if (!them || e.lapped) return;
    const time = clock(e);
    line.push({ step, share: (j + 1) / s.events.length, ahead: clock(them) - time, place: 1 + count(events, (x) => x.checkpointIndex === e.checkpointIndex && !x.lapped && clock(x) < time) });
  }));
  const after = steps.map((_, i) => line.findLast((p) => p.step === i && p.share > 0)), before = (i: number) => line.findLast((p) => p.step < i) ?? line[0];

  // What turned it
  const name = team ? other.id : surname(other.id), missesOf = (s: Done) => sum(s.events.map((e) => e.misses ?? 0));
  const tell = (i: number, seconds: number): string => {
    const s = steps[i], where = whereOf(steps, i), k = s.events.at(-1)!.checkpointIndex, them = theirs.get(k), who = team ? `${surname(s.name)}, ${where}` : where[0].toUpperCase() + where.slice(1), say = (text: string) => `${who}: ${text}`;
    if (s.kind === "shoot") {
      const e = s.events[0], misses = missesOf(s), missed = them?.misses ?? 0, extra = spares(e), word = team ? "penalty loop" : "miss", why = (e.aim ?? 0) > 0.25 ? e.legsFrom < LEGS_LOW ? " on heavy legs" : " after a fast lap" : "";
      if (misses > missed || misses && seconds < 0) return say(`${plural(misses, word).toLowerCase()}${why}`);
      if (seconds > 0 && missed > misses) return say(misses ? `${plural(misses, word).toLowerCase()}, but ${plural(missed, word).toLowerCase()} for ${name}` : `clean, ${plural(missed, word).toLowerCase()} for ${name}`);
      if (team && seconds < 0 && extra) return say(`${plural(extra, "spare round").toLowerCase()}`);
      return say(seconds > 0 ? "clean and quick" : misses ? "slow on the mat" : "clean, but slow");
    }
    const end = s.events.at(-1)!, moves = (engine.moves ?? []).filter((m) => m.name === s.name && m.k === k), climbed = (engine.climbs ?? []).some((c) => c.name === s.name && c.result.gain > 1.2 && c.t >= s.events[0].tStart && c.t <= end.tEnd);
    if (moves.some((m) => m.wind)) return say("a second wind");
    if (moves.some((m) => m.tactic === "Go now")) return say(moves.some((m) => m.worked && m.tactic === "Go now") ? "the attack stuck" : "the attack came to nothing");
    if (seconds > 0) return say(climbed ? "away on the climb" : s.pace === "Push" ? "went hard, and it paid" : `faster than ${name}`);
    return say(end.legs < 0.12 ? "nothing left in the legs" : end.legs < LEGS_LOW ? "heavy legs" : s.pace === "Save" ? "an easy lap cost time" : s.pace === "Push" ? `went hard, but ${name} was faster` : `slower than ${name}`);
  };
  const changes = steps.flatMap((_, i) => { const now = after[i]; return now ? [{ step: i, seconds: now.ahead - before(i).ahead, from: i || firstWins && type !== "MS" ? before(i).place : 0, to: now.place }] : []; });
  const big = sortBy(changes.filter((c) => Math.abs(c.seconds) >= LITTLE), (c) => -Math.abs(c.seconds)), top = big.slice(0, 3);
  // Always something about the skiing too: that is what the next plan can change
  if (top.length === 3 && top.every((c) => steps[c.step].kind === "shoot")) { const ski = big.find((c) => steps[c.step].kind === "ski"); if (ski) top[2] = ski; }
  const turns = sortBy(top, (c) => c.step).map((c): Turn => ({ ...c, text: tell(c.step, c.seconds) }));

  return { id, rank, steps, line, turns, against: { id: other.id, name, rank: other.rank }, headline: headline() };

  function headline(): string {
    if (mine!.out) return "Lapped, and out of the race";
    const lost = -line.at(-1)!.ahead, misses = sum(steps.map(missesOf)), hit = team ? "penalty loop" : "hit", cost = sum(steps.flatMap((s) => s.events).map((e) => e.misses ? 1 : 0)) ? FORMATS[engine.draws[0]!.raceType].penalty : Infinity;
    /** "the last prone", "Horn's last prone". */
    const whose = (i: number) => team ? `${surname(steps[i].name)}\u2019s ${whereOf(steps, i).replace("the ", "")}` : whereOf(steps, i);
    const at = (i: number) => `${steps[i].kind === "shoot" ? "at" : "on"} ${whose(i)}`;
    /** The step after which they never were behind this place again. */
    const since = (place: number) => { const p = line.findLastIndex((p) => p.share > 0 && p.place > place); return p < 0 ? -1 : line[Math.min(p + 1, line.length - 1)].step; };
    const away = (from: string) => `${lost < cost ? "One" : "Two"} ${hit}${lost < cost ? "" : "s"} away from ${from}`, close = (n: number) => misses >= n && lost < n * cost;
    if (rank === 1) return since(1) < 0 ? "In front from start to finish" : `Won it ${at(since(1))}`;
    if (rank <= 3) {
      if (lost < 3) return `${bit(lost)} from the win`;
      if (close(1)) return away("the win");
      if (results.length === 2) {
        const led = line.findLastIndex((p) => p.share > 0 && p.place === 1);
        return led < 0 ? "Behind from the start" : `In front until ${whose(line[Math.min(led + 1, line.length - 1)].step)}`;
      }
      return since(3) < 0 ? "In the medals all the way" : `Onto the podium ${at(since(3))}`;
    }
    const goal = wanted === 3 ? "the podium" : `the top ${wanted}`, seen = line.filter((p) => p.share === 1), bestAt = sortBy(seen.slice(0, -1), (p) => p.place)[0], worst = Math.max(...seen.map((p) => p.place));
    const ending = steps.at(-1)!.events.at(-1)!.legs, drop = sortBy(changes, (c) => c.seconds)[0];
    if (lost < 5) return `${bit(lost)} from ${goal}`;
    if (wanted === 3 && close(1)) return away(goal);
    if (wanted === 3 && close(2)) return away(goal);
    if (bestAt && bestAt.place <= Math.min(10, rank - 6) && bestAt.step > 0 && drop && drop.step > bestAt.step) return `${ordinal(bestAt.place)} until ${whose(drop.step)}`;
    if (rank <= 30 && worst >= 2 * rank + 12) return `All the way back from ${ordinal(worst)}`;
    if (usual && rank <= 0.6 * usual && usual - rank >= 5) return "Far better than expected";
    if (!misses) return "Clean, but not fast enough";
    if (ending < 0.1) return "Nothing left at the finish";
    if (ending > 0.42) return "Still plenty in the legs at the finish";
    const lostAt = (kind: Done["kind"]) => -sum(changes.filter((c) => steps[c.step].kind === kind).map((c) => c.seconds));
    if (lostAt("ski") > 0.75 * lost && misses <= 0.4 * steps.length) return "Lost out on the course, not at the range";
    if (!drop || drop.seconds > -LITTLE) return "Never quite in it";
    const missed = missesOf(steps[drop.step]);
    const disaster = steps.findIndex((s) => s.kind === "shoot" && missesOf(s) > 2);
    if (disaster >= 0) return `${plural(missesOf(steps[disaster]), team ? "penalty loop" : "miss")} ${at(disaster)}`;
    if (close(1)) return away(goal);
    if (missed > 1) return `${plural(missed, team ? "penalty loop" : "miss")} ${at(drop.step)}`;
    return lostAt("ski") < 0 ? "Fast enough, but too many misses" : `Most of it lost ${at(drop.step)}`;
  }
}

/** The same race with the same luck, but other choices. */
export function whatIf(race: Race, steps: Done[], changes: Changes): Race {
  let out = race;
  for (const name of new Set([...changes.keys()].map((i) => steps[i].name))) {
    out = reorder(out, name, (_, turn, edit) => {
      for (const [i, to] of changes) {
        const s = steps[i];
        if (s.name !== name || s.turn !== turn) continue;
        if (s.kind === "shoot") { edit("shoot", (old, k) => k === s.lap - 1 ? to - 1 : old); continue; }
        const e = effectOf(PACES[to], race.engine.course);
        for (const what of ["speed", "drain", "aim"] as const) edit(what, (old, j) => Math.floor(j / LAP_PARTS) === s.lap - 1 ? e[what] : old);
      }
    });
  }
  return out;
}
/** Which of the three choices of a step was made. */
export const choiceOf = (s: Done): number => s.kind === "ski" ? PACES.indexOf(s.pace) : s.style + 1;
