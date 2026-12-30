// Skiers in the scenes that are played by hand, the camera behind the player's athlete, and the
// names over the others.
import { clamp } from "../core/util.ts";
import { type Html, html } from "./html.ts";
import type { Stage } from "./stage.ts";
import { flagFile } from "./theme.ts";
import type { Course, Spot, Vec } from "./trackside/course.ts";
import type { Camera } from "./trackside/draw.ts";
import { cadence } from "./trackside/people.ts";
import type { act, Actor } from "./trackside/view.ts";

export interface Racer {
  who: string;
  name: string;
  nation: string;
  number?: number;
  woman?: boolean;
  /** Nobody who is really there, only the pace to beat. */
  ghost?: boolean;
}
type Way = Partial<Pick<Actor, "up" | "effort" | "spent" | "lunge" | "going" | "lean" | "tuck">>;
/** `turn`: how many strokes they have done; every one is half a turn. */
export function racer(r: Racer, spot: Spot, turn: number, speed: number, more: Way = {}): Actor {
  const { up = 0 } = more;
  return { name: r.who, nation: r.nation, number: r.number, woman: r.woman, ghost: r.ghost, spot, stroke: Math.PI * turn, speed, beat: cadence(speed, up, 0, 0.5), ...more };
}
/** Strokes a second when nobody sets the beat. */
export const strokesOf = (speed: number, up: number): number => cadence(speed, up, 0, 0.5) / Math.PI;

const soft = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Over the shoulder of the one at `s`; `turned`: from 0 (behind them) to 1 (they come towards us). */
export function behind(course: Course, s: number, x: number, hard: number, turned = 0): Camera {
  const at = (ds: number, dx: number, y: number): Vec => { const { p } = course.at(s + ds, x + dx); return [p[0], p[1] + y, p[2]]; };
  if (!turned) return { eye: at(-5.6 + 0.3 * hard, 0.9, 2.35), to: at(7, 0.25, -0.35), zoom: 52 + 3 * hard };
  const a = Math.PI * soft(turned) * 0.86, r = mix(5.7, 4.6, turned);
  return { eye: at(-r * Math.cos(a), 0.95 + r * 0.8 * Math.sin(a), mix(2.35, 1.35, soft(turned))), to: at(mix(7, 0, soft(turned * 1.6)), 0.25 * (1 - turned), mix(-0.35, 0.7, soft(turned))), zoom: mix(52, 40, turned) };
}

const flags = new Map<string, HTMLImageElement>();
function flagOf(nation: string): HTMLImageElement {
  let image = flags.get(nation);
  if (!image) { image = new Image(); image.src = flagFile(nation); flags.set(nation, image); }
  return image;
}
/** The name over somebody's head. */
export function nameTag({ draw: c, width: w, height: h }: Stage, see: NonNullable<ReturnType<typeof act>>, { p: [x, y, z] }: Spot, r: Racer): void {
  const top = see([x, y + 2.05, z]);
  if (!top || top.away > 75 || top.x < 0.02 || top.x > 0.98 || top.y < 0.03) return;
  const size = clamp(150 / top.away, 11, 17), image = r.nation ? flagOf(r.nation) : null, flag = image ? size * 1.35 : -6;
  c.font = `700 ${size}px Inter, "Segoe UI", sans-serif`;
  c.textAlign = "left";
  c.textBaseline = "middle";
  const wide = flag + 6 + c.measureText(r.name).width + 16, left = top.x * w - wide / 2, mid = top.y * h - size;
  c.globalAlpha = clamp((75 - top.away) / 15, 0, 1);
  c.fillStyle = r.ghost ? "rgba(24,92,176,0.88)" : "rgba(14,18,26,0.78)";
  c.beginPath();
  c.roundRect(left, mid - size * 0.85, wide, size * 1.7, 4);
  c.fill();
  if (image?.complete && image.naturalWidth) c.drawImage(image, left + 8, mid - flag / 3, flag, flag * 2 / 3);
  c.fillStyle = "#fff";
  c.fillText(r.name, left + 14 + flag, mid + 0.5);
  c.globalAlpha = 1;
}
/** How far the pace is ahead, over the others. */
export const ghostGap = (label: string, by: number): Html | false => Math.abs(by) < 90 && html`<div class="sprint-rival is-ghost" data-key="ghost"><span>${label}</span><b>${by > 0 ? "+" : "\u2212"}${Math.abs(by).toFixed(1)}</b></div>`;
/** Where there is no picture of the place. */
export function plain({ draw: c, width: w, height: h }: Stage): void {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#27405f");
  g.addColorStop(0.5, "#9db4c9");
  g.addColorStop(0.5, "#e6edf4");
  g.addColorStop(1, "#ccd8e4");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}
