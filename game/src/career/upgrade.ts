// Careers saved by an older version get what has been added since.
import { pickOne } from "../core/rng.ts";
import { COACH_JOBS, levelPrice, SPONSOR_PAY } from "./budget.ts";
import { makeSponsors } from "./goals.ts";
import { ensureRoots } from "./recruits.ts";
import { SAVE_VERSION } from "./season.ts";
import { BRANDS } from "./sponsors.ts";
import { ensureStaff, fillMarket, newCoach, openMarket } from "./staff.ts";
import type { Career, Coach } from "./types.ts";

export function upgrade(st: Career): Career {
  st.rivals ??= {};
  st.inbox ??= [];
  ensureRoots(st);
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
  st.sponsor = { brand: pickOne(Object.keys(BRANDS)), kind: "safe", pay: SPONSOR_PAY, bonus: 0, goal: null };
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
