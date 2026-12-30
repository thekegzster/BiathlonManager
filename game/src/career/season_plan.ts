// The training plan of a season, settled before it starts: two weekends where the team wants to be at
// its best besides the championships, one down week, and what every athlete works on. Which week
// brings what follows from it, see blocks.ts.
import { normal } from "../core/rng.ts";
import { shootingRating } from "../core/ratings.ts";
import { best, groupBy, mean, range, sortBy } from "../core/util.ts";
import { readiness } from "./blocks.ts";
import { CHAMPS } from "./calendar.ts";
import { peakCurve } from "./peaks.ts";
import { GENDERS, ownSpots, ownTeam } from "./squads.ts";
import type { CalendarRace, Career, Focus, SeasonPlan } from "./types.ts";

export const FOCUS: Record<Focus, string> = { ski: "Skiing", both: "Half and half", shoot: "Shooting" };
export const FOCUSES = Object.keys(FOCUS) as Focus[];
export const PEAKS = 2;

export const newPlan = (): SeasonPlan => ({ peaks: [], easy: null, focus: {}, set: false });
export const focusOf = (st: Career, name: string): Focus => st.season_plan.focus[name] ?? "both";

export interface Weekend { week: number; until: number; race: CalendarRace; champs: boolean }
/** Where the team races this season. Teams without World Cup places go to the IBU Cup. */
export function weekends(st: Career): Weekend[] {
  const series = GENDERS.some((g) => ownSpots(st, g) > 0) ? "World Cup" : "IBU Cup", races = st.calendar.races.filter((r) => r.series === series || r.series === CHAMPS);
  return sortBy([...groupBy(races, (r) => `${r.series}|${r.round}`).values()].map((all) => {
    const weeks = all.map((r) => r.week);
    return { week: Math.min(...weeks), until: Math.max(...weeks), race: all[0], champs: all[0].series === CHAMPS };
  }), (w) => w.week);
}
/** Those that can still be chosen. */
export const openWeekends = (st: Career): Weekend[] => weekends(st).filter((w) => !w.champs && w.week >= Math.max(1, st.week));
/** How many there are to pick: fewer in a season that has already begun. */
export function toPick(st: Career): { peaks: number; easy: number } {
  const { peaks, easy } = st.season_plan, open = openWeekends(st).map((w) => w.week), gone = peaks.filter((w) => !open.includes(w)).length;
  const most = Math.min(PEAKS, gone + open.length);
  return { peaks: most, easy: easy !== null || open.length > most - gone ? 1 : 0 };
}
export function planReady(st: Career): boolean {
  const { peaks, easy } = st.season_plan, need = toPick(st);
  return peaks.length >= need.peaks && (easy !== null || !need.easy);
}

/** Choosing the same again takes it back; a third focus takes the place of the first. */
export function pickWeekend(st: Career, week: number, as: "peak" | "easy"): void {
  const plan = st.season_plan, open = openWeekends(st).map((w) => w.week);
  if (plan.set || !open.includes(week)) return;
  const peaks = plan.peaks.filter((w) => w !== week);
  if (as === "easy") {
    plan.easy = plan.easy === week ? null : week;
    plan.peaks = peaks;
    return;
  }
  if (plan.easy === week) plan.easy = null;
  if (peaks.length === plan.peaks.length) {
    if (peaks.length >= PEAKS) peaks.splice(peaks.findIndex((w) => open.includes(w)), 1);
    peaks.push(week);
  }
  plan.peaks = peaks;
}
export function pickFocus(st: Career, names: string[], focus: Focus): void {
  if (!st.season_plan.set) for (const n of names) st.season_plan.focus[n] = focus;
}

const AT_HOME = 1.5, CLOSE = 1.5, CLEAR = 5; // rating points: a home race, big races right after each other, and a weaker side worth a season's work
/** Completes the plan the way a coach would. `off`: how far they misjudge the weekends and the athletes. */
export function draftPlan(st: Career, off = { weekends: 0, athletes: 0 }): void {
  const plan = st.season_plan, open = openWeekends(st), need = toPick(st);
  if (plan.set) return;
  if (!planReady(st)) {
    const more = need.peaks - plan.peaks.length, weeks = open.map((w) => w.week).filter((w) => !plan.peaks.includes(w) && w !== plan.easy);
    const sets = more <= 0 ? [[]] : more === 1 ? weeks.map((w) => [w]) : weeks.flatMap((a, i) => weeks.slice(i + 1).map((b) => [a, b]));
    const champs = weekends(st).filter((w) => w.champs).flatMap((w) => range(w.until - w.week + 1, w.week));
    const tries = sets.flatMap((set) => {
      const peaks = [...plan.peaks, ...set], home = open.filter((w) => set.includes(w.week) && w.race.country === st.nation).length;
      const big = [...peaks, ...champs], close = peaks.filter((w) => big.some((x) => x !== w && Math.abs(x - w) < 3)).length;
      const easy = plan.easy !== null || !need.easy ? [plan.easy] : weeks.filter((w) => !set.includes(w));
      return easy.map((down) => {
        const season_plan = { ...plan, peaks, easy: down }, there = { ...st, season_plan }, ready = readiness(there, peakCurve(there, peaks, down));
        return { peaks, easy: down, value: mean(big.map((w) => ready[w - 1])) + AT_HOME * home - CLOSE * close + normal(0, off.weekends) };
      });
    });
    const pick = tries.length ? best(tries, (t) => t.value) : null;
    if (pick) Object.assign(plan, { peaks: pick.peaks, easy: pick.easy });
  }
  const gap = (a: { ski_rating: number; prone_rating: number; stand_rating: number; shoot_speed_rating: number }) => a.ski_rating - shootingRating(a), usual = mean(st.world.athletes.map(gap));
  for (const a of ownTeam(st)) {
    const x = gap(a) - usual + normal(0, off.athletes);
    plan.focus[a.fullName] ??= x > CLEAR ? "shoot" : x < -CLEAR ? "ski" : "both";
  }
}
/** The season begins: from here on the plan stays as it is. */
export function settlePlan(st: Career): void {
  if (!planReady(st)) draftPlan(st);
  st.season_plan.set = true;
}
