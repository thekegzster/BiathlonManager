// How well the player shoots with their own hands: over all races at each level, and in a career
// for every athlete of the season.
import type { Career } from "../career/types.ts";
import { round } from "../core/util.ts";
import type { Level } from "../race/aiming.ts";
import { type Html, html } from "./html.ts";

type Stance = "prone" | "stand";
/** Hits and shots. */
type Tally = Record<Stance, [number, number]>;
export interface ByHand {
  name: string;
  prone: boolean;
  hits: boolean[];
}
const KEY = "biathlon-record", empty = (): Tally => ({ prone: [0, 0], stand: [0, 0] });
const add = (to: Tally, { prone, hits }: ByHand): void => {
  const t = to[prone ? "prone" : "stand"];
  t[0] += hits.filter(Boolean).length;
  t[1] += hits.length;
};
const load = (): Partial<Record<Level, Tally>> => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };

/** After a shooting in a race. */
export function noteShots(level: Level, shots: ByHand): void {
  const all = load();
  add(all[level] ??= empty(), shots);
  localStorage.setItem(KEY, JSON.stringify(all));
}
/** With a finished race of a career. */
export function noteCareerShots(st: Career, shots: ByHand[]): void {
  if (!shots.length) return;
  if (st.by_hand?.season !== st.season) st.by_hand = { season: st.season, athletes: {} };
  for (const s of shots) add(st.by_hand.athletes[s.name] ??= empty(), s);
}
const words = (t: Tally): string => (["prone", "stand"] as const).flatMap((s) => t[s][1] ? [`${s === "prone" ? "Prone" : "Standing"} ${round(100 * t[s][0] / t[s][1])}%`] : []).join(" \u00b7 ");
export const recordAt = (level: Level): string => { const t = load()[level]; return t ? words(t) : ""; };
/** A line for the page of an athlete, unless it only says again what is there for the `season`. */
export function byHandLine(st: Career | null, name: string, season: { prone: number | null; stand: number | null }): Html | false {
  const t = st?.by_hand?.season === st?.season ? st?.by_hand?.athletes[name] : undefined;
  const same = !!t && (["prone", "stand"] as const).every((s) => t[s][1] ? round(100 * t[s][0] / t[s][1]) === round(100 * (season[s] ?? 0)) : season[s] === null);
  return !!t && !same && html`<div class="ath-row by-hand"><span class="ath-row__name">With you shooting</span><span class="ath-row__place">${words(t)}</span></div>`;
}
