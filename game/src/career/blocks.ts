// Training weeks. Hard weeks on skis make the legs heavy; once the team eases off, the work comes
// back as form. So it is about when to do what: draftBlock() works that out from the races a nation
// wants to be good at. In the player's team everyone has a focus of their own on top.
import { clamp, hash, mapValues } from "../core/util.ts";
import { champsAfter } from "./calendar.ts";
import type { Career, Focus, Plan } from "./types.ts";

export const PLANS: Record<Plan, { label: string; energy: number }> = {
  ski: { label: "Hard training", energy: -5 }, range: { label: "Hard training", energy: -3 }, sharp: { label: "Sharpening", energy: 10 }, rest: { label: "Rest", energy: 30 },
};
/** With less energy than this an athlete takes the week off, so that a full weekend of races after it leaves them fresh. */
export const restBelow = (plan: Plan): number => plan === "ski" ? 70 : 68;

/** Sessions of a week, by what they are for; about one was all there used to be. */
interface Work { ski: number; shoot: number; speed: number }
const WORK: Record<Plan, Work> = {
  ski: { ski: 1.4, shoot: 0, speed: 0 }, range: { ski: 0, shoot: 0.8, speed: 1 }, sharp: { ski: 0.2, shoot: 0.15, speed: 0.2 }, rest: { ski: 0, shoot: 0, speed: 0 },
};
interface Shape {
  /** Form points gained or lost with a week of it. */
  ski: number;
  shoot: number;
  /** Hard work banked, and the share of what is banked that shows. */
  load: number;
  shows: number;
}
const SHAPE: Record<Plan, Shape> = {
  ski: { ski: -0.9, shoot: -0.3, load: 1.5, shows: 0 }, range: { ski: -0.1, shoot: 0.7, load: 0.4, shows: 0.1 }, sharp: { ski: 0.2, shoot: 0.3, load: 0, shows: 0.5 },
  rest: { ski: -0.1, shoot: -0.2, load: 0, shows: 0.35 },
};
const MAX_LOAD = 5, WORTH = { ski: 2.1, shoot: 1 }; // form for what was banked
/** What a week does to form, and what stays banked. */
export function shapeAfter(plan: Plan, load: number, focus?: Focus): { ski: number; shoot: number; load: number } {
  const s = focus && isHard(plan) ? blend(SHAPE.ski, SHAPE.range, ON_SKIS[focus]) : SHAPE[plan], out = load * s.shows;
  return { ski: s.ski + out * WORTH.ski, shoot: s.shoot + out * WORTH.shoot, load: Math.min(MAX_LOAD, load - out + s.load) };
}

export const teamBlock = (st: Career, week = st.week): Plan => draftBlock(st, st.nation, week);
/** How much of the hard work is on skis; the rest is on the range. */
const ON_SKIS: Record<Focus, number> = { ski: 0.9, both: 0.5, shoot: 0.1 };
const blend = <T extends object>(ski: T, range: T, share: number): T => mapValues(ski as Record<string, number>, (x, k) => share * x + (1 - share) * (range as Record<string, number>)[k]) as T;
const STEADY = 1.12, AIMED = 1.7; // one thing all season sinks in better, and a whole season of range work has to be worth as much as one on skis
/** With a focus, a week of hard work is a mix of both kinds, and easier weeks lean that way too. */
export function workOf(plan: Plan, focus?: Focus): Work {
  if (!focus || plan === "rest") return WORK[plan];
  const share = ON_SKIS[focus];
  if (plan !== "sharp") {
    const { ski, shoot, speed } = blend(WORK.ski, WORK.range, share);
    return { ski: ski * STEADY, shoot: shoot * AIMED, speed };
  }
  const { ski, shoot, speed } = WORK.sharp;
  return { ski: 2 * share * ski, shoot: 2 * (1 - share) * shoot, speed: 2 * (1 - share) * speed };
}
const isHard = (plan: Plan) => plan === "ski" || plan === "range";
export const energyOf = (plan: Plan, focus?: Focus): number => focus && isHard(plan) ? ON_SKIS[focus] * PLANS.ski.energy + (1 - ON_SKIS[focus]) * PLANS.range.energy : PLANS[plan].energy;

/** What a nation trains in a week: hard work well before the championships and its other big event, then less. */
export function draftBlock(st: Career, nation: string, week: number): Plan {
  const champs = st.calendar.championships ? champsAfter(st.calendar) + 1 - week : -1;
  if (nation === st.nation) {
    if (week === st.season_plan.easy) return "rest";
    const to = Math.min(...st.season_plan.peaks.map((w) => w - week).filter((w) => w >= 0));
    return to <= 1 || (champs >= -1 && champs <= 1) ? "sharp" : "ski";
  }
  const other = st.calendar.races.find((r) => r.series === "World Cup" && r.round === st.peaks[nation])?.week ?? -1, to = Math.min(...[champs, other - week].filter((w) => w >= 0));
  if (to <= 2) return "sharp";
  if (to <= 6) return to === 3 ? "range" : "ski";
  const x = hash(`${nation}|${st.season}|${Math.floor(week / 2)}`);
  return x < 0.5 ? "range" : x < 0.72 ? "ski" : "sharp";
}

/** How ready a usual athlete of the team would be in every week of the season with its plan; 0 is an average week. `peak`: the team's peaks by week. */
export function readiness(st: Career, peak: number[]): number[] {
  let ski = 0, shoot = 0, load = 0, energy = 100;
  return peak.map((extra, i) => {
    const week = i + 1, now = (2 * ski + shoot) / 3 + extra - 8 * clamp((60 - energy) / 60, 0, 1);
    if (st.calendar.races.some((r) => r.week === week && r.series !== "Junior Cup")) energy -= 11;
    const block = teamBlock(st, week), plan = energy < restBelow(block) ? "rest" : block, after = shapeAfter(plan, load, "both");
    ski = 0.8 * ski + after.ski;
    shoot = 0.8 * shoot + after.shoot;
    load = after.load;
    energy = clamp(energy + energyOf(plan, "both"), 0, 100);
    return now;
  });
}
