// Zeroing before a race: the player's athletes on their mats, filmed from the side of the targets.
// The camera is with whoever has their sights turned.
import { MATS } from "../race/live.ts";
import type { Athlete } from "../core/types.ts";
import type { Html } from "./html.ts";
import { scatter } from "./stage.ts";
import { tableau } from "./tableau.ts";
import type { Course, Spot, Vec } from "./trackside/course.ts";
import type { StagePlace } from "./trackside/view.ts";

let at = 0, way = 1; // where the camera is by now, and which way it looks along the row
/** The mat of number `i` out of `n`, in the middle of the range. */
export const zeroMat = (i: number, n: number): number => Math.max(1, Math.round((MATS - n) / 2)) + i;
/** `about`: whose sights are being turned. */
export function zeroView(place: StagePlace, who: Athlete[], numbers: Record<string, number> | undefined, about: () => string | null): Html | false {
  const names = who.map((a) => a.fullName);
  let was = 0;
  return tableau("zero_view", JSON.stringify([place.venue, place.day, names]), place, (course: Course, t, shape) => {
    const { from, step, side } = course.mats, on = (i: number): Spot => course.at(from + step * (zeroMat(i, who.length) - 0.5), side), i = Math.max(0, names.indexOf(about() ?? "")), to = i < (who.length - 1) / 2 || who.length === 1 ? 1 : -1, k = t - was > 0 && was ? 1 - Math.exp(-2.6 * (t - was)) : 1;
    was = t;
    at += (i - at) * k;
    way += (to - way) * k;
    // `along`: metres past the one it is about; `out`: towards the targets
    const { fx, fz, p } = on(at), put = (along: number, out: number, y: number): Vec => [p[0] + fx * along - fz * course.side * out, p[1] + y, p[2] + fz * along + fx * course.side * out];
    const wide = shape > 1.9 ? 1.25 : 1;
    return {
      camera: { eye: put(-way * (1.9 * wide + 0.12 * Math.sin(0.23 * t)), 4.1 * wide, 1.35 + 0.08 * Math.sin(0.31 * t)), to: put(way * 1.5, -0.3, -0.42), zoom: 40 }, mid: p, loud: 0.12, states: () => null,
      actors: who.map((a, i) => {
        // One shot every now and then
        const beat = (t / 2.9 + scatter(i + 3)) % 1;
        return { name: a.fullName, nation: a.nation, number: numbers?.[a.fullName] ?? numbers?.[a.nation], woman: a.gender === "W", spot: on(i), stroke: 0, pose: "prone" as const, ready: 1, going: 0, speed: 0, kick: Math.exp(-beat * 2.9 / 0.12), bolt: Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (beat - 0.12) / 0.25)))) };
      }),
    };
  });
}
