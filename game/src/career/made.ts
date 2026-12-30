// How somebody is raced makes them who they are. Attacks that work on the last lap, clean shootings
// when it counts and hanging on to faster groups are remembered. After enough of them the athlete
// has it for good: at most two of the three. Whoever was born nervous loses that first.
import { pickOne } from "../core/rng.ts";
import { count, groupBy } from "../core/util.ts";
import type { RaceEvent } from "../race/simulate.ts";
import { tell } from "./inbox.ts";
import type { Career, Person } from "./types.ts";

export type Made = "finisher" | "calm" | "engine";
/** Points until they have it. */
export const MADE: Record<Made, number> = { finisher: 6, calm: 5, engine: 9 };
export const MOST = 2;
const KINDS = Object.keys(MADE) as Made[];

const WON = { together: 1, alone: 3 }; // places an attack on the last lap has to bring
const HANGING = 0.014, OFTEN = 0.25; // so much faster than alone, for this share of the way
const BAD = 2; // so many misses undo a clean shooting

/** What one race adds for these athletes. `events`: of the whole race. */
export function deeds(events: readonly RaceEvent[], nation: string): Map<string, Record<Made, number>> {
  const out = new Map<string, Record<Made, number>>(), at = groupBy(events.filter((e) => !e.lapped), (e) => e.checkpointIndex), together = events.every((e) => e.raceTime === e.tEnd);
  const place = (e: RaceEvent) => count(at.get(e.checkpointIndex)!, (x) => x.raceTime < e.raceTime);
  for (const [name, own] of groupBy(events.filter((e) => e.nation === nation), (e) => e.fullName)) {
    const got: Record<Made, number> = { finisher: 0, calm: 0, engine: 0 }, skied = own.filter((e) => e.alone !== null);
    // Every turn of a relay has a last lap
    for (const turn of groupBy(own, (e) => e.leg ?? 1).values()) {
      const last = turn[turn.length - 1], before = turn.findLast((e) => e.lap < e.laps);
      if (!last.isFinish || last.lapped || !before) continue;
      if (turn.some((e) => e.lap === e.laps && e.attacked) && place(before) - place(last) >= WON[together ? "together" : "alone"]) got.finisher = 1;
    }
    for (const e of own) if (e.nerves) got.calm += e.misses === 0 && e.shotHits!.length === 5 ? 1 : e.misses! >= BAD ? -1 : 0;
    if (count(skied, (e) => !e.attacked && e.effort! <= 0.01 && e.alone! / e.segmentSeconds - 1 > HANGING) >= OFTEN * skied.length) got.engine = 1;
    out.set(name, got);
  }
  return out;
}

/** The ones racing gave them. */
export const madeOf = (a: Person): Made[] => KINDS.filter((k) => a.made?.got?.includes(k));
/** What they are working towards: how far they are. The nervous first get over that. */
export function onTheWay(a: Person): { kind: Made; points: number }[] {
  if (madeOf(a).length >= MOST) return [];
  return KINDS.filter((k) => !a.traits?.includes(k) && (a.made?.points[k] ?? 0) > 0).map((kind) => ({ kind, points: a.made!.points[kind]! }));
}

/** What they say when it has happened. */
const SAYS: Record<Made | "over", string[]> = {
  finisher: ["Nobody wants to be next to me on the last lap any more.", "I know now that I can win it at the end.", "On the last lap I stop thinking, and just go."],
  calm: ["The bigger it gets, the slower my heart beats.", "I used to hear the crowd. Now I only see the target.", "Last shooting, everything open? I like those."],
  engine: ["I can sit in any group now.", "They push, I stay. It has become normal.", "A year ago that pace would have dropped me."],
  over: ["My hands are quiet now. I'm not afraid of it any more.", "I noticed today that I wasn't nervous. Not once."],
};
export interface Step { name: string; kind: Made; points: number; done: boolean; lost: boolean }
/** After a race of the player's team: whoever came closer to one of them. */
export function raceMakes(st: Career, events: readonly RaceEvent[]): Step[] {
  const news: Step[] = [], add = (a: Person, trait: Made, lost = false) => {
    const all = SAYS[lost ? "over" : trait], said = new Set(st.inbox.flatMap((m) => m.kind === "made" ? [m.text] : [])), fresh = all.filter((x) => !said.has(x));
    tell(st, { kind: "made", who: a.fullName, trait: lost ? "shaky" : trait, lost, text: pickOne(fresh.length ? fresh : all) });
  };
  if (!events.length) return news;
  const people = new Map(st.world.athletes.map((a) => [a.fullName, a]));
  for (const [name, got] of deeds(events, st.nation)) {
    const a = people.get(name);
    if (!a || !KINDS.some((k) => got[k])) continue;
    const made = a.made ??= { points: {}, got: [] };
    for (const k of KINDS) {
      if (a.traits?.includes(k) || made.got.length >= MOST) continue;
      const points = Math.max(0, (made.points[k] ?? 0) + got[k]);
      made.points[k] = points;
      const done = points >= MADE[k], lost = done && k === "calm" && !!a.traits?.includes("shaky");
      if (got[k] > 0) news.push({ name, kind: k, points: Math.min(points, MADE[k]), done, lost });
      if (!done) continue;
      delete made.points[k];
      if (lost) {
        a.traits = a.traits!.filter((t) => t !== "shaky");
        add(a, k, true);
        continue;
      }
      a.traits = [...a.traits ?? [], k];
      made.got.push(k);
      add(a, k);
    }
  }
  return news;
}
