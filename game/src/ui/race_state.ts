// The race being set up or run, shared by the screens of the quick race and of a career.
import { isUnseen } from "../career/potential.ts";
import { skiOnTheDay } from "../core/ratings.ts";
import { experienceOf, stakesOf } from "../career/experience.ts";
import { terrainOf } from "../race/terrain.ts";
import { raceField } from "../career/training.ts";
import { currentAthletes } from "../career/training.ts";
import { raceWeather } from "../career/calendar.ts";
import { drawWeather, withoutSnow } from "../race/weather.ts";
import { type AtStake, atStake } from "../career/as_it_stands.ts";
import { type Chase, chaseFoe, chases } from "../career/chase.ts";
import { leaderBibs } from "../career/standings.ts";
import type { Current, RaceInfo } from "../career/types.ts";
import { athletes } from "../core/data.ts";
import type { Athlete, Gender, RaceType, Starter } from "../core/types.ts";
import { groupBy, mean, round, sortBy, top } from "../core/util.ts";
import { FORMATS, isMassStart, isTeamRace } from "../race/formats.ts";
import { courseOf } from "./trackside/course.ts";
import { passKey, rangeTimes, walkers } from "./trackside/paths.ts";
import { tracksideWorks } from "./trackside/view.ts";
import { type Call, climbCalls, coachCalls, type FinishRun, finishRuns, leadersShooting, leavingRange, raceStory, sprintCalls, type Shoot, shootings, type Span, type Story } from "../race/live.ts";
import { moveStory, type Standing } from "../race/coaching.ts";
import { formToday, type Race, type RaceEvent, runRace, type SeedLine } from "../race/simulate.ts";
import { computeResults, type Result } from "../race/results.ts";
import type { BigMoment } from "../race/big_moments.ts";
import type { Goal } from "../race/pace.ts";
import { applyVenue, isSummerVenue, venue } from "../race/venues.ts";
import { app, career } from "./app.ts";
import type { Wish } from "../career/rivals.ts";
import { activeRival } from "../career/rivals.ts";
import type { ByHand } from "./record.ts";

/** A race of the Ultimate league: who is in it, and whose fans are there. */
export interface LeagueRace {
  field: Athlete[];
  host: string;
  /** The club to beat in the cup. */
  against?: string;
  /** The clubs of the group a race counts for. */
  group?: string[];
  bibs: { yellow: string | null; red: string | null };
}

/** How hard they ski on their own, and what the buttons call it. */
export const PACE_WORDS = { Save: "Recover", Steady: "Hold", Push: "Attack" };
export type Pace = keyof typeof PACE_WORDS;

/** To the right and up. `at`: for which shooting. */
export interface Clicks { at: string; x: number; y: number }
export interface RaceNow {
  /** The place in the calendar of a career race. */
  career: RaceInfo | null;
  league: LeagueRace | null;
  race_type: string;
  gender: Gender | "X";
  venue_id: string;
  nation: string;
  roster: Starter[];
  seed: SeedLine[] | null;
  /** Athletes chosen for a quick race; null = automatic. */
  picks: string[] | null;
  race: Race | null;
  tab: "Setup" | "Race";
  view: "race" | "results";
  /** Race time in seconds. */
  time: number;
  running: boolean;
  speed: "auto" | number;
  pace: number;
  /** Coaching calls that were made, and the ones the race waits for now. */
  answered: Set<string>;
  calls: Call[];
  /** Shootings the player does, by athlete: the number of the checkpoint. */
  taken: Map<string, number>;
  byHand: ByHand[];
  /** Shootings of the player's athletes that were shown already. */
  shownShots: Set<string>;
  /** Laps whose big climb was offered already. */
  climbed: Set<string>;
  /** What the coach said to those who want to go after their rival. */
  wishes: Map<string, Wish>;
  /** By athlete: the clicks for the shooting that comes next. */
  clicks: Map<string, Clicks>;
  /** Whose sights are open on their card. */
  sights: string;
  /** Whose rifle is zeroed, and where the shots are on the paper. */
  zeroed: Map<string, { x: number; y: number }[]>;
  /** How far a coach set their sights for the wind to come. */
  leaned: Map<string, number>;
  /** Whom the player watches through the scope when they shoot on their own. */
  scope: Set<string>;
  /** The player's athletes who do everything themselves. */
  auto: Set<string>;
  /** By athlete: the order that counts now, for their card; at the range until a time, on the track for a lap. */
  given: Map<string, { label: string; until?: number; lap?: string; pace?: Pace; chosen?: boolean }>;
  /** By athlete: what the coach said last about skiing. */
  standing: Map<string, Standing>;
  /** Only the big moments of the race: which one it is, whether the player has begun it, and how many there were. */
  moments: { at: BigMoment | null; begun: boolean; played: boolean; count: number } | null;
  /** Against the clock: what each of them chases; null for nothing. */
  chases: Map<string, Goal | null>;
  /** Whom the camera beside the track stays with; empty: whoever it is about. */
  follow: string;
  /** Athlete next to the startlist. */
  viewer: string;
  drawer: boolean;
  drawerTab: "startlist" | "athlete";
  over: "range" | "finish" | null;
  checkpoint: "live" | number;
  /** The shooting whose standings show over the whole range. */
  rangeStage: "live" | number;
  focus: { k: number; name: string };
  /** When the live standings moved on to it. */
  focusSince: number;
}
const empty = (): RaceNow => ({
  career: null, league: null, race_type: "IN", gender: "M", venue_id: "OST", nation: "", roster: [], seed: null, picks: null, race: null, tab: "Setup", view: "race",
  time: 0, running: false, speed: "auto", pace: 1, answered: new Set(), calls: [], taken: new Map(), byHand: [], shownShots: new Set(), climbed: new Set(), wishes: new Map(), clicks: new Map(), sights: "", zeroed: new Map(), leaned: new Map(), auto: new Set(), scope: new Set(), given: new Map(), standing: new Map(), chases: new Map(), moments: null, follow: "", viewer: "",
  drawer: false, drawerTab: "startlist", over: null, checkpoint: "live", rangeStage: "live", focus: { k: 1, name: "" }, focusSince: -Infinity,
});
export let now: RaceNow = empty();
/** On roller skis, before the season. */
export const inSummer = (): boolean => isSummerVenue(now.venue_id);
/** The race is in the player's own country. */
export const atHome = (): boolean => hostCountry() === now.nation;
/** The country or club most of the crowd is for. */
export const hostCountry = (): string => now.league?.host ?? venue(now.venue_id)!.country;
/** Nothing around it: the player sets up everything. */
export const isQuick = (): boolean => !now.career && !now.league;
/** Nobody watches a team scrimmage. */
export const crowded = (): boolean => !!venue(now.venue_id)?.country;
export const newRace = (from: Partial<RaceNow>): void => {
  now = { ...empty(), ...from };
  anotherDay();
};
/** What the day of a race outside a career looks like: another one every time. */
export let luck = Math.random();
const anotherDay = (): void => { luck = Math.random(); };

/** A race is on screen, running or stopped. */
export const racing = (): boolean => !!now.race && now.tab === "Race" && now.view === "race" && ["quick", "career_race", "ult_race"].includes(app.screen);
/** Loads a simulated race and rewinds the clock. */
export function loadRace(race: Race | null): void {
  const { career, league, race_type, gender, venue_id, nation, roster, seed, picks, tab, speed } = now;
  now = { ...empty(), career, league, race_type, gender, venue_id, nation, roster, seed, picks, tab, speed, race };
}

// ---- About the race ----------------------------------------------------------

export const isTeam = (): boolean => isTeamRace(now.race_type);
export const isPursuit = (): boolean => now.race_type === "PU" && !!now.seed;
/** First across the line wins, as opposed to an interval start. */
export const firstWins = (): boolean => isTeam() || isPursuit() || isMassStart(now.race_type);

let pool: { key: unknown; all: Athlete[] } | null = null;
/** Athletes in the race on screen; in a career at their current level. */
export function raceAthletes(): Athlete[] {
  if (!now.career) return now.league?.field ?? athletes;
  const st = career();
  if (pool?.key !== now) pool = { key: now, all: currentAthletes(st, st.world.athletes) };
  return pool.all;
}
export const findAthlete = (name: string): Athlete | undefined => raceAthletes().find((a) => a.fullName === name);
export const asCurrent = (a: Athlete | undefined): Current | null => a && "energy" in a ? a as Current : null;

const starts = (name: string | undefined): name is string => !!name && !!now.race?.events.some((e) => e.fullName === name);
/** What can be won or lost in the standings here. */
let stake: { key: unknown; all: Chase[] } | null = null;
export function chasesHere(): Chase[] {
  if (!now.career || inSummer()) return [];
  if (stake?.key !== now.career) stake = { key: now.career, all: chases(career(), now.career) };
  return stake.all;
}
let season: { race: Race; at: AtStake | null } | null = null;
/** The closest thing in the season's standings that this race can change. */
export function stakeHere(): AtStake | null {
  if (!now.career || !now.race || inSummer()) return null;
  if (season?.race.engine.draws !== now.race.engine.draws) season = { race: now.race, at: atStake(career(), now.career, new Set(now.race.events.map((e) => e.fullName))) };
  return season.at;
}
/** The rival of one of the player's athletes, if both are in this race. */
export function ownRival(name: string): string {
  const rival = now.career && !isTeam() ? activeRival(career(), name)?.name : undefined;
  return starts(rival) ? rival : "";
}
/** Whoever they fight for a globe. */
export function globeFoe(name: string): string {
  const foe = chasesHere().map((c) => chaseFoe(c, name)).find((f) => starts(f));
  return foe ?? "";
}
/** Whom they want to beat today: a globe comes before old scores. */
export const rivalHere = (name: string): string => globeFoe(name) || ownRival(name);

/** What follows from the events of the race; worked out again only when they change. */
export interface Derived {
  /** Without the player's athletes on auto: what the clock slows down for. */
  watched: { events: RaceEvent[]; shoots: Shoot[] };
  shoots: Shoot[];
  /** The race as it is seen: after the range, the time is taken when they cross the line there. */
  seen: RaceEvent[];
  /** The leaders on the range, and the player's athletes on their way out of it. */
  slowFor: Span[];
  calls: Call[];
  runs: FinishRun[];
  favourites: string[];
  story: Story[];
  end: number;
  /** When the last of the player's athletes is done; 0 without any. */
  ownEnd: number;
}
function atTheLine({ events, engine }: Race, shoots: Shoot[], wins: boolean): RaceEvent[] {
  if (!tracksideWorks()) return events;
  const { raceType, athletes: [one] } = engine.draws[0]!, course = courseOf(now.venue_id, FORMATS[raceType].skiKm[one.gender as Gender]), at = rangeTimes(events, walkers(events, shoots, course, raceType, wins), course);
  return events.map((e) => { const tEnd = at.get(passKey(e)); return tEnd === undefined ? e : { ...e, tEnd, ...wins && { raceTime: tEnd } }; }); // together, the places there are those they are seen to cross it in
}
const known = new WeakMap<Race, Derived>();
export function derived(): Derived {
  const race = now.race!, found = known.get(race);
  if (found) return found;
  const { events } = race, { nation, auto } = now, wins = firstWins(), shoots = shootings(events, wins, isPursuit() ? undefined : race.engine.bibs), rating = new Map(raceAthletes().map((a) => [a.fullName, a.overall_rating]));
  const rivals = [...groupBy(events.filter((e) => e.nation !== nation), (e) => e.id)].map(([id, own]) => ({ id, rating: mean([...new Set(own.map((e) => e.fullName))].map((n) => rating.get(n) ?? 60)) }));
  const favourites = top(rivals, wins ? 10 : 6, (r) => r.rating).map((r) => r.id);
  const watched = { events: events.filter((e) => !auto.has(e.fullName)), shoots: shoots.filter((s) => !auto.has(s.fullName)) };
  const seen = atTheLine(race, shoots, wins);
  const out: Derived = {
    watched, shoots, seen, slowFor: [...leadersShooting(watched.shoots, nation, wins), ...leavingRange(watched.shoots, seen, nation, FORMATS[race.engine.draws[0]!.raceType].penalty <= 30)], runs: finishRuns(events, nation, wins, auto), favourites,
    calls: [...coachCalls(race, nation), ...sprintCalls(race, nation, wins), ...climbCalls(race, nation, auto)].filter((c) => !auto.has(c.name)),
    story: sortBy([...moveStory(race, nation), ...raceStory(seen, nation, favourites.slice(0, 3), wins)], (l) => l.t), end: events.reduce((m, e) => Math.max(m, e.tEnd), 0),
    ownEnd: events.reduce((m, e) => e.nation === nation ? Math.max(m, e.tEnd) : m, 0),
  };
  known.set(race, out);
  return out;
}
/** The race that is over but not saved yet, for what the season's numbers say. A summer race doesn't count. */
export function justRaced(): { race_type: string; results: Result[] } | null {
  if (!now.race || isQuick() || inSummer() || now.time < derived().end) return null;
  return { race_type: now.race_type, results: computeResults(now.race, now.race_type, isPursuit()) };
}
/** The skiing rating somebody of the player's team has in the condition of this race day; null if it is the usual one, or nobody can know. */
export function skiToday(a: Athlete): number | null {
  if (!racing() || now.roster.find((s) => s.fullName === a.fullName)?.nation !== now.nation || (now.career && isUnseen(career(), a.fullName))) return null;
  const today = round(skiOnTheDay(a.ski_rating, formToday(now.race!, a.fullName)));
  return today === round(a.ski_rating) ? null : today;
}
/** Who wears a leader's bib in this race. */
export const bibs = () => now.league && !isTeam() ? now.league.bibs : now.career && !isTeam() && !inSummer() ? leaderBibs(career(), now.career) : null;

/** Simulates the race with the startlist as it is, ready to be watched. */
export function startRace(): void {
  // In a team scrimmage only some of the team are the player's to coach
  const as = new Map(now.roster.map((s) => [s.fullName, s.nation]));
  const field = now.career ? raceField(career(), now.career).map((a) => ({ ...a, nation: as.get(a.fullName) ?? a.nation })) : now.league?.field ?? athletes;
  loadRace(runRace(applyVenue(field, now.venue_id), now.race_type as RaceType, now.roster, {
    seed: now.seed, coached: now.nation, weather: inSummer() ? withoutSnow(drawWeather()) : now.career ? raceWeather(career(), now.career) : null, course: terrainOf(now.venue_id),
    ...now.career && { stakes: stakesOf(now.career), experience: experienceOf(career()) },
  }));
  now.tab = "Race";
}
