// How they go about the race: before the start a style for every athlete, on the way three buttons on
// the athlete's card for the rest of the lap.
import { followThePlan, PACE_WORDS, PACES, type Pace, type Plan, RACE_STYLES, type RaceStyle, stylePlan, usualPlan } from "../race/plan.ts";
import { on } from "./app.ts";
import { cls, type Html, html } from "./html.ts";
import { peekDot } from "./peek.ts";
import { isTeam, now } from "./race_state.ts";

/** Goes for everything that hasn't started. */
export function setPlan(name: string, plan: Plan): void {
  now.plans.set(name, plan);
  now.race = followThePlan(now.race!, name, plan, now.time);
}
function setStyle(name: string, style: RaceStyle): void {
  now.styles.set(name, style);
  setPlan(name, stylePlan(usualPlan(now.race!, name), style));
}
const styleOf = (name: string): RaceStyle => now.styles.get(name) ?? "Ski even";
on({
  race_style({ name, style }) { if (now.time === 0 && now.plans.has(name)) setStyle(name, style as RaceStyle); },
  style_copy({ name }) { for (const other of now.plans.keys()) if (!now.auto.has(other)) setStyle(other, styleOf(name)); },
});

/** The effort from start to finish. */
const SHAPES: Record<RaceStyle, string> = { "Finish strong": "2,17 16,17 30,11 58,4", "Ski even": "2,11 46,11 58,8", "Go out fast": "2,4 15,4 28,12 48,12 58,9" };
export function styleRows(): Html {
  const all = [...now.plans].filter(([name]) => !now.auto.has(name));
  return html`<div class="style-rows">${all.map(([name, plan], i) => html`<div class="style-row" data-key="${name}"><div class="style-row__who">${isTeam() && html`<span>${plan[0].turn + 1}</span>`}<b>${name}</b>${peekDot(name, !now.career)}
      ${i === 0 && all.length > 1 && html`<button type="button" class="plan-copy" data-do="style_copy" data-name="${name}">Same for all</button>`}</div>
    <div class="style-row__picks">${RACE_STYLES.map((style) => html`<button type="button" class="${cls("style-pick", styleOf(name) === style && "is-picked")}" aria-pressed="${String(styleOf(name) === style)}" data-do="race_style" data-name="${name}" data-style="${style}"><svg viewBox="0 0 60 20" aria-hidden="true"><polyline points="${SHAPES[style]}"/></svg><span>${style}</span></button>`)}</div></div>`)}</div>`;
}
/** On the card during the race. `pace`: how they ski now, null when they go with somebody. */
export const paceButtons = (name: string, pace: Pace | null): Html => html`<div class="pace-row" role="group" aria-label="Pace">${PACES.map((p) => html`<button type="button" class="${cls("pace-btn", `is-${p.toLowerCase()}`, p === pace && "is-on")}" aria-pressed="${String(p === pace)}" data-do="pace_now" data-name="${name}" data-pace="${p}">${PACE_WORDS[p]}</button>`)}</div>`;
