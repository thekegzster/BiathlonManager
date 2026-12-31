// The targets as somebody at the range sees them: the real range of the place, and on it the five
// targets of one mat with every shot. For those who shoot, and for the coach at the scope.
import { aimedAt, MATS } from "../race/live.ts";
import { PRONE_RING } from "./parts.ts";
import { moodOf } from "./places.ts";
import { overTheRange } from "./range_air.ts";
import { plain } from "./skier.ts";
import type { Stage } from "./stage.ts";
import { type Course, courseOf, type Vec } from "./trackside/course.ts";
import { targetAt, targetGap } from "./trackside/scene.ts";
import { act, DISC, type StagePlace } from "./trackside/view.ts";

const AWAY = 2.7, UP = 0.12; // metres before the targets, and above them
export interface Butts {
  place: StagePlace;
  mat: number;
  prone: boolean;
  /** Where a target is on the screen, which one (in between while it goes on to the next), and half its width, in pixels. */
  x: number;
  y: number;
  target: number;
  black: number;
  wind: number;
  /** For the light and the fog, which are never the same twice. */
  t: number;
  shots: { x: readonly number[]; y: readonly number[] };
  hits: readonly boolean[];
  /** A sheet of paper with one black circle instead of the five targets. */
  paper?: boolean;
  /** Half the width of a mark. */
  mark: number;
  /** The targets of the others. */
  states?: (mat: number) => readonly string[] | null;
}
/** Pixels from one target to the next. */
export const gapOf = (place: StagePlace, black: number): number => targetGap(courseOf(place.venue, place.km)) / DISC * black;
/** Which mat is the next one to the left (-1) or right (1) for those who shoot. */
export const matBeside = (place: StagePlace, mat: number, way: number): number => mat + way * courseOf(place.venue, place.km).side;

export function drawButts(s: Stage, dt: number, b: Butts): void {
  const { draw: c, width: w, height: h } = s, { place, mat, x, y, black, target, prone, shots, hits } = b, gap = gapOf(place, black), states = (m: number) => m === mat ? ALL : b.states?.(m) ?? null;
  const see = act(s.back, { ...place, wind: b.wind }, dt, (course: Course) => {
    const { fx, fz } = course.at(course.mats.from), k = course.side, first = targetAt(course, mat, 0), along = target * targetGap(course), a = black / DISC;
    // `right` and `up` as the shooter sees it, `out` towards them
    const at = (right: number, up: number, out: number): Vec => [first[0] - fx * k * right + fz * k * out, first[1] + up, first[2] - fz * k * right - fx * k * out];
    return {
      camera: { eye: at(along, UP, AWAY), to: at(along - (x - w / 2) / a, (y - h / 2) / a, 0), zoom: 360 / Math.PI * Math.atan(h / 2 / a / AWAY) }, mid: at(along, 0, 0), loud: 0.3, actors: [], states,
      flags: [-2.1 * targetGap(course), 6.1 * targetGap(course)].filter((_, i) => i ? mat + k >= 1 && mat + k <= MATS : true).map((right) => ({ foot: at(right, -0.95, 0.4), high: 0.66 })),
    };
  });
  if (!see) {
    plain(s);
    c.fillStyle = "#fbfcfd";
    c.fillRect(x - (target + 1) * gap, y - black * 1.9, 6 * gap, black * 3.8);
  }
  overTheRange(c, w, h, { mood: moodOf(place.venue, place.day, place.snow), snow: place.snow, wind: b.wind, t: b.t, x: x - target * gap, y, gap, size: black });
  if (b.paper) return sheet(c, x, y, black, gap);
  // The faces of the targets, exactly where the bullets are counted
  const at = aimedAt([...hits]), size = black * (prone ? PRONE_RING : 1), ring = (px: number, r: number) => { c.beginPath(); c.arc(px, y, r, 0, 7); };
  for (let i = 0; i < 5; i++) {
    const px = x + (i - target) * gap, own = at.flatMap((to, k) => to === i ? [k] : []), down = own.some((k) => hits[k]);
    ring(px, black);
    c.fillStyle = down ? "#f1f4f7" : "#0c0f13";
    c.fill();
    c.lineWidth = Math.max(1, black * 0.03);
    c.strokeStyle = down ? "#aebac6" : "#0c0f13";
    c.stroke();
    ring(px, black * PRONE_RING);
    c.strokeStyle = down ? "#c3cdd6" : prone ? "#77818d" : "#3b434d";
    c.stroke();
    for (const k of own) {
      c.beginPath();
      c.arc(px + shots.x[k] * size, y - shots.y[k] * size, b.mark, 0, 7);
      c.fillStyle = hits[k] ? "#2f9e6e" : "#d4483f";
      c.fill();
      c.lineWidth = 1.3;
      c.strokeStyle = "#fff";
      c.stroke();
    }
  }
}
function sheet(c: CanvasRenderingContext2D, x: number, y: number, black: number, gap: number): void {
  const wide = 2.62 * gap, high = 1.95 * black, r = black * PRONE_RING;
  c.fillStyle = "#8a6f4e";
  c.fillRect(x - wide - 0.12 * black, y - high - 0.12 * black, 2 * wide + 0.24 * black, 2 * high + 0.24 * black);
  c.fillStyle = "#f4f0e4";
  c.fillRect(x - wide, y - high, 2 * wide, 2 * high);
  c.fillStyle = "#0c0f13";
  c.beginPath();
  c.arc(x, y, black, 0, 7);
  c.fill();
  c.lineWidth = Math.max(1, black * 0.03);
  for (const [k, color] of [[r, "#8b95a1"], [1.32 * black, "rgba(60,70,85,0.3)"], [1.64 * black, "rgba(60,70,85,0.3)"]] as const) {
    c.strokeStyle = color;
    c.beginPath();
    c.arc(x, y, k, 0, 7);
    c.stroke();
  }
}
const ALL = Array<string>(5).fill("hit"); // drawn on top of the picture
