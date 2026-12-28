// A biathlete made of joints, so that they look right from everywhere: skating, in a tuck,
// lying on the mat or standing on it.
import { clamp } from "../../core/util.ts";
import type { Spot, Vec } from "./course.ts";
import { type Color, type Shapes } from "./draw.ts";

export type Pose = "ski" | "prone" | "stand";
export interface Body {
  spot: Spot;
  pose: Pose;
  /** Which way they look on the mat: 1 to the right of the track, -1 to the left. */
  facing: number;
  /** Where they are in a stroke: one for the left leg and one for the right make a turn of 2 pi. */
  stroke: number;
  /** From 0 (gliding) to 1 (all out). */
  effort: number;
  suit: Color;
  trim: Color;
  /** Leaders wear a bib over it. */
  bib: Color | null;
}
const SKIN: Color = [0.86, 0.66, 0.53], DARK: Color = [0.09, 0.11, 0.14], WOOD: Color = [0.42, 0.29, 0.2], SHADOW: Color = [0.3, 0.42, 0.62];
const mid = (a: Vec, b: Vec, k = 0.5): Vec => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Adds them to `out`, and their shadow to `shade` where the sun is out. */
export function biathlete(b: Body, out: Shapes, shade: Shapes | null, sun: Vec): void {
  const { p, fx, fz, grade } = b.spot, turned = b.pose !== "ski", ax = turned ? -fz * b.facing : fx, az = turned ? fx * b.facing : fz, slope = turned ? 0 : grade;
  // x to the right, y up, z ahead
  const world = ([x, y, z]: Vec): Vec => [p[0] - az * x + ax * z, p[1] + y + slope * z, p[2] + ax * x + az * z];
  const floor = (q: Vec) => p[1] + slope * ((q[0] - p[0]) * ax + (q[2] - p[2]) * az) + 0.035;
  const stick = (a: Vec, c: Vec, r: number, color: Color, high = r) => {
    const from = world(a), to = world(c);
    out.add(from, to, r, high, color);
    if (!shade) return;
    const fall = (q: Vec): Vec => { const f = Math.max(0, q[1] - floor(q)) / sun[1]; return [q[0] - sun[0] * f, 0, q[2] - sun[2] * f]; }, u = fall(from), v = fall(to);
    u[1] = floor(u);
    v[1] = floor(v);
    shade.add(u, v, r, 0.004, SHADOW, 0.42);
  };
  const { suit, trim } = b, chest = b.bib ?? suit;
  const rifle = (butt: Vec, muzzle: Vec) => {
    stick(butt, mid(butt, muzzle, 0.42), 0.034, WOOD, 0.05);
    stick(mid(butt, muzzle, 0.4), muzzle, 0.014, DARK);
  };
  const head = (at: Vec, look: Vec) => {
    stick(at, [at[0], at[1] + 0.05, at[2]], 0.1, SKIN);
    stick([at[0], at[1] + 0.075, at[2] - 0.015], [at[0], at[1] + 0.1, at[2] - 0.02], 0.104, trim);
    stick([at[0] - 0.05, at[1] + 0.04, at[2] + 0.085 * look[2]], [at[0] + 0.05, at[1] + 0.04, at[2] + 0.085 * look[2]], 0.032, DARK);
  };
  const limb = (a: Vec, bend: Vec, c: Vec, r: number, color: Color) => { stick(a, bend, r, color); stick(bend, c, r * 0.82, color === b.suit && r < 0.07 ? b.trim : color); };

  if (b.pose === "prone") {
    const flat = 0.17;
    for (const way of [-1, 1]) {
      limb([0.1 * way - 0.1, flat, -0.75], [0.2 * way - 0.16, flat * 0.7, -1.15], [0.3 * way - 0.22, 0.09, -1.55], 0.085, suit);
      stick([0.4 * way - 0.25, 0.04, -1.2], [0.62 * way - 0.3, 0.04, -2.6], 0.035, DARK, 0.012);
    }
    stick([-0.08, flat + 0.02, -0.7], [0, 0.32, -0.12], 0.16, chest);
    limb([0.17, 0.32, -0.12], [0.28, 0.08, 0.18], [0.07, 0.3, 0.28], 0.055, suit);
    limb([-0.17, 0.32, -0.12], [-0.16, 0.08, 0.32], [0, 0.29, 0.5], 0.055, suit);
    head([0.02, 0.4, 0.1], [0, 0, 1]);
    rifle([0.07, 0.36, 0.02], [0.02, 0.37, 1.1]);
    return;
  }
  if (b.pose === "stand") {
    for (const way of [-1, 1]) {
      limb([0.05, 0.95, 0.1 * way], [0.03, 0.5, 0.17 * way], [0, 0.07, 0.22 * way], 0.085, suit);
      stick([-0.75, 0.04, 0.22 * way], [0.95, 0.04, 0.22 * way], 0.035, DARK, 0.012);
    }
    stick([0.05, 0.98, 0], [-0.03, 1.36, -0.02], 0.15, chest);
    limb([-0.02, 1.4, -0.16], [0.02, 1.27, -0.28], [0, 1.45, 0.04], 0.055, suit);
    limb([-0.02, 1.38, 0.15], [0.06, 1.13, 0.2], [0, 1.4, 0.4], 0.055, suit);
    head([-0.02, 1.56, 0.02], [0, 0, 1]);
    rifle([0, 1.47, -0.14], [0, 1.48, 0.96]);
    return;
  }

  // Skating: the weight goes from one ski to the other, and with it both poles are planted
  const tuck = clamp((-grade - 0.035) / 0.03, 0, 1), go = 1 - tuck, side = Math.sin(b.stroke) * go, push = Math.cos(2 * b.stroke), low = 0.05 * b.effort + 0.27 * tuck + 0.03 * push * go;
  const hip: Vec = [0.13 * side, 0.93 - low, -0.05 - 0.12 * tuck], lean = 0.2 + 0.12 * b.effort + 0.05 * push * go + 0.33 * tuck + 0.9 * Math.max(0, grade), neck: Vec = [0.17 * side, hip[1] + 0.5 - 0.6 * lean * lean, hip[2] + lean + 0.08];
  for (const way of [-1, 1]) {
    // The leg without weight pushes off to the side, is lifted and comes back
    const free = Math.max(0, -way * side), out = way * (0.12 + 0.05 * go) + (way * 0.4 * free) + 0.1 * side * (1 - free), foot: Vec = [out, 0.07 + 0.1 * free * free, 0.1 - 0.34 * free], yaw = way * go * (0.1 + 0.2 * free + 0.35 * Math.max(0, grade));
    const top: Vec = [hip[0] + 0.09 * way, hip[1], hip[2]], knee: Vec = [mid(top, foot)[0] + 0.03 * way, mid(top, foot)[1] + 0.02, mid(top, foot)[2] + 0.17 + 0.1 * tuck - 0.12 * free];
    limb(top, knee, foot, 0.088, suit);
    stick([foot[0], foot[1] - 0.01, foot[2] - 0.06], [foot[0] + 0.12 * yaw, foot[1] - 0.01, foot[2] + 0.13], 0.05, trim);
    const tip: Vec = [foot[0] + 1.02 * Math.sin(yaw), 0.035 + foot[1] - 0.07 + 0.05, foot[2] + 1.02 * Math.cos(yaw)], tail: Vec = [foot[0] - 0.72 * Math.sin(yaw), 0.02 + Math.max(0, foot[1] - 0.09), foot[2] - 0.72 * Math.cos(yaw)];
    stick(tail, tip, 0.032, DARK, 0.012);
    // The poles go in with the hands in front and push until they are behind the hips
    const reach = push * go, shoulder: Vec = [neck[0] + 0.19 * way, neck[1] - 0.06, neck[2]];
    const hand: Vec = tuck > 0.5 ? [0.1 * way, neck[1] - 0.12, neck[2] + 0.36] : [neck[0] + way * (0.27 + 0.07 * (1 - reach)), hip[1] + 0.13 + 0.33 * reach, neck[2] + 0.02 + 0.4 * reach], elbow: Vec = [mid(shoulder, hand)[0] + 0.09 * way, mid(shoulder, hand)[1] - 0.09, mid(shoulder, hand)[2] - 0.07];
    limb(shoulder, elbow, hand, 0.055, suit);
    stick(hand, [hand[0], hand[1] + 0.02, hand[2] + 0.02], 0.055, DARK);
    const planted = clamp(0.5 + 0.9 * reach, 0, 1), end: Vec = tuck > 0.5 ? [0.2 * way, hip[1] + 0.05, hip[2] - 0.75] : [hand[0] + 0.08 * way, 0.03 + 0.42 * (1 - planted), hand[2] - 0.35 - 0.75 * (1 - planted)];
    stick(hand, end, 0.012, DARK);
  }
  stick([hip[0], hip[1] + 0.05, hip[2]], [neck[0], neck[1] - 0.1, neck[2] - 0.02], 0.155, chest, 0.125);
  stick([neck[0] - 0.12, neck[1] - 0.06, neck[2] - 0.01], [neck[0] + 0.12, neck[1] - 0.06, neck[2] - 0.01], 0.085, suit);
  head([neck[0], neck[1] + 0.12, neck[2] + 0.07], [0, 0, 1]);
  // The rifle on the back
  const back = (q: Vec, x: number, up: number): Vec => [q[0] + x, q[1] + up, q[2] - 0.17];
  rifle(back(hip, 0.1, 0.05), back(neck, -0.16, 0.24));
}
