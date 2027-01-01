// A biathlete made of joints, so that they look right from everywhere: skating, in a tuck, getting
// down on the mat, shooting and getting up again. Every pose is a set of places for the joints;
// between two poses all of them simply travel.
import { clamp, hash } from "../../core/util.ts";
import type { Spot, Vec } from "./course.ts";
import { type Color, mixed, type Shapes } from "./draw.ts";
import type { Face, Figures } from "./figure.ts";

export type Pose = "ski" | "prone" | "stand";
export interface Body {
  spot: Spot;
  pose: Pose;
  /** On the mat: from 0 (still on the skis) to 1 (ready to shoot). */
  ready: number;
  /** Just after a shot, from 1 to 0. */
  kick: number;
  /** Their hand is at the bolt, from 0 to 1. */
  bolt: number;
  /** Which way they look on the mat: 1 to the right of the track, -1 to the left. */
  facing: number;
  /** Where they are in a stroke: one for the right leg and one for the left make a turn of 2 pi. */
  stroke: number;
  /** How fast it runs, in radians a second. */
  beat: number;
  /** Metres a second. */
  speed: number;
  /** How they ski, each from 0 to 1: the uphill step, the tuck, and skating without the poles. */
  up: number;
  tuck: number;
  free: number;
  /** Into the bend: metres to the right for every metre of height. */
  lean: number;
  /** From 0 to 1. In a handover: a hand on the next one's back, and looking back for the other one. Afterwards, and at the finish: bent over, out of breath. `hand`: 1 for the right one; they look back over the same side. */
  touch: number;
  back: number;
  spent: number;
  hand: number;
  /** From 0 to 1: on the ground, on their side. */
  down?: number;
  /** The left one is broken. */
  onePole?: boolean;
  /** From 0 to 1: how heavy their legs and arms are. */
  tired?: number;
  /** Over the line: one foot thrown forward, from 0 to 1. */
  lunge?: number;
  /** 0 for somebody who stands still. */
  going: number;
  /** From 0 (gliding) to 1 (all out). */
  effort: number;
  /** The way they race: from -1 (upright and easy) to 1 (low, forward and quick). */
  drive?: number;
  /** From 0 to 1: how upright, how tall, how wide their strokes are. */
  own: number;
  suit: Color;
  trim: Color;
  /** Over the suit: white, or yellow and red for the leaders; null when there is no number. */
  bib: Color | null;
  number: number;
  /** The flag above it. */
  nation?: string;
  /** What sets them apart, from 0 to 1, and whether it is a woman. */
  face: number;
  woman: boolean;
  /** Close enough to see their fingers. */
  close: boolean;
  /** At the flower ceremony, without skis and rifle: how high the flowers are, and how much the other hand waves. */
  flowers?: { up: number; wave: number };
  /** For a portrait: with empty hands, and the glasses off. */
  plain?: boolean;
}
type Pair = [Vec, Vec];
/** Where the joints are; pairs are left and right. */
interface Bones {
  hip: Vec; chest: Vec; neck: Vec; head: Vec;
  feet: Pair; knees: Pair; hands: Pair; elbows: Pair; grips: Pair; tips: Pair;
  /** Which way the skis point, and the face. */
  skis: Pair; look: Vec; across: Vec;
  /** To the right along the hips. */
  waist: Vec;
  butt: Vec; muzzle: Vec;
}
const BOOTS: Color[] = [[0.1, 0.115, 0.14], [0.86, 0.88, 0.9], [0.1, 0.115, 0.14], [0.75, 0.16, 0.14]];
const SOLE: Color = [0.05, 0.055, 0.07], DARK: Color = [0.1, 0.115, 0.14], WHITE: Color = [0.93, 0.94, 0.96];
const HEAD = 0.119;
/** How their suits are made; some have dark trousers, and white is never more than a stripe. */
const cuts = new Map<string, number>(), cutOf = (nation = "", [r, g, b]: Color): number => { let c = cuts.get(nation); if (c === undefined) { const x = hash(`${nation} suit`), pale = Math.min(r, g, b) > 0.8; cuts.set(nation, c = pale ? [0, 1, 3][Math.floor(3 * x)] : Math.floor(5 * x)); } return c; };
const THIGH = 0.45, SHANK = 0.44, UPPER = 0.29, FORE = 0.28, POLE = 1.4;
const mid = (a: Vec, b: Vec, k = 0.5): Vec => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const plus = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const size = (a: Vec) => Math.hypot(a[0], a[1], a[2]), unit = (a: Vec): Vec => { const l = size(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const ease = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const part = (x: number) => x - Math.floor(x);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** The smaller of the two, without a corner where they meet. */
const least = (a: number, b: number, soft: number) => { const h = Math.max(0, soft - Math.abs(a - b)); return Math.min(a, b) - h * h / (4 * soft); };
/** From `a` to `b`, leaving at the speed `va` and arriving at `vb`. */
const swung = (a: number, va: number, b: number, vb: number, r: number) => { const r2 = r * r, r3 = r2 * r; return (2 * r3 - 3 * r2 + 1) * a + (r3 - 2 * r2 + r) * va + (3 * r2 - 2 * r3) * b + (r3 - r2) * vb; };
const swing = (a: Vec, va: Vec, b: Vec, vb: Vec, r: number) => a.map((x, i) => swung(x, va[i], b[i], vb[i], r)) as Vec;
/** Up soon and down softly, from 0 to 1 and back. */
const hop = (r: number) => 10.9 * r ** 1.5 * (1 - r) ** 2;
/** No arm gets longer than it is; just before that it stretches ever more slowly. */
const within = (from: Vec, to: Vec, most: number): Vec => { const line = minus(to, from), long = size(line); return plus(from, line, least(long, most, 0.09) / (long || 1)); };

/** The knee or elbow between two joints, on the side it bends to. */
function bend(a: Vec, c: Vec, first: number, second: number, to: Vec): Vec {
  const line = minus(c, a), d = least(size(line), first + second - 0.002, 0.02), way = unit(line), along = (d * d + first * first - second * second) / (2 * d || 1), out = Math.sqrt(Math.max(0, first * first - along * along));
  const dot = to[0] * way[0] + to[1] * way[1] + to[2] * way[2], side = unit(plus(to, way, -dot));
  return plus(plus(a, way, along), side, out);
}

/** One arm of a double pole stroke; `q` runs from 0 (the poles go in) to 1, `push` is how much of that they stay in. The tip stays where it is in the snow while the body goes past it. */
function pole(q: number, push: number, way: number, at: number, next: number, shoulder: Vec, reach: number, low: number, high: number): { hand: Vec; tip: Vec } {
  const past = 1.22, sway = shoulder[0] - 0.185 * way;
  const planted = (g: number, middle = at): { hand: Vec; tip: Vec } => {
    const y = mix(high, low, Math.sin(Math.PI / 2 * least(1.3 * g, 1, 0.3))), x = sway + way * (0.2 + 0.03 * g), tipX = middle + way * 0.29, tall = Math.sqrt(POLE * POLE - (y - 0.02) ** 2 - (tipX - x) ** 2), z0 = reach - Math.sqrt(POLE * POLE - (high - 0.02) ** 2 - 0.01), tip: Vec = [tipX, 0.02, z0 - past * g];
    return { hand: within(shoulder, [x, y, tip[2] + tall], UPPER + FORE - 0.02), tip };
  };
  if (q < push) return planted(q / push);
  // They swing through close to the legs, and the tips trail behind them
  const r = (q - push) / (1 - push), a = planted(1), b = planted(0, next), dip = hop(r), E = 0.04, shaft = (o: { hand: Vec; tip: Vec }) => unit(minus(o.tip, o.hand));
  // They keep the speed they have when the poles come out, and are already on their way down when they go in again
  const speed = (1 - push) / push / E, a0 = planted(1 - E), b1 = planted(E, next), go = (x: Vec, y: Vec, k: number): Vec => minus(y, x).map((v) => v * speed * k) as Vec;
  const hand = swing(a.hand, go(a0.hand, a.hand, 0.6), b.hand, go(b.hand, b1.hand, 0.3), r), from = shaft(a), to = shaft(b), dir = swing(from, go(shaft(a0), from, 0.8), to, go(to, shaft(b1), 0.3), r);
  hand[1] -= 0.17 * dip;
  dir[1] += 0.24 * dip;
  let tip = plus(hand, unit(dir), POLE);
  if (tip[1] < 0.03) tip = plus(hand, unit([dir[0], (0.03 - hand[1]) / POLE * size(dir), dir[2]]), POLE);
  return { hand, tip };
}

/** Strokes in radians a second: long glides when it is fast, quick steps uphill. */
export const cadence = (speed: number, up: number, free: number, own: number): number => clamp(mix(mix(4.45, 5.7, up), 3.7, free * (1 - up)) + 0.14 * (speed - (up > 0.5 ? 3.5 : 6)), 3.2, 6.4) * (0.94 + 0.12 * own);

const bump = (x: number, middle: number, wide: number) => { const d = Math.abs(part(x - middle + 0.5) - 0.5); return d < wide ? 0.5 + 0.5 * Math.cos(Math.PI * d / wide) : 0; };
/**
 * Skating, or in a tuck downhill. x to the right, y up, z ahead. The right ski lands at 0 of a turn and
 * the left one half a turn later. A ski only glides along itself, so how far it points out follows
 * from the speed; the body moves from one ski onto the other.
 */
function skating(b: Body): Bones {
  const { up, tuck, free, grade } = { ...b, grade: b.spot.grade }, go = (1 - tuck) * b.going, t = b.stroke / (2 * Math.PI), h = part(2 * t), drive = b.drive ?? 0, heavy = (b.tired ?? 0) * (1 - tuck) * b.going, turn = 2 * Math.PI / b.beat, v = Math.max(2.6, b.speed), on = 0.55 + 0.05 * up;
  // The feet, seen from the middle of their line
  const wide = (0.53 + 0.05 * free) * (0.93 + 0.14 * b.own), first = -0.05 + 0.1 * up, sec = on * turn, open = clamp(Math.atan2(wide / sec, v - 0.34 / sec), 0.06, 0.42);
  const legs = [-1, 1].map((way) => {
    const u = part(t + (way > 0 ? 0 : 0.5)), still: Vec = [0.11 * way, 0.09, 0.05 - 0.04 * tuck];
    let foot: Vec, out = open, nose = 0;
    if (u < on) { const g = u / on; foot = [way * (first + wide * g), 0.09 + 0.035 * ease((g - 0.66) / 0.34), 0.15 - 0.12 * g - 0.22 * g ** 3]; }
    else {
      // Off the snow the leg swings on outwards and back, and is already gliding when it comes down again
      const r = (u - on) / (1 - on), k = ease(r), lift = hop(r), c = (1 - on) / on;
      foot = [way * swung(first + wide, wide * c, first, wide * c, r), 0.09 + 0.035 * (1 - k) + 0.085 * lift, swung(-0.19, -0.78 * c, 0.15, -0.12 * c, r)];
      out += 0.05 * lift;
      nose = 0.07 * lift - 0.1 * lift * (1 - r);
    }
    if (b.lunge) foot = mid(foot, way > 0 ? [0.12, 0.09, 0.62] : [-0.14, 0.11, -0.34], b.lunge);
    return { foot: mid(still, foot, go), ski: unit([Math.sin(way * out * go), nose * go, Math.cos(out * go)]) };
  });

  // The poles: with every ski on the flat, with every other one uphill
  // Over to the next ski quickly, and then they stay on it
  const rides = Math.sin(2 * Math.PI * t + (0.28 - 0.2 * up) * Math.sin(4 * Math.PI * t)), poling = clamp(1.22 / v, 0.15, 0.46), flatPush = Math.min(0.55, poling / (turn / 2)), climbPush = Math.min(0.5, poling / turn), PLANT = 0.4;
  const folds = mix(bump(h, PLANT + 0.75 * flatPush, 0.42) * (1 - free), bump(t, 0.75 * climbPush, 0.42), up) * go;
  const sway = (0.19 + 0.04 * b.own - 0.015 * up + 0.025 * heavy) * go, side = sway * rides, from = 0.9 * sway * Math.sin(2 * Math.PI * (t - part(h - PLANT) / 2)), tall = 0.858 + (0.052 - 0.012 * heavy) * Math.cos(2 * Math.PI * (h - 0.4)) * go - 0.03 * up * go - 0.022 * heavy - 0.02 * b.effort - 0.035 * drive - 0.18 * (b.lunge ?? 0) - 0.045 * folds - 0.05 * free * go;
  const lean0 = 0.45 + 0.1 * up * go + 0.13 * heavy + 0.3 * (b.lunge ?? 0) - 0.08 * b.own + 0.1 * b.effort + 0.19 * drive + 0.9 * clamp(grade, 0, 0.14) + 0.2 * free, lean = mix(mix(lean0 + 0.34 * folds, 1.2, tuck), 1.02 + 0.03 * Math.sin(b.stroke + 9 * b.own), b.spent), yaw = 0.75 * open * rides * go;
  const hip: Vec = [side, mix(mix(tall, 0.63 + 0.012 * rides, tuck), 0.8, b.spent), mix(mix(-0.06 - 0.06 * folds, -0.2, tuck), -0.17, b.spent)], waist = unit([Math.cos(yaw), (0.09 - 0.04 * free) * rides * go, -Math.sin(yaw)]), across = unit([Math.cos(0.8 * yaw), -(0.13 + 0.05 * heavy + 0.05 * up) * rides * go, -Math.sin(0.8 * yaw)]);
  // No leg is longer than it is
  for (const [i, { foot }] of legs.entries()) { const top = plus(hip, waist, i ? 0.09 : -0.09), flat = Math.hypot(top[0] - foot[0], top[2] - foot[2]); hip[1] = least(hip[1], foot[1] + Math.sqrt(Math.max(0.2, (THIGH + SHANK - 0.012) ** 2 - flat * flat)), 0.07); }
  const over = (0.24 + 0.1 * heavy) * side, chest: Vec = [hip[0] + over, hip[1] + 0.3 * Math.cos(lean), hip[2] + 0.3 * Math.sin(lean)], neck: Vec = [chest[0] + 0.5 * over, chest[1] + 0.24 * Math.cos(lean * 1.2), chest[2] + 0.24 * Math.sin(lean * 1.2)];
  const head: Vec = [neck[0] - (0.16 - 0.12 * heavy) * side, neck[1] + 0.135 - 0.03 * tuck - 0.015 * folds - 0.018 * heavy, neck[2] + 0.055 + 0.05 * tuck + 0.03 * heavy];
  const ahead = -0.06 + 0.3 * Math.sin(lean0) + 0.24 * Math.sin(1.2 * lean0) + 0.4, high = 0.85 + 0.3 * Math.cos(lean0) + 0.24 * Math.cos(1.2 * lean0) - 0.09;
  const knees = legs.map(({ foot, ski }, i) => bend(plus(hip, waist, i ? 0.09 : -0.09), foot, THIGH, SHANK, [ski[0] + (i ? 0.12 : -0.12), 0, 1]));
  const arms = [-1, 1].map((way, i) => {
    const shoulder = plus(plus(neck, across, 0.185 * way), [0, -0.05, -0.02]), flat = pole(part(h - PLANT), flatPush, way, from, -from, shoulder, ahead, hip[1] - 0.02, high);
    // Uphill the hand on the side of the first ski is higher
    const climb = up > 0 ? pole(part(t), climbPush, way, 0.05, 0.05, shoulder, ahead + 0.05 * way, hip[1] + 0.03, high + 0.05 * way) : flat, hand = mid(flat.hand, climb.hand, up), tip = mid(flat.tip, climb.tip, up);
    const rest = { hand: [neck[0] + 0.24 * way, neck[1] - 0.36, neck[2] + 0.26] as Vec, tip: [0.36 * way, 0.02, neck[2] - 0.1] as Vec }, low = { hand: [neck[0] + 0.1 * way, neck[1] - 0.13, neck[2] + 0.33] as Vec, tip: [neck[0] + 0.3 * way, hip[1] - 0.02, neck[2] - 1.05] as Vec };
    // Too fast for the poles: they stay under the arms, and the hands go along with the legs
    const swing = 0.07 * rides * way * go, kept = { hand: [neck[0] + 0.15 * way - 0.4 * side, neck[1] - 0.27 + 0.4 * Math.abs(swing), neck[2] + 0.3 - swing] as Vec, tip: [neck[0] + 0.33 * way, 0.42, neck[2] - 1.0] as Vec };
    const held = free * (1 - up);
    let h2 = mid(mid(rest.hand, mid(hand, kept.hand, held), b.going), low.hand, tuck);
    let t2 = mid(mid(rest.tip, mid(tip, kept.tip, held), b.going), low.tip, tuck);
    if (b.spent) { h2 = mid(h2, [knees[i][0] + 0.02 * way, knees[i][1] + 0.1, knees[i][2] + 0.04], b.spent); t2 = mid(t2, [knees[i][0] + 0.42 * way, 0.04, knees[i][2] - 0.75], b.spent); }
    // The pole hangs from the wrist while the hand is at the other one's back
    if (b.touch && way === b.hand) { h2 = mid(h2, [0.4 * way, 1.2, 0.74], b.touch); t2 = mid(t2, [0.62 * way, 0.25, -0.25], b.touch); }
    h2 = within(shoulder, h2, UPPER + FORE - 0.02);
    const behind = ease((shoulder[2] - h2[2] + 0.1) / 0.45); // then the elbow points up and out
    return { hand: h2, tip: plus(h2, unit(minus(t2, h2)), POLE), elbow: bend(shoulder, h2, UPPER, FORE, [(0.72 + 0.2 * behind) * way, -0.12 + 0.55 * behind, -0.6 + 0.45 * behind]) };
  });
  // Over the shoulder, with the chest a little open to that side
  const round = 2.1 * b.back * b.hand, open2 = 0.55 * b.back * b.hand;
  return {
    hip, chest, neck, head, waist, across: b.back ? unit([across[0] * Math.cos(open2), across[1], across[2] - Math.sin(open2)]) : across, look: b.back ? [Math.sin(round), -0.04, Math.cos(round)] : [Math.sin(0.35 * yaw), -0.12 * (1 - tuck) - 0.12 * folds - (0.3 + 0.1 * Math.sin(b.stroke / 2)) * heavy - 0.5 * b.spent, 1],
    feet: [legs[0].foot, legs[1].foot], skis: [legs[0].ski, legs[1].ski], knees: [knees[0], knees[1]],
    hands: [arms[0].hand, arms[1].hand], grips: [arms[0].hand, arms[1].hand], tips: [arms[0].tip, arms[1].tip], elbows: [arms[0].elbow, arms[1].elbow],
    butt: plus(hip, [0.15, -0.1, -0.175]), muzzle: plus(neck, [0.045, 0.24, -0.15]),
  };
}
/** On the stand, with flowers in the right hand. */
function honoured(b: Body): Bones {
  const { up, wave } = b.flowers!, t = b.stroke, sway = 0.012 * Math.sin(t * 0.7 + 9 * b.own), hip: Vec = [sway, 0.9, 0], chest: Vec = [0.5 * sway, 1.2, 0.01], neck: Vec = [0, 1.44, -0.01];
  const arm = (way: number, to: Vec): { hand: Vec; elbow: Vec } => {
    const shoulder: Vec = [0.175 * way, 1.395, -0.01], line = minus(to, shoulder), long = size(line), most = UPPER + FORE - 0.02, hand = long > most ? plus(shoulder, line, most / long) : to;
    return { hand, elbow: bend(shoulder, hand, UPPER, FORE, [way, -0.4, -0.5]) };
  };
  const high = Math.sin(t * 2.2) * 0.025 * up, right = arm(1, b.plain ? [0.25, 0.86, 0.06] : mid([0.13, 1.14, 0.27], [0.36, 1.9 + high, 0.12], up)), left = arm(-1, mid([-0.25, 0.86, 0.06], [-0.36 + 0.09 * Math.sin(t * 3.4), 1.86, 0.1], wave));
  return {
    hip, chest, neck, head: [-0.4 * sway, 1.575, 0.03], look: unit([0.3 * Math.sin(0.55 * t + 20 * b.own), 0.03 + 0.1 * up, 1]), across: [1, 0, 0], waist: [1, 0, 0],
    feet: [[-0.13, 0.09, 0], [0.13, 0.09, 0]], knees: [[-0.12, 0.5, 0.03], [0.12, 0.5, 0.03]], skis: [unit([-0.2, 0, 1]), unit([0.2, 0, 1])],
    hands: [left.hand, right.hand], elbows: [left.elbow, right.elbow], grips: [left.hand, right.hand], tips: [left.hand, right.hand], butt: hip, muzzle: neck,
  };
}
const ROSES: [Color, Color][] = [[[0.86, 0.16, 0.22], [0.66, 0.08, 0.14]], [[0.97, 0.56, 0.62], [0.9, 0.38, 0.47]]], DAISY: Color = [0.98, 0.98, 0.96], HEART: Color = [0.97, 0.75, 0.16], PAPER: Color = [0.95, 0.93, 0.87], RIBBON: Color = [0.8, 0.13, 0.18];
const LEAVES: Color[] = [[0.2, 0.42, 0.2], [0.29, 0.52, 0.25], [0.38, 0.58, 0.33]];
/** A bouquet, from the hand upwards: roses and daisies in a dome over their leaves, wrapped in paper with a ribbon. */
function bouquet(hand: Vec, r: Vec, ahead: Vec, seed: number, out: Shapes): void {
  const way = unit(plus(plus([0, 1, 0], ahead, 0.4), r, 0.15)), u = unit(cross(way, ahead)), v = cross(u, way);
  /** `d` along the stalks, and `x` out from the middle in the direction `a`. */
  const at = (d: number, x = 0, a = 0): Vec => plus(plus(plus(hand, way, d), u, x * Math.cos(a)), v, x * Math.sin(a));
  out.add(at(-0.13), at(-0.06), 0.017, 0.017, LEAVES[0], 0.9);
  out.add(at(-0.09), at(0.1), 0.021, 0.021, PAPER, 4);
  out.add(at(-0.012), at(0.014), 0.043, 0.043, RIBBON, 1.12);
  for (const a of [-0.35, 0.35]) out.add(at(0, 0.042, Math.PI / 2 + a), plus(at(-0.1, 0.06, Math.PI / 2 + 1.6 * a), [0, -0.01, 0]), 0.011, 0.004, RIBBON, 0.8);
  for (let i = 0; i < 11; i++) { const a = i * 0.571 + seed, far = 0.142 + 0.014 * (i % 3); out.add(at(0.088, 0.05, a), at(0.15 + 0.03 * (i % 2), far, a), 0.026, 0.026, LEAVES[i % 3], 0.1); }
  // One in the middle and two rings around it
  for (let i = 0; i < 14; i++) {
    const ring = i === 0 ? 0 : i < 6 ? 1 : 2, a = ring === 1 ? i * 1.257 + seed : i * 0.785 + 0.3 + seed, x = [0, 0.052, 0.096][ring], p = at([0.178, 0.165, 0.128][ring], x, a), face = unit(plus(way, minus(at(0, 1, a), hand), [0, 0.45, 1][ring]));
    if (i % 2) { // a daisy, open to all sides
      const s = unit(cross(face, r)), w = cross(face, s);
      for (let k = 0; k < 8; k++) { const b = k * Math.PI / 4, side = plus(plus([0, 0, 0], s, Math.cos(b)), w, Math.sin(b)); out.add(plus(p, side, 0.006), plus(plus(p, side, 0.033), face, 0.004), 0.0095, 0.0095, DAISY, 0.75); }
      out.add(p, plus(p, face, 0.013), 0.0125, 0.0125, HEART, 0.7);
    } else { // a rose: open petals around a darker heart
      const [petal, deep] = ROSES[(i / 2) % 2], s = unit(cross(face, r)), w = cross(face, s);
      out.add(plus(p, face, -0.018), p, 0.012, 0.012, LEAVES[0], 1.6);
      for (let k = 0; k < 5; k++) { const b = k * 1.257 + i, side = plus(plus([0, 0, 0], s, Math.cos(b)), w, Math.sin(b)); out.add(plus(p, side, 0.008), plus(plus(p, side, 0.024), face, 0.011), 0.0145, 0.0145, petal, 0.9); }
      out.add(plus(p, face, 0.004), plus(p, face, 0.014), 0.0165, 0.0165, deep, 0.8);
      out.add(plus(p, face, 0.014), plus(p, face, 0.02), 0.008, 0.008, petal, 0.7);
    }
  }
}
/** Shooting, seen with z to the targets. The poles lie beside them. */
function shooting(b: Body): Bones {
  const back = -0.035 * b.kick, out = 0.09 * b.bolt, laid: Pick<Bones, "grips" | "tips"> = { grips: [[0.6, 0.03, -0.25], [0.67, 0.03, -0.31]], tips: [[0.63, 0.02, -1.65], [0.76, 0.02, -1.7]] };
  if (b.pose === "prone") {
    const hip: Vec = [-0.14, 0.15, -0.74], chest: Vec = [-0.03, 0.23, -0.36 + back], neck: Vec = [0.02, 0.33, -0.1 + back], feet: Pair = [[-0.72, 0.1, -1.4], [0.4, 0.1, -1.5]];
    return {
      ...laid, hip, chest, neck, head: [0.05, 0.435, 0.02 + back], look: [0, -0.1, 1], across: [1, 0, 0], waist: [1, 0, 0],
      feet, skis: [unit([-0.5, 0, -0.87]), unit([0.5, 0, -0.87])], knees: [[-0.43, 0.1, -1.08], [0.14, 0.1, -1.13]],
      hands: [[0.02, 0.3, 0.42 + back], [0.1 + out, 0.33 + 0.5 * out, 0.13 + back - 0.6 * out]], elbows: [[-0.1, 0.05, 0.22], [0.32, 0.06, 0.02]], butt: [0.09, 0.36, -0.06 + back], muzzle: [0.05, 0.4, 0.99 + back],
    };
  }
  // Side on, with the elbow on the hip, and the skis the way they came
  const hip: Vec = [0.02, 0.92, 0.03], chest: Vec = [-0.05, 1.2, 0.0], neck: Vec = [-0.09, 1.42, -0.03 + back];
  const bones: Bones = {
    // Behind them, clear of the skis
    grips: [[0.42, 0.03, -0.62], [0.5, 0.03, -0.7]], tips: [[-0.95, 0.02, -0.72], [-0.88, 0.02, -0.86]], hip, chest, neck, head: [-0.05, 1.555, 0.045 + back], look: [0.15, -0.05, 1], across: [0.25, 0, -1], waist: [0.25, 0, -1],
    feet: [[0.02, 0.09, 0.21], [0, 0.09, -0.19]], skis: [[1, 0, 0.04], [1, 0, -0.06]], knees: [[0.06, 0.5, 0.17], [0.05, 0.5, -0.15]],
    hands: [[0.04, 1.34, 0.32 + back], [0.06 + out, 1.4 + 0.5 * out, 0.04 + back - 0.6 * out]], elbows: [[0.0, 1.08, 0.17], [0.1, 1.36, -0.27]], butt: [0.03, 1.43, -0.15 + back], muzzle: [0.02, 1.47, 0.9 + back],
  };
  return b.facing > 0 ? mirrored(bones) : bones;
}
/** Turned from the line they look along: how a rifle hangs on a back, and where a hand is. */
const beside = (from: Vec, right: Vec, [x, y, z]: Vec): Vec => [from[0] + right[0] * x - right[2] * z, from[1] + y, from[2] + right[2] * x + right[0] * z];
/** One of the poses on the way to the mat. `ahead`: where the body points; without a rifle it is on the back. */
function onTheWay(ahead: [number, number], hip: Vec, chest: Vec, neck: Vec, look: Vec, feet: Pair, skis: Pair, hands: Pair, rifle?: Pair): Bones {
  const [ax, az] = unit([ahead[0], ahead[1], 0]), right: Vec = [az, 0, -ax], low = hip[1] < 0.6 ? -0.5 : 0;
  const arm = (i: 0 | 1) => { const way = i ? 1 : -1; return bend(plus(plus(neck, right, 0.158 * way), [0, -0.052, 0]), hands[i], UPPER, FORE, beside([0, 0, 0], right, [0.7 * way, -0.6, -0.35])); };
  const leg = (i: 0 | 1) => { const way = i ? 1 : -1; return bend(plus(hip, right, 0.078 * way), feet[i], THIGH, SHANK, beside([0, 0, 0], right, [0.12 * way, low, 1])); };
  return {
    hip, chest, neck, head: beside(plus(neck, [0, 0.135, 0]), right, [0, 0, 0.055]), look: unit(look), across: right, waist: right, feet, skis: [unit(skis[0]), unit(skis[1])], hands, elbows: [arm(0), arm(1)], knees: [leg(0), leg(1)],
    grips: hands, tips: [[0, 0, 0], [0, 0, 0]], butt: rifle?.[0] ?? beside(hip, right, [0.15, -0.1, -0.175]), muzzle: rifle?.[1] ?? beside(neck, right, [0.045, 0.24, -0.15]),
  };
}
/** When they are in each of the poses, and when the poles fall. */
const STEPS = { prone: { at: [0, 0.2, 0.4, 0.58, 0.78, 1], drop: 0.34 }, stand: { at: [0, 0.27, 0.48, 0.67, 0.86, 1], drop: 0.3 } };
/** Onto the mat: the poles go to the ground, the rifle comes off the back, and they get down on their knees and then on the elbows, or turn the shoulder to the target. */
function steps(b: Body, last: Bones): Bones[] {
  const f = -b.facing;
  if (b.pose === "prone") return [
    // Their skis step around until they point at the targets
    onTheWay([0.7 * f, 0.7], [0, 0.88, -0.26], [0.05 * f, 1.16, -0.2], [0.1 * f, 1.38, -0.12], [0.3 * f, -0.35, 1], [[-0.12, 0.09, -0.3 + 0.12 * f], [0.12, 0.09, -0.3 - 0.12 * f]], [[0.7 * f - 0.07, 0, 0.7 + 0.07 * f], [0.7 * f + 0.07, 0, 0.7 - 0.07 * f]], [[-0.26, 0.92, 0.08], [0.32, 0.9, 0.08]]),
    onTheWay([0, 1], [0, 0.66, -0.68], [0.01, 0.9, -0.5], [0.03, 1.08, -0.33], [0.1, -0.7, 1], [[-0.25, 0.09, -0.62], [0.25, 0.09, -0.62]], [[-0.25, 0, 0.97], [0.25, 0, 0.97]], [[-0.16, 0.62, 0.02], [0.33, 0.68, -0.3]]),
    onTheWay([0, 1], [-0.04, 0.47, -0.86], [-0.02, 0.75, -0.74], [0, 0.97, -0.62], [0.05, -0.3, 1], [[-0.5, 0.12, -1.1], [0.42, 0.12, -1.1]], [[-0.6, 0, 0.8], [0.6, 0, 0.8]], [[0.05, 0.8, -0.24], [0.25, 0.74, -0.5]], [[0.26, 0.6, -0.66], [0.13, 1.3, 0.08]]),
    onTheWay([0, 1], [-0.1, 0.36, -0.88], [-0.04, 0.38, -0.55], [0, 0.46, -0.26], [0, -0.15, 1], [[-0.65, 0.1, -1.24], [0.36, 0.1, -1.52]], [[-1, 0, -0.1], [1, 0, -0.1]], [[0.01, 0.22, 0.3], [0.16, 0.33, 0.0]], [[0.11, 0.42, -0.2], [0.07, 0.5, 0.84]]),
    last,
  ];
  const feet: Pair = [[0.02, 0.09, 0.21], [0, 0.09, -0.19]], skis: Pair = [[1, 0, 0.04], [1, 0, -0.06]], all = [
    onTheWay([1, 0], [-0.07, 0.83, 0], [0.06, 1.08, 0], [0.19, 1.27, 0], [1, -0.8, 0.1], feet, skis, [[0.48, 0.74, 0.2], [0.5, 0.7, -0.2]]),
    onTheWay([1, 0.1], [0, 0.94, 0], [-0.01, 1.18, 0], [0.01, 1.41, 0], [1, -0.1, 0.5], feet, skis, [[0.3, 1.1, 0.16], [-0.06, 1.12, -0.34]]),
    onTheWay([1, 0.2], [0.01, 0.95, 0.02], [-0.02, 1.2, 0], [-0.03, 1.42, -0.02], [0.6, -0.15, 1], feet, skis, [[0.36, 1.28, 0.06], [0.16, 1.12, -0.3]], [[0.04, 1.0, -0.36], [0.36, 1.86, 0.02]]),
    onTheWay([1, 0.25], [0.02, 0.94, 0.03], [-0.05, 1.2, 0], [-0.08, 1.42, -0.02], [0.2, -0.05, 1], feet, skis, [[0.07, 1.4, 0.3], [0.1, 1.35, 0.02]], [[0.05, 1.34, -0.17], [0.1, 1.72, 0.78]]),
  ];
  return [...b.facing > 0 ? all.map(mirrored) : all, last];
}
/** On the way there, or up again: `from` is how they ski. */
function mounting(b: Body, from: Bones): Bones {
  const last = shooting(b), { at, drop } = STEPS[b.pose as "prone" | "stand"], poses = [from, ...steps(b, last).map((x) => placed(b, x, true))], k = b.ready, i = clamp(at.findIndex((x) => x > k) - 1, 0, at.length - 2), long = at[i + 1] - at[i], r = (k - at[i]) / long;
  // Through every pose without a stop
  const go = (get: (x: Bones) => Vec): Vec => {
    const speed = (n: number): Vec => n < 1 || n > at.length - 2 ? [0, 0, 0] : minus(get(poses[n + 1]), get(poses[n - 1])).map((v) => 0.8 * v * long / (at[n + 1] - at[n - 1])) as Vec;
    return swing(get(poses[i]), speed(i), get(poses[i + 1]), speed(i + 1), r);
  };
  const out = { ...from }, pair = (key: typeof PAIRS[number] | "skis"): Pair => [go((x) => x[key][0]), go((x) => x[key][1])];
  for (const x of VECS) out[x] = go((p) => p[x]);
  Object.assign(out, { look: unit(go((x) => x.look)), across: unit(go((x) => x.across)), waist: unit(go((x) => x.waist)), feet: pair("feet"), hands: pair("hands"), skis: pair("skis").map(unit) });
  // One ski after the other
  if (b.pose === "prone") for (const n of [0, 1] as const) { const [a, c] = n ? [0.15, 0.3] : [0.03, 0.18]; if (k > a && k < c) out.feet[n][1] += 0.07 * Math.sin(Math.PI * (k - a) / (c - a)); }
  const joint = (key: "knees" | "elbows", n: 0 | 1, a: Vec, c: Vec, first: number, second: number) => { const hint = go((x) => key === "knees" ? minus(x.knees[n], mid(x.hip, x.feet[n])) : minus(x.elbows[n], mid(x.neck, x.hands[n]))); return mid(bend(a, c, first, second, unit(hint)), go((x) => x[key][n]), i === 0 ? 1 - ease(r) : i === at.length - 2 ? ease(r) : 0); };
  out.knees = [0, 1].map((n) => joint("knees", n as 0 | 1, plus(out.hip, out.waist, n ? 0.078 : -0.078), out.feet[n], THIGH, SHANK)) as Pair;
  out.elbows = [0, 1].map((n) => joint("elbows", n as 0 | 1, plus(plus(out.neck, out.across, n ? 0.158 : -0.158), [0, -0.052, 0]), out.hands[n], UPPER, FORE)) as Pair;
  // The poles hang from the hands until they are let go
  const fall = clamp((k - drop) / 0.1, 0, 1) ** 2, { grips, tips } = poses[poses.length - 1], turn = ease(k / drop);
  out.grips = [0, 1].map((n) => mid(out.hands[n], grips[n], fall)) as Pair;
  out.tips = [0, 1].map((n) => { const hangs = plus(out.hands[n], unit(minus(mid(from.tips[n], tips[n], 0.55 * turn), out.hands[n])), POLE); hangs[1] = Math.max(hangs[1], b.spot.p[1] + 0.03); return mid(hangs, tips[n], fall); }) as Pair;
  return out;
}
/** The same the other way round: what the left hand did, the right one does. */
function mirrored(b: Bones): Bones {
  const out = { ...b }, m = ([x, y, z]: Vec): Vec => [-x, y, z];
  for (const k of VECS) out[k] = m(b[k]);
  for (const k of [...PAIRS, "skis"] as const) out[k] = [m(b[k][1]), m(b[k][0])];
  return Object.assign(out, { look: m(b.look), across: [b.across[0], -b.across[1], -b.across[2]] as Vec, waist: [b.waist[0], -b.waist[1], -b.waist[2]] as Vec });
}
const VECS = ["hip", "chest", "neck", "head", "butt", "muzzle"] as const, PAIRS = ["feet", "knees", "hands", "elbows", "grips", "tips"] as const;
/** From where a pose is drawn into the world. */
function placed(b: Body, bones: Bones, turned: boolean): Bones {
  const { p, fx, fz, grade } = b.spot, ax = turned ? -fz * b.facing : fx, az = turned ? fx * b.facing : fz, slope = turned ? 0 : grade, roll = turned ? 0 : b.lean, tall = 0.95 + 0.09 * b.own;
  // Over onto the hip, away from the middle of the track
  const over = turned ? 0 : 1.42 * (b.down ?? 0) * (b.own < 0.5 ? -1 : 1), co = Math.cos(over), si = Math.sin(over);
  const at = ([a, h, z]: Vec): Vec => { const x0 = over ? a * co + h * si : a, y = over ? Math.max(0.04, h * co - a * si + 0.13 * Math.abs(si)) : h, x = x0 + roll * y; return [p[0] + (ax * z - az * x) * tall, p[1] + (y + slope * z) * tall, p[2] + (az * z + ax * x) * tall]; }, way = ([a, h, z]: Vec): Vec => { const x = a * co + h * si, y = h * co - a * si; return unit([ax * z - az * x, y + slope * z, az * z + ax * x]); };
  const out = { ...bones };
  for (const k of VECS) out[k] = at(bones[k]);
  for (const k of PAIRS) out[k] = [at(bones[k][0]), at(bones[k][1])];
  return Object.assign(out, { skis: [way(bones.skis[0]), way(bones.skis[1])], look: way(bones.look), across: way(bones.across), waist: way(bones.waist) });
}
const SKINS: Color[] = [[0.87, 0.67, 0.55], [0.91, 0.73, 0.62], [0.82, 0.6, 0.47], [0.89, 0.7, 0.57]], HAIRS: Color[] = [[0.29, 0.2, 0.13], [0.55, 0.4, 0.22], [0.17, 0.13, 0.11], [0.78, 0.63, 0.38], [0.42, 0.22, 0.12]];
const LENSES: Color[] = [[0.09, 0.11, 0.17], [0.55, 0.23, 0.09], [0.1, 0.3, 0.48], [0.36, 0.14, 0.42]], STOCKS: Color[] = [[0.47, 0.31, 0.2], [0.14, 0.15, 0.17], [0.6, 0.42, 0.26], [0.78, 0.79, 0.81]];
const pick = <T>(all: T[], x: number, turn: number): T => all[Math.floor(x * turn * 97) % all.length];

// The strokes of a digit, as on a clock: left and right, bottom and top, from -1 to 1
const STROKES = [[-1, 1, 1, 1], [1, 1, 1, 0], [1, 0, 1, -1], [-1, -1, 1, -1], [-1, 0, -1, -1], [-1, 1, -1, 0], [-1, 0, 1, 0]], DIGITS = ["012345", "12", "01643", "01236", "5612", "05623", "056234", "012", "0123456", "012356"];
/** A number on cloth: `u` is the way it is read, `v` up, `n` out of the cloth, `high` half its height in metres; the cloth is round with radius `bow`. */
export function digits(value: number, at: Vec, u: Vec, v: Vec, n: Vec, high: number, bow: number, color: Color, out: Shapes): void {
  const text = String(value), wide = high * 0.5, step = high * (text.length > 2 ? 1.36 : 1.5), thick = high * 0.17;
  [...text].forEach((d, i) => {
    const x0 = (i - (text.length - 1) / 2) * step, spot = (x: number, y: number): Vec => { const a = (x0 + x * wide) / bow; return plus(plus(plus(at, u, bow * Math.sin(a)), n, bow * (Math.cos(a) - 1)), v, y * high); };
    for (const k of DIGITS[+d]) { const [x, y, x2, y2] = STROKES[+k]; out.add(spot(x, y), spot(x2, y2), thick, thick, color); }
  });
}
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** For the snow in the air: where the poles and the edges are, and the face for the breath. */
export interface Touch { feet: Pair; tips: Pair; head: Vec; look: Vec }

/** Skis, poles, boots and the rifle go to `out`, the body to `figures`. `print`: where a number is on the sheet. */
export function biathlete(b: Body, out: Shapes, figures: Figures, print: (value: number, nation: string) => number): Touch {
  const skis = () => placed(b, skating(b), false), j = b.flowers ? placed(b, honoured(b), false) : b.pose === "ski" ? skis() : b.ready >= 1 ? placed(b, shooting(b), true) : b.ready <= 0 ? skis() : mounting(b, skis());
  const { suit, trim } = b, up: Vec = [0, 1, 0], { across: r, look } = j, cut = cutOf(b.nation, trim), legs = mixed(suit, DARK, cut === 1 || cut === 4 ? 0.8 : 0.18), boots = pick(BOOTS, b.face, 3), slim = b.woman ? 0.93 : 1;
  const stick = (a: Vec, c: Vec, thick: number, color: Color, end = 1, high = thick) => out.add(a, c, thick, high, color, end);
  for (const i of [0, 1] as const) {
    const way = i ? 1 : -1, top = plus(j.hip, j.waist, 0.078 * way), knee = j.knees[i], foot = j.feet[i], ski = j.skis[i], side = (v: Vec): Vec => [v[0] * way, v[1] * way, v[2] * way];
    figures.limb(b.close, plus(top, up, 0.03), knee, plus(foot, up, 0.0), side(j.waist), [0.1 * slim, 0.06, 0.042], 0.021, legs, trim, legs, cut);
    // Boot and ski
    const heel = plus(foot, ski, -0.06), toe = plus(foot, ski, 0.175);
    if (b.close) {
      figures.limb(true, plus(foot, unit(minus(knee, foot)), 0.135), [heel[0], heel[1] - 0.014, heel[2]], [toe[0], toe[1] - 0.034, toe[2]], side(j.waist), [0.053, 0.053, 0.037], 0.006, boots, trim, SOLE, 5);
      if (!b.flowers) stick([toe[0], toe[1] - 0.06, toe[2]], plus([foot[0], foot[1] - 0.06, foot[2]], ski, 0.02), 0.027, SOLE, 1, 0.012); // the binding
    } else stick([heel[0], heel[1] - 0.012, heel[2]], [toe[0], toe[1] - 0.032, toe[2]], 0.058, boots, 0.82, 0.054);
    const low: Vec = [foot[0], foot[1] - 0.068, foot[2]], tail = plus(low, ski, -0.74), tip = plus(low, ski, 0.92), nose = plus(plus(low, ski, 1.1), up, 0.085);
    if (b.flowers) { /* the skis are with the coaches */ }
    else if (!b.close) stick(tail, tip, 0.034, mixed(trim, DARK, 0.4), 1, 0.013);
    else {
      stick(tail, plus(low, ski, -0.28), 0.031, trim, 1, 0.013);
      stick(plus(low, ski, -0.28), plus(low, ski, 0.42), 0.032, DARK, 1, 0.015);
      stick(plus(low, ski, 0.42), tip, 0.031, WHITE, 1, 0.013);
      stick(tip, nose, 0.03, trim, 0.7, 0.012);
    }
    // Arm and glove
    const shoulder = plus(plus(j.neck, r, 0.158 * slim * way), up, -0.052), elbow = j.elbows[i], hand = j.hands[i], fore = unit(minus(hand, elbow)), out2 = unit(plus(side(r), up, 0.35));
    figures.limb(b.close, shoulder, elbow, hand, out2, [0.07 * slim, 0.05, 0.034], 0.009, suit, trim, DARK, cut);
    // The fingers close around the pole or the stock
    if (b.close) { const along = unit(minus(j.tips[i], j.grips[i])), curl = b.plain ? fore : unit(plus(fore, along, b.pose === "ski" && !b.flowers ? 0.9 : 0)); figures.limb(true, plus(hand, fore, -0.065), plus(hand, fore, -0.005), plus(hand, curl, 0.062), out2, [0.037, 0.047, 0.036], 0.008, DARK, trim, DARK, 6); }
    else stick(plus(hand, fore, -0.035), plus(hand, fore, 0.045), 0.05, DARK, 1.04, 0.047);
    if (b.flowers || (b.onePole && !i && b.pose === "ski")) continue;
    const grip = j.grips[i], end = j.tips[i], shaft = unit(minus(grip, end));
    stick(grip, end, 0.0125, i ? DARK : [0.16, 0.17, 0.2], 0.75);
    if (b.close) { stick(plus(grip, shaft, 0.05), mid(grip, end, 0.08), 0.021, WHITE); stick(mid(grip, end, 0.955), mid(grip, end, 0.975), 0.036, trim); }
  }
  // Hips, belly and chest are one piece, with the bib printed on it
  const v = unit(minus(j.neck, j.hip));
  figures.torso(b.close, plus(j.hip, v, -0.085), j.chest, plus(j.neck, v, 0.03), j.waist, r, slim, b.bib, suit, trim, b.bib && b.close ? print(b.number, b.nation ?? "") : -1, cut);
  const face: Face = { skin: pick(SKINS, b.face, 1), hair: pick(HAIRS, b.face, 2), hat: suit, trim, lens: pick(LENSES, b.face, 5), band: (b.face * 53) % 1 < 0.42, glasses: b.plain ? 0 : b.pose === "ski" || b.ready < 0.6 ? 1 : 0 };
  // The head is larger than life
  const crown = unit(plus(up, look, -0.12)), h = plus(plus(j.head, up, 0.026), look, 0.006), side = unit([look[2], 0, -look[0]]);
  stick(plus(j.neck, v, -0.02), plus(h, crown, -0.05), 0.054, face.skin);
  if (b.close) stick(plus(j.neck, v, 0.012), plus(j.neck, v, 0.035), 0.07, suit, 0.94);
  figures.skull(b.close, h, crown, look, HEAD, face);
  if (b.close) {
    stick(plus(plus(h, look, 0.96 * HEAD), crown, -0.2 * HEAD), plus(plus(h, look, 1.06 * HEAD), crown, -0.24 * HEAD), 0.0175, mixed(face.skin, [0.9, 0.45, 0.4], 0.22));
    for (const w of [-1, 1]) stick(plus(plus(h, side, 0.9 * HEAD * w), crown, -0.1 * HEAD), plus(plus(h, side, 0.92 * HEAD * w), crown, -0.22 * HEAD), 0.021, face.skin);
    if (b.woman) { const swing = 0.05 * Math.sin(b.stroke) * b.going, a = plus(plus(h, look, -1.02 * HEAD), crown, -0.01), c = plus(plus(plus(a, up, -0.11), look, -0.05), side, swing); stick(a, plus(a, look, -0.012), 0.026, trim); stick(a, c, 0.037, face.hair, 1.1); stick(c, plus(plus(c, up, -0.11), side, swing), 0.04, face.hair, 0.3); }
    else if (!face.band && b.face > 0.6) stick(plus(h, crown, 1.16 * HEAD), plus(h, crown, 1.2 * HEAD), 0.03, WHITE);
  }
  if (b.flowers && !b.plain) {
    bouquet(j.hands[1], r, [b.spot.fx, 0, b.spot.fz], b.face, out);
    return { feet: j.feet, tips: j.tips, head: h, look };
  }
  if (b.plain) return { feet: j.feet, tips: j.tips, head: h, look };
  // The rifle, on the back or at the shoulder; it is always as long
  const line = unit(minus(j.muzzle, j.butt)), on = (d: number, x = 0): Vec => plus(plus(j.butt, line, d), up, x), stock = pick(STOCKS, b.face, 7);
  stick(on(0), on(0.2, -0.012), 0.027, stock, 0.85, 0.058);
  stick(on(0.2, -0.012), on(0.52, 0), 0.029, stock, 0.8, 0.037);
  stick(on(0.32, 0.03), on(1.03, 0.03), 0.0145, DARK);
  if (b.close) { stick(on(0.98, 0.03), on(1.05, 0.03), 0.022, DARK); stick(on(0.34, 0.062), on(0.39, 0.062), 0.019, DARK); stick(on(0.36, -0.06), on(0.5, -0.05), 0.02, DARK);
    stick(on(-0.015), on(0.005), 0.029, DARK, 1, 0.064); // the butt plate
    for (const d of [0.42, 0.47]) stick(on(d, -0.038), on(d + 0.022, -0.038), 0.032, trim, 1, 0.018); // spare magazines
    // The straps over both shoulders
    if (b.pose === "ski" || b.ready < 0.5) { const n = unit(cross(v, r)); for (const w of [-1, 1]) { const over = plus(plus(plus(j.neck, r, 0.098 * w), v, -0.012), n, 0.035), low = plus(plus(plus(j.chest, r, 0.152 * w), v, 0.02), n, 0.075); stick(over, plus(plus(mid(over, low), n, 0.036), r, 0.012 * w), 0.016, DARK, 1, 0.012); stick(plus(plus(mid(over, low), n, 0.036), r, 0.012 * w), low, 0.016, DARK, 1, 0.012); } }
  }
  return { feet: j.feet, tips: j.tips, head: h, look };
}
