// From one week to the next, and from one season to the next. A year goes like this: preseason
// (week 0: budget, coaches and the training plan), the weeks with races, then finishSeason(). After that come
// the talks about the player's job if there is something to decide, and team day.
import { athletes, nations } from "../core/data.ts";
import { sum } from "../core/util.ts";
import { firstBudgets, budgetLeft } from "./budget.ts";
import { newCalendar, seasonWeeks, weeksToChamps } from "./calendar.ts";
import { worldCupChances } from "./chances.ts";
import { champsWeek, mustName } from "./champs_team.ts";
import { nextOwnRace } from "./career_race.ts";
import { coachRests, runCoaches, runsJob, scoutWeek, squadChanges } from "./coach_jobs.ts";
import { comebackStatus, restComebacks, setComebacks } from "./comebacks.ts";
import { goalsStatus, goalStatus, makeGoals, teamStrength } from "./goals.ts";
import { playedSeason } from "./history.ts";
import { decideBid } from "./hosting.ts";
import { newJob, openTalks, seasonRecord } from "./job.ts";
import { nextMoment } from "./moments.ts";
import { newPlan, settlePlan } from "./season_plan.ts";
import { newTeamLife, weeklyMoods } from "./mood.ts";
import { challengePay, followSquads, settleObjectives } from "./objectives.ts";
import { newPeaks } from "./peaks.ts";
import { watchTeam, withPotential } from "./potential.ts";
import { chooseRivals, rivalMoods } from "./rival_teams.ts";
import { rebuildWeeks } from "./rebuild.ts";
import { summerRivals, weeklyRivals } from "./rivals.ts";
import { ensureTraits } from "./made.ts";
import { ensureRoots, skierWaits } from "./recruits.ts";
import { ensureScouting, newScouting, scoutingWaits } from "./scouting.ts";
import { noSquads, settleSquads } from "./squads.ts";
import { newSummer, skipSummer } from "./summer.ts";
import { openMarket, syncLevels } from "./staff.ts";
import { seasonGlobes } from "./standings.ts";
import { closeTeamDay, firstJuniors, teamReady } from "./team_day.ts";
import { getDev, TIRED_BELOW, trainingWeek } from "./training.ts";
import type { Career, CheerLine, Setback, Squads, TeamLife } from "./types.ts";
import type { Gender } from "../core/types.ts";
import { squadNames } from "./squads.ts";
import { setWeekGoals } from "./week_goals.ts";
import { startNewSeason } from "./world.ts";

export const SAVE_VERSION = 4;

/** A new career with one of the nations. */
export function newCareer(saveName: string, playerName: string, nation: string): Career {
  const now = new Date().toISOString(), season = 2026;
  const st: Career = {
    meta: { save_name: saveName, player_name: playerName, created_at: now, last_saved_at: now, version: SAVE_VERSION },
    nation, season, week: 0, squads: { M: noSquads(), W: noSquads() }, devs: {}, season_plan: newPlan(), plans: {},
    world: { athletes: athletes.map(withPotential), nations: nations.map((n) => ({ ...n })) }, calendar: newCalendar(season),
    history: { races: [], results: {} }, standings: {}, previous_standings: {}, medals: [], goals: null, objectives: {}, last_topics: [], first_strength: null,
    budgets: {}, money: { income: {}, saved: 0 }, staff: {}, pupils: {}, bonds: {}, alumni: [], sponsor: null, skis: { today: null, past: [] }, jobs: {}, scouting: newScouting(), looks: {}, slow_looks: true, fair_overall: true, full_fields: true, hard_objectives: true, unseen: {}, roots: {}, peaks: {}, rivals: {}, inbox: [],
    team_life: newTeamLife(), moments_seen: {},
    offseason: { first: true, moves: [], retired: [], stars: [], juniors: [], team: null, coaches: {}, coach_offer: null, coach_left: [], sponsors: [] },
    job: { trust: 0, until: 0, extra: 0, name: 0 }, record: [], found: [], stayed: {}, past_seasons: {}, careers: [], records: [],
  };
  firstBudgets(st);
  newPeaks(st);
  syncLevels(st); // nobody works for the team yet: that is up to the player
  openMarket(st);
  firstJuniors(st);
  ensureScouting(st);
  ensureRoots(st);
  ensureTraits(st);
  settleSquads(st);
  st.job = newJob(st);
  st.first_strength = teamStrength(st);
  makeGoals(st);
  chooseRivals(st);
  st.offseason!.summer = newSummer(st, 1); // a short one to begin with
  return st;
}

/** Week 0: the budget, the coaches and the training plan of the season are settled, next to squads and scouting. */
export const inPreseason = (st: Career): boolean => !!st.offseason && !st.offseason.team && !st.job.talks;
export function startSeason(st: Career): void {
  skipSummer(st);
  st.offseason = null;
  st.inbox = [];
  summerRivals(st);
  st.money.saved = budgetLeft(st);
  settleSquads(st);
  runCoaches(st);
  settlePlan(st);
  ensureScouting(st);
  if (runsJob(st, "scouting")) scoutWeek(st);
}

// ---- Weeks -------------------------------------------------------------------

/** One week later: training, moods, what the coaches do and what comes up. */
export function nextWeek(st: Career): void {
  for (const n of coachRests(st)) st.plans[n] = "rest";
  trainingWeek(st);
  Object.assign(st, { plans: {}, trains: [], entries: {} }); // a week off is only for one week
  rebuildWeeks(st);
  watchTeam(st);
  st.week++;
  ensureTraits(st);
  worldCupChances(st);
  champsWeek(st);
  restComebacks(st);
  st.team_life.cheered.push(...comebackStatus(st).filter((g) => g.done));
  weeklyMoods(st);
  weeklyRivals(st);
  rivalMoods(st);
  decideBid(st);
  runCoaches(st);
  followSquads(st);
  setWeekGoals(st);
  nextMoment(st);
  setComebacks(st);
  ensureScouting(st);
}
/**
 * Weeks that go by on the way to a race the player has chosen. Nobody holds it against the
 * player that they couldn't be asked.
 */
export async function passWeeks(st: Career, until: number, races: () => Promise<void>): Promise<void> {
  while (st.week < until) {
    await races();
    st.team_life.moment = null;
    if (!runsJob(st, "training")) for (const n of squadNames(st)) if (getDev(st, n).energy < TIRED_BELOW) st.plans[n] = "rest";
    nextWeek(st);
  }
}
/** Something in this week is for the player to decide or to see. */
export const needsPlayer = (st: Career): boolean => !!st.team_life.moment || mustName(st) || (skierWaits(st) && st.scouting.skier!.week === st.week) || [0, -2].includes(weeksToChamps(st));
/** Weeks without a race of their own pass by themselves. */
export const stopsAdvance = (st: Career): boolean => !!nextOwnRace(st) || scoutingWaits(st);
export const seasonOver = (st: Career): boolean => st.week >= seasonWeeks(st);

/** What to compare with, for weekNews(). */
export interface Before {
  squads: Record<Gender, Squads>;
  setbacks: Map<string, Setback>;
}
export const rememberWeek = (st: Career): Before => (
  { squads: { ...st.squads }, setbacks: new Map(Object.entries(st.devs).flatMap(([n, d]) => d.setback ? [[n, { ...d.setback }] as const] : [])) }
);
export interface WeekNews {
  cheered: CheerLine[];
  words: TeamLife["news"];
  /** The player's athletes with a new setback, by its name. */
  setbacks: Map<string, string[]>;
  /** Stars of other nations who can't race. */
  starsOut: { fullName: string; nation: string; setback: Setback }[];
  up: string[];
  rest: string[];
}
/** What has happened since `before`; it is news only once. */
export function weekNews(st: Career, before: Before): WeekNews {
  const mine = new Set(squadNames(st)), setbacks = new Map<string, string[]>(), starsOut: WeekNews["starsOut"] = [];
  for (const n of mine) {
    const now = st.devs[n]?.setback;
    if (now && !before.setbacks.has(n)) setbacks.set(now.name, [...setbacks.get(now.name) ?? [], n]);
  }
  for (const a of st.world.athletes) {
    const setback = st.devs[a.fullName]?.setback;
    if (a.overall_rating >= 91 && !mine.has(a.fullName) && setback?.level === 3 && before.setbacks.get(a.fullName)?.level !== 3) starsOut.push({ fullName: a.fullName, nation: a.nation, setback });
  }
  const { cheered, news: words } = st.team_life;
  st.team_life.cheered = [];
  st.team_life.news = [];
  return { cheered, words, setbacks, starsOut, ...runsJob(st, "squads") ? squadChanges(before.squads, st) : { up: [], rest: [] } };
}

// ---- The end of a season -----------------------------------------------------

/** Closes the season: keeps its globes and goals. Then the off-season follows, unless the player's job has to be talked about first. */
export function finishSeason(st: Career): void {
  worldCupChances(st, true);
  settleObjectives(st, undefined, true);
  const goals = goalsStatus(st);
  st.record.push(seasonRecord(st));
  st.careers.push(...playedSeason(st));
  st.last_topics = goals.map((g) => g.topic);
  if (st.sponsor) st.sponsor.done = st.sponsor.goals.map((g) => goalStatus(g, st).done);
  openTalks(st);
  st.past_seasons[st.season] = { globes: seasonGlobes(st), goals, history: st.history };
  st.job.goal_pay = sum(goals.map((g) => g.done ? g.pay : 0));
  st.job.challenge_pay = challengePay(st);
  if (!st.job.talks) nextSeason(st);
}
export function nextSeason(st: Career): void {
  const { goal_pay = 0, challenge_pay = 0 } = st.job;
  delete st.job.goal_pay;
  delete st.job.challenge_pay;
  delete st.job.hoped;
  startNewSeason(st, goal_pay, challenge_pay);
  ensureTraits(st);
}
/** Team day is done: goals for the new season, and the preseason begins. */
export function leaveTeamDay(st: Career): boolean {
  if (!teamReady(st)) return false;
  closeTeamDay(st);
  ensureScouting(st);
  ensureRoots(st);
  ensureTraits(st);
  st.first_strength ??= teamStrength(st);
  makeGoals(st);
  chooseRivals(st);
  st.offseason!.summer = newSummer(st);
  return true;
}
