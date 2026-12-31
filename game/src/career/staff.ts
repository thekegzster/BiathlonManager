// The people who work for the player: ski coach, shooting coach, physio, wax tech and scout. Each
// is good at some things and not at others, has a character and a contract. They get better or
// worse over the years. Other nations only have levels (budget.ts).
import type { Gender } from "../core/types.ts";
import { chance, normal, pickOne, shuffle, uniform } from "../core/rng.ts";
import { clamp, count, hash, interpolate, mapValues, mean, range, round, sortBy, toggle, without } from "../core/util.ts";
import { athletes as real } from "../core/data.ts";
import { AVERAGE_LEVEL, budgetLeft, COACH_GAIN, COACH_JOBS, levelPrice, MAX_LEVEL, MEDICAL_RISK, setSquadLevel, teamLevels } from "./budget.ts";
import { changeMood, getMood } from "./mood.ts";
import { hasNames, juniorName } from "./names.ts";
import { rivalTeams } from "./rival_teams.ts";
import { changeScout } from "./scouting.ts";
import { squadNames } from "./squads.ts";
import bookJson from "../../data/book.json" with { type: "json" };
import { focusOf } from "./season_plan.ts";
import type { Alumnus, BookLine, Career, Coach, CoachJob, Levels, Person, PupilJob, Skill } from "./types.ts";
import { waxName } from "./wax.ts";

const COACH_SKILLS = { teaching: "Teaching", juniors: "Juniors", heart: "Motivation", planning: "Planning" };
export const JOB_SKILLS: Record<CoachJob, Record<string, string>> = {
  ski_coach: COACH_SKILLS, shooting_coach: COACH_SKILLS, medical: { prevention: "Prevention", recovery: "Recovery" },
  wax: { glide: "Glide", fresh: "Fresh snow", steady: "Consistency" }, juniors: { eye: "Eye", network: "Contacts", judgement: "Judgement" },
};
type Traits = Record<string, { label: string; skills?: Record<string, number> }>;
const COACH_TRAITS: Traits = {
  young: { label: "Great with juniors", skills: { juniors: 12, planning: -6, teaching: -6 } }, strict: { label: "Strict", skills: { teaching: 10, heart: -14 } }, friend: { label: "Loved by everyone", skills: { heart: 14, teaching: -8 } },
  big: { label: "Big-race specialist" }, careful: { label: "Keeps everyone healthy", skills: { planning: 6, teaching: -6 } },
};
const TRAITS: Record<CoachJob, Traits> = {
  ski_coach: COACH_TRAITS, shooting_coach: COACH_TRAITS,
  juniors: {
    eye: { label: "Sharp eye for talent", skills: { eye: 12, network: -8 } }, roads: { label: "Always on the road", skills: { network: 14, judgement: -8 } }, tester: { label: "Swears by tryouts" },
    hopeful: { label: "Sees a champion in everyone" }, doubtful: { label: "Hard to impress" },
  },
  medical: {
    hands: { label: "Healing hands", skills: { recovery: 9, prevention: -9 } }, alert: { label: "Sees it coming", skills: { prevention: 9, recovery: -9 } },
    tea: { label: "Cures everything with tea" }, knees: { label: "Has seen every knee there is" },
  },
  wax: {
    recipe: { label: "Has grandfather's secret recipe", skills: { glide: 9, steady: -9 } }, sings: { label: "Sings to the skis" }, nights: { label: "Never sleeps before a race", skills: { steady: 10, fresh: -10 } },
    nose: { label: "Can smell snow coming", skills: { fresh: 12, glide: -10 } }, tar: { label: "Swears by pine tar", skills: { glide: 6, fresh: -8 } },
  },
};
const COACH_NATIONS: Record<string, number> = { NOR: 5, GER: 5, FRA: 4, SWE: 3, ITA: 3, AUT: 3, SLO: 2, CZE: 2, FIN: 2, UKR: 2, CAN: 1, SUI: 1, POL: 1, USA: 1 };
const COACH_WANTED = [0, 0, 0.2, 0.3]; // chance that another nation asks for a coach, by level
const COACH_QUITS = 0.35; // after a season without a single goal
const FORMER = 0.45; // chance for a former athlete among those who want a job
const WANTS_TO_STAY = 0.4; // chance that someone who stops wants to work for the team
const OLD = 64;
/** Athletes one coach works with in person: up to four get their full attention, and with every step after that there is less for each. */
export const ATTENTION = [{ upTo: 4, share: 1, label: "Exceptional" }, { upTo: 6, share: 0.75, label: "Very strong" }, { upTo: 8, share: 0.4, label: "Good" }];
export const PUPILS = ATTENTION.at(-1)!.upTo;
const CLOSE_GAIN = [0.1, 0.32]; // faster progress with their full attention: without any bond, and more with the best

// ---- How good they are -------------------------------------------------------

const RATINGS = [37, 50, 63, 76, 89]; // what a skill has to be for level 0, 1, 2, 3 and 4
const LEVELS = [0.3, 1, 2, 3, 4];
/** The level of one skill, or 0 if nobody is there. */
export const skillLevel = (coach: Coach | undefined, skill: string): number => coach ? interpolate(RATINGS, LEVELS, coach.skills[skill] ?? RATINGS[2]) : 0;
/** From a list with a value for every level, the first one for level `from`. */
export const atLevel = (values: number[], level: number, from = 0): number => interpolate(range(values.length, from), values, level);
const overallLevel = (skills: Record<string, number>) => interpolate(RATINGS, LEVELS, mean(Object.values(skills)));
export const coachTrait = (c: Coach, job: CoachJob): string => c.former ?? TRAITS[job][c.trait]?.label ?? "";

/** What a nation's staff does for an athlete in training: factors for progress and for the risk to fall ill, and more chance to recover. */
export interface Care {
  gain(skill: Skill, a: Person): number;
  risk: number;
  recovery: number;
}
const above = (level: number) => level - AVERAGE_LEVEL;
export const levelCare = (team: Levels): Care => (
  { gain: (skill) => 1 + COACH_GAIN * above(team[skill === "ski" ? "ski_coach" : "shooting_coach"]), risk: 1 - MEDICAL_RISK * above(team.medical), recovery: 0.1 * above(team.medical) }
);
export function careOf(st: Career): Care {
  const { staff } = st, share = { ski_coach: attention(pupilsOf(st, "ski_coach").length).share, shooting_coach: attention(pupilsOf(st, "shooting_coach").length).share }, careful = 0.75 ** count(Object.values(staff), (c) => c.trait === "careful");
  return {
    gain(skill, a) {
      const job = skill === "ski" ? "ski_coach" : "shooting_coach", coach = staff[job], teaching = skillLevel(coach, "teaching");
      const level = (a.age ?? 27) <= 23 ? (teaching + skillLevel(coach, "juniors")) / 2 : teaching;
      return (1 + COACH_GAIN * above(level)) * (isPupil(st, job, a.fullName) ? 1 + share[job] * (CLOSE_GAIN[0] + CLOSE_GAIN[1] * bond(st, job, a.fullName) / 100) : 1);
    },
    risk: (1 - MEDICAL_RISK * above(skillLevel(staff.medical, "prevention"))) * careful, recovery: 0.1 * above(skillLevel(staff.medical, "recovery")),
  };
}

// ---- Personal coaching -------------------------------------------------------

const BOND_START = 50;
const bondKey = (st: Career, job: PupilJob, name: string) => `${st.staff[job]?.name}|${name}`;
/** Coaches only work with those who train what they teach. */
export const trainsWith = (st: Career, job: PupilJob, name: string): boolean => focusOf(st, name) !== (job === "ski_coach" ? "shoot" : "ski");
export const isPupil = (st: Career, job: PupilJob, name: string): boolean => !!st.staff[job] && !!st.pupils[job]?.includes(name) && trainsWith(st, job, name);
export const bond = (st: Career, job: PupilJob, name: string): number => st.bonds[bondKey(st, job, name)] ?? BOND_START;
/** Who is still in the team of those a coach works with. */
export function pupilsOf(st: Career, job: PupilJob): string[] {
  const names = st.pupils[job], team = names?.length ? squadNames(st) : [];
  return names?.filter((n) => team.includes(n) && trainsWith(st, job, n)) ?? [];
}
export const attention = (pupils: number) => ATTENTION.find((a) => pupils <= a.upTo) ?? ATTENTION.at(-1)!;
/** Coaches who could still take somebody on with nothing lost for the others, and how many they have. */
export function freeCoaches(st: Career): { job: PupilJob; coach: Coach; has: number; of: number }[] {
  return (["ski_coach", "shooting_coach"] as const).flatMap((job) => { const coach = st.staff[job], has = pupilsOf(st, job).length, of = Math.min(ATTENTION[0].upTo, count(squadNames(st), (n) => !(n in st.unseen) && trainsWith(st, job, n))); return coach && has < of ? [{ job, coach, has, of }] : []; });
}
/** Starts or stops working with someone in person. */
export function setPupil(st: Career, job: PupilJob, name: string): void {
  const now = pupilsOf(st, job);
  if (st.staff[job] && trainsWith(st, job, name) && (now.includes(name) || now.length < PUPILS)) st.pupils[job] = toggle(now, name);
}

/** Every week. Some two people get along, others never will. */
export function coachMoods(st: Career, names: string[]): void {
  for (const job of ["ski_coach", "shooting_coach"] as const) {
    const c = st.staff[job];
    if (!c) continue;
    const by = ((c.skills.heart ?? 60) - 62) / 22;
    changeMood(st, names, by, by < 0 ? c.trait === "strict" ? `${c.name} is too hard on us.` : `${c.name} never has a good word for us.` : undefined);
    for (const name of pupilsOf(st, job).filter((n) => names.includes(n))) {
      const now = clamp(bond(st, job, name) + 5 * (hash(bondKey(st, job, name)) - 0.42) + by + normal(0, 1.6), 0, 100);
      st.bonds[bondKey(st, job, name)] = now;
      changeMood(st, name, (now - 45) / 35, now < 45 ? `${c.name} and I don't get along.` : undefined);
    }
  }
}

// ---- People ------------------------------------------------------------------

/** What they want for a contract of this many seasons, each season. */
export const termPay = (c: Coach, years: number): number => Math.max(1, c.asks + (years === 1 ? 1 : years === 3 && c.asks >= 4 ? -1 : 0));
const asking = (level: number) => Math.max(1, round(levelPrice(level)));

interface Known extends Partial<Pick<Coach, "name" | "nation" | "gender" | "age" | "trait" | "former" | "own">> {
  shift?: Record<string, number>;
}
/** Someone new at about this level. */
export function newCoach(st: Career, job: CoachJob, level: number, known: Known = {}, taken: string[] = []): Coach {
  const trait = known.trait ?? pickOne(Object.keys(TRAITS[job])), keys = Object.keys(JOB_SKILLS[job]), usual = interpolate(LEVELS, RATINGS, level), lucks = keys.map(() => normal(0, 6)), off = mean(lucks);
  const shift = TRAITS[job][trait]?.skills ?? {}, skills = Object.fromEntries(keys.map((k, i) => [k, round(clamp(usual + lucks[i] - off + (shift[k] ?? 0) + (known.shift?.[k] ?? 0), 25, 97))]));
  const all = new Set([...taken, ...peopleNames(st)]);
  let { name, nation, gender } = known;
  if (!name && job === "wax") ({ name, nation, gender } = waxName(st.nation, all));
  nation ??= chance(0.4) && hasNames(st.nation) ? st.nation : pickOne(Object.keys(COACH_NATIONS), Object.values(COACH_NATIONS));
  gender ??= (chance(0.65) ? "M" : "W") as Gender;
  name ??= juniorName(nation, gender, all);
  const c: Coach = {
    name, nation, gender, age: known.age ?? round(uniform(34, 60)), level: overallLevel(skills), trait, skills, asks: 0, pay: 0, since: st.season, until: st.season,
    ...known.former ? { former: known.former } : {}, ...known.own ? { own: known.own } : {},
  };
  c.asks = asking(c.level);
  if (job === "wax") {
    c.crew = [];
    for (let i = 0; i < 2; i++) c.crew.push(waxName(st.nation, new Set([...all, name, ...c.crew])).name);
  }
  return c;
}
const peopleNames = (st: Career): string[] => [...st.world.athletes, ...real].map((a) => a.fullName).concat(Object.values(st.staff).flatMap((c) => [c.name, ...c.crew ?? []]), Object.values(st.offseason?.coaches ?? {}).flat().map((c) => c.name));
/** Gives someone a contract. */
function sign(st: Career, c: Coach, years: number): Coach {
  const { own: _, from: _from, ...rest } = c;
  return { ...rest, pay: termPay(c, years), since: st.season, until: st.season + years - 1 };
}
/** The budget knows how good the staff is. */
export function syncLevels(st: Career): void {
  const now = teamLevels(st);
  st.budgets[st.nation] = { ...now, ...Object.fromEntries(COACH_JOBS.map((job) => [job, st.staff[job]?.level ?? 0])) };
}

/** People for everything a team taken over has paid for. */
export function ensureStaff(st: Career): void {
  const levels = teamLevels(st);
  for (const job of COACH_JOBS) {
    if (!levels[job] || st.staff[job]) continue;
    const c = newCoach(st, job, levels[job]);
    st.staff[job] = { ...sign(st, c, pickOne([2, 3])), pay: levelPrice(round(levels[job])) };
  }
  syncLevels(st);
}

// ---- Former athletes ---------------------------------------------------------

const names = new Set(real.map((a) => a.fullName));
const LEGENDS = (bookJson as BookLine[]).filter((b) => !names.has(b.fullName) && b.last >= 2010 && hasNames(b.nation));
/** "Former biathlete, 23 wins" */
function knownFor(wins: number, podiums: number): string {
  return `Former biathlete${wins ? `, ${wins} ${wins === 1 ? "win" : "wins"}` : podiums ? `, ${podiums} ${podiums === 1 ? "podium" : "podiums"}` : ""}`;
}
/** They know racing and how to push others, but have never planned a season. */
const formerCoach = (st: Career, job: CoachJob, who: { fullName: string; nation: string; gender: Gender; age: number }, great: number, former: string, own = false): Coach => newCoach(st, job, uniform(1.3, 2.7) + 0.7 * great, {
  name: who.fullName, nation: who.nation, gender: who.gender, age: who.age, former, ...own ? { own: "athlete" as const } : {}, shift: { heart: 6 + 6 * great, planning: -12, judgement: -8, eye: 6 },
});
function someFormer(st: Career, job: CoachJob, taken: string[]): Coach | null {
  type Who = { fullName: string; nation: string; gender: Gender; age: number; great: number; wins: number; podiums: number };
  const wins = (n: string, column: string) => st.careers.reduce((s, c) => s + (c.fullName === n ? c[column] ?? 0 : 0), 0);
  const recent = st.alumni.filter((a) => st.season - a.season <= 8).map((a): Who => ({ ...a, age: a.age + st.season - a.season, great: clamp((a.ski + a.shooting - 160) / 30, 0, 1), wins: wins(a.fullName, "wc_wins"), podiums: wins(a.fullName, "wc_podiums") }));
  const legends = LEGENDS.map((b): Who => ({ fullName: b.fullName, nation: b.nation, gender: b.gender as Gender, age: 34 + st.season - b.last, great: Math.min(1, b.wins / 20), wins: b.wins, podiums: b.podiums }));
  const from = [...recent, ...legends].filter((w) => w.age < 58 && !taken.includes(w.fullName));
  if (!from.length) return null;
  const w = pickOne(from, from.map((w) => (w.nation === st.nation ? 25 : 1) * (0.4 + w.great)));
  return formerCoach(st, job, w, w.great, knownFor(w.wins, w.podiums));
}
/** Everyone good who stops. */
export function rememberAlumni(st: Career, retired: Person[]): void {
  st.alumni.push(...retired.filter((a) => a.overall_rating >= 78 || a.nation === st.nation).map((a): Alumnus => (
    { fullName: a.fullName, nation: a.nation, gender: a.gender, age: a.age ?? 33, ski: round(a.ski_rating), shooting: round((a.prone_rating + a.stand_rating) / 2), season: st.season }
  )));
  st.alumni = st.alumni.filter((a) => st.season - a.season <= 8);
}
/** Some of the player's athletes who stop would like to go on working for the team. */
export function staysOn(st: Career, gone: Person[]): void {
  rememberAlumni(st, gone);
  for (const a of gone) {
    const mood = getMood(st, a.fullName), off = st.offseason!;
    if (!chance(WANTS_TO_STAY * clamp(mood / 60, 0.3, 1.5)) || Object.values(off.coaches).flat().filter((c) => c.own === "athlete").length >= 2) continue;
    const shooting = (a.prone_rating + a.stand_rating) / 2, job: CoachJob = chance(0.2) ? "juniors" : shooting > a.ski_rating ? "shooting_coach" : "ski_coach";
    const total = (column: string) => st.careers.reduce((s, c) => s + (c.fullName === a.fullName ? c[column] ?? 0 : 0), 0) + ((bookJson as BookLine[]).find((b) => b.fullName === a.fullName)?.[column === "wc_wins" ? "wins" : "podiums"] ?? 0);
    const c = formerCoach(st, job, { ...a, age: a.age ?? 33 }, clamp((a.overall_rating - 78) / 18, 0, 1), knownFor(total("wc_wins"), total("wc_podiums")), true);
    // They would do it for a little less
    off.coaches[job] = [{ ...c, asks: Math.max(1, c.asks - 1) }, ...off.coaches[job] ?? []];
  }
}

// ---- Hiring ------------------------------------------------------------------

const MARKET = [[0.8, 1.4], [1.4, 2.1], [2.1, 2.8], [2.8, 3.4], [3.4, 4]]; // from cheap to the best
const GIFTED = 15; // rating points more in the one thing a specialist is good at, and less in the others
/** New people for a job: of every level somebody who can do a bit of everything and `each` - 1 specialists. `not`: a character that isn't wanted. */
function candidates(st: Career, job: CoachJob, each: number, not = "", taken: string[] = []): Coach[] {
  const traits = shuffle(without(Object.keys(TRAITS[job]), not)), gifts = shuffle(Object.keys(JOB_SKILLS[job])), found: Coach[] = [];
  for (const [low, high] of MARKET) {
    for (let i = 0; i < each; i++) {
      const gift = i ? gifts[found.length % gifts.length] : "", shift = i ? Object.fromEntries(gifts.map((k) => [k, k === gift ? GIFTED : -GIFTED / (gifts.length - 1)])) : {};
      found.push(newCoach(st, job, uniform(low, high), { trait: traits[found.length % traits.length], shift }, [...taken, ...found.map((c) => c.name)]));
    }
  }
  return found;
}
/** Ten to choose from for each job, two of every level. `ended`: whose contract is over; they come first. */
export function openMarket(st: Career, ended: Partial<Record<CoachJob, Coach>> = {}): void {
  if (!st.offseason) return;
  st.offseason.coaches = {};
  const leaving = Object.values(ended).map((c) => c.name);
  for (const job of COACH_JOBS) {
    const found = candidates(st, job, 2, (ended[job] ?? st.staff[job])?.trait, leaving);
    if (!["medical", "wax"].includes(job) && chance(FORMER)) {
      const former = someFormer(st, job, peopleNames(st).concat(leaving));
      if (former) found[found.indexOf(sortBy(found, (c) => Math.abs(c.level - former.level))[0])] = former; // still two of every level
    }
    st.offseason.coaches[job] = [...ended[job] ? [ended[job]!] : [], ...sortBy(found, (c) => c.level)];
  }
}
/** Careers from when there were only three to choose from. */
export function fillMarket(st: Career): void {
  for (const [job, found] of Object.entries(st.offseason?.coaches ?? {}) as [CoachJob, Coach[]][]) {
    if (count(found, (c) => !c.own) <= 3) st.offseason!.coaches[job] = sortBy([...found, ...candidates(st, job, 1)], (c) => c.own ? 0 : 1, (c) => c.level);
  }
}

/** Hires someone for an open job; false without the money. */
export function hireCoach(st: Career, job: CoachJob, name: string, years: number): boolean {
  const off = st.offseason, coach = off?.coaches[job]?.find((c) => c.name === name);
  if (!coach || st.staff[job] || ![1, 2, 3].includes(years) || termPay(coach, years) > budgetLeft(st)) return false;
  st.staff[job] = sign(st, coach, years);
  // The rival has to find someone else
  if (coach.from && st.budgets[coach.from]) st.budgets[coach.from][job] = Math.max(0, st.budgets[coach.from][job] - 2);
  if (job === "juniors") changeScout(st, undefined, true);
  off!.coaches[job] = off!.coaches[job]!.filter((c) => c !== coach);
  syncLevels(st);
  return true;
}
/** What it costs to end a contract early. Whoever was hired this summer goes for nothing. */
export const buyOut = (st: Career, c: Coach): number => c.since === st.season ? 0 : Math.ceil(c.pay / 2);
export function letGo(st: Career, job: CoachJob): boolean {
  const c = st.staff[job], off = st.offseason;
  if (!c || !off) return false;
  const cost = buyOut(st, c);
  if (!remove(st, job)) return false;
  if (cost) st.money.income["Pay-offs"] = (st.money.income["Pay-offs"] ?? 0) - cost;
  // Nothing has happened yet, so they can still be hired
  else off.coaches[job] = sortBy([...off.coaches[job] ?? [], c], (x) => x.own ? 0 : 1, (x) => x.level);
  return true;
}
/** `gone`: it isn't the player's choice, so it always works. A scout who has already been out can't be sent away. */
function remove(st: Career, job: CoachJob, gone = false): boolean {
  const c = st.staff[job];
  delete st.staff[job];
  if (job === "juniors" && !changeScout(st, c, gone)) {
    st.staff[job] = c;
    return false;
  }
  if (job in st.pupils) delete st.pupils[job as PupilJob];
  if (st.offseason?.coach_offer?.job === job) st.offseason.coach_offer = null;
  syncLevels(st);
  return true;
}
export const openJobs = (st: Career): CoachJob[] => COACH_JOBS.filter((job) => !st.staff[job]);

// ---- Summer ------------------------------------------------------------------

/** A year older: the young learn, the old slow down. */
function grow(c: Coach): Coach {
  const by = interpolate([32, 42, 52, 60, 66], [3, 1.8, 0.6, -0.6, -2], c.age), skills = mapValues(c.skills, (s) => round(clamp(s + normal(by, 1.8), 20, 98)));
  return { ...c, age: c.age + 1, skills, level: overallLevel(skills) };
}
/** After the new budget is known: who leaves, whose contract is over, who is wanted elsewhere, and who can be hired. */
export function staffSummer(st: Career): void {
  const off = st.offseason!, goals = st.past_seasons[st.season]?.goals ?? [], done = count(goals, (g) => !!g.done), bad = goals.length > 0 && !done, ended: Partial<Record<CoachJob, Coach>> = {};
  const gone = (job: CoachJob, why: string) => {
    const { name, nation } = st.staff[job]!;
    off.coach_left.push({ name, nation, why });
    remove(st, job, true);
  };
  for (const job of COACH_JOBS) {
    if (!st.staff[job]) continue;
    const coach = st.staff[job] = grow(st.staff[job]!);
    if (coach.age >= OLD && chance(0.25 + 0.15 * (coach.age - OLD))) gone(job, "The boat is painted and the fish are waiting. Time to stop.");
    else if (bad && !off.coach_left.length && chance(COACH_QUITS)) gone(job, "A whole winter for nothing. I'm done here.");
    else if (coach.until <= st.season) {
      // After a good season they know what they are worth
      ended[job] = { ...coach, own: "staff", asks: asking(coach.level) + (goals.length && done / goals.length >= 0.5 && coach.level >= 1.8 ? 1 : 0) };
      remove(st, job, true);
    }
  }
  while (budgetLeft(st) < 0 && Object.keys(st.staff).length) {
    gone(COACH_JOBS.filter((j) => st.staff[j]).reduce((a, b) => st.staff[b]!.pay > st.staff[a]!.pay ? b : a), "I'd have stayed, but there was no money.");
  }
  while (budgetLeft(st) < 0 && setSquadLevel(st, teamLevels(st).squad - 1) && teamLevels(st).squad > 0);
  for (const job of shuffle(COACH_JOBS)) {
    const coach = st.staff[job];
    if (!coach || off.coach_offer || !chance(atLevel(COACH_WANTED, coach.level, 1))) continue;
    const others = without(Object.keys(COACH_NATIONS), st.nation), rivals = rivalTeams(st).map((r) => r.nation);
    off.coach_offer = { job, nation: rivals.length && chance(0.6) ? pickOne(rivals) : pickOne(others, others.map((n) => COACH_NATIONS[n])), pay: Math.max(1, round(coach.level) - 2) };
  }
  ensureStaff(st);
  openMarket(st, ended);
}

/** Another nation wants a coach: more pay for the rest of the contract, or good luck. */
export function answerCoachOffer(st: Career, keep: boolean): void {
  const offer = st.offseason?.coach_offer;
  if (!offer || (keep && budgetLeft(st) < offer.pay)) return;
  if (keep) {
    st.staff[offer.job]!.pay += offer.pay;
    st.offseason!.coach_offer = null;
    return;
  }
  const theirs = st.budgets[offer.nation];
  if (theirs) theirs[offer.job] = Math.min(MAX_LEVEL, Math.max(theirs[offer.job], round(st.staff[offer.job]!.level)));
  remove(st, offer.job, true);
}
