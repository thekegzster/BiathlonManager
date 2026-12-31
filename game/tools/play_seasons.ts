// Plays whole careers without a player and writes down what the seasons looked like, one line per
// season: a check that the balance still holds after a change.
//   deno run -A tools/play_seasons.ts <nation> <seasons> <seed> <out.json>
import { setSeed } from "../src/core/rng.ts";
import { count, mean } from "../src/core/util.ts";
import { simulateWeek } from "../src/career/career_race.ts";
import { DUTIES, setJob } from "../src/career/coach_jobs.ts";
import { goalsStatus } from "../src/career/goals.ts";
import { trustNow, signContract } from "../src/career/job.ts";
import { objectivesStatus, settleObjectives } from "../src/career/objectives.ts";
import { finishSeason, leaveTeamDay, newCareer, nextWeek, seasonOver, startSeason } from "../src/career/season.ts";
import { ownAthletes, ownTeam, SQUAD_KEYS, GENDERS } from "../src/career/squads.ts";
import { racesOf, soloOf } from "../src/career/standings.ts";
import { answerMoment } from "../src/career/moments.ts";
import { makeOffer, releaseAthlete, signProspect } from "../src/career/team_day.ts";
import { answerGuest } from "../src/career/recruits.ts";
import { currentAthletes } from "../src/career/training.ts";
import { weekGoals } from "../src/career/week_goals.ts";
import { budgetLeft, budgetTotal } from "../src/career/budget.ts";
import { hireCoach, openJobs, termPay } from "../src/career/staff.ts";

const [nation, seasons, seed, out] = Deno.args;
setSeed(+seed);
const t0 = performance.now();
const st = newCareer("check", "Test", nation);
const lines: Record<string, number>[] = [];
for (let s = 0; s < +seasons; s++) {
  // The best coach there is money for, for every open job
  for (const [i, job] of openJobs(st).entries()) {
    const share = Math.ceil(budgetLeft(st) / (openJobs(st).length || 1) + (i ? 0 : 1));
    const best = [...st.offseason?.coaches[job] ?? []].filter((c) => termPay(c, 2) <= Math.min(share, budgetLeft(st))).sort((a, b) => b.level - a.level)[0];
    if (best) hireCoach(st, job, best.name, 2);
  }
  startSeason(st);
  for (const d of DUTIES) setJob(st, d, true);
  const start = { all: mean(st.world.athletes.map((a) => a.overall_rating)), own: mean(ownAthletes(st).map((a) => a.overall_rating)) };
  const week: number[][] = [];
  let moments = 0;
  for (;;) {
    if (st.team_life.moment) { moments++; answerMoment(st, 0); }
    for (const _ of simulateWeek(st));
    const team = ownTeam(st), all = currentAthletes(st, st.world.athletes);
    week.push([mean(team.map((a) => a.energy)), mean(team.map((a) => a.mood)), mean(all.map((a) => a.energy)), mean(all.map((a) => a.form)), mean(all.map((a) => a.setback ? 1 : 0)), mean(all.map((a) => a.out ? 1 : 0))]);
    if (seasonOver(st)) break;
    nextWeek(st);
  }
  const at = (i: number) => mean(week.map((w) => w[i]));
  settleObjectives(st, undefined, true);
  const races = racesOf(st.history), wc = races.filter((r) => r.series === "World Cup"), solo = wc.map((r) => soloOf(r.results)).filter((r) => r.length), goals = goalsStatus(st);
  const obj = Object.keys(st.objectives).flatMap((n) => objectivesStatus(st, n)), top = solo.flatMap((r) => r.slice(0, 10)), all = currentAthletes(st, st.world.athletes);
  const share = (level: string) => { const own = obj.filter((o) => o.level === level); return count(own, (o) => o.done) / own.length; };
  const line: Record<string, number> = {
    races: races.length, wc_starters: mean(solo.map((r) => r.length)), top10_miss: mean(top.map((r) => r.total_misses)), miss: mean(solo.flat().map((r) => r.total_misses)),
    top10_rating: mean(top.map((r) => st.world.athletes.find((a) => a.fullName === r.fullName)!.overall_rating)), gap10: mean(solo.map((r) => r[9].race_seconds! - r[0].race_seconds!)),
    winners: new Set(solo.map((r) => r[0].fullName)).size, own_wc_wins: count(solo, (r) => r[0].nation === st.nation), own_wc_top10: count(top, (r) => r.nation === st.nation),
    own_medals: st.medals.filter((m) => m.season === st.season && m.nation === st.nation).length,
    energy: at(0), mood: at(1), all_energy: at(2), form: at(3), setback: at(4), out: at(5), growth: mean(all.map((a) => a.overall_rating)) - start.all, own_growth: mean(ownTeam(st).map((a) => a.overall_rating)) - start.own,
    grown_base: mean(Object.values(st.devs).map((d) => d.base.ski)), moments, week_goals: count(weekGoals(st), (g) => g.done) / weekGoals(st).length, goals_done: count(goals, (g) => g.done) / goals.length, steady: share("steady"), good: share("good"), challenge: share("challenge"),
    money: budgetTotal(st), junior_races: races.filter((r) => r.series === "Junior Cup").length, standings_top: st.standings.world_cup_m[0].points, standings_30: st.standings.world_cup_m[29].points,
    prospects: st.scouting.prospects.length, starred: st.scouting.starred.length, local_races: st.scouting.races.length, tests: Object.keys(st.scouting.tests).length, looked: mean(Object.values(st.looks)),
    records: st.records.length, trust: trustNow(st, true), young_own: count(ownAthletes(st), (a) => (a.age ?? 30) <= 22),
  };
  finishSeason(st);
  if (st.job.talks) signContract(st, st.job.talks.verdict === "fired" ? { go: st.job.talks.offers[0].nation } : { stay: st.job.talks.ends ? st.job.talks.verdict === "warning" ? 1 : 2 : 0 });
  const team = st.offseason!.team!;
  line.leaving = team.leaving.length;
  if (team.guest) answerGuest(st, false);
  for (const l of [...team.leaving]) makeOffer(st, l.fullName, "go");
  for (const g of GENDERS) {
    for (const p of [...st.scouting.prospects].filter((p) => p.gender === g && p.fullName in st.looks).sort((a, b) => b.overall_rating - a.overall_rating).slice(0, 2)) signProspect(st, p.fullName);
  }
  while (!leaveTeamDay(st)) {
    const over = GENDERS.flatMap((g) => ownAthletes(st).filter((a) => a.gender === g && !st.offseason?.team?.released.includes(a.fullName))).sort((a, b) => a.overall_rating - b.overall_rating)[0];
    releaseAthlete(st, over.fullName);
  }
  Object.assign(line, {
    retired_world: st.offseason!.stars.length, size: st.world.athletes.length, own_size: ownAthletes(st).length, mean_rating: mean(st.world.athletes.map((a) => a.overall_rating)), mean_age: mean(st.world.athletes.map((a) => a.age ?? 27)),
    top60: mean(st.world.athletes.filter((a) => a.gender === "M").map((a) => a.overall_rating).sort((a, b) => b - a).slice(0, 60)), wc_nations: count(st.world.nations, (n) => n.wc_spots > 0),
    wc_spots: mean(st.world.nations.map((n) => n.wc_spots)), squad_sizes: mean(GENDERS.flatMap((g) => SQUAD_KEYS.map((k) => st.squads[g][k].length))),
  });
  lines.push(line);
}
if (out) Deno.writeTextFileSync(out, JSON.stringify(lines));
console.log(`${nation} ${seasons} seasons in ${((performance.now() - t0) / 1000).toFixed(1)} s, save ${(JSON.stringify(st).length / 1e6).toFixed(1)} MB`);
