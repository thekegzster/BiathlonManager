// What stands around the track: the range with its mats and targets, the finish, boards, the
// crowd, and the light of the day.
import { BRANDS } from "../../career/sponsors.ts";
import { clamp, hash } from "../../core/util.ts";
import { MATS } from "../../race/live.ts";
import { venue as venueOf } from "../../race/venues.ts";
import { terrainOf } from "../../race/terrain.ts";
import { moodOf, type Place, placeOf } from "../places.ts";
import { scatter } from "../stage.ts";
import { CELL, type Course, MAT_HIGH, matAlong, ROAD, TARGETS, timingAt, type Vec, roundLoop } from "./course.ts";
import { type Color, type Glow, hex, type Light, mixed, type Painter, Shapes, Specks } from "./draw.ts";
import { Rows } from "./figure.ts";
import { landmarks, type Moving } from "./landmarks.ts";
import { mountains } from "./peaks.ts";
import { FAN, type Posters, Signs, type Spot4 } from "./stadium.ts";

/** `way`: where they look; `calm`: they are at work. */
export interface Fan { p: Vec; seed: number; coat: Color; flag: boolean; /** They hold up the name of somebody from there. */ sign?: boolean; way: [x: number, z: number]; calm?: boolean; /** They call something to everybody who comes past. */ calls?: boolean }
export interface Look { place: Place; light: Light; summer: boolean; /** Brown hills, and snow only where they made it. */ dry: boolean; trees: { dark: Color; light: Color; frost: Color; load: number } }

const unit = (v: Vec): Vec => { const l = Math.hypot(...v); return v.map((x) => x / l) as Vec; };
/** The light of the day, as in places.ts. */
export function lookOf(venue: string, day: string, snow: number, summer: boolean): Look {
  const turn = 6.28 * hash(`${venue} sun`), mood = moodOf(venue, day, snow);
  const sun = unit([Math.cos(turn), mood === "late" ? 0.27 : 0.62, Math.sin(turn)]);
  const own = placeOf(venue), place = { peaks: own.peaks ?? [0.09, 0.17, 0.25][terrainOf(venue).hills + 1], walls: own.walls ?? 0, bare: summer ? 1 : own.dry ? 0.75 : 0, seed: Math.floor(90 * hash(`${venue} peaks`)), night: 0, polar: 0 };
  const light: Light = own.night ? { ...place, sun: unit([Math.cos(turn), 1.5, Math.sin(turn)]), direct: [0.6, 0.57, 0.5], around: [0.38, 0.45, 0.57], haze: hex("#1e2f4d"), zenith: hex("#070d1d"), far: snow >= 0.3 ? 230 : 420, shadow: 0.8, peaks: 0, clouds: 0, night: 1, polar: own.polar && snow < 0.3 ? hash(`${day} polar`) ** 0.7 : 0 }
    : own.fog ? { ...place, sun: unit([Math.cos(turn), 1.6, Math.sin(turn)]), direct: [0.14, 0.14, 0.13], around: [0.77, 0.8, 0.84], haze: hex("#cdd4db"), zenith: hex("#b4bec8"), far: own.fog * (0.75 + 0.5 * hash(`${venue} ${day} fog`)), shadow: 0.4, peaks: 0, clouds: 0 }
    : mood === "dusk" ? { ...place, sun: unit([Math.cos(turn), 1.5, Math.sin(turn)]), direct: [0.5, 0.47, 0.42], around: [0.56, 0.52, 0.68], haze: hex("#c99aa0"), zenith: hex("#38467a"), far: 900, shadow: 0.75, clouds: 0.7, night: 0.5 }
    : mood === "bright" ? { ...place, sun, direct: [0.58, 0.54, 0.44], around: [0.6, 0.69, 0.84], haze: hex("#d9e8f5"), zenith: hex("#2f78c4"), far: 900, shadow: 0.96, clouds: 0.25 }
    : mood === "snow" || mood === "flat" ? { ...place, sun: unit([Math.cos(turn), 1.4, Math.sin(turn)]), direct: [0.2, 0.2, 0.2], around: [0.76, 0.8, 0.86], haze: hex("#c3ccd6"), zenith: hex("#94a2b1"), far: mood === "flat" ? 480 : snow >= 1.5 ? 170 : 260, shadow: 0.55, peaks: 0, clouds: 0 }
    : mood === "late" ? { ...place, sun, direct: [0.7, 0.47, 0.26], around: [0.6, 0.66, 0.8], haze: hex("#f1cfab"), zenith: hex("#6e97c6"), far: 640, shadow: 0.92, clouds: 0.75 }
    : { ...place, sun, direct: [0.46, 0.42, 0.34], around: [0.64, 0.71, 0.83], haze: hex("#cfe0ee"), zenith: hex("#4f8fcc"), far: 740, shadow: 0.9, clouds: 0.6 };
  const trees = summer ? { dark: hex("#2c5233"), light: hex("#4b7a41"), frost: hex("#62904d"), load: 0 } : { dark: hex("#2b5a49"), light: hex("#4b8066"), frost: hex("#f2f6fa"), load: 0 };
  if (own.frosty && !summer) Object.assign(trees, { dark: hex("#7d9c9a"), light: hex("#b4c8c8") });
  return { place: own, light, summer, dry: !!own.dry && !summer && snow < 0.3, trees };
}

const COATS = ["#c0392b", "#2c5f9e", "#e0a526", "#2f7d5b", "#34404e", "#d8dde3", "#7d5a94", "#d86a34", "#4a6d8c", "#8c2f39"].map(hex), ORANGE = hex("#e8742c");
const rowsOf = (loud: boolean | undefined) => loud ? 8 : 5;
const COACHES = ["#c8102e", "#1f3a68", "#0055a4", "#2f3a45", "#f2c500", "#1e7a4c", "#d9dee4", "#b3202c"];
/** The first row, and how far apart and how high the others are. */
const ROW = { first: 9.2, deep: 1.1, high: 0.55, floor: 0.6 }, AISLE = { every: 17, wide: 1.5 };
const standFrom = (c: Course) => c.mats.from - 1, standTo = (c: Course) => c.long + 14;
/** Everybody who came to watch: at the finish, along the range, and where it hurts most. */
export function fans(c: Course, home: string[], many: number, loud = false): Fan[] {
  const out: Fan[] = [], coats = [...COATS, ...home.flatMap((x) => [hex(x), hex(x)])];
  const put = (s: number, side: number, up: number, i: number) => {
    const { p, fx, fz } = c.at(s, side), y = up || c.ground(p[0], p[2]), k = side > 0 ? 1 : -1, turn = 0.7 * (scatter(i + 21) - 0.5);
    out.push({ p: [p[0], up ? p[1] + up : Math.max(y, p[1] - 0.4), p[2]], seed: i % 9973, coat: coats[Math.floor(scatter(i + 3) * coats.length)], flag: scatter(i + 11) < 0.07, sign: scatter(i + 17) < 0.01, way: [fz * k + fx * turn, -fx * k + fz * turn] });
  };
  let i = 0;
  const from = standFrom(c), aisle = (s: number) => (s - from) % AISLE.every < AISLE.wide;
  for (let s = from; s < standTo(c); s += 0.62) for (let row = 0; row < rowsOf(loud); row++) if (scatter(++i) < 0.9 * many && !aisle(s)) put(s + 0.2 * scatter(i + 31), -c.side * (ROW.first + ROW.deep * row), ROW.floor + ROW.high * row, i);
  for (let s = c.climb.from + 0.25 * (c.climb.to - c.climb.from); s < c.climb.to + 8; s += 0.8) for (const way of [-1, 1]) for (let row = 0; row < (loud ? 5 : 3); row++) if (scatter(++i) < (0.75 - (loud ? 0.1 : 0.2) * row) * many * (loud ? 1 : 0.45 + 0.55 * Math.sin(s / 13) ** 2)) put(s, way * (5.4 + 0.9 * row + 0.3 * scatter(i)), 0, i);
  return out;
}
/** Who comes over the border for a race. */
const NEXT_DOOR: Record<string, string> = {
  AUT: "GER ITA SLO CZE SUI", CAN: "USA", CHN: "KAZ KOR MGL", CZE: "GER POL SVK AUT", EST: "LAT FIN", FIN: "SWE NOR EST", FRA: "SUI ITA GER BEL", GER: "AUT CZE FRA SUI POL", ITA: "AUT SLO SUI FRA", KOR: "JPN",
  LAT: "EST LTU", NOR: "SWE FIN DEN", POL: "CZE SVK GER UKR LTU", SLO: "AUT ITA CRO", SUI: "FRA ITA GER AUT", SVK: "CZE POL AUT UKR", SWE: "NOR FIN DEN", USA: "CAN",
};
/** Most wave the flag of the country, some their own from next door. */
export function flagOf({ seed }: Fan, home: string): string {
  const near = NEXT_DOOR[home]?.split(" ");
  return near && scatter(seed + 5) < 0.28 ? near[Math.floor(scatter(seed + 6) * near.length)] : home;
}
/** A piece of cardboard above the head, with a name on it. */
export function fanSign({ p: [x, y, z], seed, way: [fx, fz] }: Fan, t: number, spot: Spot4, sticks: Shapes, boxes: Shapes, signs: Signs): void {
  const l = Math.hypot(fx, fz), to: [number, number] = [fx / l, fz / l], up = y + 2.02 + 0.05 * Math.sin(t * 2.1 + seed), lean = 0.03 * Math.sin(t * 1.3 + seed), at = (along: number, high: number): Vec => [x - to[1] * along + 0.2 * to[0], high, z + to[0] * along + 0.2 * to[1]];
  for (const k of [-0.2, 0.2]) sticks.add(at(k, y + 1.25), at(k, up - 0.3), 0.016, 0.016, [0.75, 0.62, 0.44]);
  const a = at(-0.55, up + lean), b = at(0.55, up - lean), low = (p: Vec): Vec => [p[0], p[1] - 0.17, p[2]];
  boxes.add(low(a), low(b), 0.012, 0.185, [0.93, 0.93, 0.9]);
  poster(signs, a, b, 0.34, spot, 0.02, to);
}
/** The flag somebody in the crowd waves. */
export function fanFlag({ p: [x, y, z], seed, way: [fx, fz] }: Fan, t: number, spot: Spot4, sticks: Shapes, signs: Signs): void {
  const l = Math.hypot(fx, fz), rx = -fz / l, rz = fx / l, wave = 0.35 * Math.sin(t * 2.6 + seed), at = (along: number, up: number): Vec => [x + rx * along + 0.12 * fx / l, y + up, z + rz * along + 0.12 * fz / l], top = at(0.32 + 0.5 * wave, 2.75);
  sticks.add(at(0.27, 1.25), top, 0.014, 0.014, [0.82, 0.82, 0.8]);
  signs.flag(top, [rx, 0.08, rz], 0.82 + 0.1 * Math.cos(t * 2.6 + seed), 1.05, 0.7, spot, seed);
}
/** Metres from one target to the next. */
export const targetGap = (c: Course): number => Math.min(0.42, c.mats.step * 0.17);
export const targetAt = (c: Course, mat: number, i: number): Vec => { const { p } = c.at(matAlong(c, mat) - (i - 2) * targetGap(c) * c.side, c.mats.side + c.side * TARGETS); return [p[0], p[1] + 0.95, p[2]]; };

/** What the boards say: where it is, and who pays for it. */
function boardsOf(posters: Posters, name: string, main: string): { all: Spot4[]; colors: Color[] } {
  const own = ["#ffffff", main] as const, words = [posters.words(name, ...own, 3.55), ...Object.entries(BRANDS).slice(0, 5).map(([brand, { color, ink }]) => posters.words(brand, ink ?? "#ffffff", color)), posters.words("Biathlon", "#16233a", "#f4f6f9")];
  const colors = [main, ...Object.values(BRANDS).slice(0, 5).map((b) => b.color), "#f4f6f9"].map(hex);
  return { all: words, colors };
}
/** A picture on a board from `a` to `b` (its upper corners), to be read from both sides, or only from where `towards` points. */
function poster(signs: Signs, a: Vec, b: Vec, high: number, spot: Spot4, thick: number, towards?: [number, number], glow = 0): void {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, n: [number, number] = [-dz / l, dx / l];
  for (const k of [-1, 1]) {
    const m = [n[0] * k, n[1] * k];
    if (towards && m[0] * towards[0] + m[1] * towards[1] < 0) continue;
    // Seen from there, right is this way
    const right = m[1] * dx - m[0] * dz > 0, [from, to] = right ? [a, b] : [b, a], out = (p: Vec): Vec => [p[0] + m[0] * thick, p[1], p[2] + m[1] * thick];
    signs.board(out(from), out(to), high, spot, glow);
  }
}

/** Around the penalty loop: low dividers inside, boards outside, the way in, and the officials who count the loops. */
function penaltyArea(course: Course, boxes: Shapes, sticks: Shapes, signs: Signs, boards: ReturnType<typeof boardsOf>, staff: Fan[], lift: (p: Vec, y: number) => Vec): void {
  const { loop, at, side } = course, half = loop.straight / 2, red = hex("#c9302c"), white: Color = [0.93, 0.95, 0.97], blue = hex("#23508f"), inside = -3.6;
  // Wedges of foam, one after the other, as they lie at the edge of the inner side
  const gap = 2.1, amount = Math.floor((loop.long + 2 * Math.PI * inside) / gap);
  for (let i = 0; i < amount; i++) {
    const d = i / amount * loop.long, a = roundLoop(course, d, inside), b = roundLoop(course, d + 1.35, inside);
    boxes.add(lift(a, 0.19), lift(b, 0.19), 0.13, 0.17, i % 2 ? white : red);
  }
  // Boards around the outer side; next to the track it is open for the way in and out
  for (let d = half - 2, i = 0; d < loop.long - half + 2; d += 3.05, i++) {
    const a = roundLoop(course, d, 4.3), b = roundLoop(course, d + 2.85, 4.3), k = Math.floor(i / 2) % boards.all.length;
    boxes.add(lift(a, 0.5), lift(b, 0.5), 0.045, 0.42, boards.colors[k]);
    poster(signs, lift(a, 0.9), lift(b, 0.9), 0.8, boards.all[k], 0.055);
  }
  // Between the loop and the track
  for (let ds = -7; ds <= 7; ds += 2.3) boxes.add(lift(at(loop.s + ds, side * 5.7).p, 0.2), lift(at(loop.s + ds + 1.6, side * 5.7).p, 0.2), 0.13, 0.18, blue);
  // Flags where they come in and go out
  for (const ds of [-12, 12]) { const p = at(loop.s + ds, side * 5.4).p; sticks.add(p, lift(p, 2.4), 0.03, 0.03, white); const q = at(loop.s + ds + 0.75, side * 5.4).p; boxes.add(lift(p, 2.05), lift(q, 2.05), 0.014, 0.3, ds < 0 ? red : hex("#2f8f55")); }
  // Two officials with their list, and their table under a small roof where there is room
  const person = (ds: number, x: number) => { const { p, fx, fz } = at(loop.s + ds, side * x); staff.push({ p, seed: 40 + ds, coat: ORANGE, flag: false, way: [fz * side, -fx * side], calm: true }); };
  const small = loop.r < 9, mid = small ? Math.abs(loop.side) + loop.r : 15;
  person(small ? -8.2 : -3.4, mid);
  person(small ? -6.4 : 3.1, mid);
  if (small) return; // no room for more
  const corner = (ds: number, x: number) => at(loop.s + ds, side * x).p;
  boxes.add(lift(corner(-1.1, mid + 0.5), 0.78), lift(corner(1.1, mid + 0.5), 0.78), 0.36, 0.03, white);
  for (const ds of [-1.6, 1.6]) for (const x of [mid - 0.9, mid + 1.7]) { const p = corner(ds, x); sticks.add(p, lift(p, 2.35), 0.035, 0.035, white); }
  for (let i = 0; i < 4; i++) boxes.add(lift(corner(-1.9 + 0.35 * i, mid + 0.4), 2.38 + 0.14 * i), lift(corner(1.9 - 0.35 * i, mid + 0.4), 2.38 + 0.14 * i), 1.5 - 0.36 * i, 0.08, i % 2 ? white : blue);
}

/** Where relay teams hand over: a red line at either end, blue lines between the lanes, low boards along the side, and two officials who watch the touch. */
const ZONE = [-15, 15];
function swapZone({ at, side }: Course, boxes: Shapes, sticks: Shapes, staff: Fan[], lift: (p: Vec, y: number) => Vec): void {
  const red = hex("#d8322c"), blue = hex("#2f6fbe"), white: Color = [0.93, 0.95, 0.97];
  for (const s of ZONE) for (let x = -ROAD; x < ROAD; x += 1) boxes.add(lift(at(s, x).p, 0.034), lift(at(s, x + 1).p, 0.034), 0.07, 0.006, red);
  for (const x of [-2, 0, 2]) for (let s = ZONE[0] + 1; s < ZONE[1] - 1; s += 2.4) if (Math.abs(s + 0.6) > 1.4) boxes.add(lift(at(s, x).p, 0.034), lift(at(s + 1.3, x).p, 0.034), 0.045, 0.006, blue);
  for (let s = ZONE[0], i = 0; s < ZONE[1]; s += 2.5, i++) boxes.add(lift(at(s, side * (ROAD + 4.2)).p, 0.3), lift(at(s + 2.4, side * (ROAD + 4.2)).p, 0.3), 0.05, 0.27, i % 2 ? white : blue);
  for (const s of ZONE) { const p = at(s, side * (ROAD + 0.7)).p, q = at(s + 0.9, side * (ROAD + 0.7)).p; sticks.add(p, lift(p, 2.7), 0.035, 0.035, white); boxes.add(lift(p, 2.35), lift(q, 2.35), 0.016, 0.32, s < 0 ? blue : red); }
  for (const s of [-3.4, 5.2]) { const { p, fx, fz } = at(s, side * (ROAD + 1.5)); staff.push({ p, seed: 60 + s, coat: ORANGE, flag: false, way: [fz * side, -fx * side], calm: true }); }
}

/** Where the wind can be seen: little red flags between the mats and the targets, and the tall ones of the nations. */
const windFlags = ({ at, mats, side }: Course): Vec[] => [0.32, 0.68].flatMap((out) => [0, 5, 10, 15, 20, 25, 30].map((m) => at(mats.from + mats.step * m, mats.side + side * TARGETS * out).p));
const tallFlags = ({ at, long, side }: Course, rows: number): Vec[] => Array.from({ length: 9 }, (_, i) => at(long + 10 - 7.5 * i, -side * (10.6 + 1.1 * rows)).p);
export const POLE = { small: 1.7, tall: 9.5 };

interface Lamp { p: Vec; high: number; reach: number; bright: number }
/** Posts along the track, and tall masts around the stadium and the range. */
function floodlights(course: Course, boxes: Shapes, sticks: Shapes): Lamp[] {
  const { at, long, mats, side, loop } = course, out: Lamp[] = [], steel: Color = [0.3, 0.33, 0.38], white: Color = [7, 7.2, 7.6];
  const post = (s: number, x: number, high: number, reach: number, bright: number) => {
    const { p, fx, fz } = at(s, x), way = Math.sign(x), top: Vec = [p[0], p[1] + high, p[2]], big = high > 10;
    sticks.add(p, top, big ? 0.16 : 0.07, big ? 0.16 : 0.07, steel, 0.6);
    // The heads look at the track
    for (let k = big ? -2 : 0; k <= (big ? 2 : 0); k++) for (let row = 0; row < (big ? 2 : 1); row++) {
      const a = [top[0] + fx * 0.8 * k + fz * way * 0.25, top[1] - 0.75 * row, top[2] + fz * 0.8 * k - fx * way * 0.25], half = big ? 0.32 : 0.2;
      boxes.add([a[0] - fx * half, a[1], a[2] - fz * half], [a[0] + fx * half, a[1], a[2] + fz * half], 0.07, big ? 0.24 : 0.12, white);
    }
    out.push({ p, high, reach, bright });
  };
  for (let s = 22, i = 0; s < mats.from - 34; s += 37, i++) post(s, (i % 2 ? 1 : -1) * (ROAD + 2.6), 6.8, 17, 0.95);
  for (let s = mats.from - 26; s < long + 24; s += 34) { post(s, -side * 17.5, 17, 34, 1); if (s < loop.s) post(s, side * (TARGETS + 14), 14, 30, 0.95); }
  post(loop.s, side * 36, 14, 30, 0.9);
  return out;
}
/** How bright it is on the ground, for the painter. */
function pools({ box }: Course, lamps: Lamp[]): [values: Uint8Array, wide: number, box: Glow["box"]] {
  const cell = 3, nx = Math.ceil((box.x1 - box.x0) / cell), nz = Math.ceil((box.z1 - box.z0) / cell), light = new Float32Array(nx * nz);
  for (const { p, reach, bright } of lamps) {
    const far = Math.ceil(2.6 * reach / cell), ci = Math.floor((p[0] - box.x0) / cell), cj = Math.floor((p[2] - box.z0) / cell);
    for (let i = Math.max(0, ci - far); i <= Math.min(nx - 1, ci + far); i++) for (let j = Math.max(0, cj - far); j <= Math.min(nz - 1, cj + far); j++) {
      const d = Math.hypot(box.x0 + (i + 0.5) * cell - p[0], box.z0 + (j + 0.5) * cell - p[2]) / reach;
      light[j * nx + i] += bright * Math.exp(-d * d);
    }
  }
  return [Uint8Array.from(light, (x) => 255 * Math.min(1, x)), nx, [box.x0, box.z0, nx * cell, nz * cell]];
}
/** The stand along the straight, with roofs over parts of it, and what is behind and across from it. */
function grandstand(course: Course, look: Look, name: string, country: string, posters: Posters, main: string, boxes: Shapes, sticks: Shapes, signs: Signs, summer: boolean): void {
  const { at, side, mats, long } = course, rows = rowsOf(look.place.loud), back = ROW.first + ROW.deep * (rows - 1), from = standFrom(course), to = standTo(course), color = hex(main), night = look.light.night > 0;
  const spot = (s: number, x: number, y: number): Vec => { const { p } = at(s, -side * x); return [p[0], at(long - 20).p[1] + y, p[2]]; }, white: Color = [0.93, 0.95, 0.97], steel: Color = [0.62, 0.66, 0.71], concrete: Color = [0.4, 0.44, 0.5], snow: Color = summer ? [0.7, 0.72, 0.74] : [0.96, 0.98, 1];
  const step = (row: number) => ROW.floor + ROW.high * row;
  for (let row = 0; row < rows; row++) boxes.add(spot(from, ROW.first + ROW.deep * row, step(row) / 2), spot(to, ROW.first + ROW.deep * row, step(row) / 2), 0.55, step(row) / 2, mixed(concrete, [0.27, 0.31, 0.37], row % 2));
  // The way up between the blocks
  for (let s = from; s < to; s += AISLE.every) for (let row = 0; row < rows; row++) boxes.add(spot(s + 0.15, ROW.first + ROW.deep * row, step(row) + 0.02), spot(s + AISLE.wide - 0.15, ROW.first + ROW.deep * row, step(row) + 0.02), 0.42, 0.02, [0.78, 0.8, 0.83]);
  // A wall behind the last row and at both ends
  const wall = step(rows - 1) + 1.25;
  boxes.add(spot(from, back + 0.72, wall / 2), spot(to, back + 0.72, wall / 2), 0.07, wall / 2, color);
  for (const s of [from - 0.1, to + 0.1]) for (let row = 0; row < rows; row++) boxes.add(spot(s, ROW.first + ROW.deep * row - 0.55, step(row) / 2 + 0.5), spot(s, ROW.first + ROW.deep * row + 0.56, step(row) / 2 + 0.5), 0.07, step(row) / 2 + 0.5, color);
  // Roofs, higher in front, on slim posts
  const roof = { long: 2 * AISLE.every - 2, low: step(rows - 1) + 3.1, high: step(rows - 1) + 4.1, front: ROW.first - 0.7, back: back + 1.1 };
  for (let s = from + AISLE.every + 1, k = 0; s + roof.long < to + 2; s += 3 * AISLE.every, k++) {
    const m = s + roof.long / 2, half = roof.long / 2;
    boxes.add(spot(m, roof.back, roof.low), spot(m, roof.front, roof.high), half, 0.09, steel);
    boxes.add(spot(m, roof.back + 0.02, roof.low + 0.17), spot(m, roof.front + 0.25, roof.high + 0.14), half - 0.1, 0.1, snow);
    for (let x = 0; x <= 4; x++) {
      const a = s + 0.4 + x * (roof.long - 0.8) / 4;
      sticks.add(spot(a, roof.back - 0.2, 0), spot(a, roof.back - 0.2, roof.low), 0.11, 0.11, white);
      sticks.add(spot(a, roof.back - 0.2, roof.low - 1.5), spot(a, roof.front + 2.6, roof.low + 0.55), 0.06, 0.06, white);
      if (night) boxes.add(spot(a - 0.8, roof.front + 1, roof.high - 0.32), spot(a + 0.8, roof.front + 1, roof.high - 0.32), 0.12, 0.05, [5, 5, 4.8]);
    }
    boxes.add(spot(s, roof.front, roof.high), spot(s + roof.long, roof.front, roof.high), 0.05, 0.46, color);
    const parts = 5, each = roof.long / parts, toTrack = at(m, side).p.map((v, i) => v - at(m).p[i]);
    for (let i = 0; i < parts; i++) poster(signs, spot(s + each * i, roof.front, roof.high + 0.45), spot(s + each * (i + 1), roof.front, roof.high + 0.45), 0.9, posters.words(i % 2 ? "Biathlon" : name, "#ffffff", main, 7), 0.06, [toTrack[0], toTrack[2]]);
  }
  // The house for the guests and the clock, all glass towards the snow
  const deep = back + 9.2, middle = long - 32, half = 13, glass: Color = night ? [1.5, 1.25, 0.82] : [0.3, 0.42, 0.53];
  boxes.add(spot(middle - half, deep, 1.6), spot(middle + half, deep, 1.6), 3.6, 1.7, [0.5, 0.54, 0.6]);
  for (const [i, floor] of [3.3, 6.5].entries()) {
    const less = i * 3;
    boxes.add(spot(middle - half + less, deep, floor + 1.5), spot(middle + half - less, deep, floor + 1.5), 3.3, 1.45, glass);
    for (let x = -half + less; x <= half - less + 0.1; x += 2.0) boxes.add(spot(middle + x - 0.06, deep, floor + 1.5), spot(middle + x + 0.06, deep, floor + 1.5), 3.36, 1.45, white);
    boxes.add(spot(middle - half - 0.6 + less, deep, floor), spot(middle + half + 0.6 - less, deep, floor), 4, 0.16, white);
  }
  boxes.add(spot(middle - half + 2.2, deep, 9.6), spot(middle + half - 2.2, deep, 9.6), 4.1, 0.2, white);
  boxes.add(spot(middle - half + 2.3, deep, 9.86), spot(middle + half - 2.3, deep, 9.86), 3.9, 0.14, snow);
  // The big screen on the other side, where all of them can see it
  const s = mats.from - 17, x = side * 21, q = at(s, x), base = q.p, foot = (along: number, out: number, y: number): Vec => { const { p } = at(s + along, x + side * out); return [p[0], base[1] + y, p[2]]; };
  for (const a of [-3.6, 3.6]) for (const o of [0.3, 1.7]) sticks.add(foot(a, o, 0), foot(a, 0.3, 7.6), 0.13, 0.13, steel);
  boxes.add(foot(-5, 0, 5.2), foot(5, 0, 5.2), 0.22, 2.9, [0.09, 0.11, 0.14]);
  poster(signs, foot(-4.8, 0, 7.9), foot(4.8, 0, 7.9), 5.4, posters.screen(name, country), 0.25, undefined, night ? 1 : 0.55);
}

/** Everything that never moves. */
export interface World {
  course: Course;
  /** Where the photographers hold their cameras. */
  snaps: Vec[];
  land: ReturnType<Painter["mesh"]>;
  peaks: ReturnType<Painter["mesh"]> | null;
  track: ReturnType<Painter["mesh"]>;
  /** The same trees with all their boughs, and simpler for further away. */
  trees: ReturnType<Painter["many"]>;
  farTrees: ReturnType<Painter["many"]>;
  /** Trees by square: where they are in the list, and the middle of the square. */
  squares: { from: number; amount: number; x: number; z: number }[];
  boxes: ReturnType<Painter["many"]>;
  glow: Glow | null;
  shine: Specks;
  /** Where flags stand: the feet of the poles. */
  flags: { small: Vec[]; tall: Vec[] };
  sticks: ReturnType<Painter["many"]>;
  /** What turns or goes round. */
  live: Moving;
  /** What is printed on the boards. */
  signs: ReturnType<Painter["many"]>;
  /** The crowd and everybody at work, up close and from further away, and where each block of them is. */
  fans: ReturnType<Painter["many"]>;
  farFans: ReturnType<Painter["many"]>;
  blocks: { from: number; amount: number; x: number; z: number }[];
}
const BLOCK = 13;
/** The crowd block by block, so that only those in sight are drawn. */
function crowdOf(paint: Painter, all: Fan[]): Pick<World, "fans" | "farFans" | "blocks"> {
  const groups = new Map<string, Fan[]>(), list = new Rows(FAN), blocks: World["blocks"] = [];
  for (const f of all) { const k = `${Math.floor(f.p[0] / BLOCK)} ${Math.floor(f.p[2] / BLOCK)}`, own = groups.get(k); if (own) own.push(f); else groups.set(k, [f]); }
  for (const [k, own] of groups) {
    const [x, z] = k.split(" ").map(Number);
    blocks.push({ from: list.count, amount: own.length, x: (x + 0.5) * BLOCK, z: (z + 0.5) * BLOCK });
    for (const f of own) list.add(...f.p, f.seed, ...f.coat, ...f.way, f.calls ? 0.7 : f.calm ? 0 : 1);
  }
  const values = list.data.slice(0, list.count * FAN);
  return { fans: paint.many("fan", values), farFans: paint.many("farFan", values), blocks };
}
const BARK: Color = [0.72, 0.7, 0.66], TWIG: Color = [0.25, 0.19, 0.18];
/** A birch without its leaves. Says that no fir stands there. */
function birch({ p: [x, y, z], high, seed }: Course["trees"][number], sticks: Shapes): false {
  const tall = Math.min(9, 0.72 * high), at = (h: number, out = 0, a = 0): Vec => [x + out * Math.cos(a) + 0.03 * h * Math.sin(9 * seed), y + h, z + out * Math.sin(a)];
  sticks.add(at(0), at(tall), 0.1, 0.1, BARK, 0.2);
  for (let i = 0; i < 9; i++) {
    const h = tall * (0.3 + 0.066 * i), a = 2.4 * i + 9 * seed, far = (1.9 - 0.15 * i) * (0.8 + 0.4 * scatter(i + 50 * seed)), tip = at(h + 1.15 * far, far, a), mid = at(h + 0.5 * far, 0.55 * far, a);
    sticks.add(at(h), mid, 0.032, 0.032, TWIG, 0.7);
    sticks.add(mid, tip, 0.022, 0.022, TWIG, 0.3);
    sticks.add(mid, at(h + 0.95 * far, far * 0.9, a + 0.55), 0.016, 0.016, TWIG, 0.3);
  }
  return false;
}
/** Out on the course: coaches who call the gaps, with their list in the hand, and photographers. */
function alongTheWay({ at, long, climb, mats, side }: Course, staff: Fan[], boxes: Shapes, sticks: Shapes, snaps: Vec[], dark: Color): void {
  const stand = (s: number, x: number, seed: number, coat: Color, calls: boolean) => { const { p, fx, fz } = at(s, x), k = x > 0 ? 1 : -1, l = Math.hypot(1, 0.5), way: [number, number] = [(fz * k - 0.5 * fx) / l, (-fx * k - 0.5 * fz) / l]; staff.push({ p, seed, coat, flag: false, way, calm: true, calls }); return (out: number, up: number, to = 0): Vec => [p[0] + way[0] * out - way[1] * to, p[1] + up, p[2] + way[1] * out + way[0] * to]; };
  for (const [i, s] of [climb.from - 9, climb.from - 6.5, climb.to + 7, climb.to + 9.5, 0.22 * long, 0.22 * long + 2.3, 0.5 * long, 0.5 * long + 2.6, 0.5 * long + 4.4].entries()) {
    if (s > mats.from - 34) continue;
    const on = stand(s, (i < 4 ? side : i % 2 ? 1 : -1) * (ROAD + 1.25), 300 + i, hex(COACHES[(3 * i + 1) % COACHES.length]), true);
    boxes.add(on(0.24, 1.02, -0.1), on(0.24, 1.02, 0.1), 0.02, 0.13, [0.9, 0.92, 0.95]);
  }
  for (const [i, [s, k]] of ([[9, 1], [10.6, 1], [11, -1], [climb.to - 3, side], [0.35 * long, -side], [mats.from - 30, -side]] as const).entries()) {
    const on = stand(s, k * (ROAD + 1.1), 340 + i, [0.16, 0.18, 0.22], false), eye = on(0.34, 1.47);
    boxes.add(on(0.23, 1.47, -0.075), on(0.23, 1.47, 0.075), 0.05, 0.055, dark);
    sticks.add(on(0.28, 1.47), on(i % 2 ? 0.62 : 0.5, 1.45), 0.05, 0.05, i % 2 ? [0.86, 0.87, 0.88] : dark, 1.15);
    if (i % 2) sticks.add(on(0.5, 0), on(0.5, 1.42), 0.018, 0.018, dark);
    snaps.push(eye);
  }
}
const SQUARE = 110;
const EARTH = hex("#a08a68"), GRASS = hex("#b9a67e");
/** How little snow is left there: none far from the track, but for some old patches. */
const drySpot = (x: number, z: number, away: number) => clamp((away - 13) / 16, 0, 1) * clamp(0.95 + 0.7 * Math.sin(x / 31) * Math.cos(z / 23) + 0.35 * Math.sin((x + z) / 13), 0, 1);
export function build(paint: Painter, course: Course, look: Look, colors: string[], place: { venue: string; home: string; crowd: Fan[]; crowded: boolean; relay: boolean }): World {
  const { crowded, relay, home } = place, { box, nx, nz, long, at, ground, away } = course, { summer } = look;
  const hills = look.light.peaks ? mountains(look.light.peaks, look.light.walls, look.light.seed) : null;
  // The land
  const land = new Float32Array(nx * nz * 11), corners = new Uint32Array((nx - 1) * (nz - 1) * 6), snow: Color[] = summer ? [hex("#77994f"), hex("#8aa85c")] : [hex("#e6edf5"), hex("#f8fafd")];
  const deep = (x: number, z: number) => ground(x, z) - (away(x, z) < 11 ? 0.75 : 0);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = box.x0 + i * CELL, z = box.z0 + j * CELL, dx = ground(x + CELL, z) - ground(x - CELL, z), dz = ground(x, z + CELL) - ground(x, z - CELL), n = unit([-dx, 2 * CELL, -dz]);
    land.set([x, deep(x, z), z, ...n, ...look.dry ? mixed(mixed(snow[0], snow[1], scatter(i * nz + j)), mixed(EARTH, GRASS, scatter(i * nz + j + 0.5)), drySpot(x, z, away(x, z))) : mixed(snow[0], snow[1], scatter(i * nz + j)), 0, 0], (i * nz + j) * 11);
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
  const boxes = new Shapes(), sticks = new Shapes(), signs = new Signs(), staff: Fan[] = [], snaps: Vec[] = [], white: Color = [0.93, 0.95, 0.97], dark: Color = [0.14, 0.17, 0.21], strong = colors.find((c) => { const [r, g, b] = hex(c); return r + g + b < 1.95 && Math.max(r, g, b) > 0.3; }) ?? "#1d3f73", first = hex(strong), { posters } = paint;
  posters.clear();
  const name = venueOf(place.venue)?.name ?? "", short = name.split(/[ -]/)[0].length > 4 ? name.split(/ - | \/ |-/)[0] : name, boards = boardsOf(posters, short, strong);
  const lift = (p: Vec, y: number): Vec => [p[0], p[1] + y, p[2]];
  for (let m = 1; m <= MATS; m++) {
    const s = matAlong(course, m), half = 0.36 * mats.step;
    boxes.add(lift(at(s, mats.side - side * 2.15).p, MAT_HIGH - 0.03), lift(at(s, mats.side + side * 0.9).p, MAT_HIGH - 0.03), half, 0.03, hex("#23405f"));
    const t = targetAt(course, m, 2), a = targetAt(course, m, 0), b = targetAt(course, m, 4), wideMore = 0.24, out: Vec = [(b[0] - a[0]) * wideMore, 0, (b[2] - a[2]) * wideMore];
    boxes.add([a[0] - out[0], t[1], a[2] - out[2]], [b[0] + out[0], t[1], b[2] + out[2]], 0.05, 0.33, white);
    sticks.add(lift(a, -0.95), a, 0.03, 0.03, dark);
    sticks.add(lift(b, -0.95), b, 0.03, 0.03, dark);
    // The number of the lane in front of the mat and above the targets
    const [n, o] = [-0.2, 0.2].map((d) => at(s + d, mats.side + side * 2).p), label = posters.words(String(m), m % 5 ? "#16233a" : "#ffffff", m % 5 ? "#f4f6f9" : strong, 1.36);
    boxes.add(lift(n, 0.29), lift(o, 0.29), 0.02, 0.15, m % 5 ? white : first);
    poster(signs, lift(n, 0.44), lift(o, 0.44), 0.3, label, 0.025);
    const w = 0.3, c = at(s, mats.side + side * (TARGETS + 0.2)).p, [e, f] = [-w, w].map((d) => at(s + d, mats.side + side * (TARGETS + 0.2)).p), facing: [number, number] = [at(s).p[0] - c[0], at(s).p[2] - c[2]];
    boxes.add(lift(e, 1.72), lift(f, 1.72), 0.02, 0.22, m % 5 ? white : first);
    poster(signs, lift(e, 1.94), lift(f, 1.94), 0.44, label, 0.03, facing);
  }
  // Behind the targets a wall of snow, and wind flags on the way there
  const end = mats.side + side * (TARGETS + 10), low = (s: number) => lift(at(s, end).p, 0);
  boxes.add(low(mats.from - 6), low(mats.from + mats.step * MATS + 6), 4.5, 2.2, summer ? hex("#55703c") : hex("#93a5b8"));
  const board = (s: number, x: number, i: number) => {
    const p = at(s, x).p, q = at(s + 3, x).p, k = i % boards.all.length;
    boxes.add(lift(p, 0.47), lift(q, 0.47), 0.04, 0.44, boards.colors[k]);
    poster(signs, lift(p, 0.9), lift(q, 0.9), 0.85, boards.all[k], 0.05);
  };
  // Two next to each other say the same
  if (crowded) {
    for (let s = mats.from - 26, i = 0; s < long + 26; s += 3.06, i++) board(s, -side * (ROAD + 1.6), Math.floor(i / 2));
    for (let s = course.climb.from, i = 0; s < course.climb.to; s += 3.06, i++) if (i % 9 < 3) board(s, (i % 18 < 9 ? 1 : -1) * (ROAD + 0.75), Math.floor(i / 9));
    // The coaches behind their athletes, each with a scope on its three legs
    for (let i = 0; i < 15; i++) {
      const s = mats.from + mats.step * (i * 2 + 0.6 + 0.8 * scatter(i + 90)), { p, fx, fz } = at(s, -side * (ROAD + 3.2)), foot = (along: number, out: number, y: number): Vec => { const { p } = at(s + along, -side * (ROAD + 2.5 - out)); return [p[0], p[1] + y, p[2]]; };
      staff.push({ p, seed: 200 + i, coat: hex(COACHES[i % COACHES.length]), flag: false, way: [-fz * side, fx * side], calm: true });
      for (const [a, o] of [[-0.28, -0.18], [0.28, -0.18], [0, 0.3]]) sticks.add(foot(a, o, 0), foot(0, 0, 1.36), 0.016, 0.016, dark);
      sticks.add(foot(0, -0.2, 1.4), foot(0, 0.2, 1.42), 0.045, 0.06, [0.2, 0.23, 0.27]);
    }
    alongTheWay(course, staff, boxes, sticks, snaps, dark);
    grandstand(course, look, short, home, posters, strong, boxes, sticks, signs, summer);
  }
  penaltyArea(course, boxes, sticks, signs, boards, staff, lift);
  const [l, r] = [-1, 1].map((k) => at(0, k * (ROAD + 0.6)).p);
  for (const p of [l, r]) boxes.add(p, lift(p, 4.9), 0.32, 0.32, first);
  boxes.add(lift(l, 4.6), lift(r, 4.6), 0.3, 0.55, first);
  for (const [text, k] of [["Finish", -1], ["Start \u00b7 Finish", 1]] as const) { const { fx, fz } = at(0); poster(signs, lift(mixed(l, r, 0.24), 5.02), lift(mixed(l, r, 0.76), 5.02), 0.84, posters.words(text, "#ffffff", strong, 5.6), 0.32, [fx * k, fz * k]); }
  for (let x = -ROAD, k = 0; x < ROAD; x += 0.5, k++) for (let j = 0; j < 2; j++) { const q = at(0.35 * j - 0.2, x + 0.25).p, e = at(0.35 * j + 0.15, x + 0.25).p; boxes.add(lift(q, 0.035), lift(e, 0.035), 0.25, 0.006, (k + j) % 2 ? dark : white); }
  if (relay) swapZone(course, boxes, sticks, staff, lift);
  // The timing line after the range: red across the track, with the light barrier, and a clock in front of the crowd, out of the way of the cameras
  const timing = timingAt(course), red = hex("#d8231f");
  for (let x = -ROAD; x < ROAD; x += 1) boxes.add(lift(at(timing, x).p, 0.036), lift(at(timing, Math.min(ROAD, x + 1)).p, 0.036), 0.34, 0.007, red);
  for (const k of [-1, 1]) { const p = at(timing, k * (ROAD + 0.35)).p; boxes.add(p, lift(p, 0.95), 0.2, 0.2, red); boxes.add(lift(p, 0.95), lift(p, 1.08), 0.24, 0.24, white); }
  { const a = at(timing, -side * (ROAD + 0.8)).p, b = at(timing, -side * (ROAD + 2.6)).p, { fx, fz } = at(timing); for (const p of [a, b]) sticks.add(p, lift(p, 2.5), 0.04, 0.04, dark); for (const k of [-1, 1]) poster(signs, lift(a, 2.2), lift(b, 2.2), 0.62, posters.words("Time", "#ffffff", "#d8231f", 2.9), 0.12, [fx * k, fz * k]); }
  // Poles along the edge, closer together in the bends
  for (let s = 20; s < long - 10; s += 12) for (const way of [-1, 1]) {
    if (s > mats.from - 30 && way === side) continue;
    const p = at(s, way * (ROAD + 0.35)).p;
    sticks.add(p, lift(p, 1.05), 0.022, 0.022, hex(way < 0 ? "#2b6cb8" : "#c23b34"));
  }

  const poles = { small: windFlags(course), tall: crowded ? tallFlags(course, rowsOf(look.place.loud)) : [] };
  for (const p of poles.small) sticks.add(p, lift(p, POLE.small), 0.018, 0.018, white);
  for (const p of poles.tall) sticks.add(p, lift(p, POLE.tall), 0.06, 0.06, white, 0.6);

  const { inTheWay, lit, ...live } = landmarks(course, look.place, boxes, sticks, { summer, night: look.light.night > 0 }), { open = 1 } = look.place, lamps = look.light.night ? floodlights(course, boxes, sticks) : [];

  // The trees by square, so that only those in sight are drawn
  const groups = new Map<string, typeof course.trees>();
  let birches = 0;
  const trees = course.trees.filter((t) => t.seed < open && !inTheWay(t.p)).filter((t, i) => summer || look.place.frosty || i % 9 || t.away > 30 || birches++ > 26 || birch(t, sticks));
  for (const t of trees) { const k = `${Math.floor(t.p[0] / SQUARE)} ${Math.floor(t.p[2] / SQUARE)}`; groups.set(k, [...groups.get(k) ?? [], t]); }
  const list = new Float32Array(trees.length * 5), squares: World["squares"] = [];
  let k = 0;
  for (const [key, own] of groups) {
    const [i, j] = key.split(" ").map(Number);
    squares.push({ from: k, amount: own.length, x: (i + 0.5) * SQUARE, z: (j + 0.5) * SQUARE });
    for (const t of own) list.set([...t.p, t.high, t.seed], k++ * 5);
  }
  const shine = new Specks();
  for (const l of lamps) shine.add([l.p[0], l.p[1] + l.high, l.p[2]], l.high * 0.36, 0.42);
  return { course, snaps, shine, live, flags: poles, glow: lamps.length ? paint.lamps(...pools(course, [...lamps, ...lit.map((l) => ({ ...l, high: 0, bright: 0.85 }))])) : null, peaks: hills && paint.mesh(hills.values, hills.corners), land: paint.mesh(land, corners), track: paint.mesh(new Float32Array(verts), new Uint32Array(index)), trees: paint.many("tree", list), farTrees: paint.many("farTree", list), squares, boxes: paint.many("box", boxes.data.slice(0, boxes.count * 13)), sticks: paint.many("stick", sticks.data.slice(0, sticks.count * 13)), signs: paint.many("sign", signs.data.slice(0, signs.count * signs.each)), ...crowdOf(paint, [...place.crowd, ...staff]) };
}
