// The player's job. A federation trusts them more or less, going by the season's goals and medals.
// Contracts run out, other nations ask for them, and after a season on a final warning the job can
// be lost.
//   trust   at the start of this season, 0-100 (trustNow() for right now)
//   until   last season of the contract; extra: coins a season it brings
//   name    what other nations think of the player, 0-100
//   hoped   medals the federation hopes for this season
//   strict  one of the great nations, where missed goals weigh more
//   warned  the season of the final warning
import { countryName, athletes as real } from "../core/data.ts";
import { chance, pickOne, pickSome, shuffle } from "../core/rng.ts";
import { clamp, count, groupBy, interpolate, mapValues, round, sortBy, sum, top } from "../core/util.ts";
import { rivalPay } from "./budget.ts";
import { stopRebuild } from "./rebuild.ts";
import { fights } from "./rival_teams.ts";
import { CHAMPS, champsName, weeksToChamps } from "./calendar.ts";
import { bestPlaces, goalIdeas, goalsStatus, pickGoal } from "./goals.ts";
import type { Season } from "./outlook.ts";
import { fillRegions, hasRegions, newScouting, scoutTryouts } from "./scouting.ts";
import { nextSeason } from "./season.ts";
import { GENDERS, noSquads, settleSquads } from "./squads.ts";
import { medalTable, pointsFor, racesOf, seasonGlobes, seasonMedals, soloOf } from "./standings.ts";
import type { Career, Goal, History, Job, JobOffer, SeasonRecord, Talks } from "./types.ts";
import { weekGoals, weekGoalTrust } from "./week_goals.ts";
import { bestOverall, KEEP_PLACE, PROMOTION_PLACE } from "./world.ts";

export const TRUST_START = 55;
export const TRUST_WARN = 30; // a season that ends below this brings a final warning
const TRUST_SAVED = 45; // after the warning's goal was reached
export const TRUST_STAR = 75; // from here on others want the player, contract or not
const WARNING_AIM = 0.6; // chance to reach the warning's goal without any help
const ASK_COST = 8; // trust lost by asking for more and getting a no
const ASK_EXTRA = 2;
const LONG_YEARS = 3, SHORT_YEARS = 2;

export const newJob = (st: Career): Job => ({ trust: TRUST_START, until: st.season + 1, extra: 0, name: clamp(standingOf(st, st.nation), 5, 100) });

// ---- Trust -------------------------------------------------------------------

const numberOf = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
/** What changed the federation's trust this season. Places in the standings only count once the season is over (`final`). */
export function trustLines(st: Career, final = false): { label: string; change: number }[] {
  const { hoped, strict } = st.job, champs = champsName(st.season);
  const lines = goalsStatus(st).filter((g) => final || (g.missed && !g.must) || (g.done && g.kind === "finishes")).map((g) => {
    const home = g.from === "Home fans";
    return { label: g.label, change: g.must ? g.done ? 16 : -60 : g.done ? home ? 16 : 12 : (home ? -5 : -4) - (strict ? 2 : 0) };
  });
  const weeks = weekGoals(st).filter((g) => g.done || g.missed);
  if (weeks.length) lines.push({ label: `${count(weeks, (g) => g.done)} of ${weeks.length} weekend goals`, change: weekGoalTrust(weeks) });
  if (hoped !== undefined && st.calendar.championships && (final || weeksToChamps(st) < -1)) {
    const won = medalTable(seasonMedals(st).filter((m) => m.nation === st.nation))[0]?.total ?? 0;
    lines.push({ label: `${won === 0 ? "No medals" : numberOf(won, "medal")} at the ${champs}`, change: clamp(2 * (won - hoped), -8, 8) });
  }
  if (final) {
    fights(st).forEach(({ nation, mine, theirs }, i) => {
      if (mine !== theirs) lines.push({ label: `${mine > theirs ? "Ahead of" : "Behind"} ${countryName(nation)}`, change: mine > theirs ? [5, 3][i] : [-3, -1][i] });
    });
    const own = st.world.nations.filter((n) => n.nat === st.nation), high = (n: typeof own[number]) => bestOverall(st.standings, "ibu_cup", n) <= PROMOTION_PLACE;
    if (own.some((n) => n.holds || (n.wc_spots === 0 && high(n)))) lines.push({ label: "Up to the World Cup", change: 12 });
    if (own.some((n) => n.wc_spots === 1 && !n.holds && bestOverall(st.standings, "world_cup", n) > KEEP_PLACE && !high(n))) lines.push({ label: "World Cup spot lost", change: -6 });
  }
  return lines.filter((l) => l.change !== 0);
}
export const trustNow = (st: Career, final = false): number => clamp(st.job.trust + sum(trustLines(st, final).map((l) => l.change)), 0, 100);
/** In their last chance? */
export const onWarning = (st: Career): boolean => st.job.warned === st.season;

/** The one goal that decides it all: about as often reached as not, a bit more. */
export function warningGoal(st: Career, outlook: Season): Goal[] {
  const ideas = goalIdeas(st, outlook, [0.45, 0.75], WARNING_AIM), found = pickGoal([...ideas.team, ...ideas.champs]);
  return (found.length ? found : pickGoal(bestPlaces(st, outlook, WARNING_AIM))).map((g) => ({ ...g, topic: "warning", from: "Final warning", flag: st.nation, pay: 0, must: true }));
}
/** How many medals an average season would bring. */
export const hopedMedals = (outlook: Season): number => round(count(outlook.finishes, (f) => f.series === CHAMPS && f.rank <= 3) / outlook.runs);

// ---- Nations as employers ----------------------------------------------------

const realNations = new Set(real.map((a) => a.nation));
/** Every nation that could hire the player: its strength, and where that puts it (0-100). */
function employers(st: Career): { nation: string; n: number; standing: number }[] {
  const all = [...groupBy(st.world.athletes.filter((a) => realNations.has(a.nation) && hasRegions(a.nation)), (a) => a.nation)].map(([nation, own]) => (
    { nation, n: own.length, strength: sum(GENDERS.flatMap((g) => top(own.filter((a) => a.gender === g), 4, (a) => a.overall_rating).map((a) => a.overall_rating))) }
  ));
  return all.map(({ nation, n, strength }) => ({ nation, n, standing: 100 * count(all, (x) => x.strength < strength) / (all.length - 1) }));
}
export const standingOf = (st: Career, nation: string, all = employers(st)): number => all.find((e) => e.nation === nation)?.standing ?? 0;

const JOB_WORDS: Record<JobOffer["kind"], string[]> = {
  up: ["Second place is a bad season here. We think you can live with that.", "You did it with less. We want to see what you do with more."],
  level: ["We've watched you beat us for long enough.", "We don't need a miracle. We need someone like you.", "Our last coach went home in January. When can you start?"],
  project: ["Nobody expects anything of us. Come and change that.", "We have a range, a van and a few who never give up.", "Our best athlete learned to ski behind the school. There are more like that."],
};
/** Offers for the player, best first. `humble`: after a bad end only smaller nations ask. There is always one that does. */
function findOffers(st: Career, n: number, humble: boolean): JobOffer[] {
  const now = employers(st), here = standingOf(st, st.nation, now), { name, fired_by: lost } = st.job;
  const others = now.filter((e) => e.nation !== st.nation && e.n >= 6 && !(lost && st.season - lost.season <= 4 && e.nation === lost.nation));
  let open = others.filter((e) => e.standing <= (humble ? Math.min(name, here) : name + 5));
  if (open.length < 2) open = sortBy(others, (e) => e.standing).slice(0, 3);
  const kindOf = (standing: number): JobOffer["kind"] => standing > here + 6 ? "up" : standing < here - 15 ? "project" : "level", turns: Record<string, number> = {};
  // One of each kind first, and rather those near the player's own name
  const order = pickSome(open, open.length, open.map((e) => Math.exp(-Math.abs(e.standing - name) / 25))).map((e) => {
    const kind = kindOf(e.standing);
    return { nation: e.nation, kind, turn: turns[kind] = (turns[kind] ?? -1) + 1 };
  });
  const words = mapValues(JOB_WORDS, (w) => shuffle(w));
  return sortBy(order, (o) => o.turn, (o) => ["up", "level", "project"].indexOf(o.kind)).slice(0, n).map(({ nation, kind, turn }) => (
    { nation, kind, years: kind === "project" ? LONG_YEARS : SHORT_YEARS, extra: pickOne([0, 1, 2], [0.4, 0.4, 0.2]), text: words[kind][turn % words[kind].length] }
  ));
}

// ---- After a season ----------------------------------------------------------

/** What the federation makes of the finished season. */
export function seasonVerdict(st: Career): Talks["verdict"] {
  const must = onWarning(st) ? goalsStatus(st).find((g) => g.must) : undefined;
  if (must) return must.done ? "fine" : "fired";
  return trustNow(st, true) < TRUST_WARN ? "warning" : "fine";
}

/** Settles trust and the player's name, and sees whether there is something to decide. */
export function openTalks(st: Career, verdict = seasonVerdict(st)): void {
  const { job, season } = st, here = standingOf(st, st.nation), gained = trustNow(st, true) - job.trust;
  let trust = job.trust + gained;
  if (onWarning(st) && verdict === "fine") trust = Math.max(trust, TRUST_SAVED);
  job.name = clamp(job.name + gained * (gained > 0 ? 0.6 : 0.4) + 0.1 * (here - job.name), 5, 100);
  job.trust = 50 + 0.8 * (trust - 50);
  job.warned = verdict === "warning" ? season + 1 : null;
  if (verdict === "fired") job.fired_by = { nation: st.nation, season };

  const ends = job.until <= season;
  const wanted = verdict === "fired" ? pickOne([2, 3]) : ends ? verdict === "warning" ? 1 : pickOne([1, 2, 3], [2, 2, 1])
    : trust >= TRUST_STAR && gained > 0 && chance(0.6) ? pickOne([1, 2]) : 0;
  job.talks = wanted ? { verdict, ends, offers: findOffers(st, wanted, verdict !== "fine"), asked: null } : null;
}

/** Asks the federation for more money, once. */
export function askForMore(st: Career): void {
  const { talks } = st.job;
  if (!talks?.ends || talks.verdict !== "fine" || talks.asked) return;
  const yes = chance(interpolate([30, 50, 70, 90], [0.08, 0.35, 0.65, 0.9], st.job.trust));
  talks.asked = yes ? "yes" : "no";
  if (!yes) st.job.trust = Math.max(0, st.job.trust - ASK_COST);
}
/** Contracts the player can sign with their own federation. */
export function stayTerms(st: Career): { years: number; extra: number }[] {
  const talks = st.job.talks!;
  if (talks.verdict === "fired") return [];
  if (!talks.ends) return [{ years: 0, extra: st.job.extra }];
  if (talks.verdict === "warning") return [{ years: 1, extra: 0 }];
  const more = talks.asked === "yes" ? ASK_EXTRA : 0;
  return [{ years: SHORT_YEARS, extra: more }, { years: LONG_YEARS, extra: 1 + more }];
}
/** Ends the talks; the new season follows. */
export function signContract(st: Career, choice: { stay: number } | { go: string }): void {
  const { job, season } = st, { talks } = job;
  if (!talks) return;
  if ("stay" in choice) {
    const terms = stayTerms(st).find((t) => t.years === choice.stay);
    if (!terms) return;
    if (talks.ends) Object.assign(job, { until: season + terms.years, extra: terms.extra });
  } else {
    const offer = talks.offers.find((o) => o.nation === choice.go);
    if (!offer) return;
    moveTo(st, offer.nation);
    Object.assign(job, { trust: TRUST_START, until: season + offer.years, extra: offer.extra, warned: null });
  }
  job.talks = null;
  nextSeason(st);
}

/** Takes over another nation between two seasons. The old team stays in the world. */
function moveTo(st: Career, nation: string): void {
  for (const r of st.rebuilds ?? []) stopRebuild(st, r.name);
  Object.assign(st, { nation, squads: { M: noSquads(), W: noSquads() }, blocks: {}, plans: {}, trains: [], scouting: newScouting(), staff: {}, pupils: {}, bonds: {}, sponsor: null, first_strength: null, last_topics: [] });
  st.money.saved = 0;
  // Their goals were never followed, so they had an average season
  const { goals, challenges } = rivalPay(st, nation);
  st.job.goal_pay = goals;
  st.job.challenge_pay = challenges;
  fillRegions(st);
  settleSquads(st);
  st.scouting.season = st.season;
  st.scouting.tryouts = scoutTryouts(st);
}

// ---- Looking back ------------------------------------------------------------

/** What a nation won in all the series, relays too, and the places of its athletes in the World Cup. */
function success(history: History, nation: string): Pick<SeasonRecord, "wins" | "podiums" | "athletes"> {
  const races = racesOf(history), ranks = races.flatMap((r) => r.results.filter((x) => x.nation === nation).map((x) => x.rank));
  const lines = new Map<string, { fullName: string; nation: string; gender: string; wins: number; podiums: number; points: number }>();
  for (const r of races) {
    for (const x of soloOf(r.results)) {
      const l = lines.get(x.fullName) ?? { fullName: x.fullName, nation: x.nation, gender: r.gender, wins: 0, podiums: 0, points: 0 };
      l.wins += x.rank === 1 ? 1 : 0;
      l.podiums += x.rank <= 3 ? 1 : 0;
      l.points += r.series === "World Cup" ? pointsFor(x.rank) : 0;
      lines.set(x.fullName, l);
    }
  }
  const all = [...lines.values()];
  return {
    wins: count(ranks, (r) => r === 1), podiums: count(ranks, (r) => r <= 3),
    athletes: all.filter((l) => l.nation === nation && (l.points > 0 || l.podiums > 0)).map(({ fullName, gender, wins, podiums, points }) => (
      { fullName, gender, wins, podiums, place: points > 0 ? 1 + count(all, (x) => x.gender === gender && x.points > points) : null }
    )),
  };
}
/** A season in numbers. */
export function seasonRecord(st: Career): SeasonRecord {
  const medals = medalTable(seasonMedals(st).filter((m) => m.nation === st.nation))[0], goals = goalsStatus(st);
  return {
    season: st.season, nation: st.nation, ...success(st.history, st.nation), medals: medals ? [medals.gold, medals.silver, medals.bronze] : [0, 0, 0],
    globes: seasonGlobes(st).filter((g) => g.nation === st.nation), goals: [count(goals, (g) => g.done), goals.length],
  };
}
/** Everything the player has done, the running season included. */
export function careerRecord(st: Career): SeasonRecord[] {
  // Older careers only kept what was won in the World Cup
  const past = st.record.map((r) => { const h = st.past_seasons[r.season]?.history; return h?.races.length ? { ...r, ...success(h, r.nation) } : r; });
  // Globes are only won at the end
  return st.offseason || st.job.talks || !st.history.races.length ? past : [...past, { ...seasonRecord(st), globes: [], running: true }];
}
