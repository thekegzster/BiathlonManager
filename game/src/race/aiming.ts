// Shooting and sprinting by hand, without the pictures: how the rifle moves, where a bullet goes,
// and what a stroke does. Everything starts from what the athlete can do. The sight sways more for
// a weak shooter, after hard skiing and right after a shot, and the four levels are set so that a
// quick player of that level hits a little less often than the athlete would alone, and a patient one more (tools/check_shooting.ts). A
// bullet goes where the sight points, apart from the wind and sights that are off.
import { clamp } from "../core/util.ts";
import { type ShotPlan, spread } from "./simulate.ts";

export type Level = "beginner" | "amateur" | "advanced" | "professional";
export interface LevelRules {
  label: string;
  /** How much and how fast the sight moves. */
  sway: number;
  speed: number;
  /** Share of the wind and of sights that are off. */
  wind: number;
  /** Sprint: how far off the beat a stroke may be, as a share of it. */
  beat: number;
}
export const LEVELS: Record<Level, LevelRules> = {
  beginner: { label: "Beginner", sway: 0.9, speed: 0.7, wind: 0.4, beat: 0.24 },
  amateur: { label: "Amateur", sway: 0.77, speed: 0.85, wind: 0.7, beat: 0.18 },
  advanced: { label: "Advanced", sway: 0.81, speed: 1, wind: 1, beat: 0.13 },
  professional: { label: "Professional", sway: 1.11, speed: 1.15, wind: 1, beat: 0.09 },
};
export const LEVEL_KEYS = Object.keys(LEVELS) as Level[];

// ---- Shooting ----------------------------------------------------------------

/** How far bullets land from each other with the same aim, in target radii, and the most it can be: never enough to miss by itself. */
const GROUP = 0.1, GROUP_MAX = 0.25;
const AFTER_SHOT = 1.5; // extra sway right after a shot
// The sight calms down for those who take their time, less so when they came in out of breath
const RESTLESS = 1.3, CALM = 0.88, CALM_STRAIN = 0.16, CALM_SEC = 3.2;
// After a shot, and on the mat, a fast shooter has the sight quiet again long before a slow one
const SETTLE_SEC = 1.15, USUAL_SPEED = 70, SPEED_STEP = 45;
const LONG_HOLD = 0.05; // extra sway for every second of waiting too long...
const LONG_AFTER = 9; // ...after this many

/** Deviation at which the share `p` of all shots is outside the target. */
const sigma = (p: number) => 1 / Math.sqrt(-2 * Math.log(p));
export interface Point {
  x: number;
  y: number;
}
export interface Rifle {
  plan: ShotPlan;
  rules: LevelRules;
  /** Usual sway in target radii. */
  size: number;
  /** Heartbeats a minute. */
  pulse: number;
  /** Seconds between two shots of this athlete. */
  rhythm: number;
  /** How long the sight takes to calm down, 1 for a usual shooter. */
  settle: number;
  phase: number[];
}
export function takeRifle(plan: ShotPlan, rules: LevelRules, random = Math.random): Rifle {
  const between = plan.times.slice(1, 5);
  return {
    plan, rules, size: rules.sway * sigma(plan.pMiss), pulse: 158 + 13 * plan.strain + (plan.prone ? 0 : 5),
    rhythm: clamp(between.reduce((a, b) => a + b, 0) / between.length, 1.4, 4), settle: Math.exp((USUAL_SPEED - plan.quick) / SPEED_STEP), phase: Array.from({ length: 6 }, () => 2 * Math.PI * random()),
  };
}
/** Where the sight has wandered to, on top of where the player holds it. `t`: seconds on the mat, `since`: since the last shot. */
export function swayAt({ size, rules, pulse, settle, phase: p, plan }: Rifle, t: number, since: number): Point {
  const calm = Math.min(RESTLESS, CALM + CALM_STRAIN * Math.max(0, plan.strain));
  const grow = size * (calm + (RESTLESS - calm) * Math.exp(-since / (CALM_SEC * settle)) + AFTER_SHOT * Math.exp(-since / (SETTLE_SEC * settle)) + LONG_HOLD * clamp(since - LONG_AFTER, 0, 10)), w = 2 * Math.PI * rules.speed;
  // Slow drift, breathing up and down, and a nudge with every heartbeat
  const beat = (t * pulse / 60) % 1, nudge = Math.exp(-beat / 0.09) * (1 - Math.exp(-beat / 0.02));
  const wide = plan.prone ? 1 : 1.3;
  return {
    x: grow * (1.25 * wide * Math.sin(w * 0.31 * t + p[0]) + 0.7 * Math.sin(w * 0.73 * t + p[1]) + 0.32 * Math.sin(w * 1.7 * t + p[2]) + 0.25 * nudge),
    y: grow * (1.5 * Math.sin(w * 0.27 * t + p[3]) + 0.65 * Math.sin(w * 0.61 * t + p[4]) + 0.32 * Math.sin(w * 1.9 * t + p[5]) + 0.75 * nudge),
  };
}
/** Where shot number `shot` lands when the sight points at `aim`. */
export function bullet({ plan, rules }: Rifle, shot: number, aim: Point): Point {
  const far = Math.min(GROUP_MAX, GROUP * Math.sqrt(-2 * Math.log(1 - plan.luck[shot]))), turn = plan.angle[shot];
  return { x: aim.x + rules.wind * plan.offX + far * Math.cos(turn), y: aim.y + rules.wind * plan.offY + far * Math.sin(turn) };
}
/** The same shot by the athlete alone. */
export function aloneShot({ luck, angle, pMiss, offX, offY }: ShotPlan, shot: number): Point {
  const far = spread(luck[shot], pMiss);
  return { x: far * Math.cos(angle[shot]) + offX, y: far * Math.sin(angle[shot]) + offY };
}
export const isHit = ({ x, y }: Point): boolean => x * x + y * y < 1;

// ---- The sprint --------------------------------------------------------------

export const SPRINT_SEC = 26; // so long before the line the player takes over
/** How far others can be ahead or behind, in seconds, for the sprint to change anything. */
export const REACH = { ahead: 1.3, behind: 0.9 };
export const PACK_REACH = 3; // next to each other on the snow, ahead or behind
const BEAT = { cruise: 0.62, kick: 0.5, blown: 0.78 }; // seconds of a stroke
const GAIN = { fast: 0.06, steady: -0.008, late: -0.07, slip: -0.13 };
const COST = { fast: 0.06, steady: -0.01, late: -0.015, slip: 0.03 };
// After the kick every stroke is worth more, and all of them take something
const KICK_GAIN = { fast: 0.15, steady: 0.085, late: -0.03, slip: -0.12 };
const KICK_COST = { fast: 0.085, steady: 0.05, late: 0.05, slip: 0.08 };
const BLOWN = -0.13; // nothing left before the line
const SHELTER = { cost: 0.55, rest: 0.022 };
const LUNGE = { from: 1.1, best: 0.3, wide: 0.32, gain: 0.16, miss: -0.12 }; // seconds before the line
export type Stroke = keyof typeof GAIN;
export interface Sprint {
  /** Seconds to the line at the athlete's own speed. */
  left: number;
  all: number;
  time: number;
  /** Speed on top of the athlete's own, as a share. */
  extra: number;
  goal: number;
  /** What is left for powerful strokes, 0-1. */
  power: number;
  since: number;
  side: "left" | "right" | null;
  last: Stroke | null;
  /** They have gone, and there is no way back. */
  kicked: boolean;
  /** They went too early: the legs are gone. */
  blown: boolean;
  /** The foot thrown over the line: what it brought. */
  lunge: number | null;
  rules: LevelRules;
}
export const newSprint = (seconds: number, legs: number, rules: LevelRules): Sprint => (
  { left: seconds, all: seconds, time: 0, extra: 0, goal: 0, power: clamp(0.4 + 0.9 * legs, 0.4, 1), since: 0, side: null, last: null, kicked: false, blown: false, lunge: null, rules }
);
const beatOf = (s: Sprint) => s.blown ? BEAT.blown : s.kicked ? BEAT.kick : BEAT.cruise;
/** Where in the stroke they are: 1 is right on the beat. */
export const strokeAt = (s: Sprint): number => s.since / beatOf(s);
/** Empty legs make the beat harder to hold. */
export const beatWidth = (s: Sprint): number => s.rules.beat * (0.65 + 0.35 * clamp(s.power * 3, 0, 1));
/** From where to where a stroke is powerful, and until when it is still on the beat. */
export const strokeZones = (s: Sprint): { fast: number; steady: number; late: number } => ({ fast: 0.86 - beatWidth(s), steady: 0.86, late: 1 + beatWidth(s) });

/** `sheltered`: right behind somebody, where it takes less. */
export function stroke(s: Sprint, side: "left" | "right", sheltered = false): Stroke {
  const at = strokeAt(s), { fast, steady, late } = strokeZones(s), first = s.side === null;
  let kind: Stroke = first ? "steady" : side === s.side || at < fast ? "slip" : at < steady ? "fast" : at <= late ? "steady" : "late";
  if (kind === "fast" && s.power <= 0.03) kind = "slip";
  const cost = (s.kicked ? KICK_COST : COST)[kind];
  s.power = clamp(s.power - (sheltered ? cost > 0 ? cost * SHELTER.cost : cost - SHELTER.rest : cost), 0, 1);
  if (s.kicked && s.power <= 0) s.blown = true;
  s.goal = s.blown ? BLOWN + Math.min(0, GAIN[kind]) / 2 : (s.kicked ? KICK_GAIN : GAIN)[kind];
  s.last = kind;
  s.side = side;
  s.since = 0;
  return kind;
}
/** Close enough to throw a foot over the line. */
export const canLunge = (s: Sprint): boolean => s.lunge === null && s.left > 0 && s.left <= LUNGE.from;
/** All in, once. Right before the line it is the lunge instead. */
export function goAll(s: Sprint): "kick" | "lunge" | null {
  if (canLunge(s)) {
    s.lunge = LUNGE.miss + (LUNGE.gain - LUNGE.miss) * Math.max(0, 1 - Math.abs(s.left - LUNGE.best) / LUNGE.wide);
    return "lunge";
  }
  if (s.kicked || s.lunge !== null) return null;
  s.kicked = true;
  return "kick";
}
/** `dt` seconds on; true at the line. */
export function glide(s: Sprint, dt: number): boolean {
  s.time += dt;
  s.since += dt;
  // Without a stroke the skis slow down
  if (strokeAt(s) > 1.6 && s.lunge === null) s.goal = Math.max(-0.18, s.goal - 0.12 * dt);
  s.extra += (s.goal - s.extra) * Math.min(1, dt * 2.6);
  s.left -= dt * (1 + s.extra);
  return s.left <= 0;
}
/** Seconds gained on what the athlete would have needed alone. */
export const gained = (s: Sprint): number => s.all - s.time + (s.lunge ?? 0);
