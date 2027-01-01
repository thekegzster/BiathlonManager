// After the season: who stops, who stays, who is let go and which prospects join. The player settles
// it for the own team on "team day"; other nations do the same by themselves.
import type { Gender } from "../core/types.ts";
import { chance, normal, pickOne } from "../core/rng.ts";
import { clamp, count, groupBy, interpolate, round, sortBy, sum, toggle, without } from "../core/util.ts";
import { nationSpots } from "../core/data.ts";
import { budgetLeft, teamLevels } from "./budget.ts";
import { changeMood, getMood } from "./mood.ts";
import { growAge, growthLeft, knownRating, markUnseen } from "./potential.ts";
import { welcomed } from "./recruits.ts";
import { wentOver } from "./rival_teams.ts";
import { AGE_NEW, fillRegions, juniorLevel, makeProspects, nameProspects, nationalFinal, sampleAges, seenResults, shiftRatings } from "./scouting.ts";
import { arrangeSquads, GENDERS, isJunior, ownAthletes, ownPlaces, realSize, settleSquads, SQUAD_LEVELS, squadOf, squadPlaces, teamFits } from "./squads.ts";
import { staysOn } from "./staff.ts";
import { askToJoin, PROMISE_WEEK } from "./wooing.ts";
import { athletes as real } from "../core/data.ts";
import type { Career, NewsAthlete, Person, Squads } from "./types.ts";

// ---- Stopping ----------------------------------------------------------------

/** Hardly anyone stops before 28. */
export function retirementChance({ age, overall_rating: overall }: Person): number {
  const a = age ?? 27, p = interpolate([26, 28, 30, 32, 34, 36, 38, 41, 44], [0.002, 0.02, 0.06, 0.13, 0.23, 0.36, 0.52, 0.78, 0.96], a);
  return Math.min(1, p * (overall >= 85 && a < 33 ? 0.3 : overall >= 88 ? 0.6 : overall < 60 && a >= 28 ? 2 : 1));
}

const LEAVING_REASONS: Record<string, string[]> = {
  body: ["My back wakes me up before the alarm does.", "It takes me three days to recover now. It used to take one.", "The physio knows my knees better than I do.", "Every autumn it takes longer to feel like an athlete again."],
  place: ["I spent the winter watching others race.", "I don't want to be the one who fills up the team.", "The young ones pass me in training. They're polite about it.", "I waxed more skis than I raced on this year."],
  life: ["A friend offered me a real job. With weekends.", "I still live out of a suitcase, and I'm tired of it.", "My sister had her second child. I met the first one twice.", "I've started looking at houses. That's new."],
  done: ["I've had everything I wanted from this sport.", "I'd like to go while people still ask why.", "I stood on that podium and thought: this is a good last picture."],
};
const LAST_TIME = ["You talked me round last year. I meant it then, too.", "We had this talk last spring.", "Same chair, same question. Another year on my legs."];

/** What the player can offer. `suits`: the reason it answers best. */
export const OFFERS: Record<string, { label: string; suits: string; yes: string }> = {
  place: { label: "A World Cup place", suits: "place", yes: "Then I'll train like it's my first season." },
  light: { label: "A lighter winter", suits: "body", yes: "Fewer camps, more sleep. I can do that." },
  pay: { label: "A better contract", suits: "life", yes: "All right. My family will be pleased, too." },
};
export const OFFER_PAY = 2;

/** Years in a row this athlete has been talked round, up to last season. */
export function yearsTalkedRound(st: Career, name: string): number {
  const last = st.stayed[name];
  return !last || last.season < st.season - 1 ? 0 : last.years;
}
export function talkedRound(st: Career, name: string): void {
  st.stayed[name] = { season: st.season, years: yearsTalkedRound(st, name) + 1 };
}
/** Every year in a row makes it far harder. */
function persuasion(age: number | null, reason: string, offer: string, mood: number, years: number): number {
  const fit = reason === "done" ? 0.6 : OFFERS[offer].suits === reason ? 1.2 : 0.55;
  return clamp(interpolate([28, 32, 36, 40], [0.85, 0.72, 0.52, 0.3], age ?? 30) * fit * (0.75 + mood / 240) * 0.35 ** years, 0.01, 0.95);
}
function whyLeaving(st: Career, a: Person): string {
  const old = (a.age ?? 30) >= 33;
  if (a.overall_rating >= 90 && old && chance(0.6)) return "done";
  return pickOne(["body", "place", "life"], [old ? 2 : 1, squadOf(st, "wc").includes(a.fullName) ? 0.2 : 2, 1.2]);
}

export const canPay = (st: Career): boolean => budgetLeft(st) >= OFFER_PAY;
/** Tries to talk someone round; "go": the player doesn't. */
export function makeOffer(st: Career, name: string, offer: string): void {
  const who = st.offseason?.team?.leaving.find((l) => l.fullName === name), a = st.world.athletes.find((a) => a.fullName === name);
  if (!who || !a || who.answer) return;
  if (offer === "go") who.answer = "go";
  if (!(offer in OFFERS) || (offer === "pay" && !canPay(st))) return;
  const stays = chance(persuasion(a.age, who.reason, offer, getMood(st, name), yearsTalkedRound(st, name)));
  who.answer = stays ? offer : "no";
  if (!stays) return;
  talkedRound(st, name);
  changeMood(st, name, 6);
  if (offer === "place") st.team_life.promises.push({ kind: "chance", name, until: 3 });
  if (offer === "light") st.world.athletes = st.world.athletes.map((x) => x === a ? shiftRatings(a, { ski: -1.5, prone: 0, stand: 0 }) : x);
  if (offer === "pay") st.money.income.Contracts = (st.money.income.Contracts ?? 0) - OFFER_PAY;
}

// ---- Team day ----------------------------------------------------------------

type Member = Pick<Person, "fullName" | "gender" | "age" | "overall_rating">;
/** The team as it would be for the new season: current athletes plus signed prospects, whose rating nobody knows yet. */
export function nextTeam(st: Career): Member[] {
  const team = st.offseason!.team!, over = wentOver(st), gone = [...team.released, ...team.leaving.filter((l) => !(l.answer! in OFFERS)).map((l) => l.fullName), ...over ? [over.fullName] : []], guest = welcomed(st);
  return [
    ...ownAthletes(st).filter((a) => !gone.includes(a.fullName)).map((a) => ({ ...a, overall_rating: knownRating(st, a) })),
    ...st.scouting.prospects.filter((p) => team.signed.includes(p.fullName)).map((p) => ({ ...p, overall_rating: 0 })), ...(guest ? [guest] : []),
  ];
}
/**
 * The World Cup team stays, with the best of the others in its free places. Everyone else is placed
 * anew, by how good they are now.
 */
export function nextSquads(st: Career, g: Gender): Squads {
  const team = sortBy(nextTeam(st).filter((a) => a.gender === g), (a) => -a.overall_rating), names = team.map((a) => a.fullName), places = ownPlaces(st, g);
  const wc = st.squads[g].wc.filter((n) => names.includes(n));
  return arrangeSquads({ wc: [...wc, ...without(names, ...wc).slice(0, Math.max(0, places.wc - wc.length))] }, team, places);
}
export const teamReady = (st: Career): boolean => GENDERS.every((g) => teamFits(st, g, nextSquads(st, g)));

export function releaseAthlete(st: Career, name: string): void {
  const team = st.offseason!.team!;
  if (ownAthletes(st).some((a) => a.fullName === name)) team.released = toggle(team.released, name);
}
/** Only someone the player has seen something of, and who wants to come. */
export function signProspect(st: Career, name: string): void {
  const team = st.offseason!.team!;
  if (name in st.scouting.tests || seenResults(st.scouting).some((r) => r.fullName === name)) { if (team.signed.includes(name) || askToJoin(st, name)) team.signed = toggle(team.signed, name); }
}

const forNews = ({ fullName, nation, age, overall_rating }: Person): NewsAthlete => ({ fullName, nation, age, overall_rating });
export { forNews };

/** Everything is decided: the team for the new season, and a new year of prospects. */
export function closeTeamDay(st: Career): void {
  const off = st.offseason!, team = off.team;
  if (!team || !teamReady(st)) return;
  const signed = sortBy(st.scouting.prospects.filter((p) => team.signed.includes(p.fullName)), (p) => p.gender, (p) => p.fullName).map(({ region: _, traits: __, ...p }): Person => p);
  const keep = new Set(nextTeam(st).map((a) => a.fullName)), own = ownAthletes(st), over = wentOver(st), gone = own.filter((a) => !keep.has(a.fullName) && a.fullName !== over?.fullName), guest = welcomed(st);
  const squads = { M: nextSquads(st, "M"), W: nextSquads(st, "W") }, moved = [...guest ? [guest] : [], ...over ? [over] : []], out = new Set([...gone, ...moved].map((a) => a.fullName));

  st.world.athletes = [...st.world.athletes.filter((a) => !out.has(a.fullName)), ...signed, ...moved];
  for (const a of signed) if (st.scouting.keen[a.fullName]?.promised) st.team_life.promises.push({ kind: "chance", name: a.fullName, until: PROMISE_WEEK });
  for (const n of out) {
    delete st.devs[n];
    delete st.plans[n];
  }
  if (guest) {
    st.roots[guest.fullName] = team.guest!.athlete.nation; // now it's the other way round
    changeMood(st, guest.fullName, 18);
  }
  if (over) st.roots[over.fullName] = st.nation;
  markUnseen(st, signed.map((a) => a.fullName));
  off.juniors = [...signed, ...(guest ? [guest] : [])].map(forNews);
  off.retired = [...off.retired, ...gone.filter((a) => !team.released.includes(a.fullName)).map(forNews)];
  off.team = null;
  staysOn(st, gone.filter((a) => !team.released.includes(a.fullName)));
  st.found.push(...signed.map((a) => ({ fullName: a.fullName, nation: a.nation, gender: a.gender, season: st.season })));

  const s = st.scouting, joined = new Set(signed.map((a) => a.fullName));
  // Those who said no have gone to do something else
  s.prospects = s.prospects.filter((p) => !joined.has(p.fullName) && s.keen[p.fullName]?.answer !== "no");
  const here = new Set(s.prospects.map((p) => p.fullName));
  s.starred = s.starred.filter((n) => here.has(n));
  s.tips = s.tips.filter((n) => here.has(n));
  s.tests = Object.fromEntries(Object.entries(s.tests).filter(([n]) => here.has(n)));
  fillRegions(st, AGE_NEW);
  st.squads = squads;
  settleSquads(st);
}

/** `leaving`: the player's athletes who think about stopping. */
export function openTeamDay(st: Career, leaving: string[]): void {
  nationalFinal(st);
  const said = new Set<string>(); // no two of them say the same
  st.offseason!.team = {
    released: [], signed: [], guest: null,
    leaving: ownAthletes(st).filter((a) => leaving.includes(a.fullName)).map((a) => {
      const reason = whyLeaving(st, a), words = yearsTalkedRound(st, a.fullName) > 0 ? LAST_TIME : LEAVING_REASONS[reason], unsaid = words.filter((x) => !said.has(x)), quote = pickOne(unsaid.length ? unsaid : words);
      said.add(quote);
      return { fullName: a.fullName, reason, quote, answer: null };
    }),
  };
}

// ---- Other nations -----------------------------------------------------------

/** What a coach sees in an athlete: how good they are, and could still become. The old are on their way down. */
export function futureValue(a: Person): number {
  const left = Math.min(a.potential - a.overall_rating, 1.4 * growthLeft(growAge(a)));
  return a.overall_rating + 0.65 * left - interpolate([30, 33, 36], [0, 3, 8], a.age ?? 27);
}
/** How many athletes a nation wants in its team. The smallest ones stay small. */
function wantedSize(nation: string, g: Gender, wcSpots: number): number {
  const size = realSize(nation, g);
  return size < 4 ? size : Math.min(sum(Object.values(squadPlaces(SQUAD_LEVELS[nation], wcSpots))), size + 2);
}
/**
 * Another nation's team day. It judges a year of prospects, takes the best for its free places, and
 * a very good one instead of its weakest athlete.
 */
export function rivalTeamDay(all: Person[], nation: string, g: Gender, wcSpots: number, scouting: number): { team: Person[]; signed: Person[] } {
  const n = Math.max(2, round((juniorLevel(nation, g) - 36) / 4 + 2));
  const juniors = sortBy(makeProspects(nation, g, sampleAges(n), scouting).map((p) => ({ p, judged: futureValue(p) + normal(0, 5 - scouting) })), (x) => -x.judged);
  let team = sortBy(all, (a) => -futureValue(a));
  const open = wantedSize(nation, g, wcSpots) - team.length;
  // Too many, because a World Cup place was lost
  if (open < 0) team = team.slice(0, open);
  let signed = Math.min(Math.max(0, open), n);
  // One more, for an athlete with less of a future
  const weakest = team[team.length - 1];
  if (signed < n && team.length >= 4 && !isJunior(weakest) && juniors[signed].judged >= futureValue(weakest) + 3) {
    team = team.slice(0, -1);
    signed++;
  }
  return { team, signed: juniors.slice(0, signed).map((x) => x.p) };
}

/** Juniors for nations with free places in their junior team, when a career begins. */
export function firstJuniors(st: Career): void {
  const pool = st.world.athletes, fresh = [...groupBy(pool, (a) => `${a.nation}|${a.gender}`).values()].flatMap((team) => {
    const { nation, gender } = team[0];
    if (team.length < 4 && nation !== st.nation) return [];
    const places = squadPlaces(teamLevels(st, nation).squad, nationSpots(nation, gender, st.world.nations));
    const n = Math.max(0, Math.min(places.junior - count(team, isJunior), sum(Object.values(places)) - team.length));
    return sortBy(makeProspects(nation, gender, sampleAges(4 * n)).map((p) => ({ p, x: p.overall_rating + normal(0, 5) })), (x) => -x.x).slice(0, n).map((x) => x.p);
  });
  const named = nameProspects(fresh, new Set([...pool, ...real].map((a) => a.fullName)));
  st.world.athletes = [...pool, ...named];
  markUnseen(st, named.map((a) => a.fullName));
}
