// The Ultimate league: a new club, six weekends of races in two leagues, money, and the summer in between.
import { terrainOf } from "../race/terrain.ts";
import { athletes as real } from "../core/data.ts";
import { chance, normal, pickOne, shuffle, uniform } from "../core/rng.ts";
import type { Athlete, Gender, RaceType, Starter } from "../core/types.ts";
import { clamp, count, mean, round, sortBy, sum, sumBy } from "../core/util.ts";
import { pointsFor } from "../career/standings.ts";
import { isMassStart, isTeamRace, relayLegs } from "../race/formats.ts";
import { computeResults, type Result, type SoloResult, sprintTop60, type TeamResult } from "../race/results.ts";
import { type Race, runRace, type SeedLine } from "../race/simulate.ts";
import { buildRelayStartlist, pursuitRoster, seedStartlist, setRelayTeam } from "../race/startlists.ts";
import { applyVenue, venue } from "../race/venues.ts";
import { tiredness } from "../career/training.ts";
import { baseOf, bestFirst, canUpgrade, chemistryOf, clubOf, juniorRating, makeJunior, mine, newCard, overall, priceOf, racerOf, SKILLS, squadOf, upgradeCard, wageFor, wagesOf } from "./cards.ts";
import { CLUBS_PER_LEAGUE, LEAGUES, MOVES, RIVAL_CLUBS, SQUAD, WAGE_LIMIT, WEEKENDS } from "./clubs.ts";
import { cupRun, cupTie, drawCup, simulateCup, tiesNow } from "./cup.ts";
import { checkMilestones, drawGoals, drawTasks, goalNow, ranking, soloOf, taskDone } from "./goals.ts";
import { borrowed, drawLoans, sendBack } from "./loans.ts";
import { freeAgents } from "./packs.ts";
import { clubTrades, makeOffers } from "./trades.ts";
import type { Club, League, Line, Look, News, Raced, Ultimate } from "./types.ts";

const GENDERS: Gender[] = ["M", "W"];
export const STARTERS = 4; // of each club in a race
const MASS_START = 30;

// ---- The programme -----------------------------------------------------------

export interface Slot {
  type: RaceType;
  gender: Gender | "X";
  slot: number;
}
const both = (type: RaceType) => GENDERS.map((gender) => ({ type, gender }));
const PROGRAMME: Omit<Slot, "slot">[][] = [
  [...both("SP"), ...both("PU"), { type: "MX", gender: "X" }],
  [...both("IN"), ...both("RL")],
  [...both("SP"), ...both("MS"), { type: "SMX", gender: "X" }],
  [...both("SP"), ...both("PU"), ...both("RL")],
  [...both("IN"), ...both("MS"), { type: "MX", gender: "X" }],
  [...both("SP"), ...both("PU"), ...both("RL")],
];
export const racesOn = (weekend: number): Slot[] => (PROGRAMME[weekend - 1] ?? []).map((r, slot) => ({ ...r, slot }));
export const nextSlot = (st: Ultimate): Slot | null => racesOn(st.weekend)[st.slot] ?? null;
export const inSeason = (st: Ultimate): boolean => st.weekend <= WEEKENDS;
/** The club whose fans are at the races this weekend. */
export const hostOf = (st: Ultimate, weekend = st.weekend): Club | undefined => {
  const here = st.clubs.filter((c) => c.home === st.venues[weekend - 1]);
  return here.find((c) => c.code === st.me) ?? here.find((c) => c.league === mine(st).league) ?? here[0];
};

// ---- Who races ---------------------------------------------------------------

/** How a coach sees them today: tired athletes look weaker. */
const ready = (st: Ultimate, name: string) => overall(st, name) - 12 * tiredness(st.cards[name].energy);
export const starters = (st: Ultimate, club: string, g: Gender, n = STARTERS): string[] => sortBy(squadOf(st, club, g), (x) => -ready(st, x), (x) => x).slice(0, n);
export const lineupFor = (st: Ultimate, g: Gender): string[] => starters(st, st.me, g);
/** Mass starts are for the best of the season, with at least one of every club. */
export function qualified(st: Ultimate, league: League, g: Gender): string[] {
  const clubs = st.clubs.filter((c) => c.league === league).map((c) => c.code), able = sortBy(clubs.flatMap((c) => starters(st, c, g)), (n) => -(st.solo[n]?.points ?? 0), (n) => -overall(st, n));
  const first = clubs.flatMap((c) => able.find((n) => st.cards[n].club === c) ?? []), more = able.filter((n) => !first.includes(n)).slice(0, MASS_START - first.length);
  return able.filter((n) => first.includes(n) || more.includes(n));
}
const sprintOf = (st: Ultimate, league: League, g: string): Raced | undefined =>
  (league === mine(st).league ? st.races : st.elsewhere).find((r) => r.weekend === st.weekend && r.type === "SP" && r.gender === g);
/** Those of the player who can start, and how many may. Fixed where they had to qualify. */
export function entries(st: Ultimate, r: Slot): { able: string[]; legs: [Gender, number][]; fixed: boolean } {
  const { league } = mine(st);
  if (isTeamRace(r.type)) return { able: bestFirst(st, relayLegs(r.type, r.gender === "X" ? "M" : r.gender).flatMap(([g]) => squadOf(st, st.me, g))), legs: relayLegs(r.type, r.gender === "X" ? "M" : r.gender), fixed: false };
  const g = r.gender as Gender;
  if (r.type === "PU") { const able = soloOf(sprintOf(st, league, g)?.results ?? []).filter((x) => x.nation === st.me && x.race_seconds !== null).map((x) => x.fullName); return { able, legs: [[g, able.length]], fixed: true }; }
  if (r.type === "MS") { const able = qualified(st, league, g).filter((n) => st.cards[n].club === st.me); return { able, legs: [[g, able.length]], fixed: true }; }
  return { able: bestFirst(st, squadOf(st, st.me, g)), legs: [[g, STARTERS]], fixed: false };
}
export function usualPicks(st: Ultimate, r: Slot): string[] {
  const { able, legs, fixed } = entries(st, r);
  return fixed ? able : legs.flatMap(([g, n]) => starters(st, st.me, g, n));
}

export interface RaceSetup {
  field: Athlete[];
  roster: Starter[];
  seed: SeedLine[] | null;
  venue: string;
  type: RaceType;
}
const fieldOf = (st: Ultimate, clubs: string[]) => clubs.flatMap((code) => { const chem = chemistryOf(st, code); return [...chem.keys()].map((n) => racerOf(st, n, chem.get(n)!)); });
/** A relay of these clubs, whose bibs go by `place`. */
export function relaySetup(st: Ultimate, clubs: string[], type: RaceType, gender: Gender | "X", at: string, place: Map<string, number>, teamOf: (code: string) => string[], picks?: string[]): RaceSetup {
  const field = fieldOf(st, clubs), who = new Map(field.map((a) => [a.fullName, a]));
  const roster = buildRelayStartlist(clubs.flatMap(teamOf).map((n) => who.get(n)!), type, relayLegs(type, gender === "X" ? "M" : gender)[0][0], clubs.map((nation) => ({ nation, rank: place.get(nation)! })));
  return { field, roster: picks ? setRelayTeam(roster, st.me, picks.map((n) => who.get(n)!)) : roster, seed: null, venue: at, type };
}
/** Everybody and everything a race needs. `picks`: the player's athletes, in running order for relays. */
export function setupRace(st: Ultimate, league: League, r: Slot, picks?: string[]): RaceSetup {
  const clubs = st.clubs.filter((c) => c.league === league).map((c) => c.code), at = st.venues[st.weekend - 1], own = league === mine(st).league;
  if (isTeamRace(r.type)) return relaySetup(st, clubs, r.type, r.gender, at, placesOf(st, league), (c) => relayLegs(r.type, r.gender === "X" ? "M" : r.gender).flatMap(([g, n]) => starters(st, c, g, n)), own ? picks : undefined);
  const field = fieldOf(st, clubs), who = new Map(field.map((a) => [a.fullName, a]));
  const out = (roster: Starter[], seed: SeedLine[] | null = null): RaceSetup => ({ field, roster, seed, venue: at, type: r.type });
  const g = r.gender as Gender;
  if (r.type === "PU") {
    const seed = sprintTop60(soloOf(sprintOf(st, league, g)!.results).filter((x) => x.race_seconds !== null && who.has(x.fullName) && who.get(x.fullName)!.nation === x.nation));
    return out(pursuitRoster(seed, field), seed);
  }
  const person = (n: string, i: number): Starter => ({ fullName: n, nation: who.get(n)!.nation, gender: g, order: i + 1 });
  if (isMassStart(r.type)) return out(qualified(st, league, g).map(person));
  const names = clubs.flatMap((c) => c === st.me && picks ? picks : starters(st, c, g));
  return out(seedStartlist(names.map((n) => who.get(n)!), r.type, { athletes: field }));
}
export function simulate(s: RaceSetup, coached = ""): Race {
  return runRace(applyVenue(s.field, s.venue), s.type, s.roster, { seed: s.seed, coached, course: terrainOf(s.venue) });
}

// ---- Points ------------------------------------------------------------------

const RELAY_POINTS = 2, CLUB_COUNTS = 3; // the best three of a club score for it
const newLine = (): Line => ({ points: 0, starts: 0, wins: 0, podiums: 0 });
export function placesOf(st: Ultimate, league: League = mine(st).league): Map<string, number> {
  const clubs = st.clubs.filter((c) => c.league === league), strength = new Map(clubs.map((c) => [c.code, sum(GENDERS.flatMap((g) => starters(st, c.code, g).map((n) => overall(st, n))))]));
  return new Map(sortBy(clubs, (c) => -(st.table[c.code] ?? 0), (c) => -strength.get(c.code)!).map((c, i) => [c.code, i + 1]));
}
const XP = [10, 8, 7, 6, 6, 5, 5, 4, 4, 4, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
/** Clean shooting, and doing much better than expected. */
const XP_CLEAN = 3, XP_SURPRISE = 4;
export const ENERGY = { solo: -15, relay: -10, weekend: 27 };

/** What a race changes in the league: points, energy, and how far athletes are to an upgrade. */
function score(st: Ultimate, league: League, results: Result[], people: string[], type: string): void {
  const add = (code: string, points: number) => { st.table[code] = (st.table[code] ?? 0) + points; st.week[code] = (st.week[code] ?? 0) + points; };
  const line = (n: string) => st.solo[n] ??= newLine(), total = (n: string) => st.totals[n] ??= { ...newLine(), name: n };
  const won = (n: string, r: Result, points: number) => {
    for (const l of st.cards[n].club === st.me ? [line(n), total(n)] : [line(n)]) {
      l.points += points;
      l.starts++;
      if (r.rank === 1) l.wins++;
      if (r.rank <= 3) l.podiums++;
    }
  };
  if (isTeamRace(type)) {
    for (const r of results as TeamResult[]) {
      add(r.nation, RELAY_POINTS * pointsFor(r.rank));
      for (const n of new Set(r.legs.map((l) => l.fullName))) won(n, r, 0);
    }
  } else {
    const solo = results as SoloResult[], rating = new Map(solo.map((r) => [r.fullName, overall(st, r.fullName)])), scored = new Map<string, number>(), more = league === "wc" ? 1.5 : 1;
    for (const r of solo) {
      const points = pointsFor(r.rank), n = scored.get(r.nation) ?? 0;
      if (n < CLUB_COUNTS) add(r.nation, points);
      scored.set(r.nation, n + 1);
      won(r.fullName, r, points);
      const hoped = 1 + count(solo, (x) => rating.get(x.fullName)! > rating.get(r.fullName)!), surprise = (hoped - r.rank) / solo.length;
      st.cards[r.fullName].xp += more * ((XP[r.rank - 1] ?? 0) + (r.total_misses === 0 ? XP_CLEAN : 0) + (surprise > 0.25 ? XP_SURPRISE : 0));
      st.weekSolo[r.fullName] = (st.weekSolo[r.fullName] ?? 0) + points + 20 * Math.max(0, surprise);
    }
  }
  for (const n of people) st.cards[n].energy = clamp(st.cards[n].energy + (isTeamRace(type) ? ENERGY.relay : ENERGY.solo), 0, 100);
}
/** Books the race the player's league has just run. */
export function finishRace(st: Ultimate, r: Slot, results: Result[], people: string[]): void {
  st.races.push({ weekend: st.weekend, slot: r.slot, type: r.type, gender: r.gender, results });
  score(st, mine(st).league, results, people, r.type);
  st.slot = r.slot + 1;
  for (const t of st.tasks) if (!t.done && taskDone(st, t, st.races.filter((x) => x.weekend === st.weekend), false)) reward(st, t);
}
export function simulateSlot(st: Ultimate, picks?: string[]): void {
  const r = nextSlot(st);
  if (!r) return;
  const setup = setupRace(st, mine(st).league, r, picks);
  finishRace(st, r, computeResults(simulate(setup), r.type, !!setup.seed), setup.roster.map((s) => s.fullName));
}
function reward(st: Ultimate, g: { done?: boolean; coins: number; pack?: Ultimate["packs"][number] }): void {
  g.done = true;
  st.coins += g.coins;
  st.book.goals = (st.book.goals ?? 0) + g.coins;
  if (g.pack) st.packs.push(g.pack);
}

// ---- Money -------------------------------------------------------------------

/** Paid after every weekend by the place in it, and at the end of the season. */
export const PRIZE: Record<League, { base: number; step: number; home: number; season: number; seasonStep: number }> = {
  ibu: { base: 380, step: 34, home: 240, season: 400, seasonStep: 120 }, wc: { base: 1500, step: 160, home: 700, season: 1500, seasonStep: 500 },
};
const PROMOTION = 1500, DEBT_SALE = 0.35;
export const weekendPrize = (league: League, place: number): number => round(PRIZE[league].base + PRIZE[league].step * (CLUBS_PER_LEAGUE - place));
const say = (st: Ultimate, text: string, club?: string): News => { const n = { season: st.season, weekend: st.weekend, text, club }; st.news.unshift(n); st.news.length = Math.min(st.news.length, 40); return n; };
export { say };

const TAUNTS = {
  ahead: ["Was that your best team? Oh.", "Thanks for the points. Same again next week?", "We hardly noticed you were racing.", "Nice jerseys, though."],
  behind: ["Lucky wind. We'll talk again.", "Enjoy it. It won't happen twice.", "My athletes were ill. All of them.", "Fine. You were better. Once."],
};
/** Everything after the last race of a weekend. */
export function finishWeekend(st: Ultimate): void {
  if (cupTie(st)) simulateCup(st);
  while (nextSlot(st)) simulateSlot(st);
  const { league } = mine(st), away: League = league === "wc" ? "ibu" : "wc";
  for (const r of racesOn(st.weekend)) {
    const setup = setupRace(st, away, r), results = computeResults(simulate(setup), r.type, !!setup.seed);
    st.elsewhere.push({ weekend: st.weekend, slot: r.slot, type: r.type, gender: r.gender, results });
    score(st, away, results, setup.roster.map((s) => s.fullName), r.type);
  }
  for (const r of st.elsewhere) r.results = r.results.slice(0, 3);
  // Prizes and wages
  let own = { place: 0, prize: 0, home: 0 };
  const host = hostOf(st);
  for (const c of st.clubs) {
    const place = 1 + count(st.clubs, (x) => x.league === c.league && (st.week[x.code] ?? 0) > (st.week[c.code] ?? 0)), prize = weekendPrize(c.league, place), home = host === c ? PRIZE[c.league].home : 0, wages = wagesOf(st, c.code);
    if (c.code === st.me) own = { place, prize, home };
    else c.coins = clamp(c.coins + prize + home - wages, 200, 9000);
  }
  const wages = wagesOf(st, st.me);
  for (const t of st.tasks) if (!t.done && !taskDone(st, t, st.races.filter((x) => x.weekend === st.weekend), true)) t.failed = true; else if (!t.done) reward(st, t);
  const goals = sumBy(st.tasks.filter((t) => t.done), (t) => t.coins);
  st.coins += own.prize + own.home - wages;
  for (const [k, v] of Object.entries({ prizes: own.prize + own.home, wages: -wages })) st.book[k] = (st.book[k] ?? 0) + v;
  const beaten = (st.week[st.rival] ?? 0) < (st.week[st.me] ?? 0);
  // The best of the weekend race on in-form cards
  const next = st.season * 10 + st.weekend + 1, hot = (["wc", "ibu"] as League[]).flatMap((l) => GENDERS.flatMap((g) => sortBy(Object.keys(st.weekSolo).filter((n) => baseOf(st, n).gender === g && clubOf(st, st.cards[n].club!)?.league === l), (n) => -st.weekSolo[n]).slice(0, 2)));
  for (const n of hot) st.cards[n].hot = next;
  st.report = { weekend: st.weekend, ...own, wages, goals, quote: chance(0.7) ? { club: st.rival, text: pickOne(TAUNTS[beaten ? "behind" : "ahead"]) } : null, hot };
  for (const c of Object.values(st.cards)) c.energy = Math.min(100, c.energy + ENERGY.weekend);
  // Other clubs use what their athletes have earned
  for (const [, c] of Object.entries(st.cards)) if (c.club && c.club !== st.me) while (canUpgrade(c)) { upgradeCard(c, pickOne(SKILLS)); if (chance(0.5)) c.xp = 0; }
  money(st);
  st.week = {};
  st.weekSolo = {};
  st.asked = {};
  st.dealt = [];
  st.slot = 0;
  st.weekend++;
  if (inSeason(st)) {
    clubTrades(st);
    makeOffers(st);
    st.tasks = drawTasks(st);
    drawCup(st);
  } else finishSeason(st);
  checkMilestones(st);
}
/** Whoever is in debt for two weekends has to let somebody go. */
function money(st: Ultimate): void {
  if (st.coins >= 0) { st.debt = false; return; }
  if (!st.debt) { st.debt = true; say(st, "The bank called. Get out of debt by next weekend, or somebody has to go.", st.me); return; }
  const able = squadOf(st, st.me).filter((n) => !st.cards[n].loan && squadOf(st, st.me, baseOf(st, n).gender).length > SQUAD.least), [name] = sortBy(able, (n) => -st.cards[n].wage);
  if (!name) return;
  const price = round(DEBT_SALE * priceOf(overall(st, name)));
  st.coins += price;
  release(st, name);
  say(st, `${name} was sold to pay the bills.`, st.me);
}
export function release(st: Ultimate, name: string): void {
  Object.assign(st.cards[name], { club: null, until: 0, wage: 0, ask: undefined });
  st.offers = st.offers.filter((o) => !o.mine.includes(name));
}

// ---- A new club --------------------------------------------------------------

const POWER: Record<League, [number, number]> = { wc: [90, 72.5], ibu: [71, 59] }; // average of the best and the weakest club
const DEPTH = [6, 3, 0, -2, -5, -8];
/** Rival clubs fill their squads, the strongest first. */
function fillSquads(st: Ultimate, target: Map<string, number>, first: boolean): void {
  const held = first ? new Set(shuffle(freeAgents(st).filter((n) => overall(st, n) >= 68)).filter((_, i, all) => i < all.length * 0.3)) : new Set<string>();
  const wants = st.clubs.filter((c) => c.code !== st.me).flatMap((c) => GENDERS.flatMap((g) => { const have = squadOf(st, c.code, g).length; return DEPTH.slice(have).map((d) => ({ c, g, rating: Math.min(98, target.get(c.code)! + d + normal(0, 1.5)) })); }));
  for (const { c, g, rating } of sortBy(wants, (w) => -w.rating)) {
    const spare = WAGE_LIMIT[c.league] - wagesOf(st, c.code), stars = count(squadOf(st, c.code), (n) => overall(st, n) >= 85 && st.cards[n].since === st.season);
    const pool = freeAgents(st).filter((n) => !held.has(n) && baseOf(st, n).gender === g && wageFor(overall(st, n)) <= Math.max(60, spare) && (first || stars < 1 || overall(st, n) < 85));
    const fit = (n: string) => Math.abs(overall(st, n) - rating) - (baseOf(st, n).nation === c.country ? c.style === "loyal" ? 5 : 2.5 : 0) - (c.style === "young" && (baseOf(st, n).age ?? 27) < 24 ? 2 : 0);
    const [name] = sortBy(pool, fit), chosen = name && fit(name) < 9 ? name : makeJunior(st, g, Math.min(rating, 66));
    st.cards[chosen] = { ...st.cards[chosen], club: c.code, since: st.season, until: st.season + Math.floor(uniform(0, 3)), wage: wageFor(overall(st, chosen)) };
  }
}
const targets = (st: Ultimate): Map<string, number> => new Map((["wc", "ibu"] as League[]).flatMap((l) => {
  const here = st.clubs.filter((c) => c.league === l), [high, low] = POWER[l];
  return here.map((c, i) => [c.code, high + (low - high) * i / (here.length - 1)] as [string, number]);
}));
/** Six weekends: one of them always at home. */
function drawVenues(st: Ultimate): string[] {
  const own = mine(st), homes = shuffle(st.clubs.filter((c) => c.league === own.league && c.home !== own.home).map((c) => c.home)).filter((h, i, all) => all.indexOf(h) === i).slice(0, WEEKENDS - 1);
  return shuffle([own.home, ...homes]);
}
/** The club closest to the player's in strength; it stays the same as long as they meet. */
function chooseRival(st: Ultimate): string {
  const { league } = mine(st), old = st.clubs.find((c) => c.code === st.rival);
  if (old?.league === league) return old.code;
  const power = (code: string) => mean(GENDERS.flatMap((g) => starters(st, code, g).map((n) => overall(st, n)))), own = power(st.me);
  return sortBy(st.clubs.filter((c) => c.league === league && c.code !== st.me), (c) => Math.abs(power(c.code) - own - 2))[0].code;
}

export const START_COINS = 300;
export function newUltimate(save: string, player: string, look: Look & { home: string }): Ultimate {
  const st: Ultimate = {
    kind: "ultimate", version: 1, meta: { save_name: save, player_name: player, last_saved_at: "" }, me: look.code, season: 1, weekend: 1, slot: 0, venues: [],
    clubs: [...RIVAL_CLUBS.map(([name, code, a, b, symbol, home, country, style, boss], i): Club => ({ name, code, colors: [a, b], symbol, home, country, style, boss, league: i < CLUBS_PER_LEAGUE ? "wc" : "ibu", coins: i < CLUBS_PER_LEAGUE ? 3000 : 900 })),
      { ...look, country: venue(look.home)!.country, style: "steady", boss: player, league: "ibu", coins: 0 }],
    made: [], cards: Object.fromEntries(real.map((a) => [a.fullName, newCard(null, 1, 0, 0)])), coins: START_COINS, debt: false, packs: ["starter", "starter", "starter"], open: null, table: {}, solo: {}, week: {}, weekSolo: {}, races: [], elsewhere: [],
    goals: [], tasks: [], milestones: [], rival: "", offers: [], asked: {}, dealt: [], news: [], report: null, past: [], totals: {}, count: { packs: 0, trades: 0, signed: 0, next: 1 }, book: {},
  };
  for (const g of GENDERS) for (let i = 0; i < 45; i++) makeJunior(st, g, juniorRating());
  fillSquads(st, targets(st), true);
  st.venues = drawVenues(st);
  return st;
}
/** Once the starter packs are open the club is ready to race. */
export function firstWeekend(st: Ultimate): void {
  if (st.rival) return;
  st.rival = chooseRival(st);
  drawLoans(st);
  st.goals = drawGoals(st);
  st.tasks = drawTasks(st);
}

// ---- The end of a season and the summer --------------------------------------

function finishSeason(st: Ultimate): void {
  const own = mine(st), place = placesOf(st), at = place.get(st.me)!, prize = PRIZE[own.league];
  for (const g of st.goals) if (goalNow(st, g).done) reward(st, g); else g.failed = true;
  const cash = round(prize.season + prize.seasonStep * (CLUBS_PER_LEAGUE - at)), first = (l: League) => [...placesOf(st, l)][0][0];
  const up = own.league === "ibu" && at <= MOVES, down = own.league === "wc" && at > CLUBS_PER_LEAGUE - MOVES, bonus = cash + (up ? PROMOTION : 0);
  st.coins += bonus;
  st.book.prizes = (st.book.prizes ?? 0) + bonus;
  const [best] = sortBy(squadOf(st, st.me), (n) => -(st.solo[n]?.points ?? 0));
  st.past.push({ season: st.season, league: own.league, place: at, points: st.table[st.me] ?? 0, champions: { wc: first("wc"), ibu: first("ibu") }, stars: GENDERS.flatMap((g) => ranking(st, g)[0]?.name ?? []), moved: up ? "up" : down ? "down" : null, best: best ?? "", cup: st.cup && { winner: tiesNow(st.cup)[0]?.winner ?? "", run: cupRun(st, st.me) } });
  const guest = borrowed(st);
  if (guest) sendBack(st, guest);
  st.offers = [];
  makeOffers(st);
}
/** The player's athletes whose contracts run out this summer. */
export const leaving = (st: Ultimate): string[] => bestFirst(st, squadOf(st, st.me).filter((n) => st.cards[n].until <= st.season));
/** What an athlete asks for to stay. They remember a good season, and small clubs pay more for stars. */
export function askFor(st: Ultimate, name: string): number {
  const c = st.cards[name];
  if (c.ask?.season !== st.season) {
    const points = st.solo[name]?.points ?? 0, big = overall(st, name) >= 76 && mine(st).league === "ibu" ? 1.25 : 1;
    c.ask = { season: st.season, wage: round(wageFor(overall(st, name)) * big * (1 + clamp(points / 900, 0, 0.3) + uniform(0, 0.12))) };
  }
  return c.ask.wage;
}
export const canRenew = (st: Ultimate, name: string): boolean => st.cards[name].club === st.me && st.cards[name].until <= st.season && st.weekend >= WEEKENDS - 1;
export function renew(st: Ultimate, name: string, seasons: number, wage: number): boolean {
  const c = st.cards[name];
  if (!canRenew(st, name) || wagesOf(st, st.me) - c.wage + wage > WAGE_LIMIT[mine(st).league]) return false;
  c.wage = wage;
  c.until = st.season + seasons;
  delete c.ask;
  return true;
}
export function startSeason(st: Ultimate): void {
  if (inSeason(st)) return;
  const order = (l: League) => [...placesOf(st, l).keys()], wc = order("wc"), ibu = order("ibu");
  for (const n of leaving(st)) release(st, n);
  // Other clubs keep most of theirs
  for (const c of st.clubs) if (c.code !== st.me) for (const n of squadOf(st, c.code)) {
    const card = st.cards[n];
    if (card.until > st.season) continue;
    if (chance(c.style === "loyal" ? 0.82 : 0.66)) Object.assign(card, { until: st.season + Math.floor(uniform(1, 4)), wage: wageFor(overall(st, n)) });
    else release(st, n);
  }
  const up = ibu.slice(0, MOVES), down = wc.slice(-MOVES);
  for (const c of st.clubs) c.league = up.includes(c.code) ? "wc" : down.includes(c.code) ? "ibu" : c.league;
  say(st, `${up.map((c) => clubOf(st, c).name).join(" and ")} move up to the World Cup. ${down.map((c) => clubOf(st, c).name).join(" and ")} go down.`);
  // Who went down can't pay all of its stars any more
  for (const c of st.clubs) if (c.code !== st.me) while (wagesOf(st, c.code) > WAGE_LIMIT[c.league]) release(st, bestFirst(st, squadOf(st, c.code))[0]);
  st.season++;
  st.weekend = 1;
  // New juniors every year, as many as leave the sport
  const idle = sortBy(freeAgents(st).filter((n) => st.made.some((a) => a.fullName === n)), (n) => overall(st, n)).slice(0, 24);
  for (const n of idle) { delete st.cards[n]; }
  st.made = st.made.filter((a) => st.cards[a.fullName]);
  for (const g of GENDERS) for (let i = 0; i < 14; i++) makeJunior(st, g, juniorRating());
  // Everybody aims for about what they were, and the new ones in the World Cup for a bit more
  const sorted = (["wc", "ibu"] as League[]).flatMap((l) => sortBy(st.clubs.filter((c) => c.league === l), (c) => -mean(squadOf(st, c.code).map((n) => overall(st, n)).concat(l === "wc" ? 70 : 55))));
  const goal = new Map(sorted.map((c) => { const same = sorted.filter((x) => x.league === c.league), [high, low] = POWER[c.league]; return [c.code, high + (low - high) * same.indexOf(c) / (same.length - 1)]; }));
  fillSquads(st, goal, false);
  st.packs.push("standard"); // one for every new season
  Object.assign(st, { table: {}, solo: {}, week: {}, weekSolo: {}, races: [], elsewhere: [], report: null, slot: 0, asked: {}, dealt: [], book: {}, offers: [], cup: undefined });
  for (const c of Object.values(st.cards)) c.energy = 100;
  st.venues = drawVenues(st);
  st.rival = chooseRival(st);
  st.goals = drawGoals(st);
  st.tasks = drawTasks(st);
  makeOffers(st);
  drawLoans(st);
  checkMilestones(st);
}
export const leagueName = (st: Ultimate): string => LEAGUES[mine(st).league];
