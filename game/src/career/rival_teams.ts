// The teams to beat. Every winter two nations stand between the player's team and something real:
// its goal in the Nations Cup, and World Cup places for the men or the women. The score is kept
// in the very points that decide it, weekend by weekend, so whoever leads here leads there.
// Finishing the season ahead of them pays. In summer they go after each other's coaches and the
// athletes with two passports.
import type { Gender } from "../core/types.ts";
import { chance, pickOne, uniform } from "../core/rng.ts";
import { clamp, groupBy, sortBy, sum } from "../core/util.ts";
import { venue } from "../race/venues.ts";
import { COACH_JOBS } from "./budget.ts";
import { CHAMPS } from "./calendar.ts";
import { changeMood, getMood } from "./mood.ts";
import { type Season, seasonOutlook } from "./outlook.ts";
import { giveRoots } from "./recruits.ts";
import { GENDERS, ownAthletes, squadNames } from "./squads.ts";
import { newCoach } from "./staff.ts";
import { nationsCup } from "./standings.ts";
import { canPay, OFFER_PAY, OFFERS } from "./team_day.ts";
import type { Career, History, Person, RivalTeam, Stake } from "./types.ts";

const PAYS = [2, 1]; // for the main one, and the other
const RUNS = 24; // of the outlook that says who will be close
const NEAR_PLACE = 70; // about this good in the IBU Cup, and a first World Cup place is within reach

export const rivalTeams = (st: Career): RivalTeam[] => st.rival_teams?.nation === st.nation ? st.rival_teams.teams : [];
export const rivalPays = (i: number): number => PAYS[i];
/** What it is about; careers from before there was a reason fight for the Nations Cup. */
export const stakeOf = (r: RivalTeam): Stake => r.stake ?? { kind: "cup" };
const partOf = (g: Gender) => g === "M" ? "men" as const : "women" as const;

// ---- Who they are ------------------------------------------------------------

/** Whoever has the place the federation wants, or comes next if the team should have it anyway. */
function cupRival(st: Career, expected: Season["expected"] & object): string | undefined {
  const order = sortBy([...expected], ([, p]) => -p.all).map(([n]) => n), own = order.indexOf(st.nation), target = st.goals?.find((g) => g.kind === "nations")?.target ?? own + 1;
  return own + 1 > target ? order[target - 1] : order[Math.max(target, own + 1)] ?? order[own - 1];
}
/** Whoever is closest of those with one place more, who could lose it to the team, or one less, who could take one. */
function placeRival(st: Career, g: Gender, expected: Season["expected"] & object, not: string[]): { nation: string; gap: number } | undefined {
  const part = partOf(g), points = (n: string) => expected.get(n)?.[part] ?? 0;
  const all = st.world.nations.filter((n) => n.gender === g && n.wc_spots > 0), places = all.map((n) => n.wc_spots).sort((a, b) => b - a), order = sortBy(all, (n) => -points(n.nat)).map((n) => n.nat), own = order.indexOf(st.nation);
  const at = [places.findLastIndex((p) => p > places[own]), places.findIndex((p) => p < places[own])].filter((i) => i >= 0).flatMap((i) => i < own ? order.slice(0, i + 1).reverse() : order.slice(i));
  return sortBy(at.filter((n) => n !== st.nation && !not.includes(n)).map((nation) => ({ nation, gap: Math.abs(points(nation) - points(st.nation)) / Math.max(1, points(st.nation)) })), (x) => x.gap)[0];
}
/** Without a World Cup place: another nation that is after its first one, with somebody about as good. */
function firstRival(st: Career, g: Gender, not: string[]): { nation: string; near: boolean } | undefined {
  const without = new Set(st.world.nations.filter((n) => n.gender === g && n.wc_spots === 0).map((n) => n.nat)), best = new Map<string, number>(), cup = sortBy(st.world.athletes.filter((a) => a.gender === g), (a) => -a.overall_rating);
  for (const a of cup) if (without.has(a.nation) && !best.has(a.nation)) best.set(a.nation, a.overall_rating);
  const own = best.get(st.nation), [foe] = own === undefined ? [] : sortBy([...best].filter(([n]) => n !== st.nation && !not.includes(n)), ([, r]) => Math.abs(r - own!));
  const inCup = cup.filter((a) => without.has(a.nation) || a.overall_rating <= cup[Math.min(cup.length - 1, 80)].overall_rating);
  return foe && { nation: foe[0], near: inCup.findIndex((a) => a.nation === st.nation) < NEAR_PLACE };
}
/** For the season ahead, once its goals are known. */
export function chooseRivals(st: Career): void {
  const { nation } = st, expected = seasonOutlook(st, RUNS).expected!, teams: RivalTeam[] = [], taken = () => teams.map((t) => t.nation);
  const places = (g: Gender) => st.world.nations.find((n) => n.nat === nation && n.gender === g)?.wc_spots ?? 0, inWc = GENDERS.filter((g) => places(g) > 0), out = GENDERS.filter((g) => places(g) === 0);
  const add = (foe: string | undefined, stake: Stake) => { if (foe) teams.push({ nation: foe, stake }); };
  if (inWc.length) add(cupRival(st, expected), { kind: "cup" });
  const first = out.map((gender) => ({ gender, foe: firstRival(st, gender, taken()) })).filter((x) => x.foe?.near || !inWc.length);
  for (const { gender } of first) if (teams.length < PAYS.length) add(firstRival(st, gender, taken())?.nation, { kind: "first", gender });
  const [close] = sortBy(inWc.flatMap((gender) => { const foe = placeRival(st, gender, expected, taken()); return foe ? [{ gender, ...foe }] : []; }), (x) => x.gap);
  if (close && teams.length < PAYS.length) add(close.nation, { kind: "places", gender: close.gender });
  st.rival_teams = { nation, teams };
  if (!teams.length || !st.offseason) return;
  if (chance(0.45)) giveRoots(st, nation, pickOne(taken()));
  if (chance(0.55)) giveRoots(st, pickOne(taken()), nation);
  sendCoach(st, taken());
}

/** The first World Cup place is won: from now on it is about more of them. */
export function closeRival(st: Career, gender: Gender): void {
  const teams = rivalTeams(st), at = teams.findIndex((t) => t.stake?.kind === "first" && t.stake.gender === gender);
  if (at < 0) return;
  const foe = placeRival(st, gender, seasonOutlook(st, RUNS).expected!, teams.filter((_, i) => i !== at).map((t) => t.nation));
  if (foe) teams[at] = { nation: foe.nation, stake: { kind: "places", gender } };
}

// ---- The score ---------------------------------------------------------------

export interface Stop {
  series: string;
  round: number;
  week: number;
  venue: string;
  country: string;
  /** Points of the player's team more than theirs; null before the first race there. */
  by: number | null;
  done: boolean;
  /** The races that count, as far as they have been held. */
  races: { race_type: string; gender: string; by: number }[];
}
export interface Fight {
  nation: string;
  stake: Stake;
  stops: Stop[];
  mine: number;
  theirs: number;
}
/** Both teams over the season, the main fight first. */
export function fights(st: Career): Fight[] {
  const points = (keys: string[], stake: Stake) => {
    const history: History = { races: [], results: Object.fromEntries(keys.map((k) => [k, st.history.results[k]])) }, lines = new Map(nationsCup(history, () => true).map((l) => [l.nation, l]));
    return (n: string) => lines.get(n)?.[stake.kind === "cup" ? "points" : partOf(stake.gender)] ?? 0;
  };
  return rivalTeams(st).map((r): Fight => {
    const stake = stakeOf(r), { nation } = r, counts = (x: { series: string; gender: string }) => (stake.kind === "first" ? x.series === "IBU Cup" : x.series === "World Cup" || x.series === CHAMPS) && (stake.kind === "cup" || x.gender === stake.gender);
    const held = st.history.races.filter(counts), total = points(held.map((x) => x.key), stake);
    const stops = sortBy([...groupBy(st.calendar.races.filter(counts), (x) => `${x.series}|${x.round}`).values()], (all) => all[0].week).map((all): Stop => {
      const [{ series, round, venue_id }] = all, week = Math.max(...all.map((x) => x.week)), v = venue(venue_id), here = held.filter((x) => x.series === series && x.round === round), ahead = (keys: string[]) => { const p = points(keys, stake); return p(st.nation) - p(nation); };
      return { series, round, week, venue: v?.name ?? "", country: v?.country ?? "", by: here.length ? ahead(here.map((x) => x.key)) : null, done: st.calendar.progress[series]?.[round] === null, races: here.map((x) => ({ race_type: x.race_type, gender: x.gender, by: ahead([x.key]) })) };
    });
    return { nation, stake, stops, mine: total(st.nation), theirs: total(nation) };
  });
}
/** After a week: a better weekend than the main one feels good. */
export function rivalMoods(st: Career): void {
  const last = fights(st)[0]?.stops.find((s) => s.done && s.week === st.week - 1);
  if (last?.by) changeMood(st, squadNames(st), last.by > 0 ? 2 : -1);
}
/** What finishing ahead of them is worth. */
export const rivalBonus = (st: Career): number => sum(fights(st).map((f, i) => f.mine > f.theirs ? PAYS[i] : 0));

// ---- Coaches -----------------------------------------------------------------

/** One of the people of a rival who would come to the player: good, and dear. */
function sendCoach(st: Career, nations: string[]): void {
  const off = st.offseason;
  if (!off || off.team) return;
  const jobs = nations.flatMap((nation) => COACH_JOBS.filter((job) => job !== "wax" && (st.budgets[nation]?.[job] ?? 0) >= 3).map((job) => ({ nation, job })));
  if (!jobs.length || !chance(0.75)) return;
  const { nation, job } = pickOne(jobs), c = newCoach(st, job, uniform(3, 4.1), { nation });
  off.coaches[job] = [{ ...c, asks: c.asks + 1, from: nation }, ...off.coaches[job] ?? []];
}

// ---- Two passports -----------------------------------------------------------

const WANTED_QUOTES = ["They called me. I'd have a place there from the first race. What do I tell them?", "My grandmother would love to see me in their colours. But I like it here.", "They made me an offer. A good one. I wanted you to hear it from me."];
/** Who of the player's team a rival would like to have. `leaving`: they think about stopping. */
export function wantAthlete(st: Career, leaving: string[]): void {
  const day = st.offseason?.team, nations = rivalTeams(st).map((r) => r.nation);
  if (!day || !chance(0.7)) return;
  const asked = ownAthletes(st).filter((a) => nations.includes(st.roots[a.fullName]) && !leaving.includes(a.fullName) && (a.age ?? 27) <= 32 && a.overall_rating >= 55);
  if (!asked.length) return;
  const { fullName } = pickOne(asked);
  day.wanted = { fullName, nation: st.roots[fullName], quote: pickOne(WANTED_QUOTES), answer: null };
}
export function answerWanted(st: Career, offer: string): void {
  const who = st.offseason?.team?.wanted;
  if (!who || who.answer) return;
  if (offer === "go") who.answer = "go";
  if (!["place", "pay"].includes(offer) || (offer === "pay" && !canPay(st))) return;
  const stays = chance(clamp((offer === "pay" ? 0.62 : 0.45) + getMood(st, who.fullName) / 250, 0.2, 0.95));
  who.answer = stays ? offer : "no";
  if (!stays) return;
  changeMood(st, who.fullName, 6);
  if (offer === "place") st.team_life.promises.push({ kind: "chance", name: who.fullName, until: 3 });
  else st.money.income.Contracts = (st.money.income.Contracts ?? 0) - OFFER_PAY;
}
/** The athlete who has gone to the rival, if there is one. */
export function wentOver(st: Career): Person | null {
  const who = st.offseason?.team?.wanted, a = who && !(who.answer! in OFFERS) && ownAthletes(st).find((a) => a.fullName === who.fullName);
  return a ? { ...a, nation: who!.nation } : null;
}
