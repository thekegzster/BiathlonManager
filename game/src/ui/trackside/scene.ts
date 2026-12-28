// What stands around the track: the range with its mats and targets, the finish, boards, the
// crowd, and the light of the day.
import { hash } from "../../core/util.ts";
import { MATS } from "../../race/live.ts";
import { terrainOf } from "../../race/terrain.ts";
import { scatter } from "../stage.ts";
import { CELL, type Course, ROAD, TARGETS, type Vec, roundLoop } from "./course.ts";
import { type Color, hex, type Light, mixed, type Painter, Shapes } from "./draw.ts";

export interface Fan { p: Vec; seed: number; coat: Color; flag: boolean }
export interface Look { light: Light; summer: boolean; trees: { dark: Color; light: Color; frost: Color } }

const unit = (v: Vec): Vec => { const l = Math.hypot(...v); return v.map((x) => x / l) as Vec; };
/** Clear, late in the day, or grey with snow; the same all day long for a race. */
export function lookOf(venue: string, day: string, snow: number, summer: boolean): Look {
  const turn = 6.28 * hash(`${venue} sun`), late = hash(`${venue} ${day}`) < 0.4, dull = snow >= 0.3;
  const sun = unit([Math.cos(turn), late ? 0.36 : 0.62, Math.sin(turn)]);
  const place = { peaks: [0.09, 0.17, 0.25][terrainOf(venue).hills + 1], seed: Math.floor(90 * hash(`${venue} peaks`)) };
  const light: Light = dull ? { ...place, sun: unit([Math.cos(turn), 1.4, Math.sin(turn)]), direct: [0.2, 0.2, 0.2], around: [0.76, 0.8, 0.86], haze: hex("#c3ccd6"), zenith: hex("#94a2b1"), far: snow >= 1.5 ? 170 : 260, shadow: 0.55, peaks: 0, clouds: 0 }
    : late ? { ...place, sun, direct: [0.66, 0.46, 0.27], around: [0.6, 0.66, 0.8], haze: hex("#f1cfab"), zenith: hex("#6e97c6"), far: 640, shadow: 0.92, clouds: 0.75 }
    : { ...place, sun, direct: [0.46, 0.42, 0.34], around: [0.64, 0.71, 0.83], haze: hex("#cfe0ee"), zenith: hex("#4f8fcc"), far: 740, shadow: 0.9, clouds: 0.6 };
  const trees = summer ? { dark: hex("#2c5233"), light: hex("#4b7a41"), frost: hex("#62904d") } : { dark: hex("#2b5a49"), light: hex("#4b8066"), frost: hex("#f2f6fa") };
  return { light, summer, trees };
}

const COATS = ["#c0392b", "#2c5f9e", "#e0a526", "#2f7d5b", "#34404e", "#d8dde3", "#8a4b9c", "#d86a34"].map(hex);
const SKINS: Color[] = ["#dcae8f", "#e8bfa0", "#c98f6b", "#8d5b3f"].map(hex), HAIR: Color[] = ["#4a3326", "#8a6a45", "#2a2523", "#c7a66b"].map(hex), SCARVES: Color[] = ["#f0f0ec", "#b8322c", "#2a3a55", "#e3b23c"].map(hex);
/** Everybody who came to watch: at the finish, along the range, and where it hurts most. */
export function fans(c: Course, home: string[], many: number): Fan[] {
  const out: Fan[] = [], coats = [...COATS, ...home.flatMap((x) => [hex(x), hex(x)])];
  const put = (s: number, side: number, up: number, i: number) => {
    const { p } = c.at(s, side), y = up || c.ground(p[0], p[2]);
    out.push({ p: [p[0], up ? p[1] + up : Math.max(y, p[1] - 0.4), p[2]], seed: i, coat: coats[Math.floor(scatter(i + 3) * coats.length)], flag: scatter(i + 11) < 0.13 });
  };
  let i = 0;
  for (let s = c.mats.from; s < c.long + 14; s += 0.85) for (let row = 0; row < 5; row++) if (scatter(++i) < 0.72 * many) put(s, -c.side * (9.2 + 1.1 * row), 0.6 + 0.55 * row, i);
  for (let s = c.climb.from + 0.25 * (c.climb.to - c.climb.from); s < c.climb.to + 8; s += 0.8) for (const way of [-1, 1]) for (let row = 0; row < 3; row++) if (scatter(++i) < (0.75 - 0.2 * row) * many * (0.45 + 0.55 * Math.sin(s / 13) ** 2)) put(s, way * (5.4 + 0.9 * row + 0.3 * scatter(i)), 0, i);
  return out;
}
/** `t`: for how they jump; `loud`: from 0 to 1. */
export function drawFan(f: Fan, t: number, loud: number, banner: Color[], out: Shapes, up: Vec, near: boolean): void {
  const [x, , z] = f.p, y = f.p[1] + Math.max(0, Math.sin(t * (5 + 3 * scatter(f.seed)) + 9 * scatter(f.seed + 1))) * 0.16 * loud, r = 0.2 + 0.03 * scatter(f.seed + 5), tall = 1.5 + 0.15 * scatter(f.seed + 7);
  if (near) {
    for (const way of [-1, 1]) {
      const sx = x + up[0] * 0.1 * way, sz = z + up[2] * 0.1 * way, ax = up[0] * way, az = up[2] * way, high = f.flag && way > 0 ? 1.25 : 0.92 + 0.5 * loud * Math.max(0, Math.sin(t * 3 + f.seed)) * (f.seed % 3 ? 0 : 1);
      out.add([sx, y + 0.08, sz], [sx, y + 0.75, sz], 0.095, 0.095, [0.17, 0.2, 0.25]);
      out.add([x + ax * 0.21, y + tall - 0.3, z + az * 0.21], [x + ax * 0.31, y + high, z + az * 0.31], 0.066, 0.066, f.coat, 0.8);
    }
    out.add([x, y + 0.8, z], [x, y + tall - 0.3, z], r, r * 0.78, f.coat, 0.88);
    out.add([x, y + tall - 0.17, z], [x, y + tall - 0.12, z], 0.095, 0.095, SCARVES[f.seed % SCARVES.length]);
  } else {
    out.add([x, y + 0.08, z], [x, y + 0.75, z], 0.14, 0.1, [0.17, 0.2, 0.25]);
    out.add([x, y + 0.82, z], [x, y + tall - 0.3, z], r, r * 0.75, f.coat, 0.85);
  }
  // A face, and mostly a hat
  const hat = COATS[f.seed % COATS.length], bare = scatter(f.seed + 9) < 0.2;
  out.add([x, y + tall - 0.03, z], [x, y + tall + 0.04, z], 0.1, 0.1, SKINS[f.seed % SKINS.length]);
  out.add([x, y + tall + 0.07, z], [x, y + tall + 0.1, z], 0.108, 0.108, bare ? HAIR[f.seed % HAIR.length] : hat);
  if (near && !bare && f.seed % 2) out.add([x, y + tall + 0.22, z], [x, y + tall + 0.23, z], 0.035, 0.035, [0.95, 0.95, 0.95]);
  if (!f.flag) return;
  const wave = Math.sin(t * 4 + f.seed) * 0.35, top: Vec = [x + up[0] * (0.3 + 0.4 * wave), y + tall + 1.1, z + up[2] * (0.3 + 0.4 * wave)];
  out.add([x + up[0] * 0.31, y + 1.2, z + up[2] * 0.31], top, 0.015, 0.015, [0.8, 0.8, 0.8]);
  // The cloth in pieces, with a wave running through it
  const pieces = near ? 4 : 2, fold = (k: number): Vec => [up[0] * 0.27 * k * 4 / pieces, 0.07 * Math.sin(t * 7 + f.seed - 1.5 * k) * (k / pieces) - 0.02 * k, up[2] * 0.27 * k * 4 / pieces];
  banner.forEach((c, i) => {
    const h = 0.2 * (banner.length === 2 ? 1.4 : 1), at = top[1] - 0.12 - i * h;
    for (let k = 0; k < pieces; k++) { const u = fold(k), v = fold(k + 1); out.add([top[0] + u[0], at + u[1], top[2] + u[2]], [top[0] + v[0], at + v[1], top[2] + v[2]], 0.012, h * 0.52, c); }
  });
}
export const targetAt = (c: Course, mat: number, i: number): Vec => { const { p } = c.at(c.mats.from + c.mats.step * (mat - 0.5) + (i - 2) * Math.min(0.42, c.mats.step * 0.17) * c.side, c.mats.side + c.side * TARGETS); return [p[0], p[1] + 0.95, p[2]]; };

/** Around the penalty loop: low dividers inside, boards outside, the way in, and the officials who count the loops. */
function penaltyArea(course: Course, boxes: Shapes, sticks: Shapes, signs: Color[], lift: (p: Vec, y: number) => Vec): void {
  const { loop, at, side } = course, half = loop.straight / 2, red = hex("#c9302c"), white: Color = [0.93, 0.95, 0.97], blue = hex("#23508f"), inside = -3.6;
  // Wedges of foam, one after the other, as they lie at the edge of the inner side
  const gap = 2.1, amount = Math.floor((loop.long + 2 * Math.PI * inside) / gap);
  for (let i = 0; i < amount; i++) {
    const d = i / amount * loop.long, a = roundLoop(course, d, inside), b = roundLoop(course, d + 1.35, inside);
    boxes.add(lift(a, 0.19), lift(b, 0.19), 0.13, 0.17, i % 2 ? white : red);
  }
  // Boards around the outer side; next to the track it is open for the way in and out
  for (let d = half - 2, i = 0; d < loop.long - half + 2; d += 3.05, i++) boxes.add(lift(roundLoop(course, d, 4.3), 0.5), lift(roundLoop(course, d + 2.85, 4.3), 0.5), 0.045, 0.42, signs[i % signs.length]);
  // Between the loop and the track
  for (let ds = -7; ds <= 7; ds += 2.3) boxes.add(lift(at(loop.s + ds, side * 5.7).p, 0.2), lift(at(loop.s + ds + 1.6, side * 5.7).p, 0.2), 0.13, 0.18, blue);
  // Flags where they come in and go out
  for (const ds of [-12, 12]) { const p = at(loop.s + ds, side * 5.4).p; sticks.add(p, lift(p, 2.4), 0.03, 0.03, white); const q = at(loop.s + ds + 0.75, side * 5.4).p; boxes.add(lift(p, 2.05), lift(q, 2.05), 0.014, 0.3, ds < 0 ? red : hex("#2f8f55")); }
  // Two officials with their list, and their table under a small roof where there is room
  const person = (ds: number, x: number, turn: number, coat: Color) => {
    const { p, fx, fz } = at(loop.s + ds, side * x), k = turn * side, hand = (along: number, out: number, y: number): Vec => [p[0] + fx * along - fz * k * out, p[1] + y, p[2] + fz * along + fx * k * out];
    for (const w of [-0.1, 0.1]) sticks.add(hand(w, 0, 0.05), hand(w, 0, 0.85), 0.09, 0.09, [0.15, 0.17, 0.22]);
    sticks.add(hand(0, 0, 0.85), hand(0, 0.03, 1.38), 0.2, 0.15, coat, 0.88);
    for (const w of [-1, 1]) { sticks.add(hand(0.23 * w, 0.02, 1.36), hand(0.25 * w, 0.12, 1.08), 0.06, 0.06, coat, 0.8); sticks.add(hand(0.25 * w, 0.12, 1.08), hand(0.1 * w, 0.34, 1.14), 0.05, 0.05, coat, 0.8); }
    boxes.add(hand(-0.13, 0.4, 1.17), hand(0.13, 0.4, 1.17), 0.1, 0.012, white);
    sticks.add(hand(0, 0.03, 1.5), hand(0, 0.03, 1.56), 0.1, 0.1, SKINS[0]);
    sticks.add(hand(0, 0.02, 1.6), hand(0, 0.02, 1.63), 0.108, 0.108, [0.13, 0.16, 0.22]);
  };
  const orange = hex("#e8842c"), small = loop.r < 9, mid = small ? Math.abs(loop.side) + loop.r : 15;
  person(small ? -8.2 : -3.4, mid, -1, orange);
  person(small ? -6.4 : 3.1, mid, -1, orange);
  if (small) return; // no room for more
  const corner = (ds: number, x: number) => at(loop.s + ds, side * x).p;
  boxes.add(lift(corner(-1.1, mid + 0.5), 0.78), lift(corner(1.1, mid + 0.5), 0.78), 0.36, 0.03, white);
  for (const ds of [-1.6, 1.6]) for (const x of [mid - 0.9, mid + 1.7]) { const p = corner(ds, x); sticks.add(p, lift(p, 2.35), 0.035, 0.035, white); }
  for (let i = 0; i < 4; i++) boxes.add(lift(corner(-1.9 + 0.35 * i, mid + 0.4), 2.38 + 0.14 * i), lift(corner(1.9 - 0.35 * i, mid + 0.4), 2.38 + 0.14 * i), 1.5 - 0.36 * i, 0.08, i % 2 ? white : blue);
}

/** Everything that never moves. */
export interface World {
  course: Course;
  land: ReturnType<Painter["mesh"]>;
  track: ReturnType<Painter["mesh"]>;
  /** The same trees with all their boughs, and simpler for further away. */
  trees: ReturnType<Painter["many"]>;
  farTrees: ReturnType<Painter["many"]>;
  /** Trees by square: where they are in the list, and the middle of the square. */
  squares: { from: number; amount: number; x: number; z: number }[];
  boxes: ReturnType<Painter["many"]>;
  sticks: ReturnType<Painter["many"]>;
}
const SQUARE = 110;
export function build(paint: Painter, course: Course, look: Look, colors: string[], crowded: boolean): World {
  const { box, nx, nz, long, at, ground, away } = course, { summer } = look;
  // The land
  const land = new Float32Array(nx * nz * 11), corners = new Uint32Array((nx - 1) * (nz - 1) * 6), snow: Color[] = summer ? [hex("#77994f"), hex("#8aa85c")] : [hex("#e6edf5"), hex("#f8fafd")];
  const deep = (x: number, z: number) => ground(x, z) - (away(x, z) < 11 ? 0.75 : 0);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = box.x0 + i * CELL, z = box.z0 + j * CELL, dx = ground(x + CELL, z) - ground(x - CELL, z), dz = ground(x, z + CELL) - ground(x, z - CELL), n = unit([-dx, 2 * CELL, -dz]);
    land.set([x, deep(x, z), z, ...n, ...mixed(snow[0], snow[1], scatter(i * nz + j)), 0, 0], (i * nz + j) * 11);
    if (i < nx - 1 && j < nz - 1) { const k = i * nz + j; corners.set([k, k + 1, k + nz, k + nz, k + 1, k + nz + 1], (i * (nz - 1) + j) * 6); }
  }
  // The track: groomed in the middle, with soft edges that end below the snow
  const rows = Math.ceil(long / 3), profile = [[-10, -1.5], [-6.2, 0.05], [-ROAD - 0.5, 0.16], [-ROAD, 0.02, 1], [ROAD, 0.02, 1], [ROAD + 0.5, 0.16], [6.2, 0.05], [10, -1.5]];
  const groomed = hex(summer ? "#6d747c" : "#e3ecf6"), edge = hex(summer ? "#8a9a68" : "#f6f9fd"), verts: number[] = [], index: number[] = [];
  const strip = (n: number, spot: (i: number) => (side: number) => Vec, shape: number[][], first: number, along = 5, tilt?: (i: number) => Vec) => {
    const w = shape.length;
    for (let i = 0; i <= n; i++) shape.forEach(([x, y, inner]) => { const p = spot(i)(x); verts.push(p[0], p[1] + y, p[2], ...tilt?.(i) ?? [0, 1, 0], ...(inner ? groomed : edge), inner ? x : 0, inner ? 5 + i * along : 0); });
    for (let i = 0; i < n; i++) for (let k = 0; k < w - 1; k++) { const a = first + i * w + k; index.push(a, a + 1, a + w, a + w, a + 1, a + w + 1); }
  };
  strip(rows, (i) => { const spot = at(i / rows * long * (1 - 1e-9)); return (x) => [spot.p[0] - spot.fz * x, spot.p[1], spot.p[2] + spot.fx * x]; }, profile, 0, long / rows, (i) => { const { fx, fz, grade } = at(i / rows * long * (1 - 1e-9)); return unit([-grade * fx, 1, -grade * fz]); });
  // The penalty loop, and the way to the mats
  const { loop, mats, side } = course, turns = Math.ceil(loop.long / 2.5);
  strip(turns, (i) => (x) => roundLoop(course, i / turns * loop.long, x), [[-4.6, -0.25], [-3.3, 0.17], [-2.8, 0.07, 1], [2.8, 0.07, 1], [3.3, 0.17], [4.6, -0.25]], verts.length / 11, loop.long / turns);
  const wayIn = [mats.from - 10, mats.from + mats.step * MATS + 8];
  strip(24, (i) => (x) => at(wayIn[0] + (wayIn[1] - wayIn[0]) * i / 24, side * (ROAD - 0.6) + x * side).p, [[0, 0.03], [0.05, 0.05, 1], [5.9, 0.05, 1], [6, 0.03]], verts.length / 11, 3);

  // Boards, targets, mats, the arch and the stand
  const boxes = new Shapes(), sticks = new Shapes(), main = colors.map(hex), white: Color = [0.93, 0.95, 0.97], dark: Color = [0.14, 0.17, 0.21], first = main.find((c) => c[0] + c[1] + c[2] < 2.4) ?? dark;
  const lift = (p: Vec, y: number): Vec => [p[0], p[1] + y, p[2]];
  for (let m = 1; m <= MATS; m++) {
    const s = mats.from + mats.step * (m - 0.5), half = 0.36 * mats.step;
    boxes.add(lift(at(s, mats.side - side * 2.15).p, 0.05), lift(at(s, mats.side + side * 0.9).p, 0.05), half, 0.035, hex("#23405f"));
    const plate = at(s, mats.side + side * 2).p, t = targetAt(course, m, 2), a = targetAt(course, m, 0), b = targetAt(course, m, 4), wideMore = 0.24, out: Vec = [(b[0] - a[0]) * wideMore, 0, (b[2] - a[2]) * wideMore];
    boxes.add(lift(plate, 0.15), lift(plate, 0.42), 0.17, 0.02, m % 5 ? white : first);
    boxes.add([a[0] - out[0], t[1], a[2] - out[2]], [b[0] + out[0], t[1], b[2] + out[2]], 0.05, 0.33, white);
    sticks.add(lift(a, -0.95), a, 0.03, 0.03, dark);
    sticks.add(lift(b, -0.95), b, 0.03, 0.03, dark);
  }
  // Behind the targets a wall of snow, and wind flags on the way there
  const end = mats.side + side * (TARGETS + 9), low = (s: number) => lift(at(s, end).p, 1.2);
  boxes.add(low(mats.from - 6), low(mats.from + mats.step * MATS + 6), 4.5, 2.2, summer ? hex("#55703c") : hex("#93a5b8"));
  const board = (s: number, x: number, len: number, color: Color) => { const p = at(s, x).p, q = at(s + len, x).p; boxes.add(lift(p, 0.45), lift(q, 0.45), 0.04, 0.42, color); };
  const signs = [first, white, ...main, dark];
  if (crowded) for (let s = mats.from - 26, i = 0; s < long + 26; s += 3.1, i++) board(s, -side * (ROAD + 1.6), 3, signs[i % signs.length]);
  if (crowded) for (let s = course.climb.from, i = 0; s < course.climb.to; s += 3.1, i++) if (i % 9 < 3) board(s, (i % 18 < 9 ? 1 : -1) * (ROAD + 0.75), 3, signs[i % signs.length]);
  if (crowded) for (let row = 0; row < 5; row++) boxes.add(lift(at(mats.from - 1, -side * (9.2 + 1.1 * row)).p, 0.3 + 0.27 * row), lift(at(long + 14, -side * (9.2 + 1.1 * row)).p, 0.3 + 0.27 * row), 0.54, 0.3 + 0.27 * row, dark);
  penaltyArea(course, boxes, sticks, signs, lift);
  const [l, r] = [-1, 1].map((k) => at(0, k * (ROAD + 0.6)).p);
  for (const p of [l, r]) boxes.add(p, lift(p, 4.9), 0.32, 0.32, first);
  boxes.add(lift(l, 4.6), lift(r, 4.6), 0.3, 0.55, first);
  boxes.add(lift(l, 4.6), lift(r, 4.6), 0.32, 0.12, white);
  for (let x = -ROAD, k = 0; x < ROAD; x += 0.5, k++) for (let j = 0; j < 2; j++) { const q = at(0.35 * j - 0.2, x + 0.25).p, e = at(0.35 * j + 0.15, x + 0.25).p; boxes.add(lift(q, 0.035), lift(e, 0.035), 0.25, 0.006, (k + j) % 2 ? dark : white); }
  // Poles along the edge, closer together in the bends
  for (let s = 20; s < long - 10; s += 12) for (const way of [-1, 1]) {
    if (s > mats.from - 30 && way === side) continue;
    const p = at(s, way * (ROAD + 0.35)).p;
    sticks.add(p, lift(p, 1.05), 0.022, 0.022, hex(way < 0 ? "#2b6cb8" : "#c23b34"));
  }

  // The trees by square, so that only those in sight are drawn
  const groups = new Map<string, typeof course.trees>();
  for (const t of course.trees) { const k = `${Math.floor(t.p[0] / SQUARE)} ${Math.floor(t.p[2] / SQUARE)}`; groups.set(k, [...groups.get(k) ?? [], t]); }
  const list = new Float32Array(course.trees.length * 5), squares: World["squares"] = [];
  let k = 0;
  for (const [key, own] of groups) {
    const [i, j] = key.split(" ").map(Number);
    squares.push({ from: k, amount: own.length, x: (i + 0.5) * SQUARE, z: (j + 0.5) * SQUARE });
    for (const t of own) list.set([...t.p, t.high, t.seed], k++ * 5);
  }
  return { course, land: paint.mesh(land, corners), track: paint.mesh(new Float32Array(verts), new Uint32Array(index)), trees: paint.many("tree", list), farTrees: paint.many("farTree", list), squares, boxes: paint.many("box", boxes.data.slice(0, boxes.count * 13)), sticks: paint.many("stick", sticks.data.slice(0, sticks.count * 13)) };
}
