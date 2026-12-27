// Pro Biathlete: one athlete, five winters. The deck of cards is what the athlete can do.
import type { Gender } from "../core/types.ts";

export type Ground = "climb" | "flat" | "down" | "turns";
export type Kind = "attack" | "tactic" | "calm" | "junk";
/** Pictures on cards, gear and signs. */
export type Pose = "skate" | "climb" | "tuck" | "pole" | "stand" | "prone" | "rest" | "cheer";

export interface CardDef {
  name: string;
  kind: Kind;
  /** 0 to begin with, 1 common, 2 uncommon, 3 rare. */
  rarity: 0 | 1 | 2 | 3;
  legs: number;
  pulse: number;
  /** Seconds won. */
  gain: number;
  pose: Pose;
  icon: string;
  /** More on this ground. */
  on?: Ground[];
  bonus?: number;
  /** Legs that come back. */
  back?: number;
  /** Behind somebody: this much, and what the one in front puts in. */
  draft?: number;
  /** When whoever is in front takes it easy. */
  sneak?: number;
  alone?: number;
  /** For everybody within five seconds. */
  crowd?: number;
  /** What others lose: the one in front, or `many` around. */
  shove?: number;
  many?: number;
  block?: boolean;
  draw?: number;
  /** On the next stretch. */
  next?: number;
  /** Bigger targets, and a lower pulse, at the next shooting. */
  aim?: number;
  cool?: number;
  /** For each card played before it on this stretch, and on this lap. */
  chain?: number;
  flow?: number;
  /** For each lap that is done. */
  lap?: number;
  last?: number;
  /** With a pulse over 170. */
  hot?: number;
  /** Better every time in this race. */
  grow?: number;
  /** The next card costs no legs. */
  free?: boolean;
  /** Does what the last card did. */
  again?: boolean;
  /** Pulse goes down to this. */
  still?: number;
  /** Once in a race. */
  once?: boolean;
  /** Puts this many sour legs into the deck. */
  sour?: number;
  /** Junk: what it costs as long as it is in the hand. */
  held?: number;
  up?: Partial<CardDef>;
}
export interface Card {
  id: string;
  up?: boolean;
}

export type Arch = "diesel" | "gun" | "leech" | "goat" | "monk" | "gambler";
export type Format = "SP" | "PU" | "MS" | "IN" | "RL";
export type League = "junior" | "ibu" | "wc" | "olympic";
export type Sky = "dawn" | "day" | "sunset" | "night" | "snow" | "fog";

/** How somebody looks: numbers that the painter turns into a face. */
export type Look = { skin: number; hair: number; style: number; eyes: number; extra: number };

export interface Rival {
  name: string;
  nation: string;
  ski: number;
  /** Share of shots that hit. */
  prone: number;
  stand: number;
  points: number;
}
export type Nature = "joker" | "grump" | "star" | "veteran" | "rookie";
export interface Mate {
  name: string;
  nature: Nature;
  /** From -3, an enemy, to 3, a friend. */
  bond: number;
  /** The card they can teach. */
  card: string;
}

export type Stop = "race" | "train" | "rest" | "shop" | "sponsor" | "final";
export interface Node {
  stop: Stop;
  /** Nodes of the next column. */
  to: number[];
  race?: RaceInfo;
}
export interface RaceInfo {
  format: Format;
  venue: string;
  sky: Sky;
}
export interface Shop {
  cards: { card: Card; price: number; sold?: boolean }[];
  gear: { id: string; price: number; sold?: boolean }[];
  removed?: boolean;
}
/** What waits for an answer before the way goes on. */
export type Pending =
  | { kind: "cards"; cards: Card[] }
  | { kind: "gear"; gear: string[] }
  | { kind: "summer" }
  | { kind: "train"; mates: string[] }
  | { kind: "shop"; shop: Shop }
  | { kind: "sponsor"; offers: string[] }
  | { kind: "rest" };

export interface RaceLine {
  winter: number;
  format: Format;
  venue: string;
  place: number;
  goal: number;
  misses: number;
  final?: boolean;
}
export interface Run {
  kind: "pro";
  version: number;
  name: string;
  nation: string;
  gender: Gender;
  arch: Arch;
  look: Look;
  /** 1 to 5. */
  winter: number;
  trust: number;
  energy: number;
  money: number;
  deck: Card[];
  gear: string[];
  sponsors: string[];
  mates: Mate[];
  /** Everybody who races this winter, teammates too. */
  field: Rival[];
  points: number;
  map: Node[][];
  /** Column and node where they are; -1 before the first. */
  at: [number, number];
  pending: Pending[];
  races: RaceLine[];
  /** The one to beat in the final. */
  boss: string;
  /** Entered, but not finished: it has to be skied from the start. */
  racing?: boolean;
  over: Ending | null;
  /** What the trophy room had unlocked when this began. */
  unlocked: string[];
}
export type Ending = "dropped" | "missed" | "gold" | "silver" | "bronze" | "quit";

/** An old athlete on the wall. */
export interface Portrait {
  name: string;
  nation: string;
  gender: Gender;
  arch: Arch;
  look: Look;
  winter: number;
  ending: Ending;
  score: number;
  best: { place: number; venue: string; winter: number } | null;
  wins: number;
  races: number;
  text: string;
  date: string;
}
export interface Wall {
  kind: "wall";
  portraits: Portrait[];
  unlocked: string[];
  /** The first race explains itself. */
  taught: boolean;
}
