// Startlists: who races, and in which order.
import { terrainOf } from "./terrain.ts";
import type { Athlete, Gender, Nation, RaceType, Starter } from "../core/types.ts";
import { athlete, athletes, nations, nationSpots } from "../core/data.ts";
import { normal, shuffle } from "../core/rng.ts";
import { count, groupBy, mean, sortBy, sum, unique } from "../core/util.ts";
import { fieldCap, FORMATS, isMassStart, isTeamRace, relayLegs, SMX_TURNS } from "./formats.ts";
import { computeResults, type SoloResult, sprintTop60 } from "./results.ts";
import { FALLBACK_SHOT_SEC, type Person, RELOAD_SEC, runRace, type SeedLine } from "./simulate.ts";
import { applyVenue } from "./venues.ts";

export const IBU_SPOTS = 5;
export const JUNIOR_AGE = 23; // the last year as a junior
const WORLD_CUP_READY = 60; // juniors who are rated lower develop in the IBU Cup or with the others of their age

/** Whom a nation sends to the World Cup: the first of `pool`, but no juniors who aren't ready for it. `rated`: without the form of the day. `holder`: who won the place goes before everybody else. */
export const worldCupTeam = <T extends Athlete & { rated?: number }>(pool: readonly T[], spots: number, holder?: string): T[] =>
  sortBy(pool.filter((a) => a.fullName === holder || (a.age ?? 27) > JUNIOR_AGE || Math.round(a.rated ?? a.overall_rating) >= WORLD_CUP_READY), (a) => a.fullName === holder ? 0 : 1).slice(0, spots);
const FULL_FIELD = 95, MOST_SPOTS = 5; // the sixth goes to the best of the Nations Cup
/** Where a field isn't full, nations get one place more: those with three or four first, and of them the most
 * successful (`points`), or whoever leaves the best athletes at home. */
export function fillFields(nations: Nation[], athletes: readonly Athlete[], points: (n: Nation) => number = () => 0): Nation[] {
  const out = nations.map((n) => ({ ...n })), teams = new Map(out.map((n) => [n, sortBy(athletes.filter((a) => a.nation === n.nat && a.gender === n.gender), (a) => -a.overall_rating)]));
  for (const same of groupBy(out, (n) => n.gender).values()) {
    const left = (n: Nation) => teams.get(n)![n.wc_spots]?.overall_rating ?? 0;
    const given = new Set<Nation>();
    for (let size = sum(same.map((n) => worldCupTeam(teams.get(n)!, n.wc_spots).length)); size < FULL_FIELD; size++) {
      const next = sortBy(same.filter((n) => !given.has(n) && n.wc_spots > 1 && n.wc_spots < MOST_SPOTS && left(n) >= WORLD_CUP_READY), (n) => n.wc_spots > 2 ? 0 : 1, (n) => -points(n), (n) => -left(n))[0];
      if (!next) break;
      given.add(next);
      next.wc_spots++;
      next.spots = Math.max(next.spots, next.wc_spots);
    }
  }
  return out;
}

export interface StandingsLine {
  rank: number;
  fullName: string;
  points: number;
}
/** Results of earlier races, oldest first. */
export type PastResults = { rank: number; fullName: string }[][];

/** Athletes whose nation races the World Cup. */
export const worldCupAthletes = (from: readonly Athlete[], spots: Nation[] = nations): Athlete[] =>
  from.filter((a) => nationSpots(a.nation, a.gender, spots) > 0);

/** Overall rating scaled to 0-1; unrated athletes count as 60. */
export const ratingScore = (overall: number | null | undefined): number => ((overall ?? 60) - 50) / 50;

/**
 * Best rank across World Cup and IBU Cup standings, scaled to 0-1. Everyone is neutral (0.5)
 * before the first race; unranked athletes get 0.25 after that.
 */
export function standingsScore(names: string[], ranked: StandingsLine[]): number[] {
  const best = new Map<string, number>();
  for (const r of ranked) best.set(r.fullName, Math.min(best.get(r.fullName) ?? Infinity, r.rank));
  const lowest = Math.max(1, ...best.values());
  if (lowest <= 1) return names.map(() => 0.5);
  return names.map((n) => best.has(n) ? 1 - (best.get(n)! - 1) / (lowest - 1) : 0.25);
}

/** Average share of the field beaten over each athlete's last three races (0.5: no races). */
export function recentFormScore(names: string[], races: PastResults): number[] {
  const seen = new Map<string, number[]>();
  for (const race of [...races].reverse()) {
    for (const { fullName, rank } of race) {
      const scores = seen.get(fullName) ?? [];
      if (scores.length < 3) seen.set(fullName, [...scores, 1 - (rank - 1) / Math.max(race.length - 1, 1)]);
    }
  }
  return names.map((n) => seen.has(n) ? mean(seen.get(n)!) : 0.5);
}

/** What a season's places are worth, 0-1. The best of the IBU Cup are about as good as the 55th of the World Cup. */
export const seasonWorth = (wc?: number | null, ibu?: number | null): number => Math.max(0.15, wc ? 1 - 0.5 * Math.min(1, (wc - 1) / 60) : 0, ibu ? 0.55 - 0.4 * Math.min(1, (ibu - 1) / 60) : 0);

/**
 * How strong a claim athletes have to a place: 45% rating, 40% results, 15% recent form. For
 * the IBU Cup the rating counts for 80%, so that good newcomers get their chance. `worth`: what
 * their results are worth, where more is known than the standings.
 */
export function selectionScore(from: readonly Athlete[], standings: StandingsLine[], races: PastResults, isIbu = false, worth?: (name: string) => number): number[] {
  const [rating, place, form] = isIbu ? [0.8, 0.12, 0.08] : [0.45, 0.4, 0.15], names = from.map((a) => a.fullName);
  const places = worth ? names.map(worth) : standingsScore(names, standings), forms = recentFormScore(names, races);
  return from.map((a, i) => rating * ratingScore(a.overall_rating) + place * places[i] + form * forms[i]);
}

export interface FieldOptions {
  standings?: StandingsLine[];
  races?: PastResults;
  /** The most athletes of one nation. */
  cap?: number;
  isIbu?: boolean;
  playerNation?: string;
  /** At the championships a nation can send anybody. */
  anybody?: boolean;
  /** The player's World Cup athletes, who can't race the IBU Cup. */
  playerWorldCup?: string[];
  /** Athletes who already raced in the other series this week. */
  busy?: string[];
  /** Athletes who already raced in this series this week: they stay in it. */
  started?: string[];
  /** What their results are worth, and how lucky they are with the choice this week: the same for both series. */
  worth?: (name: string) => number;
  luck?: (name: string) => number;
}
const person = ({ fullName, nation, gender }: Person): Person => ({ fullName, nation, gender });

/**
 * Picks each nation's athletes for an individual race, by selectionScore() and a little noise.
 * IBU Cup fields leave out each nation's World Cup athletes.
 */
export function buildField(from: readonly Athlete[], spots: Nation[], gender: Gender, options: FieldOptions = {}): Person[] {
  const { standings = [], races = [], cap = Infinity, isIbu = false, anybody = false, playerNation = "", playerWorldCup = [], busy = [], started = [], worth, luck = () => normal(0, 0.04) } = options;
  const own = from.filter((a) => a.gender === gender);
  const ranked = (all: Athlete[], ibu: boolean) => { const scores = selectionScore(all, standings, races, ibu, worth); return groupBy(sortBy(all.map((a, i) => ({ a, score: scores[i] + luck(a.fullName) })), (x) => -x.score).map((x) => x.a), (a) => a.nation); };
  const byNation = ranked(own.filter((a) => !busy.includes(a.fullName)), isIbu), first = isIbu ? ranked(own.filter((a) => !started.includes(a.fullName)), false) : null;
  return spots.filter((n) => n.gender === gender).flatMap((n) => {
    let pool = byNation.get(n.nat) ?? [];
    if (isIbu) {
      if (n.nat === playerNation) pool = pool.filter((a) => !playerWorldCup.includes(a.fullName));
      // Their best race the World Cup, but not those who can't any more this week
      else { const best = new Set(worldCupTeam(first!.get(n.nat) ?? [], n.wc_spots, n.holder)); pool = pool.filter((a) => !best.has(a)); }
    }
    const spots = Math.min(isIbu ? n.spots : n.wc_spots, cap);
    // A place that has to be defended is theirs alone
    if (!isIbu && !anybody && n.trial) pool = pool.filter((a) => a.fullName === n.holder);
    return (isIbu || anybody ? pool.slice(0, spots) : worldCupTeam(pool, spots, n.holder)).map(person);
  });
}

/**
 * Orders a field by ranking, best first: athletes with points in the standings, then everyone
 * else by overall rating. The noise stands in for a season's results, so the ranking is
 * believable but different every time.
 */
export function rankField<T extends Person>(field: T[], standings: StandingsLine[] = [], from: readonly Athlete[] = athletes): T[] {
  const overall = new Map(from.map((a) => [a.fullName, a.overall_rating])), place = new Map(standings.filter((s) => s.points > 0).map((s) => [s.fullName, s.rank]));
  const rows = field.map((s) => ({ s, place: place.get(s.fullName) ?? Infinity, form: (overall.get(s.fullName) ?? 60) + normal(0, 4) }));
  return sortBy(rows, (r) => r.place, (r) => -r.form).map((r) => r.s);
}

/** Interleaves two groups so that they start alternately (a first); leftovers follow on. */
function alternate<T>(a: T[], b: T[]): T[] {
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [...a.slice(i, i + 1), ...b.slice(i, i + 1)]).flat();
}

/**
 * Start order for sprints and individuals, following the IBU's start groups (2024/25 rules).
 * `ranked` is the field, best first; every group is drawn:
 *   bibs  1-15  unseeded athletes, one per nation where possible
 *   bibs 16-45  blue group (ranked 16-30) alternating with unseeded athletes
 *   bibs 46-75  red group (ranked 1-15) alternating with unseeded athletes
 *   bibs 76+    green group: the lowest-ranked athletes
 */
export function drawStartGroups<T extends Person>(ranked: T[]): T[] {
  const red = shuffle(ranked.slice(0, 15)), blue = shuffle(ranked.slice(15, 30)), green = shuffle(ranked.slice(75));
  // Unseeded: different nations first, the rest split evenly over the other two
  const drawn = shuffle(ranked.slice(30, 75)), seen = new Set<string>();
  const again = new Map(drawn.map((s) => [s, seen.has(s.nation) ? 1 : (seen.add(s.nation), 0)]));
  const unseeded = sortBy(drawn, (s) => again.get(s)), first = Math.ceil(unseeded.length / 3);
  const rest = sortBy(unseeded.slice(first), (s) => s.nation);
  return [
    ...shuffle(unseeded.slice(0, first)),
    ...alternate(blue, shuffle(rest.filter((_, i) => i % 2 === 0))),
    ...alternate(red, shuffle(rest.filter((_, i) => i % 2 === 1))),
    ...green,
  ];
}

/**
 * Mass start field: two thirds of the places (20 of 30) go to the top of the ranking, the rest
 * to whoever outside it has the most `points` from this event. Bibs follow that order.
 */
export function massStartField<T extends Person>(ranked: T[], cap: number, points: number[], nationCap = Infinity): T[] {
  const field: T[] = [];
  const fill = (rows: T[], size: number) => {
    for (const s of rows) {
      if (field.length >= size) break;
      if (count(field, (f) => f.nation === s.nation) < nationCap) field.push(s);
    }
  };
  fill(ranked, Math.round(cap * 20 / 30));
  const left = ranked.map((s, i) => ({ s, points: points[i] })).filter((x) => !field.includes(x.s));
  fill(sortBy(left, (x) => -x.points).map((x) => x.s), cap);
  return field;
}

/**
 * Mass start field for a quick race, where this event's points are made up. `locked` athletes
 * always start. `wildcardNation` gets one place if it has none.
 */
function quickMassStart<T extends Person>(ranked: T[], cap: number, locked: string[] = [], wildcardNation?: string): T[] {
  let field = massStartField(ranked, cap, ranked.map((s) => (athlete(s.fullName)?.overall_rating ?? 60) + normal(0, 8)));
  if (wildcardNation && !field.some((s) => s.nation === wildcardNation)) {
    locked = ranked.filter((s) => s.nation === wildcardNation).slice(0, 1).map((s) => s.fullName);
  }
  const extra = ranked.filter((s) => locked.includes(s.fullName) && !field.includes(s)), over = field.length + extra.length - cap;
  if (over > 0) {
    const out = field.filter((s) => !locked.includes(s.fullName)).slice(-over);
    field = field.filter((s) => !out.includes(s));
  }
  return [...field, ...extra];
}

const numbered = (field: Person[]): Starter[] => field.map((s, i) => ({ ...person(s), order: i + 1 }));

/**
 * Puts a field in its real start order for this race type and numbers the bibs. Career mass
 * starts have their own rules.
 */
export function seedStartlist(
  field: Person[], raceType: RaceType,
  options: { standings?: StandingsLine[]; athletes?: readonly Athlete[]; locked?: string[]; wildcardNation?: string } = {},
): Starter[] {
  const ranked = rankField(field, options.standings, options.athletes);
  return numbered(isMassStart(raceType) ? quickMassStart(ranked, fieldCap(raceType), options.locked, options.wildcardNation) : drawStartGroups(ranked));
}

/** Pursuit startlist: bibs and order are the sprint ranking. */
export function pursuitRoster(seed: SeedLine[], from: readonly Athlete[] = athletes): Starter[] {
  const known = new Map(from.map((a) => [a.fullName, a]));
  return seed.flatMap((s) => known.has(s.fullName) ? [{ ...person(known.get(s.fullName)!), order: s.rank }] : []);
}

export interface Startlist {
  roster: Starter[];
  /** Only for a pursuit. */
  seed?: SeedLine[];
}

/**
 * Startlist for a quick race. It is a World Cup race, or an IBU Cup race if the player's nation
 * only races there. `gender`: "X" for mixed relays. `picks`: the player's chosen athletes, who
 * always start (without them: chosen automatically, with one wildcard if nobody qualifies for a
 * limited field). `others`: keep these opponents instead of drawing a new field.
 */
export function quickStartlist(
  raceType: RaceType, gender: Gender | "X", playerNation: string,
  options: { venueId?: string; picks?: string[] | null; others?: Starter[] } = {},
): Startlist {
  const { venueId = "", picks, others } = options, genders: Gender[] = gender === "X" ? ["W", "M"] : [gender];
  const field = athletes.filter((a) => genders.includes(a.gender)), isIbu = genders.some((g) => nationSpots(playerNation, g) === 0);

  if (isTeamRace(raceType)) {
    const roster = others ?? buildRelayStartlist(isIbu ? field : worldCupAthletes(field), raceType, genders[0]);
    return { roster: picks ? setRelayTeam(roster, playerNation, picks.map((n) => athlete(n)!)) : roster };
  }

  let entries: Person[] = others ?? buildField(field, nations, genders[0], { cap: isIbu ? IBU_SPOTS : Infinity, isIbu, playerNation });
  if (picks) entries = [...entries.filter((s) => s.nation !== playerNation), ...field.filter((a) => picks.includes(a.fullName)).map(person)];
  if (isMassStart(raceType)) {
    return { roster: seedStartlist(entries, raceType, picks ? { locked: picks } : { wildcardNation: playerNation }) };
  }
  if (raceType !== "PU") return { roster: seedStartlist(entries, raceType) };

  // A pursuit needs a sprint first; its top 60 start with their real gaps
  const sprint = computeResults(runRace(applyVenue(field, venueId), "SP", seedStartlist(entries, "SP"), { course: terrainOf(venueId) }), "SP") as SoloResult[];
  const seed = sprintTop60(sprint), inside = (n: string) => seed.some((s) => s.fullName === n);
  const own = sprint.filter((r) => r.nation === playerNation).map((r) => r.fullName);
  const locked = picks ?? (own.some(inside) ? [] : own.slice(0, 1)), missed = locked.filter((n) => !inside(n));
  if (missed.length) seed.filter((s) => !locked.includes(s.fullName)).slice(-missed.length).forEach((s, i) => { s.fullName = missed[i]; });
  return { roster: pursuitRoster(seed), seed };
}

// ---- Relays ------------------------------------------------------------------

/**
 * Where coaches put their athletes, best one first: usually the best goes last and a reliable
 * one starts, but every team does it a little differently. Teams that could be lapped start with
 * their best, to stay in the race for longer.
 */
function relayOrder(n: number, inDanger: boolean): number[] {
  if (inDanger) return Array.from({ length: n }, (_, i) => i + 1 + normal(0, 0.3));
  const usual = n === 4 ? [4, 3, 1, 2] : Array.from({ length: n }, (_, i) => n - i);
  return usual.map((x) => x + normal(0, 1.1));
}

/** Seconds an athlete usually needs for a lap of a relay, shooting included. */
function relayLapSeconds(a: Athlete, raceType: RaceType): number {
  const format = FORMATS[raceType], misses = 5 * (2 - (a.prone ?? 0.7) - (a.stand ?? 0.7));
  return format.skiKm[a.gender] / a.skiSpeedKPH * 3600 + misses * (RELOAD_SEC + FALLBACK_SHOT_SEC) / format.laps;
}
const LAP_DANGER = 0.83; // expected to end up this share of a lap behind the best team

/**
 * One team per nation that can fill every leg, picked by rating plus a little noise. Team bibs
 * follow the relay standings, then team strength.
 */
export function buildRelayStartlist(from: readonly Athlete[], raceType: RaceType, gender: Gender = "M", standings: { nation: string; rank: number }[] = []): Starter[] {
  const legs = relayLegs(raceType, gender), size = sum(legs.map(([, n]) => n));
  const laps = raceType === "SMX" ? sum(SMX_TURNS) : size * FORMATS[raceType].laps;

  const teams = [...groupBy(from.filter((a) => a.nation && legs.some(([g]) => g === a.gender)), (a) => a.nation)].map(([nation, squad]) => {
    const scored = squad.map((a) => ({ a, score: ratingScore(a.overall_rating) + normal(0, 0.05) }));
    const parts = legs.map(([g, n]) => sortBy(scored.filter((x) => x.a.gender === g), (x) => -x.score).slice(0, n));
    const all = parts.flat();
    return { nation, parts, all, pace: mean(all.map((x) => relayLapSeconds(x.a, raceType))), strength: mean(all.map((x) => x.score)) };
  }).filter((t) => t.all.length === size);
  const best = Math.min(...teams.map((t) => t.pace)), place = new Map(standings.map((s) => [s.nation, s.rank]));

  const inOrder = sortBy(teams, (t) => place.get(t.nation) ?? Infinity, (t) => -t.strength, (t) => t.nation).flatMap((t, bib) => {
    const danger = (t.pace / best - 1) * laps > LAP_DANGER;
    const running = t.parts.flatMap((part) => {
      const wish = relayOrder(part.length, danger);
      return sortBy(part.map((x, i) => ({ a: x.a, wish: wish[i] })), (x) => x.wish).map((x) => x.a);
    });
    return running.map((a, i) => ({ ...person(a), team_order: bib + 1, leg: i + 1 }));
  });
  return inOrder.map((s, i) => ({ ...s, order: i + 1 }));
}

/** Whether a nation has the athletes for a relay. */
export const canRunRelay = (nation: string, raceType: RaceType, gender: Gender): boolean =>
  relayLegs(raceType, gender).every(([g, n]) => count(athletes, (a) => a.gender === g && a.nation === nation) >= n);

/** Mixed relays are run by both genders ("X"), whichever team the player chose. */
export const quickGender = (raceType: string, gender: Gender): Gender | "X" => raceType === "MX" || raceType === "SMX" ? "X" : gender;

/**
 * Replaces one nation's relay team with the player's picks (women first in mixed relays,
 * otherwise in the order they were picked). The team keeps its bib.
 */
export function setRelayTeam(roster: Starter[], nation: string, picks: Person[]): Starter[] {
  if (unique(picks.map((p) => p.gender)).length > 1) picks = sortBy(picks, (p) => p.gender === "W" ? 0 : 1);
  const bib = roster.find((s) => s.nation === nation)?.team_order ?? Math.max(0, ...roster.map((s) => s.team_order!)) + 1;
  const team = picks.map((p, i) => ({ ...person(p), nation, team_order: bib, leg: i + 1, order: 0 }));
  return sortBy([...roster.filter((s) => s.nation !== nation), ...team], (s) => s.team_order, (s) => s.leg).map((s, i) => ({ ...s, order: i + 1 }));
}
