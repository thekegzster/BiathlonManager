// What the federation wants to see this weekend: one goal for the World Cup and one for the IBU Cup,
// whenever they race. Next to the goals of the season they are small: they bring or cost a little
// trust, no money. The championships have goals of their own.
import { best, range, sum, unique } from "../core/util.ts";
import { pickOne } from "../core/rng.ts";
import { raceLabel } from "../race/formats.ts";
import { chanceOf, goalStatus, goalValues, seasonSoFar } from "./goals.ts";
import { type Season, seasonOutlook } from "./outlook.ts";
import { HIT_PER_POINT, isOut, SPEED_PER_POINT } from "./training.ts";
import type { Career, Goal, Status } from "./types.ts";

const AIM = 0.45, LIMITS = [0.35, 0.55]; // chance to reach one without any help
const RUNS = 100;
const REACHED = 2, MISSED = -1; // trust
const LEVELS = ["World Cup", "IBU Cup"];

/** The races of one event, played through with everyone as good as they are now. */
function weekendOutlook(st: Career, series: string, round: number): Season {
  const athletes = st.world.athletes.filter((a) => !st.devs[a.fullName] || !isOut(st.devs[a.fullName])).map((a) => {
    const d = st.devs[a.fullName], now = (s: "ski" | "prone" | "stand") => d ? d.base[s] + d.form[s] : 0;
    return { ...a, skiSpeedKPH: a.skiSpeedKPH * (1 + now("ski") * SPEED_PER_POINT), prone: Math.min(1, a.prone + now("prone") * HIT_PER_POINT), stand: Math.min(1, a.stand + now("stand") * HIT_PER_POINT) };
  });
  const races = st.calendar.races.filter((r) => r.series === series && r.round === round);
  return seasonOutlook({ ...st, world: { ...st.world, athletes }, calendar: { ...st.calendar, races } }, RUNS);
}

/** Everything they could ask for, with how likely it is. */
function ideas(outlook: Season, series: string, round: number, nation: string): Goal[] {
  const solo = outlook.finishes.filter((f) => f.fullName !== null), types = unique(solo.map((f) => f.race_type)), genders = unique(solo.map((f) => f.gender)), out: Goal[] = [];
  const add = (topic: string, target: number, label: string, more: Partial<Goal>) => {
    const goal: Goal = { kind: "finishes", topic, from: `Federation goal, ${series} ${round}`, flag: nation, pay: 0, series, round, target, label, chance: 0, ...more };
    out.push({ ...goal, chance: chanceOf("finishes", target, goalValues(goal, outlook, nation)) });
  };
  const place = (f: number) => f === 1 ? "win" : f === 3 ? "podium" : `top ${f}`, some = (n: number, f: number) => n === 1 ? `A ${place(f)}` : `${n} ${place(f)}s`;
  for (const finish of [1, 3, 5, 10, 15, 20, 30, 40, 50]) {
    for (const n of range(4, 1)) add("places", n, `${some(n, finish)} this weekend`, { finish });
    for (const t of types) add("race", 1, `A ${place(finish)} in the ${raceLabel(t).toLowerCase()}`, { finish, race_type: t });
    if (genders.length > 1) for (const g of genders) add("gender", 1, `A ${place(finish)} for the ${g === "M" ? "men" : "women"}`, { finish, gender: g });
    if (finish >= 10) {
      for (const n of [2, 3, 4]) add("many", n, `${n} different athletes in the top ${finish}`, { finish, athletes: true });
      add("clean", 1, `A top ${finish} without a miss`, { finish, clean: true });
    }
    if (finish <= 15 && outlook.finishes.some((f) => f.fullName === null)) add("relay", 1, `A ${place(finish)} in a relay`, { finish, relay: "only" });
  }
  return out;
}

/** At the start of a week; nothing for events that have begun or that nobody of the team would start in. */
export function setWeekGoals(st: Career): void {
  const goals = st.week_goals ??= [];
  for (const series of LEVELS) {
    const round = st.calendar.races.find((r) => r.series === series && r.week === st.week)?.round;
    if (round === undefined || goals.some((g) => g.series === series && g.round === round) || st.history.races.some((r) => r.series === series && r.round === round)) continue;
    const all = ideas(weekendOutlook(st, series, round), series, round, st.nation).filter((g) => g.chance > 0);
    if (!all.length) continue;
    const fair = all.filter((g) => g.chance >= LIMITS[0] && g.chance <= LIMITS[1]), last = goals.findLast((g) => g.series === series)?.topic;
    // Something else than last time; first the kind of goal, then one of them
    const topics = unique(fair.map((g) => g.topic)), fresh = topics.filter((t) => t !== last), topic = topics.length ? pickOne(fresh.length ? fresh : topics) : null;
    goals.push(topic ? pickOne(fair.filter((g) => g.topic === topic)) : best(all, (g) => -Math.abs(g.chance - AIM))!);
  }
}

/** This season's, oldest first. */
export function weekGoals(st: Career): (Goal & Status)[] {
  if (!st.week_goals?.length) return [];
  const season = seasonSoFar(st);
  return st.week_goals.map((g) => goalStatus(g, st, season));
}
export const weekGoalTrust = (goals: Status[]): number => sum(goals.map((g) => g.done ? REACHED : g.missed ? MISSED : 0));
