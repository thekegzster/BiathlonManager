// What can go wrong in a race, for everybody alike: a fall on the way down, a broken pole, two who
// get in each other's way while the pack is still together, and a round that is dropped on the mat.
// It is rare, and drawn before the race like everything else left to chance.
import { chance, pickOne, random, uniform } from "../core/rng.ts";
import { clamp } from "../core/util.ts";
import { CLIMB_ON_MAP } from "./climb.ts";
import type { Draw, RaceEvent } from "./simulate.ts";
import type { Terrain } from "./terrain.ts";

export interface Trouble {
  kind: "fall" | "tangle" | "pole" | "round";
  name: string;
  /** Which of the draws they race in: a relay leg, or 0. */
  turn: number;
  lap: number;
  /** Out on the course: in which quarter of the lap, and how far into it. */
  part: number;
  at: number;
  seconds: number;
  /** Falls: from 0 to 1. Below what the way they ski allows, it happens. */
  luck: number;
  /** On the mat: which shot. */
  shot: number;
  /** In a tangle: with whom, and who goes down. */
  other: string;
  down: boolean;
  /** With a broken pole: what the coach said. */
  choice?: PoleChoice;
  /** Once that part of the race is over: when it happened, or null if it didn't. */
  came?: number | null;
}
export type PoleChoice = "on" | "stop";
/** It happened: at that time of the race, and what it cost there and then. */
export interface Mishap extends Pick<Trouble, "kind" | "other" | "down"> { t: number; seconds: number; choice?: PoleChoice }

const FALL = 0.017, POLE = 0.012, ROUND = 0.005; // the first two in a race, the last one at every shooting
const TANGLE = 0.4; // of all races in which everybody starts together
const TOGETHER = 1.6; // seconds between two who can get in each other's way

export function drawTroubles(draws: readonly (Draw | null)[], course: Terrain | undefined): Trouble[] {
  const out: Trouble[] = [], plain = { at: 0, luck: 0, shot: 0, other: "", down: false }, crest = course ? course.climb.part - 1 + course.climb.from + CLIMB_ON_MAP : 1.5;
  const share = (draw: Draw) => draw.laps / draw.legsOver; // of a whole race
  draws.forEach((draw, turn) => draw?.athletes.forEach(({ fullName: name }) => {
    const lap = 1 + Math.floor(random() * draw.laps), along = (pos: number) => { const x = clamp(pos, 1.1, 3.6), part = Math.floor(x) + 1; return { part, at: clamp(x % 1, 0.1, 0.75) }; };
    // On the way down from the big climb; steeper hills and hard tracks make it more likely
    if (chance(FALL * share(draw) * (1 + 0.3 * (course?.hills ?? 0)) * (course?.soft ? 0.7 : 1))) out.push({ ...plain, kind: "fall", name, turn, lap, ...along(crest + uniform(0.15, 0.4)), seconds: uniform(6, 14), luck: random(), down: true });
    else if (chance(POLE * share(draw))) out.push({ ...plain, kind: "pole", name, turn, lap, ...along(uniform(1.1, 3.6)), seconds: uniform(6, 12) });
    draw.stages.forEach((_, k) => { if (chance(ROUND)) out.push({ ...plain, kind: "round", name, turn, lap: k + 1, part: 0, shot: 1 + Math.floor(4 * random()), seconds: uniform(5, 9) }); });
  }));
  return out;
}
/** Two who are side by side on the first lap; `events`: the race without it. */
export function drawTangle(events: readonly RaceEvent[], troubled: readonly Trouble[]): Trouble[] {
  if (!chance(TANGLE)) return [];
  const part = pickOne([1, 2], [0.6, 0.4]), here = events.filter((e) => (e.leg ?? 1) === 1 && e.lap === 1 && e.part === part && e.checkpointType === "SPLIT" && !e.lapped && !troubled.some((x) => x.name === e.fullName));
  const one = here[Math.floor(random() * here.length)], near = here.filter((e) => e !== one && e.id !== one?.id && Math.abs(e.tEnd - one.tEnd) < TOGETHER), two = near[Math.floor(random() * near.length)];
  if (!two) return [];
  const both = { kind: "tangle" as const, turn: 0, lap: 1, part: part + 1, at: 0.2, luck: 0, shot: 0 };
  return [{ ...both, name: one.fullName, other: two.fullName, down: true, seconds: uniform(7, 13) }, { ...both, name: two.fullName, other: one.fullName, down: false, seconds: uniform(3, 6) }];
}

/** Falls come to those who attack; `effort`: the speed order. */
export const happens = (x: Trouble, effort: number): boolean => x.came !== undefined ? x.came !== null : x.kind !== "fall" || x.luck < (effort >= 0.01 ? 1 : effort < 0 ? 0.35 : 0.6);

/** With one pole: slower, harder on the legs, and more out of breath at the range. */
export const ONE_POLE = { speed: 0.04, drain: 0.5, aim: 0.25 };
/** What they do by themselves: with most of the lap to go it is worth stopping for another one. */
export const poleChoice = (x: Trouble): PoleChoice => x.choice ?? (5 - x.part - x.at > 1.5 ? "stop" : "on");

/** What has happened by `now` stays as it was, and so does what hasn't: a later order changes neither. */
export function settled(all: readonly Trouble[], events: readonly RaceEvent[], now: number): Trouble[] {
  return all.map((x) => {
    if (x.came !== undefined || x.kind === "round") return x;
    const e = events.find((e) => e.fullName === x.name && (e.leg ?? 1) - 1 === x.turn && e.lap === x.lap && e.part === x.part && e.checkpointType !== "SHOOT");
    if (!e || (e.mishap ? e.mishap.t : e.tStart + x.at * e.segmentSeconds) > now) return x;
    return { ...x, came: e.mishap?.t ?? null };
  });
}
