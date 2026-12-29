// The flower ceremony: the best six step up in front of the crowd, the sixth first and the winner
// last. Where everybody stands and when, and from where it is filmed.
import { clamp, hash } from "../../core/util.ts";
import { type Course, type Spot, type Vec } from "./course.ts";
import { type Camera, type Color, hex, type Shapes } from "./draw.ts";
import { digits } from "./people.ts";
import type { Posters, Signs } from "./stadium.ts";

export interface Honours {
  /** From the first to the sixth: one athlete, or all of a relay team. */
  teams: { nation: string; names: string[] }[];
  women: Set<string>;
  /** The nation of the player. */
  own: string;
  /** `rank` is being called up. */
  called: (rank: number) => void;
  done: () => void;
  t: number;
  /** Everybody is up already, and only the best three. */
  calm?: boolean;
  /** The last one who was called, and which picture it was. */
  last: number;
  view?: number;
}
/** From left to right as the cameras see it. */
export const STAND = [6, 4, 2, 1, 3, 5];
const HIGH = [0, 0.86, 0.64, 0.5, 0.3, 0.3, 0.3], FIRST = 1.1, EACH = 1.15, LAST = 0.5; // the winner is worth waiting for
const callOf = (h: Honours, rank: number) => FIRST + (h.teams.length - rank) * EACH + (rank === 1 ? LAST : 0);
const allUp = (h: Honours) => callOf(h, 1) + 2.4;
export const honoursEnd = (h: Honours): number => allUp(h) + 6.2;

const soft = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** The middle of the stand; `x` to the right as the cameras see it, `out` towards them. */
function ground(c: Course): { at: (x: number, y: number, out: number) => Vec; n: Vec; r: Vec } {
  const { p, fx, fz } = c.at(c.long - 25, -c.side * 0.9), n: Vec = [-fz * c.side, 0, fx * c.side], r: Vec = [fx * c.side, 0, fz * c.side];
  // Seen from there, right is where it is right in the picture
  const k = n[2] * r[0] - n[0] * r[2] > 0 ? 1 : -1, right: Vec = [r[0] * k, 0, r[2] * k];
  return { at: (x, y, out) => [p[0] + right[0] * x + n[0] * out, p[1] + y, p[2] + right[2] * x + n[2] * out], n, r: right };
}
const wideOf = (h: Honours) => Math.max(...h.teams.map((t) => t.names.length)) > 2 ? 2 : h.teams[0].names.length > 1 ? 1.45 : 1.12;
const placeX = (h: Honours, rank: number) => (STAND.indexOf(rank) - (h.calm ? 3 : 2.5)) * wideOf(h);

/** The blocks with their numbers, and the flags of the first three. */
export function theStand(h: Honours, c: Course, boxes: Shapes, sticks: Shapes, signs: Signs, posters: Posters): void {
  const { at, n, r } = ground(c), wide = wideOf(h), white: Color = [0.94, 0.95, 0.97], blue = hex("#1d3f73"), up: Vec = [0, 1, 0];
  for (const rank of STAND) {
    if (h.calm && rank > 3) continue;
    const x = placeX(h, rank), y = HIGH[rank], half = wide / 2 - 0.012, box = (from: number, to: number, out: number, deep: number, color: Color) => boxes.add(at(x - half, (from + to) / 2, out), at(x + half, (from + to) / 2, out), deep, (to - from) / 2, color);
    box(-0.35, y - 0.05, 0, 0.55, blue);
    box(y - 0.05, y, 0, 0.58, white);
    digits(rank, at(x, y / 2 - 0.02, 0.565), r, up, n, rank === 1 ? 0.2 : rank < 4 ? 0.15 : 0.09, 50, white, sticks);
  }
  for (const [i, rank] of [2, 1, 3].entries()) {
    const team = h.teams[rank - 1], x = (i - 1) * 2.7 * Math.max(1, wide / 1.5), top = (rank === 1 ? 5.6 : 5) - (h.calm ? 1.5 : 0), rise = soft((h.t - callOf(h, rank)) / 2.2);
    if (!team) continue;
    sticks.add(at(x, -0.2, -2.4), at(x, top + 0.1, -2.4), 0.04, 0.04, white, 0.7);
    signs.flag(at(x, 2.2 + (top - 2.2) * rise, -2.4), r, 0.75, 1.75, 1.15, posters.flag(team.nation), i * 2);
  }
}
/** Everybody on the stand or behind it. */
export function placesOf(h: Honours, c: Course): { name: string; nation: string; spot: Spot; flowers: { up: number; wave: number }; seed: number }[] {
  const { at, n } = ground(c), together = soft((h.t - callOf(h, 1) - 0.9) / 0.5);
  for (let rank = h.last ? h.last - 1 : h.teams.length; rank >= 1 && h.t >= callOf(h, rank); rank--) { h.last = rank; h.called(rank); }
  return h.teams.flatMap(({ nation, names }, i) => names.map((name, k) => {
    const rank = i + 1, seed = hash(`flowers for ${name}`), since = h.t - callOf(h, rank) - 0.09 * k, step = clamp(since / 0.62, 0, 1), y = HIGH[rank];
    const many = names.length, x = placeX(h, rank) + (k - (many - 1) / 2) * (many > 2 ? 0.47 : 0.6), hop = y * soft(step * 1.25) + 0.2 * Math.sin(Math.PI * step) + 0.09 * Math.max(0, Math.sin(9 * (since - 0.9))) * (since > 0.9 && since < 1.6 ? 1 : 0);
    // First each of them, and in the end all together
    const cheer = Math.max(soft((since - 0.55) / 0.35) * (1 - soft((since - 2.1) / 0.6)), together);
    return { name, nation, seed, spot: { p: at(x, hop, -1.15 * (1 - soft(step)) + (many > 2 && k % 2 ? -0.22 : 0.1)), fx: n[0], fz: n[2], grade: 0 } as Spot, flowers: { up: cheer, wave: cheer * (seed > 0.35 ? 1 : 0) } };
  }));
}
/** The first three of a race that is over, for as long as anybody looks. */
export const steadyHonours = (teams: Honours["teams"], women: Set<string>, own: string): Honours => ({ teams: teams.slice(0, 3), women, own, called: () => {}, done: () => {}, t: 1e3, last: 1, calm: true });
export function steadyCamera(h: Honours, c: Course, shape: number, t: number): Camera {
  const { at } = ground(c), zoom = 27, half = Math.tan(zoom * Math.PI / 360), d = Math.max(1.75 / half, (wideOf(h) * 1.5 + 0.7) / half / shape), turn = 0.2 * Math.sin(0.11 * t - 0.6);
  return { eye: at(d * Math.sin(turn), 1.9 + 0.2 * Math.sin(0.07 * t), d * Math.cos(turn)), to: at(0, 1.42, 0), zoom };
}
/** All of them while they are called, then the winner, and in the end the best of the player's own, or everybody once more. */
export function honoursCamera(h: Honours, c: Course, shape: number): Camera & { cut: boolean } {
  const { at } = ground(c), wide = wideOf(h) * 6 + 0.9, end = allUp(h), view = h.t < end ? 0 : h.t < end + 3 ? 1 : 2, cut = view !== h.view, t = h.t;
  h.view = view;
  const mine = h.teams.findIndex((x) => x.nation === h.own) + 1;
  // As far away as it takes to have all of them in the picture
  const all = (turn: number, y: number, k: number): Camera => { const zoom = 27, d = Math.max(6.5, wide / 2 / Math.tan(zoom * Math.PI / 360) / shape) * k; return { eye: at(d * Math.sin(turn), y, d * Math.cos(turn)), to: at(0, 1.5, 0), zoom }; };
  const near = (rank: number, turn: number): Camera => { const x = placeX(h, rank), y = HIGH[rank], d = 4.1 * (h.teams[0].names.length > 1 ? 1.35 : 1); return { eye: at(x + d * Math.sin(turn), y + 1.05, d * Math.cos(turn)), to: at(x, y + 1.3, 0), zoom: 34 }; };
  if (view === 0) return { ...all(-0.16 + 0.035 * t, 1.75, (wideOf(h) > 1.2 ? 1.12 : 1.06) - 0.009 * t), cut };
  if (view === 1) return { ...near(1, 0.5 - 0.05 * (t - end)), cut };
  return { ...(mine > 1 ? near(mine, -0.42 + 0.05 * (t - end - 3)) : all(0.3 - 0.03 * (t - end - 3), 2.3, wideOf(h) > 1.2 ? 1.22 : 1.08)), cut };
}
