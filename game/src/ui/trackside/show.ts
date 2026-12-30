// Behind the menu: a race that goes on, filmed the way a broadcast opens. Three calm shots at
// every stop: the stadium from a crane, the hills across the range, the track in the woods, and the range.
import { clamp } from "../../core/util.ts";
import type { Course, Vec } from "./course.ts";
import type { Camera } from "./draw.ts";
import { type Walker, whereIs } from "./paths.ts";

export type Take = "crane" | "arrive" | "chase" | "roadside" | "mats" | "faces" | "sights";
/** One shot: from this second of the race, for so long. */
export interface Cut { take: Take; from: number; sec: number; /** Another place for the camera, where trees are in the way of the first. */ other?: number }
const ease = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where the first few are, along their whole way. */
export function front(people: Walker[], clock: number, course: Course, many = 5): number {
  const at = people.flatMap((p) => { const n = whereIs(p, clock, course, 0); return n ? [n.s] : []; }).sort((a, b) => b - a).slice(0, many);
  return at.length ? at.reduce((a, b) => a + b, 0) / at.length : 0;
}
/** `t`: seconds since it began; `lead`: metres where the first ones are; `mats`: where they lie, from and to. */
export function takeFrom({ take, sec, other = 0 }: Cut, t: number, course: Course, lead: number, mats: [number, number]): Camera {
  const { at, side, long, loop } = course, k = t / sec, up = (s: number, x: number, y: number): Vec => { const { p } = at(s, x); return [p[0], p[1] + y, p[2]]; };
  switch (take) {
    // Over the infield with the full stands, the finish and the mountains behind them
    case "crane": {
      const s = course.mats.from + mix(82, 66, ease(k));
      return { eye: up(s, side * (mix(50, 44, k) - 10 * other), mix(21, 14, ease(k))), to: up(course.mats.from + 14, side * 1, 1.5), zoom: 34 };
    }
    // From the stand across the range, to what is on the hills behind it
    case "sights": return { eye: up(course.mats.from + mix(20, 27, k), -side * 13, mix(12.5, 11.5, ease(k))), to: up(course.mats.from + mix(26, 29, k), side * 60, 0.5), zoom: 58 };
    // Low over the snow towards the arch, in front of the stand
    case "arrive": return { eye: up(long + 34 - 0.9 * t, side * mix(15, 12.5, k) * (1 - other / 2.4), mix(8.5, 6.2, ease(k))), to: up(loop.s + 18, -side * 1.5, 1.5), zoom: 37 };
    case "chase": return { eye: up(lead + mix(14.5, 11, ease(k)), side * mix(2.9, 1.2, k), mix(4.6, 2.1, ease(k * 1.2))), to: up(lead - 5, 0, 1), zoom: 31 };
    case "roadside": return { eye: up(lead + 21 - 2 * t, (other ? side : -side) * mix(5.6, 4.6, k), mix(2.4, 3, k)), to: up(lead - 4, side * 0.4, 1), zoom: 25 };
    // Along the line of those who shoot: from behind with the targets, or from the front with the stand
    case "mats": { const s = mix(mats[0] - 4.5, mats[0] + 3, ease(k)); return { eye: up(s, course.mats.side - side * 5.6, 2.5), to: up(s + 9, course.mats.side + side * 12, 0.5), zoom: 40 }; }
    case "faces": { const s = mix(mats[1] + 3.4, mats[1] + 0.4, ease(k)); return { eye: up(s, course.mats.side + side * 4.1, 1.05), to: up(s - 5, course.mats.side - side * 1.2, 0.85), zoom: 38 }; }
  }
}
