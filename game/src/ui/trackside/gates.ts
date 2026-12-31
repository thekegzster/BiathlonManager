// The start of a pursuit: three lanes with everybody behind each other, off one by one, as far
// behind the first as they were in the sprint.
import { ease, GATES, type Walker } from "./paths.ts";
import type { Course, Vec } from "./course.ts";
import type { Camera, Color, Shapes } from "./draw.ts";

const RED: Color = [0.8, 0.16, 0.15], WHITE: Color = [0.95, 0.96, 0.98], BLUE: Color = [0.14, 0.32, 0.58];
const CLEARED = 12; // seconds after the last one is off
/** What stands between the lanes. It is taken away when everybody is out on the course. */
export function startLanes(clock: number, people: Walker[], { at }: Course, boxes: Shapes): void {
  const waiting = people.filter((w) => w.gate), last = Math.max(...waiting.map((w) => w.start));
  if (!waiting.length || clock > last + CLEARED) return;
  const rows = Math.ceil(waiting.length / GATES.lanes), back = Math.min(48, rows * GATES.gap + 1), edge = GATES.lanes / 2 * GATES.wide, up = (s: number, x: number, y: number): Vec => { const { p } = at(s, x); return [p[0], p[1] + y, p[2]]; };
  for (let k = 0; k <= GATES.lanes; k++) {
    const x = k * GATES.wide - edge;
    for (let s = -1, i = 0; s > -back; s -= 2, i++) boxes.add(up(s, x, 0.13), up(s - 1.7, x, 0.13), 0.06, 0.12, i % 2 ? WHITE : RED);
  }
  // The line they wait at
  for (let k = 0; k < GATES.lanes; k++) boxes.add(up(0.75, k * GATES.wide - edge + 0.2, 0.05), up(0.75, (k + 1) * GATES.wide - edge - 0.2, 0.05), 0.08, 0.01, BLUE);
}

const SHOT_SEC = 26; // of the race, so half of that at twice its speed
/** Slowly along them, and now and then from another side. `cut` changes with every one. */
export function startCamera(clock: number, { at, side }: Course): Camera & { cut: number } {
  const cut = Math.floor(clock / SHOT_SEC), k = ease(clock / SHOT_SEC - cut), mix = (a: number, b: number) => a + (b - a) * k, up = (s: number, x: number, y: number): Vec => { const { p } = at(s, x); return [p[0], p[1] + y, p[2]]; };
  switch (cut % 3) {
    // In front of them, under the arch
    case 0: return { cut, eye: up(mix(15, 12), side * mix(2.8, 1.2), mix(2.9, 2.5)), to: up(-6, 0, 0.9), zoom: 34 };
    // Low at the edge of the track, close to those who push off
    case 1: return { cut, eye: up(mix(10.5, 8.5), side * mix(4.7, 4.4), mix(1.5, 1.8)), to: up(-6, -side * 0.8, 1), zoom: 40 };
    // From behind, out onto the course
    default: return { cut, eye: up(mix(-17, -14), side * mix(7.5, 6.5), mix(5.4, 4.6)), to: up(4, 0, 0.6), zoom: 42 };
  }
}
