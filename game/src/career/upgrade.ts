// Careers saved by an older version get what has been added since.
import { pickOne } from "../core/rng.ts";
import { budgetLeft, COACH_JOBS, levelPrice, SPONSOR_PAY } from "./budget.ts";
import { makeSponsors } from "./goals.ts";
import { ensureRoots } from "./recruits.ts";
import { SAVE_VERSION } from "./season.ts";
import { BRANDS } from "./sponsors.ts";
import { ensureStaff, fillMarket, newCoach, openMarket } from "./staff.ts";
import type { Career, Coach, Goal, Sponsor } from "./types.ts";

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

export function upgrade(st: Career): Career {
  st.rivals ??= {};
  st.inbox ??= [];
  ensureRoots(st);
  twoGoals(st);
  if (st.meta.version >= SAVE_VERSION) {
    fillMarket(st);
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
  return st;
}
