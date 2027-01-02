// Where everybody is, from the start to the finish: along the lap, on a mat, or in the penalty
// loop. The race only says when they pass its checkpoints; this is what happens in between.
import { clamp, groupBy, sum } from "../../core/util.ts";
import { FORMATS } from "../../race/formats.ts";
import { MATS, RANGE_AT, type Shoot } from "../../race/live.ts";
import { LAP_PARTS, RANGE_EXIT_SEC, type RaceEvent } from "../../race/simulate.ts";
import type { RaceType } from "../../core/types.ts";
import { type Course, matAlong, onMat, roundLoop, timingAt, type Spot } from "./course.ts";

/** Skiing from `s0` to `s1` (metres since their start), at a mat, doing penalty loops, or brought to a halt; `fell`: on the ground. */
export interface Piece { fell?: boolean; t0: number; t1: number; kind: "ski" | "mat" | "loop" | "halt"; s0: number; s1: number; m0: number; m1: number; loops: number; shot?: Shoot; side: number }
export interface Walker {
  id: string;
  name: string;
  nation: string;
  pieces: Piece[];
  start: number;
  end: number;
  /** 0 when it isn't a relay. */
  leg: number;
  /** Their last step is over the line that ends the race. */
  home: boolean;
  /** Their own line on the track, metres to the right. */
  lane: number;
  /** How far back they stand before a start together. */
  row: number;
  /** In a relay: whom they take over from, and who goes on for them. */
  from?: Walker;
  to?: Walker;
  /** Where they stand for it, metres to the right, and when those in front of them there go. */
  slot: number;
  queue: number[];
  /** In a pursuit they wait in one of the start lanes until it is their turn: `slot` and `queue` are for that. */
  gate?: boolean;
  /** Metres to the right and ahead of where they would be, to have room; see roomy.ts. */
  dodge: [side: number, along: number];
  /** From when to when they have only one pole. */
  onePole?: [number, number];
  /** How hard they ski until when: from -1 (recovering) to 1 (attacking). */
  drives: { to: number; drive: number; /** How much of their legs is gone by then. */ gone: number }[];
}
export interface Now {
  walker: Walker;
  spot: Spot;
  /** Metres since their start. */
  s: number;
  side: number;
  speed: number;
  pose: "ski" | "prone" | "stand";
  shot?: Shoot;
  piece?: Piece;
  /** How tight the bend is, to the right: 1 over its radius. */
  bend: number;
  /** How high they are above the track. */
  rise?: number;
  /** In the penalty loop: metres round it, and out from the middle. */
  round?: { d: number; out: number; far: number };
}
// A handover: the next one waits just before the line, rolls when the other one is close, and is touched on the back at the line
export const SWAP = { ahead: 0.85, beside: 0.62, roll: 2.6, speed: 4.3 };
const WAIT_SEC = 25, SLOTS = [-3, -1, 1, 3], QUEUE = 2.6, SWAP_AWAY = 13;
/** The start of a pursuit: metres from one lane to the next, and from one athlete to the next behind them. */
export const GATES = { lanes: 3, wide: 2.4, gap: 2.6 };
const PUSH_OFF = 1.5, MADE_UP = 45, STEP_UP = 2; // seconds: getting up to speed, until that no longer shows, and moving up in the lane
const LANE = 1.3; // metres between the lines they ski in
const DOWN_SEC = 5.5; // on the mat before the first shot
const DOWN_LEAST = 3.5, INTO_SPEED = 8; // those with a mat at the far end are quicker about it, and don't have to race there
const IN_LEAST = 6.5; // nobody dawdles to one of the closest mats: they are down a little earlier instead
const OFF_TRACK = 0.65; // how high the snow is there, next to a mat
const LEAVE_SEC = 2.4; // up again after the last one
/** When somebody lies down, or stands, on their mat. */
export function downAt(e: Pick<RaceEvent, "tStart" | "shotTimes">, mat: number, course: Course): number {
  const way = matAlong(course, mat) - RANGE_AT * course.long, first = e.shotTimes![0];
  return e.tStart + Math.max(3, Math.min(way / IN_LEAST - BRAKE_SEC / 2, Math.max(first - DOWN_SEC, Math.min(first - DOWN_LEAST, way / INTO_SPEED))));
}
const BRAKE_SEC = 3, AWAY_SEC = 4.5; // slowing down to the mat, and up to speed again from it
const ALL_OUT = 0.013; // the speed order of somebody who clearly attacks
const LEVEL_AT = 100; // metres past the penalty loop: from here on it no longer matters which mat they had

export function walkers(events: readonly RaceEvent[], shoots: Shoot[], course: Course, type: RaceType, together: boolean): Walker[] {
  const shot = new Map(shoots.map((s) => [`${s.fullName} ${s.startOffset} ${s.checkpointIndex}`, s])), { penalty, spares } = FORMATS[type], { long } = course, timeOnly = penalty > 30;
  const line = Math.max(...events.map((e) => e.checkpointIndex));
  // Some hand over right after the shooting. From the mat to the line it takes longer than the clock says: everybody gets there as much later, and the next one skis that off on the first lap
  const atRange = new Set(events.filter((e) => e.isFinish && e.checkpointType === "SHOOT").map((e) => e.leg ?? 0)), further = (long - course.mats.from) / 8.2 - (RANGE_EXIT_SEC - LEAVE_SEC) + AWAY_SEC / 2;
  const pursuit = together && type === "PU", rows = together && !pursuit;
  const all = [...groupBy(events.filter((e) => !e.lapped), (e) => `${e.fullName}|${e.startOffset}`)].map(([id, own], index): Walker => {
    const pieces: Piece[] = [], { fullName, nation, startOffset } = own[0], later = atRange.has((own[0].leg ?? 0) - 1) ? further : 0, points: { t: number; s: number }[] = [{ t: startOffset + later, s: 0 }];
    // Through all the points at a pace that never jumps and never goes back
    const skiAll = (toMat = false) => {
      const first = pieces[pieces.length - 1]?.kind === "mat", held: [t: number, speed: number][] = [];
      if (first || toMat) {
        // Somebody at a mat stands still: the way next to it gets slower evenly, and the rest of that way a little faster
        const alone = points.length === 2, split = (i: number, up: number, down: number) => {
          const a = points[i], b = points[i + 1], T = b.t - a.t, room = Math.min(1, 0.85 * T / Math.max(0.1, up + down)), u = up * room, d = down * room, v = (b.s - a.s) / (T - (u + d) / 2);
          points.splice(i + 1, 0, ...(u ? [{ t: a.t + u, s: a.s + v * u / 2 }] : []), ...(d ? [{ t: b.t - d, s: b.s - v * d / 2 }] : []));
          if (u) held.push([a.t, 0], [a.t + u, v]);
          if (d) held.push([b.t - d, v], [b.t, 0]);
        };
        if (toMat) split(points.length - 2, first && alone ? AWAY_SEC : 0, BRAKE_SEC);
        if (first && !(toMat && alone)) split(0, AWAY_SEC, 0);
      }
      const n = points.length, d = points.slice(1).map((p, i) => (p.s - points[i].s) / Math.max(0.1, p.t - points[i].t)), m = points.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
      for (const [t, speed] of held) m[points.findIndex((p) => p.t === t)] = speed;
      for (let i = 0; i + 1 < n; i++) pieces.push({ t0: points[i].t, t1: points[i + 1].t, kind: "ski", s0: points[i].s, s1: points[i + 1].s, m0: m[i], m1: m[i + 1], loops: 0, side: 0 });
    };
    let late = -later, end = own[own.length - 1].tEnd; // minutes added to the time are skied off over the next lap
    const home = own.find((e) => e.isFinish && e.checkpointType !== "SHOOT")?.lap;
    // The last lap goes on past the range, and they get there bit by bit
    const reached = ({ lap, part }: Pick<RaceEvent, "lap" | "part">) => { const x = part / LAP_PARTS; return RANGE_AT * x + (lap === home ? (1 - RANGE_AT) * x * x : 0); };
    let onePole: Walker["onePole"];
    for (const e of own) {
      const lap = (e.lap - 1) * long;
      if (e.checkpointType !== "SHOOT") {
        if (e.mishap) {
          const { kind, choice, seconds, down } = e.mishap, usual = e.segmentSeconds - seconds, x = clamp((e.mishap.t - e.tStart) / usual, 0, 1), part = e.part - 1 + x, t = e.mishap.t - late * (1 - part / LAP_PARTS), s = lap + reached({ lap: e.lap, part }) * long;
          const v = (reached(e) - reached({ lap: e.lap, part: e.part - 1 })) * long / usual, before = points[points.length - 1];
          if (kind === "pole") onePole = [t, choice === "on" ? Math.max(...own.filter((o) => o.lap === e.lap && o.checkpointType !== "SHOOT").map((o) => o.tEnd)) : t + seconds - 1.5];
          if (choice !== "on" && before && t > before.t + 1 && s > before.s + 2) {
            // They slide to a halt, and need a while to be up to speed again
            const slide = 0.9 * v, up = t + seconds - 0.4, off = { t: up + 3, s: s + slide + 1.65 * v };
            points.push({ t, s });
            skiAll();
            pieces.push({ t0: t, t1: up, kind: "halt", s0: s, s1: s + slide, m0: 0, m1: 0, loops: 0, side: 0, fell: down });
            points.length = 0;
            points.push({ t: up, s: s + slide });
            if (off.t < e.tEnd - 2 && off.s < lap + reached(e) * long - 5) points.push(off);
          }
        }
        points.push({ t: e.tEnd - late * (1 - e.part / LAP_PARTS), s: lap + reached(e) * long });
        if (e.part === LAP_PARTS) late = 0;
        continue;
      }
      const s = shot.get(`${e.fullName} ${e.startOffset} ${e.checkpointIndex}`), { from, step, side } = course.mats, mat = lap + matAlong(course, s?.mat ?? MATS), way = mat - lap - RANGE_AT * long, there = downAt(e, s?.mat ?? MATS, course), up = e.tStart + sum(e.shotTimes!) + LEAVE_SEC;
      // Everybody is at the range a moment early, and earlier with a mat at the far end, or they would have to race there to have time to brake
      const gate = points[points.length - 1], before = points[points.length - 2];
      if (before) gate.t -= Math.min(Math.max(BRAKE_SEC, way / INTO_SPEED + BRAKE_SEC / 2 - (there - gate.t)), 0.2 * (gate.t - before.t));
      points.push({ t: there, s: mat });
      skiAll(true);
      pieces.push({ t0: there, t1: up, kind: "mat", s0: mat, s1: mat, m0: 0, m1: 0, loops: 0, shot: s ?? undefined, side });
      points.length = 0;
      points.push({ t: up, s: mat });
      const loops = Math.max(0, e.misses!), after = own[own.indexOf(e) + 1];
      if (timeOnly) late = loops * penalty;
      if (!timeOnly && e.isFinish && atRange.has(e.leg ?? -1)) {
        end = e.tEnd + further;
        if (loops) {
          const t = up + AWAY_SEC / 2 + (lap + course.loop.s - mat) / 8.2, over = t + loops * penalty * 0.97, at = lap + course.loop.s;
          points.push({ t, s: at });
          skiAll();
          pieces.push({ t0: t, t1: over, kind: "loop", s0: at, s1: at, m0: 0, m1: 0, loops, side: 0 });
          points.length = 0;
          points.push({ t: over, s: at });
        }
        points.push({ t: end, s: lap + long });
      }
      if (timeOnly || !after) continue;
      // The mats are far apart, but in the race everybody leaves the range at the same point: those who lay further back make up for it at once, and not over half a lap
      const at = lap + course.loop.s, middle = lap + from + 15 * step, level = at + LEVEL_AT, speed = (lap + long + reached(after) * long - middle) / (after.tEnd - e.tEnd + RANGE_EXIT_SEC - LEAVE_SEC);
      const levelAt = e.tEnd - (RANGE_EXIT_SEC - LEAVE_SEC) + (level - middle) / speed + AWAY_SEC / 2;
      if (loops) {
        const t = up + AWAY_SEC / 2 + ((at - mat) / speed + (at - middle) / speed) / 2, over = Math.min(levelAt - 6, t + loops * penalty * (spares ? 0.98 : 0.97));
        points.push({ t, s: at });
        skiAll();
        pieces.push({ t0: t, t1: over, kind: "loop", s0: at, s1: at, m0: 0, m1: 0, loops, side: 0 });
        points.length = 0;
        points.push({ t: over, s: at });
      }
      points.push({ t: levelAt, s: level });
    }
    if (points.length > 1) skiAll();
    const parts = own.filter((e) => e.effort !== null).length;
    let gone = 0;
    return { id, name: fullName, nation, pieces, start: startOffset + later, end, leg: own[0].leg ?? 0, home: own[own.length - 1].checkpointIndex === line, lane: ((index * 2) % 5 - 2) * LANE, row: rows && (own[0].leg ?? 1) === 1 ? Math.floor(index / 5) : 0, slot: 0, queue: [], dodge: [0, 0], onePole, drives: own.flatMap((e) => { if (e.effort === null) return []; gone += (1 + (e.cost?.drain ?? 0)) / parts; return [{ to: e.tEnd, drive: clamp(e.effort / ALL_OUT, -1, 1), gone }]; }) };
  });
  for (const leg of groupBy(all.filter((w) => w.leg > 1), (w) => w.leg).values()) {
    leg.sort((a, b) => a.start - b.start).forEach((w, i) => {
      const from = all.find((x) => x.leg === w.leg - 1 && x.nation === w.nation);
      if (!from) return;
      Object.assign(w, { from, slot: SLOTS[(i * 3 + 1) % 4], queue: leg.slice(0, i).filter((_, k) => (i - k) % 4 === 0).map((x) => x.start) });
      from.to = w;
    });
  }
  if (pursuit) {
    const line = [...all].sort((a, b) => a.start - b.start), middle = (GATES.lanes - 1) / 2;
    line.forEach((w, i) => Object.assign(w, { gate: true, slot: (i % GATES.lanes - middle) * GATES.wide, queue: line.slice(0, i).filter((_, k) => (i - k) % GATES.lanes === 0).map((x) => x.start) }));
  }
  return all;
}
/** Metres behind the line for those who are still in front of them in their lane. */
const queued = (w: Walker, t: number): number => GATES.gap * w.queue.reduce((sum, start) => sum + 1 - ease((t - start - 0.2) / STEP_UP), 0);
export const ease = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** The edge of the track on their side of it. */
const verge = (w: Walker) => w.lane < 0 ? -3.6 : 3.6;
const AWAY = 7; // seconds they can still be seen after the finish

/** Where someone is at `t`; null when they aren't out there. */
export function whereIs(w: Walker, t: number, course: Course, before: number): Now | null {
  if (t < w.start - (w.gate ? Infinity : w.from ? WAIT_SEC : before) || t > w.end + (w.to ? SWAP_AWAY : AWAY) || !w.pieces.length) return null;
  const { long, loop, mats } = course;
  let s: number, side = w.lane, rise = 0, speed: number, pose: Now["pose"] = "ski", shot: Shoot | undefined;
  if (t < w.start && w.from) {
    // In from the side, up in the queue, and off when the other one comes
    const left = w.start - t, x = clamp(1 - left / SWAP.roll, 0, 1), here = ease((WAIT_SEC - left) / 5), still = 1 - ease(x);
    s = SWAP.ahead - SWAP.speed * SWAP.roll * (1 - x * x) / 2 - QUEUE * still * w.queue.reduce((sum, start) => sum + 1 - ease((t - start + 0.8) / 2), 0);
    side = w.slot + (loop.side - w.slot) * (1 - here);
    speed = Math.max(SWAP.speed * x, here < 0.98 ? 1.4 : 0);
  } else if (t < w.start && w.gate) {
    s = -0.4 - queued(w, t);
    side = w.slot;
    speed = (s + 0.4 + queued(w, t - 0.1)) / 0.1;
  } else if (t < w.start) [s, speed] = [-2.8 * w.row, 0];
  else {
    const p = w.pieces.find((p) => t < p.t1) ?? null;
    if (!p) {
      // Over the line they let it run
      const last = w.pieces[w.pieces.length - 1], since = t - last.t1, v = last.kind === "ski" ? Math.max(4, last.m1) : 0;
      const brakes = w.to ? 1.9 : 6;
      s = last.s1 + v * brakes * (1 - Math.exp(-since / brakes));
      speed = v * Math.exp(-since / brakes);
    } else if (p.kind === "ski") {
      const h = p.t1 - p.t0, x = clamp((t - p.t0) / h, 0, 1), y = x * x, z = y * x;
      s = (2 * z - 3 * y + 1) * p.s0 + (z - 2 * y + x) * h * p.m0 + (3 * y - 2 * z) * p.s1 + (z - y) * h * p.m1;
      speed = Math.max(0, ((6 * y - 6 * x) * (p.s0 - p.s1)) / h + (3 * y - 4 * x + 1) * p.m0 + (3 * y - 2 * x) * p.m1);
      const hills = course.rolled(s);
      s = hills.s;
      speed *= hills.k;
    } else if (p.kind === "halt") {
      const x = t - p.t0, gone = Math.exp(-2.4 * x), hills = course.rolled(p.s0 + (p.s1 - p.s0) * (1 - gone));
      s = hills.s;
      speed = 2.4 * (p.s1 - p.s0) * gone * hills.k;
      side += (verge(w) - side) * (1 - gone); // out of the way of the others
    } else if (p.kind === "mat") {
      s = p.s0;
      side = p.side;
      speed = 0;
      shot = p.shot;
      pose = p.shot?.checkpointLabel.includes("prone") ? "prone" : "stand";
      return { walker: w, spot: onMat(course.at(s, side)), s, side, speed, pose, shot, piece: p, bend: 0 };
    } else {
      const far = p.loops * loop.long, d = far * (t - p.t0) / (p.t1 - p.t0), out = w.lane * 0.55 * ease(Math.min(d, far - d) / 12), here = roundLoop(course, d, out), next = roundLoop(course, d + 0.4, out), long = Math.hypot(next[0] - here[0], next[2] - here[2]) || 1, x = d % loop.long, bent = Math.PI * loop.r, half = loop.straight / 2;
      const inBend = (x > half && x < half + bent) || (x > half + bent + loop.straight && x < loop.long - half);
      return { walker: w, spot: onMat({ p: here, fx: (next[0] - here[0]) / long, fz: (next[2] - here[2]) / long, grade: 0 }, OFF_TRACK), s: p.s0, side: loop.side, speed: far / (p.t1 - p.t0), pose, piece: p, rise: OFF_TRACK, round: { d, out, far }, bend: inBend ? Math.sign(loop.side) / loop.r : 0 };
    }
    // Off the track to the mat and back, and to the penalty loop
    const i = p ? w.pieces.indexOf(p) : -1, out = i >= 0 ? w.pieces[i + 1] : undefined, from = i > 0 ? w.pieces[i - 1] : undefined, edge = (q?: Piece) => q?.kind === "mat" ? mats.side : q?.kind === "loop" ? loop.side : null;
    // Along behind the mats, never over the ones of the others
    const aside = (q: Piece | undefined, d: number) => {
      const at = edge(q);
      if (at === null) return;
      const behind = q!.kind === "mat" ? at - Math.sign(at) * 2.9 : at;
      side += (behind - side) * ease(1 - (d - 2) / 18);
      side += (at - side) * ease(1 - d / 3.4);
      rise = Math.max(rise, OFF_TRACK * ease((Math.abs(side) - 3.2) / 0.7), q!.kind === "mat" ? ease((2.8 - d) / 0.9) : 0);
    };
    if (from?.kind === "halt") side += (verge(w) - side) * ease(1 - (t - from.t1 - 1) / 5);
    aside(out, out ? out.s0 - s : 0);
    aside(from, from ? s - from.s0 : 0);
    // From the start in rows; it takes a while until they are one line
    s -= 2.8 * w.row * Math.exp(-(t - w.start) / 45) * (s < long ? 1 : 0);
    if (w.gate && s < long / 2) {
      // From a standstill at the line, all of them the same way, and out of the lane
      const x = t - w.start, v = w.pieces[0].m0, off = Math.exp(-x / PUSH_OFF), fades = 1 - ease(x / MADE_UP);
      s -= (v * PUSH_OFF * (1 - off) + 0.4) * fades + queued(w, t);
      speed *= 1 - off;
      side += (w.slot - side) * (1 - ease((x - 3.5) / 9));
    }
    if (w.from) {
      // Away from the touch: up to speed in some strokes, and to their own line
      const x = t - w.start, T = 4, v = w.pieces[0].m0, by = SWAP.speed - v + SWAP.ahead / T, e = Math.exp(-x / T);
      s += (SWAP.ahead + by * x) * e;
      speed = Math.max(0, speed + (by - (SWAP.ahead + by * x) / T) * e);
      side += (w.slot - side) * (1 - ease((x - 1.5) / 9)) * (s < long / 2 ? 1 : 0);
    }
    if (w.to) {
      // In next to the one who waits, and out of the way afterwards
      const past = t - w.end, beside = w.to.slot + Math.sign(loop.side) * SWAP.beside;
      side += (beside - side) * ease((past + 7) / 4.5);
      if (past > 0) side += (Math.sign(loop.side) * 6.4 - side) * ease((past - 1.4) / 7);
    }
  }
  const spot = onMat(course.at(s, side), rise), then = course.at(s + 6);
  return { walker: w, spot, s, side, speed, pose, shot, rise, piece: w.pieces.find((p) => p.kind === "halt" && t >= p.t0 && t < p.t1), bend: clamp((spot.fx * then.fz - spot.fz * then.fx) / 6, -0.1, 0.1) };
}

/**
 * Who is in front at `t` when the first across the line wins: by where they are, so that it is what
 * the eye sees. On the range whoever came first counts as ahead until somebody leaves; in the
 * penalty loop whoever is out of it first. In a relay one walker for every nation.
 */
export function orderOnTrack(all: readonly Walker[], t: number, course: Course, team: boolean): Walker[] {
  let there = all.filter((w) => t >= w.start && (w.home || t <= w.end + (team ? 1 : 0)));
  if (team) there = [...groupBy(there, (w) => w.nation).values()].map((own) => own.reduce((a, b) => b.leg > a.leg ? b : a));
  const at = there.map((w): [Walker, number, number, number] => {
    if (t >= w.end && w.home) return [w, Infinity, Infinity, w.end];
    const o = whereIs(w, t, course, 0)!, i = w.pieces.findIndex((p) => t < p.t1), p = w.pieces[i], after = w.pieces[i + 1], gate = (s: number) => Math.floor(s / course.long) * course.long + course.mats.from;
    // Past the first mats on the way to one of the others, and on any of them: the same distance
    if (p?.kind === "mat") return [w, w.leg, gate(p.s0), p.t0];
    if (p?.kind === "loop") return [w, w.leg, p.s0, p.t1];
    return after?.kind === "mat" && o.s > gate(after.s0) ? [w, w.leg, gate(after.s0), after.t0] : [w, w.leg, o.s, 0];
  });
  return at.sort((a, b) => b[1] === a[1] ? b[2] === a[2] ? a[3] - b[3] : b[2] - a[2] : b[1] - a[1]).map(([w]) => w);
}
/** Gliding the last metres to a mat, or getting up to speed from one. */
export function byMat(w: Walker, t: number): "in" | "out" | null {
  const i = w.pieces.findIndex((p) => t < p.t1), p = w.pieces[i];
  if (p?.kind !== "ski") return null;
  return w.pieces[i + 1]?.kind === "mat" && p.t1 - t < 1.7 ? "in" : w.pieces[i - 1]?.kind === "mat" && t - p.t0 < 0.7 * AWAY_SEC ? "out" : null;
}
/** How hard they ski at `t`; as usual on the range. */
/** From 0 to 1: it shows from the middle of their race on, and goes away after the line. */
export const tiredAt = (w: Walker, t: number): number => { const i = w.drives.findIndex((d) => t < d.to), d = w.drives[i]; if (!d) return 0; const a = w.drives[i - 1], k = a ? (t - a.to) / (d.to - a.to) : 1; return clamp(1.7 * ((a?.gone ?? 0) * (1 - k) + d.gone * k - 0.42), 0, 1); };
export const driveAt = (w: Walker, t: number): number => w.drives.find((d) => t < d.to)?.drive ?? 0;
/** When they are past the penalty loop at `s`, those who have to go round it as well when they are out of it; undefined if they never get there. */
export function clearOf(w: Walker, s: number, course: Course): number | undefined {
  const loop = w.pieces.find((p) => p.kind === "loop" && Math.abs(p.s0 - s) < 1), ski = w.pieces.find((p) => p.kind === "ski" && p.s0 < s && p.s1 >= s);
  return loop?.t1 ?? (ski && ski.t1 - (sinceThere(w, s, ski.t1, course) ?? 0));
}
export const passKey = (e: Pick<RaceEvent, "fullName" | "startOffset" | "checkpointIndex">): string => `${e.fullName} ${e.startOffset} ${e.checkpointIndex}`;
/** When everybody is seen to cross the timing line after a shooting, or the finish line where they hand over right after it. */
export function rangeTimes(events: readonly RaceEvent[], people: Walker[], course: Course): Map<string, number> {
  const by = new Map(people.map((w) => [w.id, w])), out = new Map<string, number>();
  for (const e of events) {
    const w = e.checkpointType === "SHOOT" && !e.lapped && by.get(`${e.fullName}|${e.startOffset}`);
    if (!w) continue;
    if (e.isFinish) { out.set(passKey(e), w.end); continue; }
    const s = (e.lap - 1) * course.long + timingAt(course), ski = w.pieces.find((p) => p.kind === "ski" && p.t0 > e.tStart && p.s0 < s && p.s1 >= s);
    if (ski) out.set(passKey(e), ski.t1 - (sinceThere(w, s, ski.t1, course) ?? 0));
  }
  return out;
}
const visits = new WeakMap<Walker, Map<number, { from: number; to: number }>>();
/** When they are on the range at the end of this lap: from its start to the timing line behind it. */
function visit(w: Walker, lap: number, course: Course): { from: number; to: number } | null {
  let own = visits.get(w);
  if (!own) visits.set(w, own = new Map());
  if (!own.has(lap)) {
    const mat = w.pieces.find((p) => p.kind === "mat" && Math.floor(p.s0 / course.long) === lap);
    if (!mat) return null;
    const line = lap * course.long + timingAt(course), away = w.pieces.find((p) => p.kind === "ski" && p.t0 >= mat.t1 && p.s0 < line && p.s1 >= line);
    own.set(lap, { from: mat.t0 - (sinceThere(w, (lap + RANGE_AT) * course.long, mat.t0, course) ?? 0), to: away ? away.t1 - (sinceThere(w, line, away.t1, course) ?? 0) : w.end });
  }
  return own.get(lap)!;
}
/** The place somebody came to the range in, until they are over the timing line; null when they aren't there. */
export function rangePlace(w: Walker, all: readonly Walker[], t: number, course: Course): number | null {
  const mat = w.pieces.find((p) => p.kind === "mat" && t < p.t1 + 200 && t > p.t0 - 60), laps = mat ? w.pieces.flatMap((p) => p.kind === "mat" ? Math.floor(p.s0 / course.long) : []) : [];
  const lap = laps.find((l) => { const v = visit(w, l, course)!; return t >= v.from && t < v.to; });
  if (lap === undefined) return null;
  const { from } = visit(w, lap, course)!;
  return all.filter((x) => x !== w && x.leg === w.leg && (visit(x, lap, course)?.from ?? Infinity) < from).length + 1;
}
/** Seconds since `w` was where `s` is; null if that was before they started. */
export function sinceThere(w: Walker, s: number, t: number, course: Course): number | null {
  const at = (x: number) => whereIs(w, x, course, 0)?.s ?? 0;
  let low = w.start, high = Math.min(t, w.end);
  if (at(low) > s) return null;
  for (let i = 0; i < 16; i++) { const mid = (low + high) / 2; if (at(mid) < s) low = mid; else high = mid; }
  return t - high;
}
