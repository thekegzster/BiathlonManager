// What is stored about an Ultimate Team. The athletes themselves come from the data; only those
// who were made up are stored whole.
import type { Gender, Athlete, Starter } from "../core/types.ts";
import type { Result } from "../race/results.ts";

export type League = "wc" | "ibu";
export type Style = "spender" | "young" | "bargain" | "loyal" | "steady";
export type PackKind = "starter" | "standard" | "rare" | "ultimate";
export type Skill = "ski" | "prone" | "stand" | "speed";

export interface Look {
  name: string;
  /** Three letters, never those of a country. */
  code: string;
  colors: [string, string];
  symbol: string;
}
export interface Club extends Look {
  /** Venue where their fans are. */
  home: string;
  country: string;
  style: Style;
  boss: string;
  league: League;
  coins: number;
}
/** Everybody exists once: signed by one club, or free. */
export interface Card {
  club: string | null;
  /** Last season of the contract, and what they cost every weekend. */
  until: number;
  wage: number;
  /** First season with the club. */
  since: number;
  /** Upgrades they have earned, by skill. */
  up: Record<Skill, number>;
  /** How many upgrades that were. */
  ups?: number;
  xp: number;
  /** The weekend they have an in-form card for. */
  hot: number;
  energy: number;
  /** The wage of a new contract, from the next season on. */
  later?: number;
  /** They turned a lower offer down this season; `over`: and don't want to talk any more. */
  talk?: { season: number; over: boolean };
  /** Only here until the summer: their own club, and what they have there. */
  loan?: { from: string; wage: number; since: number };
}
export interface Line {
  points: number;
  starts: number;
  wins: number;
  podiums: number;
}
export interface Raced {
  weekend: number;
  slot: number;
  type: string;
  gender: string;
  results: Result[];
}
export interface Goal {
  id: string;
  text: string;
  /** What it takes, by kind of goal. */
  n: number;
  who?: string;
  coins: number;
  pack?: PackKind;
  done?: boolean;
  failed?: boolean;
}
export interface Deal {
  club: string;
  /** Cards of that club and of the player's, and coins from the player (negative: to the player). */
  theirs: string[];
  mine: string[];
  coins: number;
}
export interface Offer extends Deal {
  id: number;
  text: string;
  /** The player has been asked about it. */
  seen?: boolean;
  /** Their answer to a deal of the player's they turned down. */
  counter?: boolean;
}
export interface News {
  season: number;
  weekend: number;
  text: string;
  club?: string;
}
/** Two clubs, best of three: who won each race, and by how many seconds (null when somebody was lapped). */
export interface Duel {
  a: string;
  b: string;
  races: { type: string; gender: string; winner: string; gap: number | null }[];
  winner?: string;
}
/** Who the other club of the player's duel is expected to send out, what they may change, and who really comes. */
export interface Sheet {
  weekend: number;
  slot: number;
  club: string;
  /** In running order. */
  team: string[];
  others: { leg: number; name: string }[];
  real: string[];
}
/** The season of one league, from the draw of the groups on. */
export interface Cup {
  /** Clubs in the order of the seeding races. */
  seeds: string[];
  groups: string[][];
  /** Group points and races won in the group. */
  points: Record<string, number>;
  wins: Record<string, number>;
  /** Quarter-finals, semi-finals, and the final with the race for third place. */
  rounds: Duel[][];
}
/** The summer auction of everybody whose contract ran out. */
export interface Market {
  /** 1 and 2; 3 when it is over. */
  round: number;
  /** Whoever is still to be had: the club they were with, and where the bidding starts. */
  lots: Record<string, { from: string; start: number }>;
  /** Who would like to join the player: only they can be bid for. */
  keen?: string[];
  marked: string[];
  /** After the first season, before the auction: who of the player's own stays for another one. */
  keep?: string[];
  /** Names still to come in the round that is running. */
  queue: string[] | null;
  live?: { name: string; price: number; leader: string | null; limits: Record<string, number>; sold?: boolean };
  sold: { name: string; from: string; to: string; price: number; round: number }[];
  /** The league of every club next season. */
  leagues: Record<string, League>;
}
export interface SeasonPast {
  season: number;
  league: League;
  place: number;
  points: number;
  /** Champions of both leagues, and the best man and woman of the player's league. */
  champions: Record<League, string>;
  stars: string[];
  moved: "up" | "down" | null;
  /** Who won the cup, and how far the player came. */
  cup?: { winner: string; run: string };
  best: string;
}
export interface Report {
  weekend: number;
  place: number;
  /** From sponsors whatever happens, and for the results. */
  base?: number;
  prize: number;
  home: number;
  wages: number;
  goals: number;
  quote: { club: string; text: string } | null;
  hot: string[];
  /** Who worked in The Lab, and how many upgrades came of it. */
  lab?: { name: string; skill: Skill; ups: number };
  /** What the weekend meant for the season. */
  headline?: string;
}

export interface Ultimate {
  kind: "ultimate";
  version: number;
  meta: { save_name: string; player_name: string; last_saved_at: string };
  me: string;
  season: number;
  /** 1 seeding, 2-3 groups, 4-6 knockout; 7 when the season is over. */
  weekend: number;
  /** Races of this weekend that are run. */
  slot: number;
  /** The team picked for the next race; `roster`: the startlist, once it was seen. */
  entry?: { race: string; picks: string[]; roster?: Starter[] };
  venues: string[];
  clubs: Club[];
  made: Athlete[];
  cards: Record<string, Card>;
  coins: number;
  debt: boolean;
  packs: PackKind[];
  /** A pack on the table: cards that still have to be signed or sold. */
  open: { kind: PackKind; cards: string[]; left: string[] } | null;
  /** A tryout: three athletes, of whom the player takes whoever they like. `at`: the weekend; `seen`: who was at the last ones. */
  trial?: { gender: Gender; names: string[]; at: number };
  seen?: string[];
  /** A starter pack had a bronze in it. */
  bronze?: boolean;
  table: Record<string, number>;
  solo: Record<string, Line>;
  /** Club points and athletes' points of this weekend; `table` has those of the seeding races. */
  week: Record<string, number>;
  weekSolo: Record<string, number>;
  races: Raced[];
  /** Of the other league: the whole results of this weekend, the podiums of earlier ones. */
  elsewhere: Raced[];
  cups?: Partial<Record<League, Cup>>;
  /** The all-star race of this season: who of the player's rests, and the podiums once it is run. */
  stars?: { resting: string[]; podiums: Partial<Record<Gender, { name: string; club: string }[]>> };
  /** Everybody who ever won it. */
  starWins?: { season: number; league: League; gender: Gender; name: string; club: string }[];
  market?: Market;
  sheet?: Sheet;
  /** Who can be borrowed this season, and the last season somebody was. */
  loans?: string[];
  loaned?: number;
  /** Who is in The Lab instead of racing, and what they work on. */
  lab?: { name: string; skill: Skill };
  goals: Goal[];
  tasks: Goal[];
  milestones: string[];
  rival: string;
  offers: Offer[];
  /** How often each club said no this weekend, and clubs a deal was made with. */
  asked: Record<string, number>;
  dealt: string[];
  news: News[];
  report: Report | null;
  past: SeasonPast[];
  totals: Record<string, Line & { name: string }>;
  count: { packs: number; trades: number; signed: number; next: number };
  /** Coins a season: what came in and went out. */
  book: Record<string, number>;
}
