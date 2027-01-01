// Jobs the player can hand to a coach. What the coach does is always there to see and to change;
// next week they decide again. How well they do it depends on their planning, and some of it on their
// character. Without a coach a job is the player's.
import type { Gender } from "../core/types.ts";
import { chance, normal, shuffle } from "../core/rng.ts";
import { best, count, mean, round, sortBy, top, unique, without } from "../core/util.ts";
import { type Engine, zeroClicks } from "../race/simulate.ts";
import { groupSize, hasStartGroups, weatherCost } from "../race/weather.ts";
import { champsName, champsOn, juniorWeek, raceWeather, seasonWeeks, weeksToChamps } from "./calendar.ts";
import { projectedEnergy } from "./career_race.ts";
import { anyOf, away, base, type Context, energy, form, type Found, moment, momentContext, mood, option, perhaps, swap, weakest } from "./moments.ts";
import { awayNow } from "./mood.ts";
import { firstName } from "./names.ts";
import { impression, isUnseen } from "./potential.ts";
import { canRebuild, rebuildOdds, rebuildWorth } from "./rebuild.ts";
import { holdTryout, raceSeen, regionMap, watchRace } from "./scouting.ts";
import { ATTENTION, atLevel, isPupil, PUPILS, pupilsOf, skillLevel, trainsWith } from "./staff.ts";
import { arrangeSquads, GENDERS, IBU_READY, isJunior, ownNation, ownPlaces, ownTeam, squadNames, squadOf, trialOf } from "./squads.ts";
import { teamBlock } from "./blocks.ts";
import { draftPlan, settlePlan } from "./season_plan.ts";
import { scoutTalked } from "./wooing.ts";
import { getPlan, TIRED_BELOW, WORN_OUT } from "./training.ts";
import type { Career, Coach, CoachJob, Current, Duty, Moment, RaceInfo, RebuildPart, Squads } from "./types.ts";

export const COACH_DUTIES: Record<Duty, { label: string; coach: CoachJob }> = {
  training: { label: "Training", coach: "ski_coach" }, squads: { label: "Squads", coach: "ski_coach" },
  groups: { label: "Start groups", coach: "shooting_coach" }, sights: { label: "Zeroing", coach: "shooting_coach" }, scouting: { label: "Scouting", coach: "juniors" },
};
export const DUTIES = Object.keys(COACH_DUTIES) as Duty[];

// How far off they are, by level
const SEES_ENERGY = [14, 8, 4, 1]; // judging how tired somebody is
const SEES_SHAPE = [4, 2.5, 1.2, 0.4]; // comparing two athletes, in rating points
const PLANS_SEASON = [2.5, 1.6, 0.8, 0.2]; // choosing the weekends of the season plan, in form points
const KNOWS_ATHLETES = [9, 6, 3, 1]; // what an athlete should work on, in rating points
const TRAINS_ILL = [0.4, 0.2, 0.05, 0]; // chance to send someone ill to training
const READS_SKY = [0.65, 0.8, 0.92, 1]; // chance to read the forecast well
const CLICKS_OFF = [1.6, 1, 0.6, 0.25]; // sights, in clicks
const TRUSTS_SKY = [0.2, 0.4, 0.6, 0.75]; // how far the sights are set for the wind that is expected
const PLANS_TRIPS = [3, 1.6, 0.8, 0.3]; // choosing where to go: 0 is always the best place
const by = (skill: number[], coach: Coach) => atLevel(skill, skillLevel(coach, "judgement" in coach.skills ? "judgement" : "planning"), 1);

export const jobCoach = (st: Career, duty: Duty): Coach | undefined => st.staff[COACH_DUTIES[duty].coach];
export const runsJob = (st: Career, duty: Duty): boolean => !!st.jobs[duty] && !!jobCoach(st, duty);

/** Hands over a job or takes it back. The coach starts at once. */
export function setJob(st: Career, duty: Duty, on: boolean): void {
  st.jobs[duty] = on;
  if (!runsJob(st, duty)) return;
  if (duty === "training") coachTraining(st);
  if (duty === "squads") coachSquads(st);
  if (duty === "scouting") scoutWeek(st);
}
/** At the start of a week. */
export function runCoaches(st: Career): void {
  if (runsJob(st, "squads")) coachSquads(st);
  if (!runsJob(st, "training")) return;
  coachTraining(st);
  settlePlan(st);
}
const champsNear = (st: Career) => [1, 2].includes(weeksToChamps(st));

// ---- Training ----------------------------------------------------------------

/** One part of the season plan, the way the coach sees it; the rest stays as it is. */
export function coachPlan(st: Career, part: "peaks" | "easy" | "focus"): void {
  if (st.season_plan.set) return;
  const coach = jobCoach(st, "training"), there = { ...st, season_plan: structuredClone(st.season_plan) };
  if (part === "peaks") Object.assign(there.season_plan, { peaks: [], easy: null });
  if (part === "easy") there.season_plan.easy = null;
  draftPlan(there, { weekends: coach ? by(PLANS_SEASON, coach) : PLANS_SEASON[0], athletes: coach ? by(KNOWS_ATHLETES, coach) : KNOWS_ATHLETES[0] });
  if (part === "peaks" && there.season_plan.peaks.includes(st.season_plan.easy ?? -1)) st.season_plan.easy = null;
  Object.assign(st.season_plan, { [part]: there.season_plan[part] });
}
function coachTraining(st: Career): void {
  const coach = jobCoach(st, "training")!, mine = new Set(squadNames(st)), team = ownTeam(st).filter((a) => mine.has(a.fullName)), first = new Set(squadOf(st, "wc"));
  draftPlan(st, { weekends: by(PLANS_SEASON, coach), athletes: by(KNOWS_ATHLETES, coach) });
  // Where everyone's energy would be after next week's races
  const after = projectedEnergy(st, () => "range"), usual = { strict: 42, careful: 62, friend: 57 }[coach.trait] ?? 52, hard = teamBlock(st) === "ski" ? 12 : 0;
  for (const a of team) {
    // The best go fresh into the championships
    const below = champsNear(st) && first.has(a.fullName) ? coach.trait === "big" ? 84 : 74 : usual - hard, ill = a.setback && (a.out || !chance(by(TRAINS_ILL, coach)));
    if (ill || after[a.fullName] + normal(0, by(SEES_ENERGY, coach)) < below) st.plans[a.fullName] = "rest";
    else delete st.plans[a.fullName];
  }
}
/**
 * Those the coach rests this week, whoever runs the training: with their training they would be in the
 * red after next week's races. `trains`: the player wants them to train all the same.
 */
export function coachRests(st: Career): string[] {
  if (!st.staff.ski_coach || st.offseason || st.week >= seasonWeeks(st)) return [];
  const rests = new Set<string>(), could = squadNames(st).filter((n) => !st.trains?.includes(n) && getPlan(st, n) !== "rest");
  for (;;) {
    const after = projectedEnergy(st, (n) => rests.has(n) ? "rest" : getPlan(st, n)), more = could.filter((n) => !rests.has(n) && round(after[n]) < WORN_OUT);
    if (!more.length) return [...rests];
    for (const n of more) rests.add(n); // others may have to race for them, so look again
  }
}

// ---- Squads ------------------------------------------------------------------

/** Below this energy they take a week off racing. */
const raceLimit = (st: Career, coach: Coach): number =>
  champsOn(st) ? 30 : coach.trait === "strict" ? 35 : coach.trait === "careful" ? 56 : coach.trait === "big" && champsNear(st) ? 65 : 45;

/** The big names, who are never left out without asking: the best of the team, and anyone among the best 15 of the World Cup. */
function bigNames(st: Career, team: Current[]): string[] {
  if (!team.length) return [];
  const overall = st.standings[`world_cup_${team[0].gender.toLowerCase()}`] ?? [];
  return [best(team, (a) => a.overall_rating)!.fullName, ...overall.filter((s) => s.rank <= 15 && s.points > 0).map((s) => s.fullName)];
}
/** What an athlete is worth to the team this week. */
const raceValue = (a: Current) => a.overall_rating + 0.7 * a.form - 1.5 * (a.setback?.cost ?? 0);

export function coachSquads(st: Career): void {
  const coach = jobCoach(st, "squads")!, limit = raceLimit(st, coach), waits = st.team_life.promises.filter((p) => p.kind === "chance").map((p) => p.name);
  const all = ownTeam(st), gone = awayNow(st), youngFirst = coach.trait === "young";
  for (const g of GENDERS) {
    const team = all.filter((a) => a.gender === g);
    if (!team.length) continue;
    const now = st.squads[g], places = ownPlaces(st, g), holder = ownNation(st, g)?.holder, trial = trialOf(st, g), stars = bigNames(st, team);
    // Nobody loses their place for a point or two
    const names = sortBy(team.map((a) => ({
      name: a.fullName,
      value: raceValue(a) + normal(0, by(SEES_SHAPE, coach)) + (now.wc.includes(a.fullName) ? 3 : 0) + (now.ibu.includes(a.fullName) ? 1.5 : 0) + (youngFirst && isJunior(a) ? 4 : 0) +
        ((now.wc.includes(a.fullName) && stars.includes(a.fullName)) || waits.includes(a.fullName) ? 100 : 0) + (a.fullName === holder ? 200 : 0),
    })), (x) => -x.value).map((x) => x.name);

    // A week off for the ill and the empty, as long as there is someone to race instead. Those
    // already resting come back when they have recovered.
    const racing = names.slice(0, places.wc + places.ibu);
    const state = team.map((a) => {
      const absent = a.out || gone.includes(a.fullName);
      return { name: a.fullName, absent, unfit: absent || (a.setback?.level ?? 0) >= 2, energy: a.energy - (now.practice.includes(a.fullName) ? 15 : 0) };
    });
    const tired = sortBy(state.filter((a) => a.name !== trial), (a) => a.absent ? 0 : 1, (a) => a.unfit ? 0 : 1, (a) => a.energy).filter((a) => (a.unfit || a.energy < limit) && racing.includes(a.name));
    const resting = tired.slice(0, Math.max(count(tired, (a) => a.absent), Math.min(places.practice, team.length - places.wc))).map((a) => a.name);

    let left = without(names, ...resting);
    const wc = left.slice(0, places.wc);
    left = left.slice(places.wc);
    const byName = new Map(team.map((a) => [a.fullName, a])), juniors = left.filter((n) => isJunior(byName.get(n)!));
    const ready = left.filter((n) => !isJunior(byName.get(n)!) || byName.get(n)!.overall_rating >= IBU_READY || youngFirst);
    let ibu: string[], junior: string[];
    // In their own weeks the juniors race each other
    if (juniorWeek(st)) {
      junior = juniors.slice(0, places.junior);
      ibu = without(ready, ...junior).slice(0, places.ibu);
    } else {
      ibu = ready.slice(0, places.ibu);
      junior = without(juniors, ...ibu).slice(0, places.junior);
    }
    st.squads[g] = arrangeSquads({ wc, ibu, junior, practice: unique([...resting, ...without(left, ...ibu, ...junior)]) }, team, places);
  }
}

/** What changed for the World Cup and IBU Cup teams. */
export function squadChanges(before: Record<Gender, Squads>, st: Career): { up: string[]; rest: string[] } {
  const was = (k: "wc" | "ibu") => GENDERS.flatMap((g) => before[g][k]);
  return { up: without(squadOf(st, "wc"), ...was("wc")), rest: squadOf(st, "practice").filter((n) => [...was("wc"), ...was("ibu")].includes(n)) };
}

// ---- Start groups and sights -------------------------------------------------

export const readsSky = (st: Career): boolean => chance(by(READS_SKY, jobCoach(st, "groups")!));
/** The best athletes start when the forecast is best. */
export function coachGroups(st: Career, info: RaceInfo, picks: { fullName: string; overall_rating: number }[], reads = readsSky(st)): Map<string, number> {
  const weather = hasStartGroups(info.race_type) ? raceWeather(st, info) : null, out = new Map<string, number>();
  if (!weather || !picks.length) return out;
  const cost = weatherCost(weather.says);
  if (Math.max(...cost) - Math.min(...cost) < 5) return out;
  const order = sortBy([0, 1, 2], (g) => cost[g]);
  if (!reads) order.reverse();
  sortBy(picks, (a) => -a.overall_rating).forEach((a, i) => out.set(a.fullName, order[Math.floor(i / groupSize(picks.length))]));
  return out;
}

/** Clicks that bring an athlete's shots to the middle, about, and the wind they are set for. `later`: the wind expected at the first shooting. */
export const coachClicks = (st: Career, engine: Engine, name: string, later: number): { clickX: number; clickY: number; turn: number } =>
  ({ ...zeroClicks(engine, name, by(CLICKS_OFF, jobCoach(st, "sights")!)), turn: by(TRUSTS_SKY, jobCoach(st, "sights")!) * (later - engine.zero) });

// ---- Scouting ----------------------------------------------------------------

/** What the scout thinks of the prospects seen so far: where they could end up, and a little less for those who hardly have a sure place in that guess yet. */
const scoutOpinion = (st: Career) => st.scouting.prospects.filter((p) => p.fullName in st.looks).map((p) => (
  { fullName: p.fullName, gender: p.gender, region: p.region, looks: st.looks[p.fullName], worth: mean(impression(st, p)) - 4 / (1 + st.looks[p.fullName]) }
));
type Opinion = ReturnType<typeof scoutOpinion>;
const topOfBoth = (from: Opinion, n: number): Opinion => GENDERS.flatMap((g) => top(from.filter((o) => o.gender === g), n, (o) => o.worth));

/** A week of the scout: races in regions that promise most or that nobody has seen for long, the best names on the shortlist, and now and then a tryout for one of them. */
export function scoutWeek(st: Career): void {
  const s = st.scouting;
  // In the preseason the player may still hire another scout
  if (s.season === null || st.offseason) return;
  const coach = jobCoach(st, "scouting")!, weight = new Map(regionMap(st.nation).map((r) => [r.region, r.weight]));
  // Somebody has to talk to those everyone wants
  const unsure = s.prospects.filter((p) => s.starred.includes(p.fullName) && s.keen[p.fullName].value < 55);
  while (s.trips > 0) {
    const open = Object.keys(s.events).filter((r) => !raceSeen(s, r));
    if (!open.length) break;
    const good = topOfBoth(scoutOpinion(st), 8);
    const there = best(open, (r) => weight.get(r)! + count(good, (o) => o.region === r) + 0.8 * count(unsure, (p) => p.region === r) - 1.2 * count(s.races, (x) => x.region === r && x.season === s.season) + normal(0, by(PLANS_TRIPS, coach)))!;
    watchRace(st, there);
    const met = best(unsure.filter((p) => raceSeen(s, there)?.results.some((x) => x.fullName === p.fullName)), (p) => mean(impression(st, p)));
    if (met) scoutTalked(st, met.fullName);
  }
  // A few names for the player to look at. What the player takes off the list stays off; the scout
  // only drops own tips that others have overtaken
  const liked = scoutOpinion(st).filter((o) => o.looks >= 1), names = (n: number) => topOfBoth(liked, n).map((o) => o.fullName);
  const safe = [...names(6), ...Object.keys(s.tests)], over = s.starred.filter((n) => s.tips.includes(n) && !safe.includes(n)), fresh = without(names(4), ...s.tips);
  s.starred = unique([...without(s.starred, ...over), ...fresh]);
  s.tips = [...without(s.tips, ...over), ...fresh];
  // Tryouts are for the second half of the season, when it's clear who is worth one
  const weeks = seasonWeeks(st) - st.week + 1;
  while (s.tryouts > 0 && s.tryouts >= weeks) {
    const one = best(scoutOpinion(st).filter((o) => o.looks >= 1), (o) => o.worth - 5 * (s.tests[o.fullName]?.length ?? 0));
    if (!one) break;
    holdTryout(st, one.fullName);
  }
}

// ---- Questions ---------------------------------------------------------------
// The big calls stay with the player. A question is a moment that comes from a coach.

const ASK_CHANCE = 0.6, REBUILD_CHANCE = 0.25;
const worldCupNow = (ctx: Context) => runsJob(ctx.st, "squads") && ctx.now.some((r) => r.series === "World Cup");

const COACH_QUESTIONS: Record<string, (ctx: Context) => Found> = {
  /** A star with little left, just before the championships. */
  tired_star(ctx) {
    const weeks = ctx.toChamps, a = weeks >= 1 && weeks <= 3 ? anyOf(top(ctx.fit.filter((a) => a.squad === "wc" && a.energy < 66), 3, (a) => a.overall_rating))?.fullName : null;
    return a ? moment(a, `${firstName(a)} looks tired, and the ${champsName(ctx.st.season)} start in ${weeks}${weeks === 1 ? " week." : " weeks."} I'd leave them at home.`,
      option("Leave them home", "Good. They'll be fresh when it counts.", away(a, 1), energy(a, 6)),
      option("They race", "Your call. I'll keep an eye on them.", mood(a, 3))) : null;
  },
  /** A star in bad shape, and someone in better shape without a place. */
  drop_star(ctx) {
    if (!worldCupNow(ctx)) return null;
    for (const g of shuffle(GENDERS)) {
      const team = ctx.fit.filter((a) => a.gender === g), stars = bigNames(ctx.st, team);
      const star = best(team.filter((a) => a.squad === "wc" && stars.includes(a.fullName)), (a) => -raceValue(a)), next = best(team.filter((a) => a.squad === "ibu"), raceValue);
      if (!star || !next || raceValue(next) < raceValue(star) + 1) continue;
      return moment(star.fullName, `${firstName(star.fullName)} isn't skiing well. ${firstName(next.fullName)} deserves the place more.`,
        option(`Take ${firstName(next.fullName)}`, "I'll tell them both.", swap(next.fullName, star.fullName), mood(next.fullName, 4)),
        option(`Keep ${firstName(star.fullName)}`, "Then I hope they find their legs.", mood(star.fullName, 5)), next.fullName);
    }
    return null;
  },
  /** A first World Cup start for a junior. */
  young_start(ctx) {
    if (!worldCupNow(ctx)) return null;
    const worst = (g: Gender) => Math.min(...ctx.team.filter((a) => a.squad === "wc" && a.gender === g).map((a) => a.overall_rating));
    const a = anyOf(ctx.fit.filter((a) => a.squad === "ibu" && isJunior(a) && a.energy >= TIRED_BELOW && a.overall_rating >= worst(a.gender) - 10)), out = a && weakest(ctx, a.gender);
    if (!a || !out) return null;
    const name = firstName(a.fullName);
    return moment(a.fullName, `I'd give ${name} a World Cup start. ${a.age} years old and not afraid of anyone.`,
      option("Give them the start", `You should have seen ${name}'s face.`, swap(a.fullName, out), mood(a.fullName, 8), base(a.fullName, 0.4)),
      option("Too early", "Next year, then.", mood(a.fullName, -3, "You think I'm too young for the World Cup.")), out);
  },
  /** A gamble in training, and the start of working closely together. */
  hard_block(ctx) {
    const { st } = ctx, group = pupilsOf(st, "ski_coach").length;
    if ([0, 1].includes(ctx.toChamps) || ctx.left < 2 || group >= PUPILS) return null;
    const a = anyOf(ctx.fit.filter((a) => ["wc", "ibu"].includes(a.squad) && a.energy >= 70 && a.age <= 28 && !isPupil(st, "ski_coach", a.fullName) && trainsWith(st, "ski_coach", a.fullName) && !(a.fullName in st.unseen)))?.fullName;
    return a ? moment(a, `I'd like to work closely with ${firstName(a)} on a much harder ski programme. ${group >= ATTENTION[0].upTo ? "The others would get less of my time." : "It could be a big step, or too much."}`,
      option("Work closely together", "", { do: "pupil", name: a, job: "ski_coach" }, perhaps(0.6, [base(a, 0.9), energy(a, -18)], [form(a, -2), energy(a, -26)], "I haven't seen anyone work like that.", "That was too much. My fault.")),
      option("Keep it steady", "Step by step, then.", form(a, 0.5))) : null;
  },
};

/** Taking something of an athlete apart. Coaches bring this up no matter whose job the training is. */
const REBUILD_QUESTIONS: typeof COACH_QUESTIONS = {
  rebuild_ski: (ctx) => rebuildIdea(ctx, "ski_coach", ["ski"]),
  rebuild_shooting: (ctx) => rebuildIdea(ctx, "shooting_coach", ["prone", "stand", "speed"]),
};
const REBUILD_WORDS: Record<RebuildPart, string> = { ski: "skiing technique", prone: "prone position", stand: "standing position", speed: "rhythm on the mat" };
function rebuildIdea(ctx: Context, coach: CoachJob, parts: RebuildPart[]): Found {
  const { st } = ctx;
  if (!st.staff[coach] || ctx.left < 4 || (ctx.toChamps >= 0 && ctx.toChamps <= 3)) return null;
  // Those with the most to gain from it
  const all = ctx.fit.filter((a) => ["wc", "ibu"].includes(a.squad) && canRebuild(st, a.fullName) && !isUnseen(st, a.fullName)).flatMap((a) => parts.map((what) => ({ a, what, worth: rebuildOdds(st, a, what) * rebuildWorth(a, what) })));
  const one = anyOf(top(all, 4, (x) => x.worth));
  if (!one || one.worth < 1) return null;
  const { a: { fullName }, what } = one, p = rebuildOdds(st, one.a, what), name = firstName(fullName);
  return { ...moment(fullName, `I'd take ${name}'s ${REBUILD_WORDS[what]} apart and build it up again. ${p >= 0.7 ? "I'm almost sure it works." : p >= 0.5 ? "It should work." : "It's a gamble."}`,
    option("Rebuild it", `We start on Monday. Don't look at ${name}'s results for now.`, { do: "rebuild", name: fullName, what }),
    option("Leave it", "We'll go on as before, then."))!, coach };
}

/** A question for this week, or null. Every kind comes at most once a season. */
export function coachQuestion(st: Career): Moment | null {
  const jobs = runsJob(st, "training") || runsJob(st, "squads"), all = { ...jobs && COACH_QUESTIONS, ...REBUILD_QUESTIONS };
  if (!chance(jobs ? ASK_CHANCE : REBUILD_CHANCE)) return null;
  const ctx = momentContext(st);
  for (const id of shuffle(without(Object.keys(all), ...st.team_life.coach_asked))) {
    const found = all[id](ctx);
    if (found) return { id, coach: "ski_coach", ...found };
  }
  return null;
}
/** The coaches can run whole weeks: they train the team and choose who races. */
export const canSkip = (st: Career): boolean => runsJob(st, "training") && runsJob(st, "squads");
