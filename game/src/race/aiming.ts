// Shooting and sprinting by hand, without the pictures: how the rifle moves, where a bullet goes,
// and what a stroke does. Everything starts from what the athlete can do. The sight sways more for
// a weak shooter, after hard skiing and right after a shot, and the four levels are set so that a
// player of that level hits about as often as the athlete would alone, in every wind (tools/check_shooting.ts). A
// bullet goes where the sight points, apart from the wind and sights that are off.
import { clamp, hash, range } from "../core/util.ts";
import { shownWind, windLevel } from "./wind.ts";
import { CLICK, type OwnShots, RELOAD_SEC, type ShotPlan, spread, WIND_DRIFT } from "./simulate.ts";

export type Level = "beginner" | "amateur" | "advanced" | "professional";
export interface LevelRules {
  label: string;
  /** How much and how fast the sight moves. */
  sway: number;
  speed: number;
  /** What is left of the sway for those who wait: it keeps patient players close to what the athlete can do. */
  calm: number;
  /** Share of the wind and of sights that are off. */
  wind: number;
  /** Sprint: how far off the beat a stroke may be, as a share of it. */
  beat: number;
}
export const LEVELS: Record<Level, LevelRules> = {
  beginner: { label: "Beginner", sway: 0.73, speed: 0.7, calm: 1.3, wind: 0.4, beat: 0.24 },
  amateur: { label: "Amateur", sway: 0.62, speed: 0.85, calm: 1.38, wind: 0.7, beat: 0.18 },
  advanced: { label: "Advanced", sway: 0.69, speed: 1, calm: 1.2, wind: 1, beat: 0.13 },
  professional: { label: "Professional", sway: 1.02, speed: 1.15, calm: 1, wind: 1, beat: 0.09 },
};
export const LEVEL_KEYS = Object.keys(LEVELS) as Level[];

// ---- Shooting ----------------------------------------------------------------

/** How far bullets land from each other with the same aim, in target radii, and the most it can be: never enough to miss by itself. */
const GROUP = 0.1, GROUP_MAX = 0.25;
const AFTER_SHOT = 1.25; // extra sway right after a shot
// The sight calms down a little for those who take their time, less so when they came in out of breath:
// waiting brings some hits more, but it doesn't make anybody a better shooter than they are
const RESTLESS = 1.3, CALM_STRAIN = 0.16, CALM_WEAK = 0.2, CALM_SEC = 3.2;
const GOOD_MISS = 0.05, WEAK_MISS = 0.3; // a weak shooter sways so much more that a little more calm still leaves them weak
// After a shot, and on the mat, a fast shooter has the sight quiet again long before a slow one
const SETTLE_SEC = 1.15, USUAL_SPEED = 70, SPEED_STEP = 45;
const RUSH = 0.9, RUSH_SEC = 2; // whoever shoots again sooner than this has a sight that jumps about
const LONG_HOLD = 0.05; // extra sway for every second of waiting too long...
const LONG_AFTER = 7; // ...after this many

/** Deviation at which the share `p` of all shots is outside the target. */
export const sigma = (p: number) => 1 / Math.sqrt(-2 * Math.log(p));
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
  const calm = Math.min(Math.max(RESTLESS, rules.calm), rules.calm - CALM_WEAK * (clamp(plan.pMiss, GOOD_MISS, WEAK_MISS) - GOOD_MISS) + CALM_STRAIN * Math.max(0, plan.strain));
  const grow = size * (calm + Math.max(0, RESTLESS - calm) * Math.exp(-since / (CALM_SEC * settle)) + AFTER_SHOT * Math.exp(-since / (SETTLE_SEC * settle)) + RUSH * clamp(1 - since / RUSH_SEC, 0, 1) + LONG_HOLD * clamp(since - LONG_AFTER, 0, 10)), w = 2 * Math.PI * rules.speed;
  // Slow drift, breathing up and down, and a nudge with every heartbeat
  const beat = (t * pulse / 60) % 1, nudge = Math.exp(-beat / 0.09) * (1 - Math.exp(-beat / 0.02));
  const wide = plan.prone ? 1 : 1.3;
  return {
    x: grow * (1.25 * wide * Math.sin(w * 0.31 * t + p[0]) + 0.7 * Math.sin(w * 0.73 * t + p[1]) + 0.32 * Math.sin(w * 1.7 * t + p[2]) + 0.25 * nudge),
    y: grow * (1.5 * Math.sin(w * 0.27 * t + p[3]) + 0.65 * Math.sin(w * 0.61 * t + p[4]) + 0.32 * Math.sin(w * 1.9 * t + p[5]) + 0.75 * nudge),
  };
}
/** How far from the point of aim the bullets land in this wind: the sights and the wind together. */
export function offAt(plan: ShotPlan, rules: Pick<LevelRules, "wind">, wind: number): Point {
  const all = plan.offX + plan.drift * (wind - plan.wind), { sight } = plan, most = MOST_PUSH[windLevel(shownWind(plan.wind))];
  return { x: sight === undefined ? rules.wind * all : most * Math.tanh(rules.wind * all / most), y: rules.wind * plan.offY };
}
/** The push of the wind as the player sees it, from three arrows to the left (-3) to three to the right. */
export const ARROW = 0.17;
export const arrowsFor = (push: number): number => clamp(Math.round(push / ARROW), -3, 3);
// The shots are pushed no further than the wind on the flag says: one arrow when it is calm, two in a breeze,
// and three only when it is gusty. The sight sways more in the wind as well, and without a limit the athletes
// would hit far more often alone than with the player
const MOST_PUSH: Record<string, number> = { Calm: 0.25, Breezy: 0.42, Gusty: 0.6 };
const GUST = 1.5; // how much more a gust does to players, who can see it coming
/** On the mat the sights stay as they are, and every gust away from the `usual` wind of the last while pushes harder. */
export const inGusts = (plan: ShotPlan, usual: number): ShotPlan => ({ ...plan, offX: plan.offX + (GUST - 1) * plan.drift * (plan.wind - usual), drift: GUST * plan.drift });
/** Where shot number `shot` lands when the sight points at `aim`, in the wind there is at that moment. */
export function bullet({ plan, rules }: Rifle, shot: number, aim: Point, wind = plan.wind): Point {
  const far = Math.min(GROUP_MAX, GROUP * Math.sqrt(-2 * Math.log(1 - plan.luck[shot]))), turn = plan.angle[shot], off = offAt(plan, rules, wind);
  return { x: aim.x + off.x + far * Math.cos(turn), y: aim.y + off.y + far * Math.sin(turn) };
}
/** The same shot by the athlete alone. */
export function aloneShot({ luck, angle, pMiss, offX, offY }: ShotPlan, shot: number): Point {
  const far = spread(luck[shot], pMiss);
  return { x: far * Math.cos(angle[shot]) + offX, y: far * Math.sin(angle[shot]) + offY };
}
export const isHit = ({ x, y }: Point): boolean => x * x + y * y < 1;

// ---- At the scope ------------------------------------------------------------

// Those who shoot alone miss some because of the wind and their sights, and some because they shake.
// Through the scope the first part can be seen, and called: without a call they hit as often as ever.
const DRIFTS = { wind: 1.1, own: 0.75, up: 0.1, most: 0.9 };
const CALL_SEC = 0.45; // a click takes them so long
const HEARD = 0.7; // later than this before a shot, a call only disturbs it
const DISTURBED = 1.4; // how much wider that shot goes
const TRIES = range(144).map((i) => ({ far: Math.sqrt(-2 * Math.log(1 - (i % 12 + 0.5) / 12)), turn: 2 * Math.PI * (Math.floor(i / 12) + 0.5 * (i % 2)) / 12 }));
export interface Watched {
  plan: ShotPlan;
  /** The middle of the group, and how wide it is, in target radii. */
  x: number;
  y: number;
  wide: number;
  /** Clicks to the right, and those that only count after the next shot. */
  clicks: number;
  late: number;
  /** Seconds until the next shot, and how many of them the calls have cost. */
  next: number;
  lost: number;
  shots: OwnShots;
}
/** `alone`: their misses from the wind are part of how often they miss, and not of where the middle is. */
export function watchThem(plan: ShotPlan, alone: boolean): Watched {
  const { offX, offY, pMiss, event } = plan, size = plan.drift / WIND_DRIFT, luck = (what: string) => 2 * hash(`${event.fullName} ${event.checkpointIndex} ${plan.luck[0]} ${what}`) - 1;
  const out: Watched = { plan, x: offX, y: offY, wide: sigma(pMiss), clicks: 0, late: 0, next: event.shotTimes![0], lost: 0, shots: { times: [], x: [], y: [] } };
  if (!alone) return out;
  out.x = clamp(size * (DRIFTS.wind * (plan.wind - plan.zeroed) + DRIFTS.own * (luck("side") + luck("side too"))), -DRIFTS.most, DRIFTS.most);
  out.y = size * DRIFTS.up * (luck("up") + luck("up too"));
  // As wide as it takes to miss as often as they do
  const misses = (wide: number) => TRIES.filter((t) => Math.hypot(out.x + wide * t.far * Math.cos(t.turn), out.y + wide * t.far * Math.sin(t.turn)) >= 1).length / TRIES.length;
  let low = 0.05, high = out.wide;
  for (let i = 0; i < 20; i++) { const mid = (low + high) / 2; if (misses(mid) < pMiss) low = mid; else high = mid; }
  out.wide = (low + high) / 2;
  return out;
}
const hitsOf = ({ x, y }: OwnShots) => x.filter((_, i) => isHit({ x: x[i], y: y[i] })).length;
export const doneShooting = ({ shots, plan }: Watched): boolean => shots.x.length >= 5 + plan.spares || (shots.x.length >= 5 && hitsOf(shots) >= 5);
/** One click to the left (-1) or right (1). False if it came too late for the next shot. */
export function callClick(w: Watched, by: number): boolean {
  if (w.next < HEARD && w.shots.x.length) { w.late += by; return false; }
  w.clicks += by;
  w.next += CALL_SEC;
  w.lost += CALL_SEC;
  return true;
}
/** `dt` seconds on. True when they have shot. */
export function watchOn(w: Watched, dt: number): boolean {
  if (doneShooting(w) || (w.next -= dt) > 0) return false;
  const { plan, shots } = w, k = shots.x.length, wide = w.wide * (w.late ? DISTURBED : 1) * Math.sqrt(-2 * Math.log(1 - plan.luck[k]));
  shots.x.push(w.x + w.clicks * CLICK * plan.drift / WIND_DRIFT + wide * Math.cos(plan.angle[k]));
  shots.y.push(w.y + wide * Math.sin(plan.angle[k]));
  shots.times.push((k ? plan.times[k] : plan.event.shotTimes![0]) + w.lost);
  w.clicks += w.late;
  w.late = w.lost = 0;
  w.next += plan.times[k + 1] ?? RELOAD_SEC;
  return true;
}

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
  { left: seconds, all: seconds, time: 0, extra: 0, goal: 0, power: clamp(0.25 + 1.3 * legs, 0.3, 1), since: 0, side: null, last: null, kicked: false, blown: false, lunge: null, rules }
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
