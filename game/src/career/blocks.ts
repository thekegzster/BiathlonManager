// Training blocks: a team works on one thing for a few weeks. Hard weeks on skis make the legs
// heavy; once the team eases off, the work comes back as form. So it is about when to do what. The
// other nations and the player's ski coach plan with draftBlocks().
import { clamp, hash, range } from "../core/util.ts";
import { champsAfter, seasonWeeks } from "./calendar.ts";
import type { Career, Plan } from "./types.ts";

export const PLANS: Record<Plan, { label: string; energy: number }> = {
  ski: { label: "Hard skiing", energy: -11 }, range: { label: "Range work", energy: -7 }, sharp: { label: "Sharpening", energy: 6 }, rest: { label: "Rest", energy: 30 }, steady: { label: "Mixed", energy: -6 },
};
/** What can be planned; a week without a plan is a mix of everything. */
export const BLOCKS: Plan[] = ["ski", "range", "sharp", "rest", "steady"];
export const LONGEST = 4; // weeks
/** With less energy than this an athlete takes the week off; hard weeks go on for longer. */
export const restBelow = (plan: Plan): number => plan === "ski" ? 42 : 62;

/** Sessions of a week, by what they are for; about one was all there used to be. */
export const WORK: Record<Plan, { ski: number; shoot: number; speed: number }> = {
  ski: { ski: 1.4, shoot: 0, speed: 0 }, range: { ski: 0, shoot: 0.8, speed: 1 }, sharp: { ski: 0.2, shoot: 0.15, speed: 0.2 }, rest: { ski: 0, shoot: 0, speed: 0 }, steady: { ski: 0.5, shoot: 0.25, speed: 0.3 },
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
  rest: { ski: -0.1, shoot: -0.2, load: 0, shows: 0.35 }, steady: { ski: 0.4, shoot: 0.25, load: 0.1, shows: 0.2 },
};
const MAX_LOAD = 5, WORTH = { ski: 2.1, shoot: 1 }; // form for what was banked
/** What a week does to form, and what stays banked. */
export function shapeAfter(plan: Plan, load: number): { ski: number; shoot: number; load: number } {
  const s = SHAPE[plan], out = load * s.shows;
  return { ski: s.ski + out * WORTH.ski, shoot: s.shoot + out * WORTH.shoot, load: Math.min(MAX_LOAD, load - out + s.load) };
}

export const teamBlock = (st: Career, week = st.week): Plan => st.blocks[week] ?? "steady";
/** Plans these weeks; "steady" takes a plan back. */
export function planBlock(st: Career, from: number, weeks: number, plan: Plan): void {
  for (const w of range(Math.min(weeks, seasonWeeks(st) - from + 1), from)) {
    if (w < st.week) continue;
    if (plan === "steady") delete st.blocks[w];
    else st.blocks[w] = plan;
  }
}

/** The block a week belongs to: which week of how many. */
export function blockAt(st: Career, week = st.week): { plan: Plan; nth: number; of: number } {
  const plan = teamBlock(st, week);
  let from = week, to = week;
  while (from > 1 && st.blocks[from - 1] === plan) from--;
  while (st.blocks[to + 1] === plan) to++;
  return { plan, nth: week - from + 1, of: to - from + 1 };
}

/** What a nation trains in a week: hard work well before the championships and its other big event, then less. `late`: weeks the coach is off. */
export function draftBlock(st: Career, nation: string, week: number, late = 0): Plan {
  const other = st.calendar.races.find((r) => r.series === "World Cup" && r.round === st.peaks[nation])?.week, big = [...st.calendar.championships ? [champsAfter(st.calendar) + 1] : [], ...other ? [other] : []];
  const to = Math.min(...big.map((w) => w + late - week).filter((w) => w >= 0));
  if (to <= 2) return "sharp";
  if (to <= 6) return to === 3 ? "range" : "ski";
  return hash(`${nation}|${st.season}|${Math.floor(week / 2)}`) < 0.5 ? "range" : "steady";
}

/** How ready a usual athlete of the team would be in every week of the season with this plan; 0 is an average week. `peak`: the team's peaks by week. */
export function readiness(st: Career, peak: number[]): number[] {
  let ski = 0, shoot = 0, load = 0, energy = 100;
  return peak.map((extra, i) => {
    const week = i + 1, now = (2 * ski + shoot) / 3 + extra - 8 * clamp((60 - energy) / 60, 0, 1);
    if (st.calendar.races.some((r) => r.week === week && r.series !== "Junior Cup")) energy -= 11;
    const block = teamBlock(st, week), plan = energy < restBelow(block) ? "rest" : block, after = shapeAfter(plan, load);
    ski = 0.8 * ski + after.ski;
    shoot = 0.8 * shoot + after.shoot;
    load = after.load;
    energy = clamp(energy + PLANS[plan].energy, 0, 100);
    return now;
  });
}
