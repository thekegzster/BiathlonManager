// An Ultimate season: six weekends of relays in two leagues, money, and the summer in between.
import { terrainOf } from "../race/terrain.ts";
import { athletes as real } from "../core/data.ts";
import { lopsided } from "../core/ratings.ts";
import { chance, normal, pickOne, shuffle, uniform } from "../core/rng.ts";
import type { Athlete, Gender, RaceType, Starter } from "../core/types.ts";
import { clamp, count, mean, ordinal, round, sortBy, sumBy } from "../core/util.ts";
import { pointsFor } from "../career/standings.ts";
import { relayLegs } from "../race/formats.ts";
import { computeResults, type Result } from "../race/results.ts";
import { type Race, runRace, type SeedLine } from "../race/simulate.ts";
import { buildRelayStartlist, setRelayTeam } from "../race/startlists.ts";
import { applyVenue, venue } from "../race/venues.ts";
import { tiredness } from "../career/training.ts";
import { baseOf, bestFirst, canUpgrade, chemistryOf, clubOf, everybody, makeJunior, mine, newCard, overall, priceOf, racerOf, SKILLS, squadOf, upgradeCard, wageFor, wageLimit, wagesOf } from "./cards.ts";
import { CLUBS_PER_LEAGUE, LEAGUES, MOVES, RIVAL_CLUBS, SQUAD, WEEKENDS } from "./clubs.ts";
import { alive, bookRace, cupOf, duelOf, duelPrize, fieldOf, goingOn, GROUP_NAMES, groupOf, inKnockout, KNOCKOUT, moveOn, PAY, placesOf, powerOf, racesOn, reached, runOf, type Slot, stageOf } from "./cup.ts";
import { checkMilestones, drawGoals, drawTasks, goalNow, ranking, taskDone } from "./goals.ts";
import { isClean, legsOf } from "./legs.ts";
import { workInLab } from "./lab.ts";
import { borrowed, drawLoans, sendBack } from "./loans.ts";
import { simulateStars } from "./stars.ts";
import { sheetFor } from "./sheets.ts";
import { finishMarket, openMarket } from "./market.ts";
import { evenOut, pull, realOnly, wantsOwn } from "./mix.ts";
import { freeAgents } from "./packs.ts";
import { clubTrades, makeOffers } from "./trades.ts";
import { isLegend, pastOf, retired } from "./retired.ts";
import type { Club, League, Line, Look, News, Ultimate } from "./types.ts";

const GENDERS: Gender[] = ["M", "W"];
export const STARTERS = 4; // of each club in a race

// ---- The programme -----------------------------------------------------------

/** The player's next race this weekend; none when they are out, or their duel is decided. */
export const nextSlot = (st: Ultimate): Slot | null => racesOn(st.weekend).slice(st.slot).find((r) => fieldOf(st, mine(st).league, r).includes(st.me)) ?? null;
export const inSeason = (st: Ultimate): boolean => st.weekend <= WEEKENDS;
/** The club whose fans are at the races this weekend. */
export const hostOf = (st: Ultimate, weekend = st.weekend): Club | undefined => {
  const here = st.clubs.filter((c) => c.home === st.venues[weekend - 1]);
  return here.find((c) => c.code === st.me) ?? here.find((c) => c.league === mine(st).league) ?? here[0];
};

// ---- Who races ---------------------------------------------------------------

/** How a coach sees them today: tired athletes look weaker. */
export const ready = (st: Ultimate, name: string) => overall(st, name) - 12 * tiredness(st.cards[name].energy);
export const starters = (st: Ultimate, club: string, g: Gender, n = STARTERS): string[] => sortBy(squadOf(st, club, g), (x) => -ready(st, x), (x) => x).slice(0, n);
export const lineupFor = (st: Ultimate, g: Gender): string[] => starters(st, st.me, g);
export const legsFor = (r: { type: string; gender: string }): [Gender, number][] => relayLegs(r.type, r.gender === "X" ? "M" : r.gender as Gender);
export const usualPicks = (st: Ultimate, r: Slot, club = st.me): string[] => legsFor(r).flatMap(([g, n]) => starters(st, club, g, n));

export interface RaceSetup {
  field: Athlete[];
  roster: Starter[];
  seed: SeedLine[] | null;
  venue: string;
  type: RaceType;
}
/** Everybody of these clubs as they race. */
export const athletesOf = (st: Ultimate, clubs: string[]) => clubs.flatMap((code) => { const chem = chemistryOf(st, code); return [...chem.keys()].map((n) => racerOf(st, n, chem.get(n)!)); });
/** Everybody and everything a race needs. `picks`: the player's athletes, in running order. */
export function setupRace(st: Ultimate, league: League, r: Slot, picks?: string[]): RaceSetup {
  const clubs = fieldOf(st, league, r), place = placesOf(st, league), field = athletesOf(st, clubs), who = new Map(field.map((a) => [a.fullName, a]));
  const roster = buildRelayStartlist(clubs.flatMap((c) => usualPicks(st, r, c)).map((n) => who.get(n)!), r.type, legsFor(r)[0][0], clubs.map((nation) => ({ nation, rank: place.get(nation)! })));
  const sheet = clubs.includes(st.me) ? sheetFor(st, r) : null, team = (from: Starter[], club: string, names: string[]) => setRelayTeam(from, club, names.map((n) => who.get(n)!));
  const facing = sheet ? team(roster, sheet.club, sheet.real) : roster;
  return { field, roster: picks && clubs.includes(st.me) ? team(facing, st.me, picks) : facing, seed: null, venue: st.venues[st.weekend - 1], type: r.type };
}
export function simulate(s: RaceSetup, coached = ""): Race {
  return runRace(applyVenue(s.field, s.venue), s.type, s.roster, { seed: s.seed, coached, course: terrainOf(s.venue) });
}

// ---- Points ------------------------------------------------------------------

const newLine = (): Line => ({ points: 0, starts: 0, wins: 0, podiums: 0 });
/** On the way to an upgrade: for racing at all, for a good leg, clean shooting, and doing much better than expected. */
const XP = { start: 4, leg: 10, clean: 3, surprise: 4 }, RIVALS = 0.65; // other clubs learn a little slower
/** What a race costs, by its kind, and what a weekend gives back. */
export const ENERGY: Record<string, number> = { RL: -20, MX: -18, SMX: -25, weekend: 28 };

/** What a race changes: the season of the league, energy, and how far athletes are to an upgrade. */
function score(st: Ultimate, league: League, r: Slot, results: Result[], people: string[]): void {
  bookRace(st, league, r, results);
  const legs = legsOf(results), rating = new Map(legs.map((l) => [l.name, overall(st, l.name)])), more = league === "wc" ? 1.5 : 1, whole = !inKnockout(st.weekend);
  for (const l of legs) {
    // Only races with everybody in them count for the best of the season
    if (whole) for (const line of st.cards[l.name].club === st.me ? [st.solo[l.name] ??= newLine(), st.totals[l.name] ??= { ...newLine(), name: l.name }] : [st.solo[l.name] ??= newLine()]) {
      line.points += pointsFor(l.place);
      line.starts++;
      if (l.place === 1) line.wins++;
      if (l.place <= 3) line.podiums++;
    }
    const same = legs.filter((x) => x.of === l.of && baseOf(st, x.name).gender === baseOf(st, l.name).gender), hoped = count(same, (x) => rating.get(x.name)! > rating.get(l.name)!) / same.length, share = l.of > 1 ? (l.place - 1) / (l.of - 1) : 0.5, surprise = hoped - share;
    st.cards[l.name].xp += more * (l.nation === st.me ? 1 : RIVALS) * (XP.start + XP.leg * (1 - share) + (isClean(l) ? XP.clean : 0) + (surprise > 0.3 ? XP.surprise : 0));
    st.weekSolo[l.name] = Math.max(st.weekSolo[l.name] ?? 0, 100 * (1 - share) + 40 * Math.max(0, surprise) + (isClean(l) ? 15 : 0));
  }
  for (const n of new Set(people)) st.cards[n].energy = clamp(st.cards[n].energy + ENERGY[r.type], 0, 100);
}
/** Books a race of the player's league. */
export function finishRace(st: Ultimate, r: Slot, results: Result[], people: string[]): void {
  st.races.push({ weekend: st.weekend, slot: r.slot, type: r.type, gender: r.gender, results });
  score(st, mine(st).league, r, results, people);
  st.slot = r.slot + 1;
  for (const t of st.tasks) if (!t.done && taskDone(st, t, st.races.filter((x) => x.weekend === st.weekend), false)) reward(st, t);
}
/** The next race of the player's league, with or without them. */
export function simulateSlot(st: Ultimate, picks?: string[]): void {
  const { league } = mine(st), r = racesOn(st.weekend)[st.slot];
  if (!r) return;
  if (!fieldOf(st, league, r).length) { st.slot++; return; }
  const setup = setupRace(st, league, r, picks);
  finishRace(st, r, computeResults(simulate(setup), r.type, false), setup.roster.map((s) => s.fullName));
}
function reward(st: Ultimate, g: { done?: boolean; coins: number; pack?: Ultimate["packs"][number] }): void {
  g.done = true;
  st.coins += g.coins;
  st.book.goals = (st.book.goals ?? 0) + g.coins;
  if (g.pack) st.packs.push(g.pack);
}

// ---- Money -------------------------------------------------------------------

const DEBT_SALE = 0.35;
/** What a club is paid for a weekend, besides its sponsors. */
function prizeOf(st: Ultimate, code: string): { coins: number; pack?: Ultimate["packs"][number] } {
  const { league } = clubOf(st, code), pay = PAY[league], d = duelOf(st, code);
  if (inKnockout(st.weekend)) return d?.winner === code ? duelPrize(st, code) : { coins: 0 };
  if (stageOf(st.weekend) === 0) return { coins: pay.seed * (CLUBS_PER_LEAGUE - placesOf(st, league).get(code)!) };
  // The group points of this weekend alone
  const cup = cupOf(st, league)!, group = cup.groups[groupOf(cup, code)], races = (league === mine(st).league ? st.races : st.elsewhere).filter((r) => r.weekend === st.weekend);
  return { coins: pay.point * sumBy(races, (r) => { const rank = (c: string) => r.results.find((x) => x.nation === c)?.rank ?? 99; return count(group, (c) => rank(c) > rank(code)); }) };
}
/** The weekend in a few words. */
function headlineOf(st: Ultimate): string {
  const cup = cupOf(st, mine(st).league), d = duelOf(st, st.me), won = d?.winner === st.me, last = st.weekend === WEEKENDS;
  if (st.weekend === 1) return `Seeded ${ordinal(placesOf(st).get(st.me)!)}, in group ${GROUP_NAMES[groupOf(cup!, st.me)]}`;
  if (st.weekend === 2) return "Halfway through the groups";
  if (st.weekend === 3) return goingOn(cup!).includes(st.me) ? "Into the quarter-finals" : "Out after the groups";
  if (!d) return "The others raced on";
  if (last) return reached(cup, st.me) === 4 ? "Champions!" : reached(cup, st.me) === 3 ? "Second in the final" : won ? "Third place" : "Fourth place";
  return won ? st.weekend === 4 ? "Into the semi-finals" : "Into the final" : st.weekend === 4 ? "Out in the quarter-finals" : "On to the race for third place";
}
const say = (st: Ultimate, text: string, club?: string): News => { const n = { season: st.season, weekend: st.weekend, text, club }; st.news.unshift(n); st.news.length = Math.min(st.news.length, 40); return n; };
export { say };

const TAUNTS = {
  ahead: ["Was that your best team? Oh.", "Thanks for the points. Same again next week?", "We hardly noticed you were racing.", "Nice jerseys, though."],
  behind: ["Lucky wind. We'll talk again.", "Enjoy it. It won't happen twice.", "My athletes were ill. All of them.", "Fine. You were better. Once."],
};
/** Everything after the last race of a weekend. */
export function finishWeekend(st: Ultimate): void {
  simulateStars(st);
  while (st.slot < racesOn(st.weekend).length) simulateSlot(st);
  const { league } = mine(st), away: League = league === "wc" ? "ibu" : "wc";
  for (const r of racesOn(st.weekend)) {
    if (!fieldOf(st, away, r).length) continue;
    const setup = setupRace(st, away, r), results = computeResults(simulate(setup), r.type, false);
    st.elsewhere.push({ weekend: st.weekend, slot: r.slot, type: r.type, gender: r.gender, results });
    score(st, away, r, results, setup.roster.map((s) => s.fullName));
  }
  // Prizes and wages
  let own = { place: 0, base: 0, prize: 0, home: 0 };
  const host = hostOf(st), racing = alive(st, st.me);
  for (const c of st.clubs) {
    const place = 1 + count(st.clubs, (x) => x.league === c.league && (st.week[x.code] ?? 0) > (st.week[c.code] ?? 0)), { coins: prize, pack } = prizeOf(st, c.code), { base } = PAY[c.league], home = host === c ? PAY[c.league].home : 0, wages = wagesOf(st, c.code);
    if (c.code !== st.me) { c.coins = clamp(c.coins + base + prize + home - wages, 200, 12000); continue; }
    own = { place, base, prize, home };
    if (pack) st.packs.push(pack);
  }
  for (const r of st.elsewhere) r.results = r.results.slice(0, 3);
  for (const l of ["wc", "ibu"] as const) moveOn(st, l);
  const wages = wagesOf(st, st.me);
  for (const t of st.tasks) if (!t.done && !taskDone(st, t, st.races.filter((x) => x.weekend === st.weekend), true)) t.failed = true; else if (!t.done) reward(st, t);
  const goals = sumBy(st.tasks.filter((t) => t.done), (t) => t.coins);
  st.coins += own.base + own.prize + own.home - wages;
  for (const [k, v] of Object.entries({ sponsors: own.base + own.home, prizes: own.prize, wages: -wages })) st.book[k] = (st.book[k] ?? 0) + v;
  const beaten = (st.week[st.rival] ?? 0) < (st.week[st.me] ?? 0);
  // The best of the weekend race on in-form cards
  const next = st.season * 10 + st.weekend + 1, hot = (["wc", "ibu"] as League[]).flatMap((l) => GENDERS.flatMap((g) => sortBy(Object.keys(st.weekSolo).filter((n) => baseOf(st, n).gender === g && clubOf(st, st.cards[n].club!)?.league === l), (n) => -st.weekSolo[n]).slice(0, 2)));
  for (const n of hot) st.cards[n].hot = next;
  st.report = { weekend: st.weekend, ...own, wages, goals, headline: headlineOf(st), lab: workInLab(st), quote: racing && !inKnockout(st.weekend) && chance(0.7) ? { club: st.rival, text: pickOne(TAUNTS[beaten ? "behind" : "ahead"]) } : null, hot };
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
    if (st.weekend === KNOCKOUT) st.stars = { resting: [], podiums: {} };
  } else finishSeason(st);
  checkMilestones(st);
}
/** Whoever is in debt for two weekends has to let somebody go. */
function money(st: Ultimate): void {
  if (st.coins >= 0) { st.debt = false; return; }
  if (!st.debt) { st.debt = true; say(st, "The bank called. Get out of debt by next weekend, or somebody has to go.", st.me); return; }
  const able = everybody(st, st.me).filter((n) => n === st.lab?.name || !st.cards[n].loan && squadOf(st, st.me, baseOf(st, n).gender).length > SQUAD.least), [name] = sortBy(able, (n) => -st.cards[n].wage);
  if (!name) return;
  const price = round(DEBT_SALE * priceOf(overall(st, name)));
  st.coins += price;
  release(st, name);
  say(st, `${name} was sold to pay the bills.`, st.me);
}
export function release(st: Ultimate, name: string): void {
  Object.assign(st.cards[name], { club: null, until: 0, wage: 0 });
  delete st.cards[name].later;
  if (st.lab?.name === name) delete st.lab;
  st.offers = st.offers.filter((o) => !o.mine.includes(name) && !o.theirs.includes(name));
}

// ---- A new club --------------------------------------------------------------

const POWER: Record<League, [number, number]> = { wc: [86.5, 73], ibu: [71, 55] }; // average of the best and the weakest club
/** How the six of a gender are spread around that; in the World Cup the reserves are good too. */
const DEPTH: Record<League, number[]> = { wc: [8, 4, 1, -1, -5, -7], ibu: [6, 3, 0, -2, -5, -8] };
const TOO_WEAK = 5; // so far below their place in the team, World Cup clubs look for somebody better
const PAST = 0.22; // rating points clubs would rather have somebody who still races
const TOO_FAR = 14; // from what a club looks for; only then is somebody made up
/** Rival clubs fill their squads, the strongest first. */
function fillSquads(st: Ultimate, target: Map<string, number>, first: boolean): void {
  const known = new Map<string, number>(), rated = (n: string) => known.get(n) ?? known.set(n, overall(st, n)).get(n)!; // nobody gets better meanwhile
  const held = first ? new Set(shuffle(freeAgents(st).filter((n) => rated(n) >= 68)).filter((_, i, all) => i < all.length * 0.3)) : new Set<string>();
  // Whoever is out on loan keeps the place
  const lent = (code: string, g: Gender) => count(Object.keys(st.cards), (n) => st.cards[n].loan?.from === code && baseOf(st, n).gender === g);
  const wants = st.clubs.filter((c) => c.code !== st.me && target.has(c.code)).flatMap((c) => GENDERS.flatMap((g) => {
    // The places nobody in the team is good enough for
    const open = [...DEPTH[c.league]], own = squadOf(st, c.code, g);
    for (const n of own) open.splice(open.reduce((best, d, i) => Math.abs(target.get(c.code)! + d - rated(n)) < Math.abs(target.get(c.code)! + open[best] - rated(n)) ? i : best, 0), 1);
    return open.slice(0, Math.max(0, open.length - lent(c.code, g))).map((d) => ({ c, g, rating: Math.min(98, target.get(c.code)! + d + normal(0, 1.5)) }));
  }));
  const later = new Map<string, number>(); // wages of the places still to fill
  for (const w of wants) later.set(w.c.code, (later.get(w.c.code) ?? 0) + wageFor(w.rating));
  for (const { c, g, rating } of sortBy(wants, (w) => -w.rating)) {
    later.set(c.code, later.get(c.code)! - wageFor(rating));
    const spare = wageLimit(st, c.code) - wagesOf(st, c.code) - later.get(c.code)!, stars = count(squadOf(st, c.code), (n) => rated(n) >= 85 && st.cards[n].since === st.season);
    const pool = freeAgents(st).filter((n) => !held.has(n) && !isLegend(n) && baseOf(st, n).gender === g && wageFor(rated(n)) <= Math.max(60, spare) && (first || stars < 1 || rated(n) < 85));
    const team = squadOf(st, c.code, g), own = wantsOwn(st, c, g, team), suit = (n: string) => baseOf(st, n).nation === c.country ? own ? 8 : -6 : 3 * pull(st, c, n, team), stopped = (n: string) => pastOf(n) ? PAST : 0;
    const fit = (n: string) => Math.abs(rated(n) - rating) - suit(n) + stopped(n) - (c.style === "young" && (baseOf(st, n).age ?? 27) < 24 ? 2 : 0);
    const [name] = sortBy(pool, fit), chosen = name && Math.abs(rated(name) - rating) < TOO_FAR ? name : makeJunior(st, g, Math.min(rating, 66), own ? c.country : undefined);
    st.cards[chosen] = { ...st.cards[chosen], club: c.code, since: st.season, until: st.season + Math.floor(uniform(0, 3)), wage: wageFor(rated(chosen)) };
  }
}
const targets = (st: Ultimate): Map<string, number> => new Map((["wc", "ibu"] as League[]).flatMap((l) => {
  const here = st.clubs.filter((c) => c.league === l), [high, low] = POWER[l];
  return here.map((c, i) => [c.code, high + (low - high) * i / (here.length - 1)] as [string, number]);
}));
/** World Cup clubs part with those who are far too weak for the place they have, when there is somebody better without a club. */
function clearOut(st: Ultimate, target: Map<string, number>): void {
  const free = freeAgents(st).filter((n) => !isLegend(n)).map((n) => ({ g: baseOf(st, n).gender, rating: overall(st, n) }));
  for (const c of sortBy(st.clubs.filter((c) => c.league === "wc" && c.code !== st.me), (c) => -target.get(c.code)!)) for (const g of GENDERS) bestFirst(st, squadOf(st, c.code, g)).forEach((n, i) => {
    const want = target.get(c.code)! + DEPTH.wc[i], now = overall(st, n);
    if (now > want - TOO_WEAK) return;
    const better = free.findIndex((f) => f.g === g && f.rating > now + 3 && f.rating < want + 4);
    if (better < 0) return;
    free.splice(better, 1);
    release(st, n);
  });
}
/** Six weekends: one of them always at home. */
function drawVenues(st: Ultimate): string[] {
  const own = mine(st), homes = shuffle(st.clubs.filter((c) => c.league === own.league && c.home !== own.home).map((c) => c.home)).filter((h, i, all) => all.indexOf(h) === i).slice(0, WEEKENDS - 1);
  const [a, b, ...late] = homes;
  return [...shuffle([own.home, a, b]), ...late]; // while everybody is still in it
}
/** The club closest to the player's in strength; it stays the same as long as they meet. */
function chooseRival(st: Ultimate): string {
  const { league } = mine(st), old = st.clubs.find((c) => c.code === st.rival);
  if (old?.league === league) return old.code;
  const own = powerOf(st, st.me);
  return sortBy(st.clubs.filter((c) => c.league === league && c.code !== st.me), (c) => Math.abs(powerOf(st, c.code) - own - 16))[0].code;
}

export const START_COINS = 300;
/** 2: relays only, with groups and a knockout, and smaller squads. 3: World Cup clubs with good reserves. 5: athletes who have retired. 6: rivals from more than one country. 7: hardly anybody made up. */
export const VERSION = 7;
export function newUltimate(save: string, player: string, look: Look & { home: string }): Ultimate {
  const st: Ultimate = {
    kind: "ultimate", version: VERSION, meta: { save_name: save, player_name: player, last_saved_at: "" }, me: look.code, season: 1, weekend: 1, slot: 0, venues: [],
    clubs: [...RIVAL_CLUBS.map(([name, code, a, b, symbol, home, country, style, boss], i): Club => ({ name, code, colors: [a, b], symbol, home, country, style, boss, league: i < CLUBS_PER_LEAGUE ? "wc" : "ibu", coins: i < CLUBS_PER_LEAGUE ? 3000 : 900 })),
      { ...look, country: venue(look.home)!.country, style: "steady", boss: player, league: "ibu", coins: 0 }],
    made: [], cards: Object.fromEntries([...real, ...retired].map((a) => [a.fullName, newCard(null, 1, 0, 0)])), coins: START_COINS, debt: false, packs: ["starter", "starter", "starter"], open: null, table: {}, solo: {}, week: {}, weekSolo: {}, races: [], elsewhere: [],
    goals: [], tasks: [], milestones: [], rival: "", offers: [], asked: {}, dealt: [], news: [], report: null, past: [], totals: {}, count: { packs: 0, trades: 0, signed: 0, next: 1 }, book: {},
  };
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
  const own = mine(st), at = placesOf(st).get(st.me)!, first = (l: League) => [...placesOf(st, l)][0][0];
  for (const g of st.goals) if (goalNow(st, g).done) reward(st, g); else g.failed = true;
  const up = own.league === "ibu" && at <= MOVES, down = own.league === "wc" && at > CLUBS_PER_LEAGUE - MOVES;
  if (up) { st.coins += PAY.ibu.promotion; st.book.prizes = (st.book.prizes ?? 0) + PAY.ibu.promotion; }
  const [best] = sortBy(squadOf(st, st.me), (n) => -(st.solo[n]?.points ?? 0));
  st.past.push({ season: st.season, league: own.league, place: at, points: st.table[st.me] ?? 0, champions: { wc: first("wc"), ibu: first("ibu") }, stars: GENDERS.flatMap((g) => ranking(st, g)[0]?.name ?? []), moved: up ? "up" : down ? "down" : null, best: best ?? "", cup: { winner: first(own.league), run: runOf(st, st.me) } });
  toSummer(st);
}
/** The summer begins: loans go back, and whoever has no contract any more goes on the market. */
function toSummer(st: Ultimate): void {
  const guest = borrowed(st);
  if (guest) sendBack(st, guest);
  st.offers = [];
  openMarket(st);
  makeOffers(st);
}
export function startSeason(st: Ultimate): void {
  if (inSeason(st)) return;
  finishMarket(st);
  const { leagues } = st.market!, up = st.clubs.filter((c) => c.league === "ibu" && leagues[c.code] === "wc"), down = st.clubs.filter((c) => c.league === "wc" && leagues[c.code] === "ibu");
  for (const c of st.clubs) c.league = leagues[c.code];
  st.market = undefined;
  say(st, `${up.map((c) => c.name).join(" and ")} move up to the World Cup. ${down.map((c) => c.name).join(" and ")} go down.`);
  st.season++;
  // Made-up athletes nobody wanted leave the sport
  const made = new Set(st.made.map((a) => a.fullName)), idle = freeAgents(st).filter((n) => made.has(n));
  for (const n of idle) { delete st.cards[n]; }
  st.made = st.made.filter((a) => st.cards[a.fullName]);
  // Everybody aims for about what they were, and the new ones in the World Cup for a bit more
  const goal = goals(st);
  clearOut(st, goal);
  fillSquads(st, goal, false);
  st.packs.push("standard"); // one for every new season
  freshSeason(st);
}
/** What every club aims for: about what it was. */
function goals(st: Ultimate): Map<string, number> {
  const sorted = (["wc", "ibu"] as League[]).flatMap((l) => sortBy(st.clubs.filter((c) => c.league === l), (c) => -mean(squadOf(st, c.code).map((n) => overall(st, n)).concat(l === "wc" ? 70 : 55))));
  return new Map(sorted.map((c) => { const same = sorted.filter((x) => x.league === c.league), [high, low] = POWER[c.league]; return [c.code, high + (low - high) * same.indexOf(c) / (same.length - 1)]; }));
}
/** Everything back to the first weekend. */
function freshSeason(st: Ultimate): void {
  Object.assign(st, { weekend: 1, table: {}, solo: {}, week: {}, weekSolo: {}, races: [], elsewhere: [], report: null, slot: 0, asked: {}, dealt: [], book: {}, offers: [], cups: {}, stars: undefined });
  for (const c of Object.values(st.cards)) c.energy = 100;
  st.venues = drawVenues(st);
  st.rival = chooseRival(st);
  st.goals = drawGoals(st);
  st.tasks = drawTasks(st);
  makeOffers(st);
  if (!borrowed(st)) drawLoans(st);
  checkMilestones(st);
}
/** Teams from before there were groups and auctions: the season they are in starts again. Says whether it did. */
export function renewSave(st: Ultimate): boolean {
  if (st.version >= VERSION) return false;
  const again = bringUp(st, st.version);
  st.version = VERSION;
  realOnly(st);
  evenOut(st);
  return again;
}
function bringUp(st: Ultimate, was: number): boolean {
  for (const { fullName } of retired) st.cards[fullName] ??= newCard(null, 1, 0, 0);
  // A weak side once counted no more than any other in the overall rating
  if (was < 4) for (const a of st.made) a.overall_rating = Math.max(1, a.overall_rating - lopsided(a));
  if (was >= 3) return false;
  if (was >= 2) {
    if (st.rival && inSeason(st)) deepen(st);
    return false;
  }
  for (const c of Object.values(st.cards)) {
    c.ups = round(c.up.ski + c.up.prone / 4 + c.up.stand / 4 + c.up.speed / 6);
    delete (c as { ask?: unknown }).ask;
  }
  delete (st as { cup?: unknown }).cup;
  if (!st.rival) return false;
  for (const c of st.clubs) if (c.code !== st.me) for (const g of GENDERS) for (const n of bestFirst(st, squadOf(st, c.code, g)).slice(SQUAD.most)) release(st, n);
  if (st.weekend > WEEKENDS) { toSummer(st); return false; }
  deepen(st);
  freshSeason(st);
  return true;
}
/** Better reserves for the World Cup clubs. */
function deepen(st: Ultimate): void {
  const goal = new Map([...goals(st)].filter(([code]) => clubOf(st, code).league === "wc"));
  clearOut(st, goal);
  fillSquads(st, goal, false);
}
export const leagueName = (st: Ultimate): string => LEAGUES[mine(st).league];
