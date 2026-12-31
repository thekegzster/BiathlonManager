// The course as a place in the woods: the loop from the map, its hills, the range and the trees.
// All in metres; y is up. Nothing in here knows how it is drawn.
import { clamp, mean } from "../../core/util.ts";
import { CLIMB_ON_MAP, climbShape, CREST, steepAt } from "../../race/climb.ts";
import { MATS, RANGE_AT } from "../../race/live.ts";
import { LAP_PARTS } from "../../race/simulate.ts";
import { coursePath } from "../../race/venues.ts";
import { type Terrain, terrainOf } from "../../race/terrain.ts";
import { scatter } from "../stage.ts";

export type Vec = [number, number, number];
/** Somewhere along the lap, and which way it goes there. */
export interface Spot {
  p: Vec;
  /** Ahead, seen from above. */
  fx: number;
  fz: number;
  /** Up or down, as a share of the way. */
  grade: number;
}
export interface Tree {
  p: Vec;
  high: number;
  seed: number;
  /** Metres to the track. */
  away: number;
}
export interface Loop { s: number; side: number; straight: number; r: number; long: number }
export interface Course {
  /** Metres in a lap. */
  long: number;
  /** `s`: metres along the lap; `side`: metres to the right. */
  at(s: number, side?: number): Spot;
  /** Someone who would be at `s` at an even pace: where the hills have put them, and how much faster than that they go there. */
  rolled(s: number): { s: number; k: number };
  ground(x: number, z: number): number;
  /** Metres to the middle of the track. */
  away(x: number, z: number): number;
  box: { x0: number; x1: number; z0: number; z1: number };
  /** The ground in cells. */
  nx: number;
  nz: number;
  /** Which side of the track the targets are on: 1 right, -1 left. */
  side: number;
  mats: { from: number; step: number; side: number };
  /** The penalty loop: two straights and two bends. `s`: its middle along the lap; `side`: the straight next to the track. */
  loop: Loop;
  climb: { from: number; to: number };
  trees: Tree[];
}

export const ROAD = 4; // metres from the middle to the edge
export const CELL = 6;
const STEP = 4, CLEAR = 8.5; // no tree this close to the track
export const TARGETS = 50;
export const MAT_HIGH = 0.08;
/** Metres along the lap to the middle of a mat. Number 1 is the closest to the penalty loop. */
/** Where the time is taken after the range: they are out of the penalty loop, and back on the track. */
export const timingAt = ({ loop }: Pick<Course, "loop">): number => loop.s + loop.straight / 2 + 8;
export const matAlong = ({ mats }: Course, mat: number): number => mats.from + mats.step * (MATS + 0.5 - mat);
/** On top of a mat, or on the way up there: the snow around the mats and in the loop is higher, too. */
export const onMat = (spot: Spot, k = 1): Spot => ({ ...spot, p: [spot.p[0], spot.p[1] + MAT_HIGH * k, spot.p[2]] });

/** The drawing of the lap as points at equal distances. */
function outline(path: string, n: number): [number, number][] {
  const num = path.match(/-?[\d.]+/g)!.map(Number), fine: [number, number][] = [[num[0], num[1]]];
  for (let i = 2; i + 5 < num.length; i += 6) {
    const [x0, y0] = fine[fine.length - 1], [x1, y1, x2, y2, x3, y3] = num.slice(i, i + 6);
    for (let k = 1; k <= 24; k++) {
      const t = k / 24, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      fine.push([a * x0 + b * x1 + c * x2 + d * x3, a * y0 + b * y1 + c * y2 + d * y3]);
    }
  }
  const [first] = fine, last = fine[fine.length - 1];
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) > 1) fine.push([...first]);
  const sums = [0];
  for (let i = 1; i < fine.length; i++) sums.push(sums[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const all = sums[sums.length - 1], scale = n * STEP / all, out: [number, number][] = [];
  for (let i = 0, k = 0; i < n; i++) {
    const want = i / n * all;
    while (sums[k + 1] < want) k++;
    const t = (want - sums[k]) / (sums[k + 1] - sums[k] || 1);
    out.push([scale * (fine[k][0] + t * (fine[k + 1][0] - fine[k][0])), scale * (fine[k][1] + t * (fine[k + 1][1] - fine[k][1]))]);
  }
  return out;
}
const smooth = (from: number, to: number, x: number) => { const t = clamp((x - from) / (to - from), 0, 1); return t * t * (3 - 2 * t); };
const hump = (x: number, from: number, to: number, soft = 0.012) => smooth(from - soft, from + soft, x) * (1 - smooth(to - soft, to + soft, x));

/** How long the part of the hill is that is skied by hand, up to the crest. */
const CLIMB_SPEED = 4.9;
export const hillMetres = (t: Terrain): number => t.climb.seconds * CLIMB_SPEED;
/** Metres above the range all along the lap. */
function heights(t: Terrain, n: number, seed: number, venue: string): number[] {
  const part = RANGE_AT / LAP_PARTS, foot = (t.climb.part - 1 + t.climb.from) * part, top = foot + CLIMB_ON_MAP * part, long = n * STEP;
  const steep = [0.075, 0.105, 0.135][t.hills + 1], roll = [0.022, 0.038, 0.05][t.hills + 1], shape = climbShape(venue), hill = hillMetres(t), usual = mean(shape), flat = (x: number) => 1 - smooth(RANGE_AT - 0.03, RANGE_AT - 0.01, x) - (1 - smooth(0.015, 0.045, x));
  const up = Array.from({ length: n }, (_, i) => {
    const x = i / n, big = hump(x, foot, top), last = hump(x, 0.8, 0.875);
    // Its walls and its flats, as they are when it is skied by hand
    const share = CREST - (top - x) * long / hill, k = share > 0 && x < top ? 0.35 + 0.65 * steepAt(shape, share) / usual : 0.85;
    return flat(x) * (steep * k * big + (1 - big) * (0.06 * t.approach * last + (1 - last) * roll * (Math.sin(2 * Math.PI * (4.3 * x + scatter(seed))) + 0.6 * Math.sin(2 * Math.PI * (9.1 * x + scatter(seed + 1))))));
  });
  // What went up comes down again, wherever it isn't the climb, the range or the way there
  const rest = up.map((_, i) => { const x = i / n; return flat(x) * (1 - hump(x, foot, top)) * (1 - hump(x, 0.8, 0.875)); }), over = up.reduce((a, b) => a + b, 0) / rest.reduce((a, b) => a + b, 0);
  let h = 0;
  const out = up.map((g, i) => { const was = h; h += (g - over * rest[i]) * long / n; return was; });
  return out.map((_, i) => (out[(i + n - 1) % n] + 2 * out[i] + out[(i + 1) % n]) / 4);
}

/** 150 metres, and half of that where the laps are short. */
function penaltyLoop(km: number, from: number, side: number): Loop {
  const [r, straight] = km < 1.9 ? [6.6, 17] : [10.6, 42];
  return { s: from + 10 + straight / 2 + r, side: side * 9.6, straight, r, long: 2 * straight + 2 * Math.PI * r };
}
/** `d` metres round the loop from the middle of the straight next to the track; `out`: metres out from the middle of the lane. */
export function roundLoop({ at, loop }: Course, d: number, out = 0): Vec {
  const { straight, r, long } = loop, half = straight / 2, bend = Math.PI * r, x = ((d % long) + long) % long, way = Math.sign(loop.side);
  const spot = (ds: number, across: number): Vec => at(loop.s + ds, loop.side + way * across).p;
  if (x < half) return spot(x, -out);
  if (x < half + bend) { const a = (x - half) / r; return spot(half + (r + out) * Math.sin(a), r - (r + out) * Math.cos(a)); }
  if (x < half + bend + straight) return spot(half - (x - half - bend), 2 * r + out);
  if (x < 2 * bend + half + straight) { const a = (x - half - bend - straight) / r; return spot(-half - (r + out) * Math.sin(a), r + (r + out) * Math.cos(a)); }
  return spot(x - long, -out);
}
/**
 * Slow uphill and fast downhill, in the same time for the lap. What counts is the slope of the last
 * metres: they take their speed along. On the range it is flat, and everything stays as it is.
 */
function rolling(h: number[], long: number): Course["rolled"] {
  const n = h.length, end = Math.floor(RANGE_AT * n) - 3, slope = (i: number) => (h[Math.max(0, i + 1)] - h[Math.max(0, i - 9)]) / (STEP * Math.max(1, i + 1 - Math.max(0, i - 9)));
  const free = Array.from({ length: end }, (_, i) => clamp(Math.exp(-5.4 * slope(i)), 0.55, 1.7)), edge = (i: number) => smooth(0, 12, i) * (1 - smooth(end - 14, end, i));
  const speeds = (c: number) => free.map((k, i) => 1 + (k * c - 1) * edge(i)), time = (c: number) => speeds(c).reduce((sum, k) => sum + 1 / k, 0);
  let low = 0.5, high = 2;
  for (let i = 0; i < 40; i++) { const c = (low + high) / 2; if (time(c) > end) low = c; else high = c; }
  const k = speeds(low), at = [0];
  for (const x of k) at.push(at[at.length - 1] + 1 / x);
  const all = at[end];
  return (s) => {
    const lap = Math.floor(s / long) * long, want = (s - lap) / STEP / end * all;
    if (s < 0 || want >= all) return { s, k: 1 };
    let a = 0, b = end;
    while (b - a > 1) { const m = (a + b) >> 1; if (at[m] <= want) a = m; else b = m; }
    const x = a + (want - at[a]) * k[a], t = x - a;
    return { s: lap + x * STEP, k: mixUp(k[Math.max(0, a - 1)], k[a], k[Math.min(end - 1, a + 1)], t) };
  };
}
/** Speeds are for the middle of every step. */
const mixUp = (before: number, here: number, after: number, t: number) => t < 0.5 ? before + (here - before) * (0.5 + t) : here + (after - here) * (t - 0.5);
const known = new Map<string, Course>();
export function courseOf(venue: string, km: number): Course {
  const key = `${venue} ${km}`;
  let c = known.get(key);
  if (!c) known.set(key, c = build(venue, km));
  return c;
}
function build(venue: string, km: number): Course {
  const terrain = terrainOf(venue), seed = [...venue].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7), n = Math.round(1000 * km / STEP), long = n * STEP, line = outline(coursePath(venue), n), h = heights(terrain, n, seed, venue);
  const at = (s: number, side = 0): Spot => {
    const x = ((s % long) + long) % long / STEP, i = Math.floor(x), t = x - i, P = (k: number) => line[(k + n) % n], H = (k: number) => h[(k + n) % n];
    // A curve through the points, so that nobody turns in jerks
    const curve = (a: number, b: number, c: number, d: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
    const slope = (a: number, b: number, c: number, d: number) => 0.5 * (c - a) + t * (2 * a - 5 * b + 4 * c - d) + 1.5 * t * t * (3 * (b - c) + d - a);
    const four = [P(i - 1), P(i), P(i + 1), P(i + 2)], [px, pz] = [0, 1].map((k) => curve(four[0][k], four[1][k], four[2][k], four[3][k])), [dx, dz] = [0, 1].map((k) => slope(four[0][k], four[1][k], four[2][k], four[3][k]));
    const d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d, y = [H(i - 1), H(i), H(i + 1), H(i + 2)] as const;
    return { p: [px - fz * side, curve(...y), pz + fx * side], fx, fz, grade: slope(...y) / STEP };
  };
  // The targets are on the outside of the loop
  const mid = line.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n], [0, 0]), there = at(0.95 * long), side = (mid[0] - there.p[0]) * -there.fz + (mid[1] - there.p[2]) * there.fx > 0 ? -1 : 1;
  const straight = (1 - RANGE_AT) * long, step = Math.min(2.6, 0.42 * straight / MATS), from = RANGE_AT * long + 0.14 * straight, loop = penaltyLoop(km, from + step * MATS, side);
  const xs = line.map((p) => p[0]), zs = line.map((p) => p[1]), wide = 190, box = { x0: Math.min(...xs) - wide, x1: Math.max(...xs) + wide, z0: Math.min(...zs) - wide, z1: Math.max(...zs) + wide };

  // Where the ground is close to the track it goes along with it, and further away it is hilly
  const coarse = line.map((p, i) => [p[0], p[1], h[i]] as Vec).filter((_, i) => i % 3 === 0);
  const wave = (x: number, z: number) => Math.sin(x / 61 + seed) * Math.cos(z / 47 + 2 * seed) + 0.5 * Math.sin(x / 23 + z / 31 + seed) + 0.6 * Math.sin((x - z) / 120 + 3 * seed);
  const inRange = (x: number, z: number, more: number) => {
    const dx = x - there.p[0], dz = z - there.p[2], along = dx * there.fx + dz * there.fz, out = (-dx * there.fz + dz * there.fx) * side;
    return Math.max(Math.abs(along) - (straight / 2 + 12), -28 - out, out - (TARGETS + 20)) < more;
  };
  const [cx, cz, cy] = [0, 1, 2].map((k) => Float64Array.from(coarse, (p) => p[k])), many = coarse.length;
  const near = (x: number, z: number) => {
    let sum = 0, weight = 0, best = Infinity;
    for (let i = 0; i < many; i++) {
      const dx = x - cx[i], dz = z - cz[i], d = dx * dx + dz * dz, e = d + 20, w = 1 / (e * e * e);
      sum += w * cy[i];
      weight += w;
      if (d < best) best = d;
    }
    return { y: sum / weight, away: Math.sqrt(best) };
  };
  // Worked out once on a grid, and in between from the corners around
  const nx = Math.ceil((box.x1 - box.x0) / CELL) + 1, nz = Math.ceil((box.z1 - box.z0) / CELL) + 1, level = h[Math.round(0.95 * n)], heightsHere = new Float32Array(nx * nz), awayHere = new Float32Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = box.x0 + i * CELL, z = box.z0 + j * CELL, { y, away } = near(x, z);
    awayHere[i * nz + j] = away;
    heightsHere[i * nz + j] = inRange(x, z, CELL) ? level : y + smooth(9, 90, away) * (9 + 8 * wave(x, z)) + 34 * smooth(80, 210, away);
  }
  const between = (all: Float32Array) => (x: number, z: number) => {
    const u = clamp((x - box.x0) / CELL, 0, nx - 1.001), v = clamp((z - box.z0) / CELL, 0, nz - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = i * nz + j;
    return (1 - a) * ((1 - b) * all[k] + b * all[k + 1]) + a * ((1 - b) * all[k + nz] + b * all[k + nz + 1]);
  };
  const away = between(awayHere), ground = between(heightsHere);
  const trees: Tree[] = [], gap = 7.5;
  for (let x = box.x0, i = 0; x < box.x1; x += gap) for (let z = box.z0; z < box.z1; z += gap) {
    i++;
    const tx = x + gap * scatter(i), tz = z + gap * scatter(i + 0.5), d = away(tx, tz), thick = 0.5 + 0.5 * Math.sin(tx / 37 + seed) * Math.cos(tz / 29) + 0.25;
    if (d < CLEAR || scatter(i * 3) > thick * (d < 14 ? 0.75 : 1) || inRange(tx, tz, 4)) continue;
    trees.push({ p: [tx, ground(tx, tz) - 0.3, tz], high: (d < 16 ? 6 : 8) + 8 * scatter(i * 7), seed: scatter(i * 11), away: d });
  }
  const part = RANGE_AT / LAP_PARTS * long, foot = (terrain.climb.part - 1 + terrain.climb.from) * part;
  return { long, at, rolled: rolling(h, long), ground, away, box, nx, nz, side, mats: { from, step, side: side * 7.5 }, loop, climb: { from: foot, to: foot + CLIMB_ON_MAP * part }, trees };
}
