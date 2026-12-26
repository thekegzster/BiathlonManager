// The big climb of every course, skied by hand and without the pictures: a duel with those around.
// The player has a few attacks for all of it. Rivals attack, too: going along with a strong one is a
// free ride, with a weak one a waste, and a tired rival can be dropped where it is steep. Every
// attack costs steady hands on the range.
import { chance, uniform } from "../core/rng.ts";
import { clamp } from "../core/util.ts";
import type { Level } from "./aiming.ts";
import type { RaceEvent } from "./simulate.ts";
import { PLAIN, terrainOf } from "./terrain.ts";

const CLIMB_SHARE = 0.55; // of its quarter of the lap, at most
export const CLIMB_ON_MAP = 0.4;

/** When an athlete is on the climb of this lap: race time and seconds. */
export const climbTime = (e: RaceEvent, { climb } = PLAIN): { at: number; seconds: number } => ({ at: e.tStart + climb.from * e.segmentSeconds, seconds: Math.min(climb.seconds, CLIMB_SHARE * e.segmentSeconds) });
/** The big climb is in this part of the lap. */
export const hasClimb = (e: RaceEvent, { climb } = PLAIN): boolean => e.checkpointType !== "SHOOT" && e.part === climb.part;

/** Always the same for a venue. */
function fixed(text: string): (i: number) => number {
  const seed = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
  return (i) => { const x = Math.sin(seed + i * 78.233) * 43758.5453; return x - Math.floor(x); };
}
/** How steep it is from the bottom to the top, from 0 (nearly flat) to 1 (a wall), in equal steps. */
export function climbShape(venue: string): number[] {
  const luck = fixed(venue), steps = 5, first = luck(0) < 0.5 ? 0 : 1;
  const { hills } = terrainOf(venue);
  if (hills === 1) return Array.from({ length: steps }, (_, i) => i === 2 ? 0.5 : 0.82 + 0.18 * luck(i + 1));
  if (hills === -1) return Array.from({ length: steps }, (_, i) => i === 1 + 2 * first ? 0.7 : 0.15 + 0.3 * luck(i + 1));
  // Steep and easier stretches take turns; the last one is always hard
  return Array.from({ length: steps }, (_, i) => i === steps - 1 ? 0.75 + 0.25 * luck(9) : i % 2 === first ? 0.72 + 0.28 * luck(i + 1) : 0.08 + 0.34 * luck(i + 1));
}
export function steepAt(shape: number[], at: number): number {
  const x = clamp(at, 0, 1) * shape.length - 0.5, i = Math.floor(x), k = x - i, ease = k * k * (3 - 2 * k), value = (j: number) => shape[clamp(j, 0, shape.length - 1)];
  return value(i) + (value(i + 1) - value(i)) * ease;
}

export const ATTACKS = 3; // for the whole hill
const ATTACK = { sec: 2.2, pace: 0.18, heart: 0.17, legs: 0.013 }; // on a wall; where it is flat it hardly helps
const FOLLOW = { sec: 2.4, pace: 0.52, heart: 0.1, legs: 0.007 }; // behind somebody it takes less
const FADES_AFTER = 0.5; // seconds until a weak attack is over, for whoever went along, too
const REST = 3; // seconds until the next attack is as good as the last
const ALONE = 0.018; // whoever never attacks is a little slower
const BREAK = { steep: 0.4, pace: 0.34, behind: 1.3, ahead: 1.8 }; // where tired rivals can be dropped, and what it gives
export const DROP_SEC = 2; // what it costs them
const REACH = { behind: 1.3, ahead: 2.2 }; // seconds within which they can go along
const WARNING = 0.6; // how long before an attack it shows
const TIRED_SEC = 4.5; // then they are back on their feet
const LOOKS_RIGHT = 0.87; // how often they are as strong as they look
/** How long the player has to go along. */
const ANSWER: Record<Level, number> = { beginner: 1.5, amateur: 1.25, advanced: 1.05, professional: 0.85 };

export interface ClimbRival {
  /** Seconds they are ahead at the bottom and at the top, if the player's athlete just skis. */
  bottom: number;
  top: number;
  /** Teammates just ski. */
  mate: boolean;
  /** Whether an attack of theirs lasts, and whether they look like it. */
  strong: boolean;
  easy: boolean;
  /** When their last attack starts, and when they are worn out for a while. */
  attack: number | null;
  tired: number;
  /** When they lost contact. */
  dropped: number | null;
}
export type Look = "easy" | "hard" | "tired" | "dropped" | "";
export type ClimbNews = { what: "warning" | "attack" | "own" | "with" | "faded" | "dropped" | "empty"; rival: number | null; at: number };

export interface Climb {
  shape: number[];
  /** Seconds it takes at their own pace, and how much of that is done. */
  all: number;
  done: number;
  time: number;
  rivals: ClimbRival[];
  /** When rivals attack; whoever is close enough by then does. */
  plan: number[];
  answer: number;
  left: number;
  /** The attack that is on: until when, and how much faster it makes them. */
  until: number;
  pace: (steep: number) => number;
  /** From 0 (calm) to 1 (empty). */
  heart: number;
  spent: number;
  /** The rival whose attack can be answered now. */
  open: number | null;
  news: ClimbNews | null;
}
/** Someone on the hill. `legs`: how much more they have left than the others around. */
export function climbRival(bottom: number, top: number, legs: number, mate: boolean, all: number): ClimbRival {
  const strong = chance(clamp(0.5 + 2 * legs, 0.2, 0.8));
  return { bottom, top, mate, strong, easy: chance(LOOKS_RIGHT) === strong, attack: null, tired: strong || mate ? Infinity : all * uniform(0.35, 0.75), dropped: null };
}
/** `legs`: what is left in them; `aim`: how out of breath they are already (extra misses). */
export const newClimb = (venue: string, seconds: number, legs: number, aim: number, level: Level, rivals: ClimbRival[]): Climb => ({
  shape: climbShape(venue), all: seconds, done: 0, time: 0, rivals, plan: [0.12, 0.42, 0.71].map((x) => seconds * (x + uniform(0, 0.1))), answer: ANSWER[level],
  left: legs < 0.15 ? ATTACKS - 1 : ATTACKS, until: -REST, pace: () => 0, heart: clamp(0.36 + 0.5 * aim, 0.2, 0.6), spent: 0, open: null, news: null,
});
export const steepNow = (c: Climb): number => steepAt(c.shape, c.done / c.all);
export const attacking = (c: Climb): boolean => c.time < c.until;
/** How good the next attack would be, 0-1. */
export const freshNow = (c: Climb): number => attacking(c) ? 0 : clamp((c.time - c.until) / REST, 0, 1);

/** What an attack wins them for a while; at the top everyone is where they are in the race. */
function moved(r: ClimbRival, c: Climb): number {
  let out = 0;
  if (r.attack !== null && c.time > r.attack) {
    const s = c.time - r.attack, [sec, most, after] = r.strong ? [2.6, 0.9, 0] : [1.1, 0.45, -0.35];
    out = s < sec ? most * s / sec : after + (most - after) * Math.exp(-(s - sec) / (r.strong ? 3 : 1.2));
  }
  if (r.dropped === null) return out * clamp((1 - c.done / c.all) / 0.2, 0, 1);
  return out - DROP_SEC * clamp((c.time - r.dropped) / 3, 0, 1);
}
/** Seconds they are ahead now. */
export const rivalAhead = (c: Climb, r: ClimbRival): number => r.bottom + (r.top - r.bottom) * clamp(c.done / c.all, 0, 1) + moved(r, c) - (c.done - c.time);
export function lookOf(c: Climb, r: ClimbRival): Look {
  if (r.mate) return "";
  if (r.dropped !== null) return "dropped";
  return c.time >= r.tired && c.time < r.tired + TIRED_SEC ? "tired" : r.easy ? "easy" : "hard";
}
const within = (by: number, reach: { behind: number; ahead: number }) => by > -reach.behind && by < reach.ahead;
/** A tired rival close by: they lose contact if the player attacks here. */
export const canDrop = (c: Climb, r: ClimbRival): boolean => lookOf(c, r) === "tired" && steepNow(c) >= BREAK.steep && within(rivalAhead(c, r), BREAK);

/** The player goes: along with whoever attacks, or on their own. */
export function attackNow(c: Climb): void {
  const tell = (what: ClimbNews["what"], rival: number | null = null) => { c.news = { what, rival, at: c.time }; };
  if (attacking(c) || c.done >= c.all) return;
  if (!c.left) return tell("empty");
  c.left--;
  const fresh = 0.3 + 0.7 * freshNow(c), go = (k: typeof ATTACK, sec: number, pace: Climb["pace"]) => {
    c.until = c.time + sec;
    c.pace = pace;
    c.heart = clamp(c.heart + k.heart, 0, 1);
    c.spent += k.legs;
  };
  if (c.open !== null) {
    const r = c.rivals[c.open];
    go(FOLLOW, r.strong ? FOLLOW.sec : FADES_AFTER, () => FOLLOW.pace * (0.6 + 0.4 * fresh));
    tell(r.strong ? "with" : "faded", c.open);
    c.open = null;
    return;
  }
  const down = c.rivals.findIndex((r) => canDrop(c, r));
  if (down >= 0) c.rivals[down].dropped = c.time;
  go(ATTACK, ATTACK.sec, (steep) => fresh * (ATTACK.pace * (0.3 + 0.8 * steep) + (down >= 0 ? BREAK.pace : 0)));
  tell(down >= 0 ? "dropped" : "own", down >= 0 ? down : null);
}
/** `dt` seconds on; true at the top. */
export function climbOn(c: Climb, dt: number): boolean {
  c.time += dt;
  c.heart = clamp(c.heart - 0.012 * dt, 0.05, 1);
  // Whoever is close enough attacks; it shows a moment before
  if (c.plan.length && c.time >= c.plan[0]) {
    c.plan.shift();
    const near = c.rivals.map((r, i) => ({ r, i, by: rivalAhead(c, r) })).filter(({ r, by }) => !r.mate && r.dropped === null && lookOf(c, r) !== "tired" && (r.attack === null || c.time > r.attack + 5) && within(by, REACH));
    if (near.length) {
      const { r, i } = near.reduce((a, b) => Math.abs(b.by) < Math.abs(a.by) ? b : a);
      r.attack = c.time + WARNING;
      c.news = { what: "warning", rival: i, at: c.time };
    }
  }
  const on = c.rivals.findIndex((r) => r.attack !== null && c.time >= r.attack && c.time < r.attack + c.answer);
  if (on >= 0 && c.rivals[on].attack! + dt > c.time) {
    c.open = on;
    c.news = { what: "attack", rival: on, at: c.time };
    // A weak attack empties them
    if (!c.rivals[on].strong) c.rivals[on].tired = c.time + 1.6;
  }
  if (on < 0) c.open = null;
  c.done += dt * (1 - ALONE + (attacking(c) ? c.pace(steepNow(c)) : 0));
  return c.done >= c.all;
}

/** What it changes in the race: seconds won, extra misses at the next shooting (share) and legs used. */
export interface ClimbResult {
  gain: number;
  aim: number;
  legs: number;
}
export const climbResult = (c: Climb): ClimbResult => ({ gain: clamp(c.all - c.time, -4, 4), aim: 0.3 * (c.heart - 0.45), legs: c.spent - 0.01 });
