// What a career consists of. A save is this object as JSON.
import type { Athlete, Gender, Nation, Starter } from "../core/types.ts";
import type { Course } from "../race/home_venues.ts";
import type { Weather } from "../race/weather.ts";
import type { Result, SoloResult } from "../race/results.ts";

export type Skill = "ski" | "prone" | "stand";
export type Skills = Record<Skill, number>;
/** What a week of training is for. */
export type Plan = "ski" | "range" | "sharp" | "rest";
/** What an athlete works on all season. */
export type Focus = "ski" | "both" | "shoot";
export interface SeasonPlan {
  /** Weeks of the races the team wants to be at its best for, besides the championships. */
  peaks: number[];
  /** The down week. */
  easy: number | null;
  focus: Record<string, Focus>;
  /** Confirmed by the player; it can't be changed any more. */
  set: boolean;
}
export type Squad = "wc" | "ibu" | "junior" | "practice";
export type Squads = Record<Squad, string[]>;
export type Series = "World Cup" | "IBU Cup" | "Championships" | "Junior Cup" | "Summer";
export type Department = "ski_coach" | "shooting_coach" | "medical" | "wax" | "juniors" | "squad";
/** Everyone who is hired by name. */
export type CoachJob = Exclude<Department, "squad">;
export type PupilJob = "ski_coach" | "shooting_coach";
export type Duty = "training" | "squads" | "groups" | "sights" | "scouting";
export type Levels = Record<Department, number>;

/**
 * An athlete in a career. `potential`: about the best overall rating they can reach. `late`: years
 * they are behind because they came to the sport late. `guess`: how wrong scouts are about them.
 */
export type TraitId = "calm" | "shaky" | "climber" | "flat" | "weather" | "fighter" | "tireless" | "learner" | "lazy";
export interface Person extends Athlete {
  potential: number;
  late: number;
  guess: number;
}
export interface Prospect extends Person {
  region: string;
  /** For the scouts to notice; nobody has them once they are on a team. */
  traits?: TraitId[];
}

export interface Setback {
  name: string;
  /** 1 = barely noticeable, 2 = clearly slower, 3 = can't race. */
  level: number;
  /** Rating points on race day. */
  cost: number;
  weeks: number;
}
/** How an athlete has changed this season. */
export interface Dev {
  base: Skills;
  form: Skills;
  /** Shooting speed, like `base`. */
  quick?: number;
  /** Hard work that will show once they train less. */
  load?: number;
  energy: number;
  setback: Setback | null;
  mood?: number;
  /** How much they believe in the player, 0-100. */
  trust?: number;
  /** Mood lost, by reason. */
  mood_why?: Record<string, number>;
  /** Races, and how much better than expected they went in total. */
  luck?: [number, number];
  /** Rivals in the making: how often somebody was right next to them at the finish. */
  marks?: Record<string, number>;
}
/** Somebody one of the player's athletes wants to beat more than anyone else. */
export interface Rival {
  name: string;
  since: number;
  /** 0-10; it is over when this has gone. */
  heat: number;
  won: number;
  lost: number;
  /** The latest duel. */
  last?: { key: string; won: boolean };
  /** It has turned into respect. */
  respect?: boolean;
}
/** An athlete with everything as it is today. */
export interface Current extends Person {
  ski_form: number;
  prone_form: number;
  stand_form: number;
  form: number;
  energy: number;
  setback: Setback | null;
  mood: number;
  out: boolean;
}

export interface CalendarRace {
  series: Series;
  round: number;
  week: number;
  venue_id: string;
  venue: string;
  country: string;
  level: string;
  race_no: number;
  race_type: string;
  gender: Gender | "X";
}
export interface Stop {
  series: Series;
  round: number;
  venue_id: string;
  name: string;
  country: string;
  level: string;
}
/** Whom the player wants to start in a race. `usual`: who it would have been; `wish`: the chosen start groups; `reads`: does the coach read the forecast well? */
export interface Entry {
  picks: Record<string, string[]>;
  usual: string;
  wish: [string, number][];
  reads: boolean;
  /** The startlist, once it was seen: it stays as it is. */
  list?: { roster: Starter[]; groups: [string, number][] };
  /** Relays: who the others send, and the bibs. */
  teams?: Starter[];
}
export interface RaceInfo {
  series: Series;
  round: number;
  venue_id: string;
  race_type: string;
  gender: Gender | "X";
}
export interface Calendar {
  races: CalendarRace[];
  world_cup_stops: Stop[];
  ibu_cup_stops: Stop[];
  junior_stops: Stop[];
  championships: Stop | null;
  /** The next race of a round, by series and round; null when it is over. */
  progress: Record<string, Record<string, number | null>>;
  weather: Record<string, Weather>;
}

export interface Standing {
  rank: number;
  /** Not in relays. */
  fullName: string;
  nation: string;
  points: number;
  wins: number;
  starts: number;
}
export type Standings = Record<string, Standing[]>;
export interface RacedLine extends RaceInfo {
  week: number;
  key: string;
}
export interface History {
  races: RacedLine[];
  results: Record<string, Result[]>;
}

export interface Medal {
  season: number;
  race_type: string;
  gender: string;
  rank: number;
  nation: string;
  fullName: string;
}
export interface Globe {
  globe: string;
  gender: string;
  fullName: string | null;
  nation: string;
  points: number;
}

export interface Goal {
  kind: "finishes" | "overall" | "rival" | "nations" | "shooting";
  topic: string;
  from: string;
  label: string;
  pay: number;
  target: number;
  chance: number;
  flag?: string;
  face?: string;
  series?: string;
  round?: number;
  race_type?: string;
  gender?: string;
  names?: string[];
  /** This place or better; null for any. */
  finish?: number | null;
  clean?: boolean;
  athletes?: boolean;
  relay?: "only" | "too";
  nth?: number;
  rival?: string;
  /** The goal of a final warning. */
  must?: boolean;
  /** It counts, whatever the results say. */
  reached?: boolean;
}
export type ObjectiveLevel = "steady" | "good" | "challenge";
export interface Objective extends Goal {
  level: ObjectiveLevel;
  given: boolean;
}
/** Where a goal stands. */
export interface Status {
  now: string;
  done: boolean;
  missed: boolean;
}

export interface Comeback {
  kind: "place" | "shots" | "start" | "rest";
  label: string;
  series?: string;
  race_type?: string;
  target?: number;
  done: boolean;
}

/** What an answer brings; see moments.ts. */
export type Consequence =
  | { do: "mood"; name: string[]; by: number; why?: string }
  | { do: "form" | "base"; name: string[]; by: number; skills: Skill[] }
  | { do: "energy"; name: string[]; by: number }
  | { do: "swap"; name: string; other: string }
  | { do: "join"; name: string; squad: Squad }
  | { do: "away"; name: string; weeks: number }
  | { do: "later"; weeks: number; who: string; text: string; effects: Consequence[] }
  | ({ do: "promise" } & Promised)
  | { do: "farewell" | "staying"; name: string }
  | { do: "pupil"; name: string; job: PupilJob }
  | { do: "rebuild"; name: string; what: RebuildPart }
  | { do: "quick"; name: string; by: number }
  | { do: "money" | "story"; by: number }
  | { do: "chance"; p: number; yes: Consequence[]; no: Consequence[]; reply_yes: string; reply_no: string };
export interface Promised {
  kind: "chance" | "anchor" | "no_relay";
  name: string;
  until: number;
  series?: string;
  round?: number;
  gender?: string;
}
export interface Choice {
  label: string;
  reply: string;
  effects: Consequence[];
}
export interface Moment {
  id: string;
  who: string;
  other: string | null;
  text: string;
  options?: Choice[];
  /** The job of the coach who asks, if it isn't the athlete. */
  coach?: CoachJob;
  /** Once it is answered. */
  answer?: string;
  reply?: string;
  /** What came of it. */
  did?: Consequence[];
  /** A race has been since the answer: nobody talks about it any more. */
  over?: boolean;
  /** One part of something that goes on for weeks. */
  story?: { title: string; part: number; of: number };
  /** What they were told last time, and whether it was right. */
  last?: { said: string; right: boolean };
}
export type StoryKind = "rhythm" | "way_back" | "newcomer" | "last_winter";
/** `week`: when the next part comes; `sum`: how well it has gone so far. */
export interface Story { kind: StoryKind; who: string; other: string; part: number; week: number; sum: number }
/** What somebody was told, and whether it was `right`; `over`: it has been looked at. */
export interface Told { who: string; id: string; choice: number; said: string; week: number; right?: boolean; over?: boolean }
export interface TeamLife {
  squads?: Record<Gender, Squads>;
  moment?: Moment | null;
  seen: string[];
  asked: string[];
  coach_asked: string[];
  told?: Told[];
  /** Null once it is over. */
  story?: Story | null;
  promises: Promised[];
  away: Record<string, number>;
  later: { week: number; who: string; text: string; effects: Consequence[] }[];
  farewell: string[];
  staying: string[];
  comebacks: Record<string, Comeback>;
  cheered: CheerLine[];
  news: { name: string; text: string; did?: Consequence[] }[];
}
/** A World Cup place won in the IBU Cup: for two weekends, for good, or gone again. */
export interface SpotNews {
  who: string;
  nation: string;
  gender: Gender;
  state: "trial" | "kept" | "lost";
  /** The race that brought it. */
  won?: string;
}
/** Something the player should see. */
export type News =
  | { kind: "spot" } & SpotNews
  | { kind: "spots"; lines: SpotNews[] }
  | { kind: "aim"; goal: Objective }
  | { kind: "word" | "skier"; who: string; text: string; did?: Consequence[] }
  | { kind: "hurt"; lines: [string, string[]][] }
  | { kind: "stars"; who: { fullName: string; nation: string; setback: Setback }[] }
  | { kind: "goodbyes"; who: { fullName: string; nation: string }[] }
  | { kind: "squads"; coach: string; up: string[]; rest: string[] }
  | { kind: "goal"; goal: Partial<Goal> & Partial<Status> & { from: string; label: string } }
  | { kind: "challenge"; goal: Objective & Partial<Status> }
  | { kind: "record"; record: NewRecord }
  | { kind: "host"; nation: string; venue: string; season: number; won: boolean };
export type Mail = News & { id: number; week: number };
export interface CheerLine extends Status {
  from: string;
  face: string;
  label: string;
}

/** Someone who works for the team. */
export interface Coach {
  name: string;
  nation: string;
  gender: Gender;
  age: number;
  /** 1 to 4 and anything between; follows from the skills. */
  level: number;
  trait: string;
  skills: Record<string, number>;
  /** What they ask for a season, and what they get. */
  asks: number;
  pay: number;
  /** First and last season of the contract. */
  since: number;
  until: number;
  /** What a former athlete is known for. */
  former?: string;
  /** They were in the player's team, and want to stay, or their contract has just ended. */
  own?: "athlete" | "staff";
  /** The rival nation they still work for. */
  from?: string;
  /** Who helps in the wax cabin. */
  crew?: string[];
}
/** An athlete who has stopped, and may come back as a coach. */
export interface Alumnus {
  fullName: string;
  nation: string;
  gender: Gender;
  age: number;
  ski: number;
  shooting: number;
  season: number;
}
export interface Sponsor {
  brand: string;
  /** With this budget. */
  pay: number;
  /** What they hope for; the pay of each comes with the next budget if it is reached. */
  goals: Goal[];
  /** Which ones were, once the season is over. */
  done?: boolean[];
}
/** How a nation's skis ran in a race. */
export interface SkiDay {
  key: string;
  place: number;
  of: number;
}

export interface LocalResult {
  gender: Gender;
  fullName: string;
  age: number;
  region: string;
  time: number;
  ski: number;
  misses_p: number;
  misses_s: number;
  range: number;
  rank: number;
  starters: number;
  behind: number;
  ski_behind: number;
}
export interface LocalRace {
  season: number;
  week: number | null;
  region: string;
  wind: string;
  results: LocalResult[];
  /** What the scout saw in them. */
  noticed?: { name: string; trait: TraitId }[];
}
/** How much a prospect would like to join, from 0 to 100, and what they could do instead. */
export interface Keen {
  value: number;
  other: "ski" | "school" | "abroad" | null;
  promised?: boolean;
  answer?: "yes" | "no";
}
export interface Tryout {
  season: number;
  result: { fullName: string; mine: boolean; ski: number; prone: number; stand: number }[];
}
export interface Skier {
  season: number;
  week: number;
  until: number;
  athlete: Person;
  quote: string;
  tried: boolean;
  answer: "yes" | "no" | null;
  reply?: string;
}
export interface Scouting {
  prospects: Prospect[];
  season: number | null;
  week: number | null;
  /** Wind by region with a race this week. */
  events: Record<string, string>;
  trips: number;
  tryouts: number;
  races: LocalRace[];
  tests: Record<string, Tryout[]>;
  starred: string[];
  tips: string[];
  skier: Skier | null;
  skier_season: number | null;
  /** What the scouts know about prospects besides their results. */
  notes: Record<string, { traits: TraitId[]; story?: boolean; /** From 0 to 3, by where it was seen. */ marks?: { climb?: number; range?: number; finish?: number }; /** Of the shots watched: hits, and all of them. */ shots?: [number, number]; /** How they did on the hills watched, from 0 for the fastest to 1 for the last, in total, and how many. */ hills?: [number, number] }>;
  keen: Record<string, Keen>;
}

export interface Leaving {
  fullName: string;
  reason: string;
  quote: string;
  answer: string | null;
}
export interface Guest {
  athlete: Person;
  dropped: boolean;
  /** They race for a rival, and the player may ask them over. */
  invite?: boolean;
  quote: string;
  answer: "yes" | "no" | "refused" | null;
}
export interface TeamDay {
  leaving: Leaving[];
  released: string[];
  signed: string[];
  guest: Guest | null;
  /** Whom a rival would like to have; the offer that kept them, "no" if none did, or "go". */
  wanted?: { fullName: string; nation: string; quote: string; answer: string | null };
}
export type NewsAthlete = Pick<Person, "fullName" | "nation" | "age" | "overall_rating">;
/** How a month went for one athlete: which camp, how much it brought (0-2). */
export interface SummerNote {
  camp: string | null;
  up: number;
  hurt?: boolean;
}
/** `better`: places won or lost against what their rating says. */
export interface SummerRace {
  gender: Gender;
  results: (SoloResult & { better: number })[];
}
export interface Summer {
  /** The month, from 0; past the last one comes the race. */
  stop: number;
  stops: { kind: string; venue: string; places: number }[][];
  /** Who goes to the two camps of this month. */
  sent: string[][];
  notes: Record<string, SummerNote[]>;
  /** The startlists of the scrimmage that were seen. */
  lists?: Partial<Record<Gender, string[]>>;
  /** Somebody who would love to go to one of them. */
  wish: { name: string; camp: number; text: string } | null;
  /** The festival between the camps, from the second season on. */
  loop?: { racers: string[]; race: SummerRace[]; over?: boolean };
  /** Those the player coaches in the scrimmage, once the camps are over. */
  coached?: string[];
  /** The scrimmage, as far as it has been raced. */
  race: SummerRace[] | null;
}
/** What the player and another nation both want: a place in the Nations Cup, more World Cup places for the men or the women, or the first one. */
export type Stake = { kind: "cup" } | { kind: "places" | "first"; gender: Gender };
export interface RivalTeam {
  nation: string;
  stake?: Stake;
}
export type ChampsPrep = "altitude" | "home" | "range";
/** The team for the championships of a season; see champs_team.ts. */
export interface ChampsTeam {
  season: number;
  team: Record<Gender, string[]>;
  prep: ChampsPrep;
  /** Coming home: how many people were there, what it did to the mood, and whether children want to try it. */
  home?: { crowd: number; lift: number; kids: boolean };
}
/** The World Cup rounds that go to the winner of a bid; see hosting.ts. */
export interface Hosting {
  /** Bids lost in a row. */
  lost: number;
  bid?: { nation: string; step: number; pay: number; chance: number };
  rivals?: { season: number; nations: string[] };
  /** Decided, for the season after this one. */
  next?: { nation: string; venue_id: string };
  now?: { nation: string; venue_id: string; round: number; course?: Course };
  /** Money for a bid that was lost. */
  back?: { nation: string; pay: number };
}
export interface OffSeason {
  summer?: Summer;
  first?: boolean;
  moves: { nation: string; gender: Gender; up: boolean }[];
  /** World Cup places of the player's nation, last season and now. */
  places?: { gender: Gender; was: number; now: number }[];
  retired: NewsAthlete[];
  stars: NewsAthlete[];
  juniors: NewsAthlete[];
  team: TeamDay | null;
  coaches: Partial<Record<CoachJob, Coach[]>>;
  coach_offer: { job: CoachJob; nation: string; pay: number } | null;
  coach_left: { name: string; nation: string; why: string }[];
  sponsors: Sponsor[];
}

export interface JobOffer {
  nation: string;
  kind: "up" | "level" | "project";
  years: number;
  extra: number;
  text: string;
}
export interface Talks {
  verdict: "fired" | "warning" | "fine";
  ends: boolean;
  offers: JobOffer[];
  asked: "yes" | "no" | null;
}
export interface Job {
  trust: number;
  until: number;
  extra: number;
  name: number;
  hoped?: number;
  strict?: boolean;
  warned?: number | null;
  fired_by?: { nation: string; season: number } | null;
  talks?: Talks | null;
  goal_pay?: number;
  challenge_pay?: number;
}
export interface SeasonRecord {
  season: number;
  nation: string;
  wins: number;
  podiums: number;
  medals: [number, number, number];
  globes: Globe[];
  goals: [number, number];
  athletes: { fullName: string; gender: string; wins: number; podiums: number; place: number | null }[];
  running?: boolean;
}

/** One season of one athlete, real or played. */
export interface SeasonLine {
  fullName: string;
  season: number;
  nation: string;
  // deno-lint-ignore no-explicit-any
  [column: string]: any;
}
export interface BookLine {
  fullName: string;
  gender: string;
  nation: string;
  first: number;
  last: number;
  wins: number;
  podiums: number;
  gold: number;
  silver: number;
  bronze: number;
  points: number;
}
export interface NewRecord {
  name: string;
  nation: string;
  gender: string;
  what: "wins" | "podiums" | "medals" | "points";
  value: number;
  world: boolean;
  old: string | null;
  season: number;
  week: number;
}

export type RebuildPart = Skill | "speed";
/** Something an athlete is learning anew: `owed`, the rating points it costs until it is over. */
export interface Rebuild { name: string; what: RebuildPart; weeks: number; owed: number }

export interface Career {
  meta: { save_name: string; player_name: string; created_at: string; last_saved_at: string; version: number };
  nation: string;
  season: number;
  /** Hits and shots the player had on behalf of their athletes, this season. */
  by_hand?: { season: number; athletes: Record<string, Record<"prone" | "stand", [number, number]>> };
  /** 0 in the preseason. */
  week: number;
  squads: Record<Gender, Squads>;
  devs: Record<string, Dev>;
  season_plan: SeasonPlan;
  /** Two at most; and by athlete, the season of the last one. */
  rebuilds?: Rebuild[];
  rebuilt?: Record<string, number>;
  /** Athletes who were given this week off. */
  plans: Record<string, Plan>;
  /** Those the player wants to train this week, although the coach would rest them. */
  trains?: string[];
  world: { athletes: Person[]; nations: Nation[] };
  calendar: Calendar;
  history: History;
  standings: Standings;
  previous_standings: Standings;
  medals: Medal[];
  goals: Goal[] | null;
  /** What the federation wanted in each weekend of the season so far. */
  week_goals?: Goal[];
  objectives: Record<string, Objective[]>;
  last_topics: string[];
  /** Strength of the team when the player took over. */
  first_strength: number | null;
  budgets: Record<string, Levels>;
  money: { income: Record<string, number>; saved: number };
  staff: Partial<Record<CoachJob, Coach>>;
  /** Athletes a coach works with in person, and how well the two get along (0-100). */
  pupils: Partial<Record<PupilJob, string[]>>;
  bonds: Record<string, number>;
  alumni: Alumnus[];
  sponsor: Sponsor | null;
  skis: { today: SkiDay | null; past: SkiDay[] };
  /** What the coaches do. */
  jobs: Partial<Record<Duty, boolean>>;
  scouting: Scouting;
  /** How closely the scouts have looked, by athlete. */
  looks: Record<string, number>;
  /** Missing in careers from when the potential of the own team was known from the start. */
  slow_looks?: boolean;
  /** Missing in careers from when a weak side didn't count more in the overall rating; see lopsided(). */
  fair_overall?: boolean;
  /** The bigger World Cup fields. */
  full_fields?: boolean;
  hard_objectives?: boolean;
  /** Races of this week the player has looked at, by key. */
  entries?: Record<string, Entry>;
  /** The week the player has confirmed the squads for. */
  teams_set?: string;
  /** Athletes who joined as juniors, with the races they have started since. */
  unseen: Record<string, number>;
  /** Second nationality, by athlete. */
  roots: Record<string, string>;
  /** Round of the venue where another nation wants to be at its best. */
  peaks: Record<string, number>;
  /** By athlete of the player. */
  rivals: Record<string, Rival>;
  team_life: TeamLife;
  /** News the player hasn't acknowledged yet. */
  inbox: Mail[];
  moments_seen: Record<string, number>;
  offseason: OffSeason | null;
  hosting?: Hosting;
  /** Season and week the player has looked back at last. */
  looked_back?: string;
  /** Stars of other nations: who has decided whether to stop after `season`, and who does. */
  goodbyes?: { season: number; asked: string[]; leaving: string[] };
  champs?: ChampsTeam;
  /** The teams to beat for `nation` this season, the main one first; see rival_teams.ts. */
  rival_teams?: { nation: string; teams: RivalTeam[] };
  job: Job;
  record: SeasonRecord[];
  found: { fullName: string; nation: string; gender: string; season: number }[];
  stayed: Record<string, { season: number; years: number }>;
  past_seasons: Record<string, { globes: Globe[]; goals: (Goal & Partial<Status>)[]; history: History }>;
  careers: SeasonLine[];
  records: NewRecord[];
}
