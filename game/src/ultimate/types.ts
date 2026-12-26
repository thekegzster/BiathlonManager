// What is stored about an Ultimate Team. The athletes themselves come from the data; only those
// who were made up are stored whole.
import type { Athlete, Gender } from "../core/types.ts";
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
  xp: number;
  /** The weekend they have an in-form card for. */
  hot: number;
  energy: number;
  /** What they ask for to stay, once they have been asked. */
  ask?: { season: number; wage: number };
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
}
export interface News {
  season: number;
  weekend: number;
  text: string;
  club?: string;
}
/** Two clubs of a cup round; the gap in seconds, null when somebody was lapped. */
export interface Tie {
  a: string;
  b: string;
  winner?: string;
  gap?: number | null;
}
export interface Cup {
  rounds: Tie[][];
  /** Clubs that start in the second round. */
  byes: string[];
  /** Where the latest round is, and how it ended. */
  venue: string;
  results?: Result[];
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
  prize: number;
  home: number;
  wages: number;
  goals: number;
  quote: { club: string; text: string } | null;
  hot: string[];
}

export interface Ultimate {
  kind: "ultimate";
  version: number;
  meta: { save_name: string; player_name: string; last_saved_at: string };
  me: string;
  season: number;
  /** 1-6; 7 when the season is over. */
  weekend: number;
  /** Races of this weekend that are run. */
  slot: number;
  venues: string[];
  clubs: Club[];
  made: Athlete[];
  cards: Record<string, Card>;
  coins: number;
  debt: boolean;
  packs: PackKind[];
  /** A pack on the table: cards that still have to be signed or sold. */
  open: { kind: PackKind; cards: string[]; left: string[] } | null;
  /** A starter pack had a bronze in it. */
  bronze?: boolean;
  table: Record<string, number>;
  solo: Record<string, Line>;
  /** Club points and athletes' points of this weekend. */
  week: Record<string, number>;
  weekSolo: Record<string, number>;
  races: Raced[];
  /** Of the other league: the whole results of this weekend, the podiums of earlier ones. */
  elsewhere: Raced[];
  cup?: Cup;
  /** Who can be borrowed this season, and the last season somebody was. */
  loans?: string[];
  loaned?: number;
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
