// Room for everybody: the race only knows when they pass its checkpoints, so two of them can be at
// the same spot of the track. Here they move over for each other. It is only how it looks: places
// and gaps come from where they really are.
import { clamp } from "../../core/util.ts";
import { type Course, onMat, roundLoop } from "./course.ts";
import { ease, type Now } from "./paths.ts";

const ABREAST = 1.3, LONG = 2.5, SEEN = 5.5; // metres: next to each other, one behind the other, and when they begin to move over
const EDGE = 3.4, LOOP_EDGE = 2.2;
const BACK = 0.45; // how fast they return to their own line, per second
const ROUNDS = 10, MOST = 9;
const ACROSS = 2.2, ALONG = 1.8; // metres a second at most

interface One { o: Now; s: number; x: number; low: number; high: number; dx: number; dz: number; most: number }
/** How free they are to move over: not at all at a mat, and not with somebody to touch. */
function freedom({ walker: w, s }: Now, clock: number): number {
  let free = 1;
  if (w.from) free = Math.min(free, ease((clock - w.start - 3) / 4));
  if (w.to) free = Math.min(free, Math.max(ease((w.end - 6 - clock) / 4), ease((clock - w.end - 1.5) / 3)));
  for (const p of w.pieces) if (p.kind === "mat") free = Math.min(free, ease((Math.abs(s - p.s0) - 1.5) / 9));
  return free;
}
/** Moves those who are too close to each other. `dt`: seconds of the race since the last time; Infinity after a cut. */
export function makeRoom(out: Now[], clock: number, course: Course, dt: number): void {
  const track: One[] = [], loop: One[] = [], back = Math.exp(-BACK * dt), inwards = -Math.sign(course.loop.side);
  for (const o of out) {
    const { walker: w, side, round } = o;
    if (o.pose !== "ski" || (w.gate && clock < w.start)) { w.dodge = [0, 0]; continue; }
    const [dx, dz] = w.dodge.map((v) => v * back);
    if (round) {
      // On the way in and out as next to the track, and in between all of the loop
      const k = ease(Math.min(round.d, round.far - round.d) / 12);
      loop.push({ o, s: round.d % course.loop.long, x: round.out, low: round.out + (-LOOP_EDGE - round.out) * k, high: round.out + 0.9 + (LOOP_EDGE - round.out - 0.9) * k, dx: dx * inwards, dz, most: MOST });
      continue;
    }
    // Off the track, on the way to a mat or the loop, there is only a little room towards it
    const free = freedom(o, clock), off = ease((Math.abs(side) - 2.7) / 1.5), far = Math.max(EDGE, Math.abs(side)), near = -EDGE + (Math.abs(side) - 0.9 + EDGE) * off, [low, high] = side > 0 ? [near, far] : [-far, -near];
    track.push({ o, s: o.s % course.long, x: side, low: side + (low - side) * free, high: side + (high - side) * free, dx, dz, most: MOST * free });
  }
  spread(track, course.long);
  spread(loop, course.loop.long);
  // Nobody jumps to the side
  const step = (from: number, to: number, speed: number) => clamp(to, from - speed * dt, from + speed * dt);
  for (const a of track) {
    const was = a.o.walker.dodge, dx = clamp(a.x + step(was[0], a.dx, ACROSS), a.low, a.high) - a.x, dz = clamp(step(was[1], a.dz, ALONG), -a.most, a.most);
    a.o.walker.dodge = [dx, dz];
    if (!dx && !dz) continue;
    a.o.side += dx;
    a.o.spot = onMat(course.at(a.o.s + dz, a.o.side), a.o.rise ?? 0);
  }
  for (const a of loop) {
    const was = a.o.walker.dodge, dx = clamp(a.x + step(was[0] * inwards, a.dx, ACROSS), a.low, a.high) - a.x, dz = step(was[1], a.dz, ALONG);
    a.o.walker.dodge = [dx * inwards, dz];
    if (!dx && !dz) continue;
    const { d, out } = a.o.round!, here = roundLoop(course, d + dz, out + dx), next = roundLoop(course, d + dz + 0.4, out + dx), long = Math.hypot(next[0] - here[0], next[2] - here[2]) || 1;
    a.o.spot = onMat({ p: here, fx: (next[0] - here[0]) / long, fz: (next[2] - here[2]) / long, grade: 0 }, a.o.rise);
  }
}
function spread(all: One[], long: number): void {
  all.sort((a, b) => a.s - b.s);
  const pairs: [One, One, number][] = [], n = all.length;
  // Also across the line, where a lap ends
  for (let i = 0; i < n; i++) for (let k = 1; k < n; k++) {
    const a = all[i], b = all[(i + k) % n], ds = (b.s - a.s + long) % long;
    if (ds > SEEN + 2 * MOST) break;
    if (a.most || b.most) pairs.push([a, b, ds]);
  }
  for (const a of all) [a.dx, a.dz] = [clamp(a.x + a.dx, a.low, a.high) - a.x, clamp(a.dz, -a.most, a.most)];
  for (let round = 0; round < ROUNDS; round++) for (const [a, b, ds] of pairs) {
    const gap = ds + b.dz - a.dz, far = Math.abs(gap), wanted = ABREAST * (1 - ease((far - LONG) / (SEEN - LONG)));
    if (wanted <= 0) continue;
    const across = b.x + b.dx - a.x - a.dx, short = wanted - Math.abs(across);
    if (short <= 0.001) continue;
    const way = across > 0.001 || (across > -0.001 && a.o.walker.id < b.o.walker.id) ? 1 : -1, [ka, kb] = !a.most ? [0, 1] : !b.most ? [1, 0] : [0.5, 0.5];
    const xa = clamp(a.x + a.dx - way * short * ka, a.low, a.high) - a.x, xb = clamp(b.x + b.dx + way * short * kb, b.low, b.high) - b.x, left = short - Math.abs(xa - a.dx) - Math.abs(xb - b.dx);
    [a.dx, b.dx] = [xa, xb];
    // No room to the side: a little further back, and ahead
    if (left > 0.05 && far < LONG) {
      const on = gap >= 0 ? 1 : -1, more = (LONG - far) * Math.min(1, left / 0.5);
      a.dz = clamp(a.dz - on * more * ka, -a.most, a.most);
      b.dz = clamp(b.dz + on * more * kb, -b.most, b.most);
    }
  }
}
