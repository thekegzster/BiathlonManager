// Careers saved by an older version get what has been added since.
import { easeObjectives, makeObjectives, seasonShooting } from "./objectives.ts";
import { meetProspects, mendRaces } from "./scouting.ts";
import { newcomerAge } from "../core/data.ts";
import { lopsided } from "../core/ratings.ts";
import { pickOne } from "../core/rng.ts";
import { fillFields } from "../race/startlists.ts";
import { budgetLeft, COACH_JOBS, levelPrice, SPONSOR_PAY } from "./budget.ts";
import { moreJuniorRaces } from "./calendar.ts";
import { makeSponsors } from "./goals.ts";
import { setWeekGoals } from "./week_goals.ts";
import { lookAt, withPotential } from "./potential.ts";
import { ensureRoots } from "./recruits.ts";
import { chooseRivals } from "./rival_teams.ts";
import { seasonOutlook } from "./outlook.ts";
import { newPlan } from "./season_plan.ts";
import { SAVE_VERSION } from "./season.ts";
import { BRANDS } from "./sponsors.ts";
import { ensureStaff, fillMarket, newCoach, openMarket } from "./staff.ts";
import { newWish } from "./summer.ts";
import { drawTraits } from "./traits.ts";
import type { Career, Coach, Goal, Rebuild, Sponsor, Keen, TraitId } from "./types.ts";

const FRESH_WEEKS = 3;

/** The coaches once knew their own team from the first day. In a running career they keep what they could have learned by now. */
function slowLooks(st: Career): void {
  if (st.slow_looks) return;
  const learned = Math.min(4, 5 * (st.season - 2026) + 0.8 * st.week);
  lookAt(st, st.world.athletes.filter((a) => a.nation === st.nation).map((a) => a.fullName), learned);
  st.slow_looks = true;
}

/** Athletes once blamed their shooting in summer, no matter how they had shot. */
function honestWish(st: Career): void {
  const s = st.offseason?.summer;
  if (s?.wish && s.stop < s.stops.length && /cost me last winter\. Let me|on the mat|long year|three years|stronger from up/.test(s.wish.text) && !s.wish.text.startsWith("Standing")) s.wish = newWish(st, s);
}

/** Athletes on a team once had traits, too, and racing gave them more. */
function onlyJuniorTraits(st: Career): void {
  for (const a of [...st.world.athletes, st.scouting?.skier?.athlete, st.offseason?.team?.guest?.athlete]) for (const k of ["traits", "gold", "made"]) if (a) delete (a as unknown as Record<string, unknown>)[k];
  st.inbox = st.inbox.filter((m) => (m.kind as string) !== "made");
}

/** Some once were homesick; a junior who was nothing else gets another trait. */
function nobodyHomesick(st: Career): void {
  const s = st.scouting, was = (t: string) => t === "homesick", clean = (a: { traits?: TraitId[] } | undefined, anew: boolean) => {
    if (!a?.traits?.some(was)) return;
    a.traits = a.traits.filter((t) => !was(t));
    if (anew && !a.traits.length) a.traits = drawTraits();
  };
  if (!s) return;
  for (const p of s.prospects) clean(p, true);
  for (const n of Object.values(s.notes ?? {})) clean(n, false);
  for (const r of s.races) if (r.noticed) r.noticed = r.noticed.filter((n) => !was(n.trait));
}

/** Some athletes had no age, and as little left to grow as someone of 27. */
function knownAges(st: Career): void {
  st.world.athletes = st.world.athletes.map((a) => {
    if (a.age !== null) return a;
    const b = withPotential({ ...a, age: newcomerAge(a.fullName) + st.season - 2026 });
    return { ...b, guess: a.guess, potential: Math.max(a.potential, b.potential) };
  });
}

/** Sponsors once had one goal at most, and some paid a lot for it. */
function twoGoals(st: Career): void {
  const now = (s: Sponsor): Sponsor => {
    if (s.goals) return s;
    const { brand, pay, goal, done } = s as Omit<Sponsor, "done"> & { goal: Goal | null; done?: boolean };
    return { brand, pay, goals: goal ? [{ ...goal, pay: Math.min(5, goal.pay) }] : [], ...goal && done !== undefined && { done: [done] } };
  };
  const old = st.offseason?.sponsors ?? [], again = old.some((s) => !s.goals) && !st.offseason!.team && !st.job.talks;
  if (st.sponsor) st.sponsor = now(st.sponsor);
  if (!st.offseason?.sponsors) return;
  st.offseason.sponsors = old.map(now);
  const before = { sponsor: st.sponsor, sponsors: st.offseason.sponsors, pay: st.money.income.Sponsor };
  if (!again) return;
  makeSponsors(st);
  if (budgetLeft(st) >= 0) return;
  // The money is spent already, so they keep what they had
  Object.assign(st, { sponsor: before.sponsor });
  st.offseason.sponsors = before.sponsors;
  st.money.income.Sponsor = before.pay;
}

/** Not between two seasons: then they come with the next one. */
function rivalNations(st: Career): void {
  if (!st.rival_teams?.teams.every((t) => t.stake) && !st.offseason?.team && !st.job.talks) chooseRivals(st);
}

/** The team once peaked at one venue, and the training was planned week by week. What is still open can be picked. */
function seasonPlan(st: Career): void {
  if (st.season_plan) return;
  const old = st as { blocks?: unknown }, peak = st.calendar.races.find((r) => r.series === "World Cup" && r.round === st.peaks[st.nation]);
  st.season_plan = { ...newPlan(), peaks: peak ? [peak.week] : [] };
  delete old.blocks;
  delete st.peaks[st.nation];
  for (const [n, plan] of Object.entries(st.plans)) if (plan !== "rest") delete st.plans[n];
}

/** A weak side once counted no more than any other. What they can still gain stays the same. */
function fairOverall(st: Career): void {
  if (st.fair_overall) return;
  const guest = st.offseason?.team?.guest?.athlete;
  for (const a of [...st.world.athletes, ...st.scouting?.prospects ?? [], ...guest ? [guest] : []]) {
    const by = Math.min(lopsided(a), a.overall_rating - 1);
    a.overall_rating -= by;
    a.potential -= by;
  }
  st.fair_overall = true;
}

/** World Cup fields were once smaller. */
function fullFields(st: Career): void {
  if (st.full_fields) return;
  st.world.nations = fillFields(st.world.nations, st.world.athletes);
  st.full_fields = true;
}

/** The first two objectives were once easier, and brought less. A season that has only just begun gets new ones. */
function hardObjectives(st: Career): void {
  if (st.hard_objectives) return;
  if (st.goals && st.week <= FRESH_WEEKS && !st.offseason && Object.keys(st.objectives).length) makeObjectives(st, seasonOutlook(st), (o) => o.level === "challenge");
  st.hard_objectives = true;
}

export function upgrade(st: Career): Career {
  fairOverall(st);
  fullFields(st);
  st.rivals ??= {};
  st.inbox ??= [];
  st.plans ??= {};
  seasonPlan(st);
  // One athlete at a time could be rebuilt
  const old = st as { rebuild?: Rebuild | null };
  if (old.rebuild) st.rebuilds = [old.rebuild];
  delete old.rebuild;
  ensureRoots(st);
  twoGoals(st);
  knownAges(st);
  slowLooks(st);
  honestWish(st);
  onlyJuniorTraits(st);
  nobodyHomesick(st);
  moreJuniorRaces(st);
  easeObjectives(st);
  seasonShooting(st);
  hardObjectives(st);
  if (st.scouting) {
    mendRaces(st.scouting);
    // Prospects once had no traits, and nobody asked them
    if (!st.scouting.keen) {
      meetProspects(st);
      // Nobody could be won over before a team day that has already begun
      if (st.offseason?.team) for (const k of Object.values<Keen>(st.scouting.keen)) if (k.other) Object.assign(k, { other: null, value: 75 });
    }
  }
  if (st.meta.version >= SAVE_VERSION) {
    fillMarket(st);
    rivalNations(st);
    if (!st.offseason) setWeekGoals(st); // a week that began before there were any
    return st;
  }
  // Version 4: people with skills and contracts, a physio, a wax tech and a sponsor
  for (const levels of Object.values(st.budgets)) levels.wax ??= pickOne([1, 2, 3]);
  Object.assign(st, { pupils: {}, bonds: {}, alumni: [], skis: { today: null, past: [] } });
  const mine = st.budgets[st.nation];
  mine.wax = 2;
  for (const job of COACH_JOBS) {
    const old = st.staff[job] as Pick<Coach, "name" | "nation" | "level" | "trait"> | undefined;
    if (old) st.staff[job] = { ...newCoach(st, job, old.level, { name: old.name, nation: old.nation, trait: old.trait }), pay: levelPrice(old.level), since: st.season - 1, until: st.season + pickOne([0, 1, 2]) };
  }
  ensureStaff(st);
  st.money.income.Sponsor = SPONSOR_PAY;
  st.sponsor = { brand: pickOne(Object.keys(BRANDS)), pay: SPONSOR_PAY, goals: [] };
  if (st.offseason) {
    const { coach_offer } = st.offseason;
    st.offseason.sponsors = [st.sponsor];
    openMarket(st);
    st.offseason.coach_offer = coach_offer;
    if (!st.offseason.team && !st.job.talks) makeSponsors(st);
  }
  st.meta.version = SAVE_VERSION;
  rivalNations(st);
  return st;
}
