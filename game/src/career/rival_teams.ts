// The rival nations. Every winter two teams about as strong as the player's are the ones to beat,
// each with a coach who has a way of doing things. Every event decides a round: whose athletes
// brought in more Nations Cup points; the championships count double. Whoever is ahead of a rival
// after the season gets a bonus. In summer they go after each other's coaches and the athletes
// with two passports.
import type { Gender } from "../core/types.ts";
import { athletes as real } from "../core/data.ts";
import { chance, pickOne, uniform } from "../core/rng.ts";
import { clamp, groupBy, round, sortBy, sum, top, unique } from "../core/util.ts";
import { isTeamRace } from "../race/formats.ts";
import { venue } from "../race/venues.ts";
import { COACH_JOBS } from "./budget.ts";
import { CHAMPS } from "./calendar.ts";
import { changeMood, getMood } from "./mood.ts";
import { hasNames, juniorName } from "./names.ts";
import { giveRoots, relatedTo } from "./recruits.ts";
import { GENDERS, ownAthletes, squadNames } from "./squads.ts";
import { newCoach } from "./staff.ts";
import { nationsCup } from "./standings.ts";
import { canPay, OFFER_PAY, OFFERS } from "./team_day.ts";
import type { Career, Person, RaceInfo, RivalStyle, RivalTeam } from "./types.ts";

interface Style {
  label: string;
  /** Rating points in races of theirs. */
  ski?: number;
  shoot?: number;
  champs?: number;
  relay?: number;
}
export const STYLES: Record<RivalStyle, Style> = {
  hard: { label: "Skis them hard", ski: 0.7, shoot: -0.7 }, range: { label: "Wins on the range", ski: -0.4, shoot: 1.2 }, champs: { label: "Lives for the championships", ski: -0.2, shoot: -0.2, champs: 1.2 },
  talent: { label: "Always finds talent" }, relay: { label: "Team first", ski: -0.1, shoot: -0.1, relay: 1 },
};
const PAYS = [2, 1]; // for the main rival, and the other

export const rivalTeams = (st: Career): RivalTeam[] => st.rival_teams?.nation === st.nation ? st.rival_teams.teams : [];
export const rivalPays = (i: number): number => PAYS[i];

// ---- Who they are ------------------------------------------------------------

/** For the season ahead: those closest in strength, neighbours before others, and a close fight goes on. */
export function chooseRivals(st: Career): void {
  const { nation, world } = st, before = rivalTeams(st), coaches = { ...st.rival_teams?.coaches }, teams = groupBy(world.athletes, (a) => a.nation), near = relatedTo(nation);
  const strength = (n: string) => sum(GENDERS.flatMap((g) => {
    const best = top((teams.get(n) ?? []).filter((a) => a.gender === g), 4, (a) => a.overall_rating).map((a) => a.overall_rating);
    return [...best, ...Array<number>(4 - best.length).fill(30)];
  })) / 8;
  const inWc = (n: string) => world.nations.some((x) => x.nat === n && x.wc_spots > 0), own = strength(nation);
  const others = unique(world.nations.map((n) => n.nat)).filter((n) => n !== nation && inWc(n) === inWc(nation) && hasNames(n) && (teams.get(n)?.length ?? 0) >= 4);
  // Last winter's results say more than ratings
  const past = st.past_seasons[st.season - 1]?.history, series = inWc(nation) ? "World Cup" : "IBU Cup", places = new Map(past ? nationsCup(past, (s) => s === series).map((l) => [l.nation, l.rank]) : []);
  const gap = (n: string) => places.has(n) && places.has(nation) ? Math.min(4, 0.5 * Math.abs(places.get(n)! - places.get(nation)!)) : past ? 2 : 0;
  const apart = (n: string) => Math.abs(strength(n) - own) + gap(n) - (near.includes(n) ? 1.2 : 0) - (before.some((r) => r.nation === n && r.close) ? 2.5 : 0) + uniform(0, 1.5);
  const chosen = sortBy(others.map((n) => ({ n, x: apart(n) })), (o) => o.x).slice(0, PAYS.length).map((o) => o.n), names = new Set([...world.athletes, ...real].map((a) => a.fullName));
  for (const n of chosen) {
    const gender: Gender = chance(0.7) ? "M" : "W";
    if (!coaches[n] || coaches[n].since < st.season - 8) coaches[n] = { name: juniorName(n, gender, names), gender, born: st.season - round(uniform(36, 58)), style: pickOne(Object.keys(STYLES) as RivalStyle[]), since: st.season };
    if (coaches[n].style === "talent" && st.budgets[n]) st.budgets[n].juniors = Math.max(3, st.budgets[n].juniors);
  }
  st.rival_teams = { nation, teams: chosen.map((n) => ({ nation: n })), coaches };
  if (chance(0.45)) giveRoots(st, nation, pickOne(chosen));
  if (chance(0.55)) giveRoots(st, pickOne(chosen), nation);
  sendCoach(st, chosen);
}

/** What the coaches of the rivals add in a race, in rating points. */
export function rivalEdge(st: Career, info: RaceInfo): Map<string, { ski: number; shoot: number }> {
  return new Map(rivalTeams(st).map(({ nation }) => {
    const { ski = 0, shoot = 0, champs = 0, relay = 0 } = STYLES[st.rival_teams!.coaches[nation].style], more = (info.series === CHAMPS ? champs : 0) + (isTeamRace(info.race_type) ? relay : 0);
    return [nation, { ski: ski + more, shoot: shoot + more }];
  }));
}

// ---- The fight ---------------------------------------------------------------

export interface Round {
  series: string;
  round: number;
  week: number;
  venue: string;
  /** Null if both had the same. */
  won: boolean | null;
}
export interface Fight {
  rounds: Round[];
  won: number;
  lost: number;
}
/** Every finished event against each rival, the main one first. */
export function fights(st: Career): Fight[] {
  const all = rivalTeams(st), main = [st.nation, ...all.map((r) => r.nation)].every((n) => st.world.nations.some((x) => x.nat === n && x.wc_spots > 0)) ? "World Cup" : "IBU Cup";
  const events = [...groupBy(st.history.races.filter((r) => r.series === main || r.series === CHAMPS), (r) => `${r.series}|${r.round}`).values()].filter(([r]) => st.calendar.progress[r.series]?.[r.round] === null);
  const points = events.map((races) => new Map(nationsCup({ races, results: Object.fromEntries(races.map((r) => [r.key, st.history.results[r.key]])) }, () => true).map((l) => [l.nation, l.points])));
  return all.map(({ nation }) => {
    const rounds = events.map(([r], i): Round => {
      const by = (points[i].get(st.nation) ?? 0) - (points[i].get(nation) ?? 0);
      return { series: r.series, round: r.round, week: r.week, venue: venue(r.venue_id)?.name ?? "", won: by === 0 ? null : by > 0 };
    }), total = (won: boolean) => sum(rounds.map((r) => r.won === won ? r.series === CHAMPS ? 2 : 1 : 0));
    return { rounds, won: total(true), lost: total(false) };
  });
}
/** After a week: beating the main rival feels good. */
export function rivalMoods(st: Career): void {
  const last = fights(st)[0]?.rounds.find((r) => r.week === st.week - 1);
  if (last && last.won !== null) changeMood(st, squadNames(st), last.won ? 2 : -1);
}
/** What being ahead of them after the season is worth. */
export const rivalBonus = (st: Career): number => sum(fights(st).map((f, i) => f.won > f.lost ? PAYS[i] : 0));
/** A close fight is likely to go on next winter. */
export function closeRivals(st: Career): void {
  fights(st).forEach((f, i) => { rivalTeams(st)[i].close = Math.abs(f.won - f.lost) <= 3; });
}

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
