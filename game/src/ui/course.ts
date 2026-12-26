// What a course is like, on screen: a few words, and the lap from the side.
import { round } from "../core/util.ts";
import { type Terrain, terrainOf, traits } from "../race/terrain.ts";
import { type Html, html } from "./html.ts";

export const courseTraits = (id: string): Html | false => {
  const all = traits(terrainOf(id));
  return all.length > 0 && html`<div class="course-traits">${all.map((t) => html`<span title="${t.means}">${t.label}</span>`)}</div>`;
};

const STEPS = 60, HILL = { "-1": 1.1, "0": 1.9, "1": 3 }, ROLL = { "-1": 0.35, "0": 0.6, "1": 0.9 };
/** Height at every step of the lap, from 0 to 1. */
function heights({ hills, approach, climb }: Terrain): number[] {
  const from = (climb.part - 1 + climb.from) / 4, to = from + 0.13;
  const slope = (x: number) => x > from && x < to ? HILL[hills] : x > 0.86 && approach ? approach * 1.7 : ROLL[hills] * Math.sin(27 * x + 5 * climb.part);
  const ys = [0];
  for (let i = 0; i < STEPS; i++) ys.push(ys[i] + slope((i + 0.5) / STEPS));
  // It ends as high as it began; the way down is spread over the rest
  const loop = ys.map((y, i) => y - ys[STEPS] * i / STEPS), low = Math.min(...loop), high = Math.max(...loop);
  return loop.map((y) => (y - low) / Math.max(9, high - low));
}
export function lapProfile(id: string): Html {
  const t = terrainOf(id), ys = heights(t), at = (i: number) => `${round(300 * i / STEPS, 1)},${round(44 - 36 * ys[i], 1)}`, a = Math.round((t.climb.part - 1 + t.climb.from) / 4 * STEPS), b = a + Math.round(0.13 * STEPS);
  const line = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => at(from + i)).join(" ");
  return html`<svg class="lap-profile" viewBox="0 0 300 48" preserveAspectRatio="none" aria-hidden="true"><path d="M0,48 L${line(0, STEPS)} L300,48 Z"/><polyline points="${line(0, STEPS)}"/><polyline class="is-climb" points="${line(a, b)}"/></svg>`;
}
