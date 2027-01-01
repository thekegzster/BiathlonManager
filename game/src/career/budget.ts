// Team budget. Every off-season each nation gets money for its size and results and spends it on
// its people and on places in the team (squads.ts). Other nations only have levels from 0 to 4 for
// everything, where 2 is average and changes nothing. The player hires people (staff.ts), whose
// levels follow from what they are good at.
import type { Nation } from "../core/types.ts";
import { binomial, exponential, pickOne } from "../core/rng.ts";
import { clamp, count, mapValues, round, sum, unique } from "../core/util.ts";
import { hostIncome } from "./hosting.ts";
import { rivalBonus } from "./rival_teams.ts";
import { juniorMedals, medalTable, seasonGlobes, seasonMedals } from "./standings.ts";
import { GENDERS, settleSquads, SQUAD_LEVELS, teamFits } from "./squads.ts";
import type { Career, CoachJob, Department, Levels, Sponsor } from "./types.ts";

export const AVERAGE_LEVEL = 2;
export const MAX_LEVEL = 4; // the nth level costs n
export const COACH_GAIN = 0.30; // share of training progress per level
export const MEDICAL_RISK = 0.25; // share of illness and injury per level

export const DEPARTMENTS: Record<Department, string> = {
  ski_coach: "Ski Coach", shooting_coach: "Shooting Coach", medical: "Physio", wax: "Wax Tech", juniors: "Scout", squad: "Squad Size",
};
const DEPARTMENT_KEYS = Object.keys(DEPARTMENTS) as Department[];
export const COACH_JOBS = DEPARTMENT_KEYS.filter((d): d is CoachJob => d !== "squad");

const BASE_PAY = 7, SPOT_PAY = 2;
export const GOAL_PAY = 2;
const MAX_MEDAL_PAY = 3, MAX_GLOBE_PAY = 2, MAX_JUNIOR_PAY = 2;
export const SPONSOR_PAY = 3; // about what other nations get from theirs
const SPARE = 2; // left in a new career, so that a sponsor who pays little at first is a choice, too

/** Every department at `level`, and places for a team as large as the nation's in 2026. */
const allAt = (level: number, nation: string): Levels => ({ ski_coach: level, shooting_coach: level, medical: level, wax: level, juniors: level, squad: SQUAD_LEVELS[nation] ?? level });
export const averageTeam = (nation: string): Levels => allAt(AVERAGE_LEVEL, nation);
export const levelPrice = (level: number): number => level * (level + 1) / 2;
const budgetCost = (levels: Levels): number => sum(Object.values(levels).map(levelPrice));
export const teamLevels = (st: Career, nation = st.nation): Levels => st.budgets[nation] ?? averageTeam(nation);
/** Levels above average (negative if below). */
export const support = (st: Career, nation: string, department: Department): number => teamLevels(st, nation)[department] - AVERAGE_LEVEL;

// ---- Income ------------------------------------------------------------------

/** Enough, with an average season, for an average team of the size the nation is used to. */
export const federationPay = (nations: Nation[], nation: string): number =>
  BASE_PAY + round(sum(nations.filter((n) => n.nat === nation).map((n) => n.wc_spots)) / 2) + levelPrice(averageTeam(nation).squad);

interface Earned {
  goals?: number;
  challenges?: number;
  rivals?: number;
  medals?: number;
  globes?: number;
  juniors?: number;
  movedUp?: number;
  sponsor?: number;
}
type Income = Record<string, number>;
/** What a nation earned, by source. */
function seasonIncome(nations: Nation[], nation: string, e: Earned): Income {
  const lines = {
    Federation: federationPay(nations, nation), Goals: e.goals ?? 0, Challenges: e.challenges ?? 0, Rivals: e.rivals ?? 0, Medals: Math.min(MAX_MEDAL_PAY, e.medals ?? 0),
    Globes: Math.min(MAX_GLOBE_PAY, e.globes ?? 0), "Junior medals": Math.min(MAX_JUNIOR_PAY, e.juniors ?? 0), "World Cup spot": SPOT_PAY * (e.movedUp ?? 0),
    Sponsor: SPONSOR_PAY, "Sponsor bonus": e.sponsor ?? 0,
  };
  return Object.fromEntries(Object.entries(lines).filter(([, n]) => n > 0));
}

// ---- Spending ----------------------------------------------------------------

export const budgetTotal = (st: Career): number => sum(Object.values(st.money.income));
export const staffCost = (st: Career): number => sum(Object.values(st.staff).map((c) => c.pay));
export const budgetLeft = (st: Career): number => budgetTotal(st) - staffCost(st) - levelPrice(teamLevels(st).squad);

/** Places in the team; false if there isn't enough money, or too little room for the team. */
export function setSquadLevel(st: Career, level: number): boolean {
  const before = teamLevels(st), squads = st.squads;
  level = clamp(level, 0, MAX_LEVEL);
  if (levelPrice(level) - levelPrice(before.squad) > budgetLeft(st) && level > before.squad) return false;
  st.budgets[st.nation] = { ...before, squad: level };
  if (st.offseason?.team) return true;
  st.squads = { ...squads };
  settleSquads(st);
  if (level >= before.squad || GENDERS.every((g) => teamFits(st, g, st.squads[g]))) return true;
  st.budgets[st.nation] = before;
  st.squads = squads;
  return false;
}

/** Buys one level after another, each nation with its own preferences. The size of the team stays what it always was. */
function rivalSpending(money: number, nation: string): Levels {
  const levels = allAt(0, nation);
  money -= budgetCost(levels);
  const taste = mapValues(levels, () => exponential() + 0.5);
  while (true) {
    const open = DEPARTMENT_KEYS.filter((d) => d !== "squad" && levels[d] < MAX_LEVEL && levels[d] + 1 <= money);
    if (!open.length) return levels;
    money -= ++levels[pickOne(open, open.map((d) => taste[d]))];
  }
}

/** The levels of a team the player takes over, cut back where they are highest until the money is enough. Places in the team are kept as long as possible. */
function affordable(levels: Levels, money: number): Levels {
  const out = { ...levels };
  while (budgetCost(out) > money) {
    const people = COACH_JOBS.filter((d) => out[d] > 0);
    out[people.length ? people.reduce((a, b) => out[b] > out[a] ? b : a) : "squad"]--;
  }
  return out;
}

/** New budgets for everyone, from what each nation earned. */
function settleBudgets(st: Career, income: Record<string, Income>): void {
  const before = teamLevels(st), saved = st.money.saved;
  st.budgets = mapValues(income, (lines, n) => rivalSpending(sum(Object.values(lines)), n));
  st.money = { income: { ...income[st.nation], ...(saved > 0 ? { Saved: saved } : {}) }, saved: 0 };
  // Those who already work for the player have contracts; staffSummer() looks after them
  st.budgets[st.nation] = Object.keys(st.staff).length ? before : affordable(before, budgetTotal(st) - SPARE);
}

/** A new career: everyone starts with what their federation pays, plus an average season. */
export function firstBudgets(st: Career): void {
  const { nations } = st.world;
  settleBudgets(st, Object.fromEntries(unique(nations.map((n) => n.nat)).map((n) => [n, seasonIncome(nations, n, { goals: GOAL_PAY })])));
}

/** What another nation's goals and challenges bring in. They aren't followed, so they reach about a third of their goals. */
export const rivalPay = (st: Career, nation: string): { goals: number; challenges: number } => (
  { goals: GOAL_PAY * binomial(4, 1 / 3), challenges: binomial(count(st.world.athletes, (a) => a.nation === nation), 0.07) }
);

/** What the goals of the sponsor brought in. */
const sponsorBonus = (s: Sponsor | null): number => s ? sum(s.goals.map((g, i) => s.done?.[i] ? g.pay : 0)) : 0;

/** After a season. */
export function seasonBudgets(st: Career, goals: number, challenges: number, before: Nation[], now: Nation[]): void {
  const medals = medalTable(seasonMedals(st)), globes = seasonGlobes(st), young = juniorMedals(st);
  const income = Object.fromEntries(unique(now.map((n) => n.nat)).map((nation) => [nation, seasonIncome(now, nation, {
    ...(nation === st.nation ? { goals, challenges, sponsor: sponsorBonus(st.sponsor), rivals: rivalBonus(st) } : rivalPay(st, nation)),
    medals: medals.find((m) => m.nation === nation)?.total, globes: count(globes, (g) => g.nation === nation), juniors: count(young, (n) => n === nation),
    movedUp: count(now, (n) => { const was = before.find((b) => b.nat === nation && b.gender === n.gender); return n.nat === nation && n.wc_spots > 0 && (was?.wc_spots === 0 || !!was?.holds); }),
  })]));
  if (st.job.extra > 0) income[st.nation].Contract = st.job.extra;
  Object.assign(income[st.nation], hostIncome(st));
  settleBudgets(st, income);
}
