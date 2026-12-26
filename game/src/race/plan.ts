// How an athlete goes about a race when nothing special happens: before the start the player picks a
// style for each, which says how hard every lap is. The rest is decided on the way.
import { clamp } from "../core/util.ts";
import { FORMATS } from "./formats.ts";
import { BREAK_BETWEEN, effectOf, LAP_PARTS, LEGS_USED, type Race, type RaceEvent, reorder } from "./simulate.ts";
import { LEGS_TAKEN } from "./terrain.ts";

export const PACES = ["Save", "Steady", "Push"] as const;
export type Pace = typeof PACES[number];
export const PACE_WORDS: Record<Pace, string> = { Save: "Recover", Steady: "Hold", Push: "Attack" };
export const SHOOT_WORDS = ["Careful", "Normal", "Fast"]; // -1, 0, 1

/** A lap or a shooting. `turn`: position in the draws of the race; in relays the leg. */
export type Step = { turn: number; lap: number } & ({ kind: "ski"; pace: Pace } | { kind: "shoot"; prone: boolean; style: number });
export type Plan = Step[];

/** All they do is steady, and what is left goes into the last lap. */
export function usualPlan({ engine }: Race, name: string): Plan {
  const out: Plan = [];
  engine.draws.forEach((draw, turn) => {
    if (!draw?.athletes.some((a) => a.fullName === name)) return;
    const { shoots } = FORMATS[draw.raceType];
    for (let lap = 1; lap <= draw.laps; lap++) {
      out.push({ kind: "ski", turn, lap, pace: "Steady" });
      if (lap <= draw.stages.length) out.push({ kind: "shoot", turn, lap, prone: shoots[lap - 1] === "prone", style: 0 });
    }
  });
  const home = out.findLast((s) => s.kind === "ski");
  if (home?.kind === "ski") home.pace = "Push";
  return out;
}

export const RACE_STYLES = ["Finish strong", "Ski even", "Go out fast"] as const;
export type RaceStyle = typeof RACE_STYLES[number];
/** The laps skied that way, turn by turn: which one is worth most depends on the course. */
export function stylePlan(plan: Plan, style: RaceStyle): Plan {
  return plan.map((s) => {
    if (s.kind === "shoot" || style === "Ski even") return s;
    const laps = plan.filter((x) => x.kind === "ski" && x.turn === s.turn).length;
    if (style === "Go out fast") return s.lap === 1 ? { ...s, pace: "Push" } : s;
    return s.lap === 1 ? { ...s, pace: "Save" } : s.lap > laps - 2 ? { ...s, pace: "Push" } : s;
  });
}

const eventsOf = (events: readonly RaceEvent[], name: string, s: Step) => events.filter((e) => e.fullName === name && (e.leg ?? s.turn + 1) === s.turn + 1 && e.lap === s.lap && (e.checkpointType === "SHOOT") === (s.kind === "shoot"));
/** Whether a step is over, on, or still to come. */
export function stepState({ events }: Race, name: string, s: Step, now: number): "done" | "now" | "next" {
  const own = eventsOf(events, name, s);
  if (!own.length || own[0].tStart >= now) return "next";
  return own[own.length - 1].tEnd <= now ? "done" : "now";
}

/** Puts a plan to work for everything that hasn't started at race time `now`. */
export function followThePlan(race: Race, name: string, plan: Plan, now: number): Race {
  const open = plan.filter((s) => stepState(race, name, s, now) === "next");
  return reorder(race, name, (draw, turn, edit) => {
    for (const s of open.filter((s) => s.turn === turn)) {
      if (s.kind === "shoot") {
        edit("shoot", (old, k) => k === s.lap - 1 ? s.style : old);
        edit("self", (old, k) => k === s.lap - 1 ? 1 : old);
      } else {
        const e = effectOf(s.pace, race.engine.course);
        for (const what of ["speed", "drain", "aim"] as const) edit(what, (old, j) => Math.floor(j / LAP_PARTS) === s.lap - 1 ? e[what] : old);
      }
    }
  });
}

/** What an average athlete would have left in the legs after every lap (0-1), the start included. */
export function planLegs({ engine }: Race, plan: Plan): number[] {
  const { course } = engine, laps = plan.filter((s) => s.kind === "ski"), out = [1];
  let legs = 1;
  laps.forEach((s, i) => {
    if (i && s.turn !== laps[i - 1].turn) legs = BREAK_BETWEEN(legs);
    legs = clamp(legs - LEGS_USED * (course ? LEGS_TAKEN[course.hills] : 1) / engine.draws[s.turn]!.legsOver * (1 + effectOf(s.pace, course).drain), 0, 1);
    out.push(legs);
  });
  return out;
}
