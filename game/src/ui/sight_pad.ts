// Where the bullets land, on a sheet of paper: the same picture when zeroing, before a shooting, on
// the mat and for the coach. The arrows push the shots, and the middle is where they should be.
import { clamp, round } from "../core/util.ts";
import type { Point } from "../race/aiming.ts";
import { cls, type Html, html } from "./html.ts";

const NEAR = 1.5, RIM = 0.14;
/** Half a sheet for zeroing, where the first shots can be far off. */
export const SHEET = 2.4;
/** Five shots around one point, as they usually fall. */
const GROUP: Point[] = [{ x: 0.01, y: 0.03 }, { x: 0.15, y: 0.1 }, { x: -0.13, y: 0.12 }, { x: 0.08, y: -0.15 }, { x: -0.11, y: -0.11 }];
/** The circle is what counts as a hit; all in its radii. `band`: how far the wind has moved them lately, to the left and right; `half`: how far the sheet goes. */
export function paper(shots: Point[], more: { band?: [number, number]; y?: number; half?: number; style?: string } = {}): Html {
  const { band, y = 0, half = NEAR, style } = more, edge = half - RIM, at = (v: number) => round(clamp(v, -edge, edge), 3), [low, high] = (band ?? [0, 0]).map(at);
  return html`<svg class="${cls("paper", style)}" viewBox="${-half} ${-half} ${2 * half} ${2 * half}"><rect class="paper__sheet" x="${-half}" y="${-half}" width="${2 * half}" height="${2 * half}"/><circle class="paper__black" r="1"/><path class="paper__cross" d="M-0.13 0H0.13M0-0.13V0.13"/>
    ${band && html`<rect class="paper__band" x="${round(low - 0.2, 3)}" y="${round(-at(y) - 0.2, 3)}" width="${round(high - low + 0.4, 3)}" height="0.4" rx="0.2"/>`}
    <g class="paper__shots">${shots.map((s) => html`<circle class="${s.x * s.x + s.y * s.y < 1 ? "is-in" : "is-out"}" r="${round(0.057 * half, 3)}" cx="${at(s.x)}" cy="${-at(s.y)}"/>`)}</g></svg>`;
}
/** Where the next ones will land. */
export const groupAt = ({ x, y }: Point): Point[] => GROUP.map((g) => ({ x: x + g.x, y: y + g.y }));
export type Way = "left" | "right" | "up" | "down";
export const WAYS: Record<Way, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] };
export const KEYS: Record<string, Way> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
const SIGNS: Record<Way, string> = { left: "\u25c0", right: "\u25b6", up: "\u25b2", down: "\u25bc" };
/** The paper with its four arrows. `does`: what an arrow is for the page. */
export const sightPad = (sheet: Html, does: (way: Way) => Html, style = ""): Html =>
  html`<div class="${cls("pad", style)}">${sheet}${(Object.keys(SIGNS) as Way[]).map((way) => html`<button type="button" class="pad__${way}" aria-label="Push the shots ${way}" ${does(way)}>${SIGNS[way]}</button>`)}</div>`;
/** Which way a gust pushes the shots now, and how much: 0 to 3 arrows. */
export function windPush(push: number): Html {
  const n = Math.min(3, Math.round(Math.abs(push) / 0.17)), lit = (side: number, i: number) => Math.sign(push) === side && i < n;
  return html`<div class="push" role="img" aria-label="${n ? `The wind pushes to the ${push < 0 ? "left" : "right"}` : "No push from the wind"}"><span>${[2, 1, 0].map((i) => html`<i class="${cls(lit(-1, i) && "is-on")}">\u25c0</i>`)}</span><b class="${cls(!n && "is-on")}"></b><span>${[0, 1, 2].map((i) => html`<i class="${cls(lit(1, i) && "is-on")}">\u25b6</i>`)}</span></div>`;
}
