// The debrief next to the results: one athlete or team, the race as a line against the place that
// was in reach, the few things that turned it, and what other choices would have brought.
import { clamp, formatMS, ordinal, round, sum } from "../core/util.ts";
import { type Changes, choiceOf, type Debrief, debrief, type Done, type Point, whatIf } from "../race/debrief.ts";
import { PACE_WORDS, PACES, SHOOT_WORDS } from "../race/plan.ts";
import type { Race, RaceEvent } from "../race/simulate.ts";
import { targetStates } from "../race/live.ts";
import { on } from "./app.ts";
import { cls, type Html, html } from "./html.ts";
import { firstWins, now } from "./race_state.ts";
import { flag } from "./parts.ts";

const view = { race: null as Race | null, tab: "Results", id: "", changes: new Map() as Changes, spot: -1 };
let known = new Map<string, Debrief | null>(), other: { key: Changes; found: Debrief | null } | null = null;
/** Everything starts anew with another race. */
function fresh(): void {
  if (view.race === now.race) return;
  Object.assign(view, { race: now.race, tab: "Results", id: "", changes: new Map(), spot: -1 });
  known = new Map();
  other = null;
}
/** Only a race that was run here can be looked back on, not one that was simulated. */
export const hasDebrief = (events: RaceEvent[]): boolean => !!now.race && now.race.events === events;
export function debriefOf(id: string): Debrief | null {
  fresh();
  if (!known.has(id)) known.set(id, debrief(now.race!, now.race_type, id, firstWins(), now.usual.get(id)));
  return known.get(id)!;
}
export const debriefTab = (): string => { fresh(); return view.tab; };
export const debriefed = (): string => { fresh(); return view.tab === "Debrief" ? view.id : ""; };

on({
  results_tab(_, el) { view.tab = (el as HTMLInputElement).value; },
  debrief({ id }) {
    fresh();
    if (id !== view.id) Object.assign(view, { id, changes: new Map(), spot: -1 });
    view.tab = "Debrief";
  },
  what_if({ step }) {
    const i = +step, was = choiceOf(debriefOf(view.id)!.steps[i]), next = ((view.changes.get(i) ?? was) + 1) % 3, changes = new Map(view.changes);
    if (next === was) changes.delete(i); else changes.set(i, next);
    view.changes = changes;
  },
  what_if_reset() { view.changes = new Map(); },
  debrief_turn({ step }) { view.spot = view.spot === +step ? -1 : +step; },
});

const LAP = 1.35, HIGH = 250; // how much wider a lap is than a shooting; height of the picture
const width = (s: Done) => s.kind === "ski" ? LAP : 1;
const short = (seconds: number) => `${seconds >= 0 ? "+" : "\u2212"}${Math.abs(seconds) < 59.5 ? `${round(Math.abs(seconds))} s` : formatMS(Math.abs(seconds))}`;

/** Draws the race of `id`, the best of the player's unless one was chosen. */
export function debriefView(best: string): Html {
  fresh();
  if (!view.id) view.id = best;
  const d = debriefOf(view.id);
  if (!d) return html`<div class="hq-none">Nothing to look back on here.</div>`;
  const { steps, turns } = d, all = sum(steps.map(width)), from = steps.map((_, i) => sum(steps.slice(0, i).map(width)) / all), small = steps.length > 10;
  if (view.changes.size && other?.key !== view.changes) other = { key: view.changes, found: debrief(whatIf(now.race!, steps, view.changes), now.race_type, d.id, firstWins(), undefined, d.against.id) };
  const what = view.changes.size ? other!.found : null;

  const seen = [...d.line, ...what?.line ?? []].map((p) => p.ahead), top = Math.max(6, ...seen), low = Math.min(-6, ...seen), room = 0.12 * (top - low);
  const x = (p: Point) => 100 * (from[p.step] + p.share * width(steps[p.step]) / all), y = (ahead: number) => 100 * (top + room - ahead) / (top - low + 2 * room), zero = y(0);
  const path = (line: Point[]) => line.map((p) => `${round(x(p), 2)},${round(y(p.ahead), 2)}`).join(" "), at = (step: number) => d.line.findLast((p) => p.step === step)!;
  const picture = html`<div class="debrief__picture" style="height:${HIGH}px">
    ${steps.map((s, i) => s.kind === "shoot" && html`<div class="debrief__range" style="left:${100 * from[i]}%;width:${100 / all}%">${!small && html`<span class="debrief__shots">${targetStates(s.events[0], Infinity).map((t) => html`<i class="is-${t}"></i>`)}</span>`}</div>`)}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><line class="debrief__goal" x1="0" x2="100" y1="${zero}" y2="${zero}"/>
      <polygon class="debrief__gap" points="0,${zero} ${path(d.line)} ${round(x(d.line.at(-1)!), 2)},${zero}"/>${what && html`<polyline class="debrief__other" points="${path(what.line)}"/>`}<polyline class="debrief__line" points="${path(d.line)}"/></svg>
    <span class="${cls("debrief__who", (zero > 82 || zero > 15 && sum(d.line.filter((p) => x(p) < 16).map((p) => p.ahead)) < 0) && "is-above")}" style="top:${zero}%">${ordinal(d.against.rank)}, ${d.against.name}</span>
    ${turns.map((t, i) => { const p = at(t.step); return html`<button type="button" class="${cls("debrief__dot", t.seconds > 0 ? "is-good" : "is-bad", view.spot === t.step && "is-picked")}" style="left:${clamp(x(p), 1.5, 98.5)}%;top:${y(p.ahead)}%" data-do="debrief_turn" data-step="${t.step}" aria-label="${t.text}">${i + 1}</button>`; })}</div>`;

  const people = [...new Set(steps.map((s) => `${s.turn} ${s.name}`))], team = people.length > 1;
  const names = team && html`<div class="debrief__legs">${people.map((p) => html`<span style="flex:${sum(steps.filter((s) => `${s.turn} ${s.name}` === p).map(width))}">${p.slice(p.lastIndexOf(" ") + 1)}</span>`)}</div>`;
  const strip = html`<div class="${cls("debrief__steps", small ? "plan-strip" : "plan-steps")}" style="grid-template-columns:${steps.map((s) => `minmax(0,${width(s)}fr)`).join(" ")}">${steps.map((s, i) => {
    const to = view.changes.get(i) ?? choiceOf(s), about = s.kind === "ski" ? `Lap ${s.lap}` : s.prone ? "Prone" : "Standing", word = s.hand ? "You" : s.kind === "ski" ? PACE_WORDS[PACES[to]] : SHOOT_WORDS[to];
    return html`<button type="button" class="${cls("step", `step--${s.kind}`, `is-${s.hand ? 3 : to}`, view.changes.has(i) && "is-changed", view.spot === i && "is-spot")}" data-do="what_if" data-step="${i}" ${s.hand && html`disabled`} title="${small ? `${about}: ${word}` : ""}" aria-label="${about}: ${word}">
      ${!small && html`<span class="step__about">${about}</span>`}<span class="step__mark"><i></i><i></i><i></i></span>${!small && html`<b>${word}</b>`}</button>`;
  })}</div>`;
  const won = what ? what.line.at(-1)!.ahead - d.line.at(-1)!.ahead : 0;
  return html`<div class="debrief" data-key="${d.id}"><div class="debrief__head">${team && flag(d.id, 26)}<h2>${d.headline}</h2></div>${names}${picture}${strip}
    <div class="debrief__if">${what ? html`<b>${ordinal(what.rank)}</b>${what.rank !== d.rank && html`<span>instead of ${ordinal(d.rank)}</span>`}<span class="${won >= 0 ? "is-good" : "is-bad"}">${Math.abs(won) < 0.5 ? "same time" : `${short(Math.abs(won)).slice(1)} ${won > 0 ? "faster" : "slower"}`}</span><button type="button" class="plan-copy" data-do="what_if_reset">Undo</button>`
      : html`<span>What if? Change a lap or a shooting and run it again with the same luck.</span>`}</div>
    <div class="debrief__turns">${turns.map((t, i) => html`<button type="button" class="${cls("debrief__turn", t.seconds > 0 ? "is-good" : "is-bad", view.spot === t.step && "is-picked")}" data-do="debrief_turn" data-step="${t.step}"><i>${i + 1}</i><span>${t.text}</span><b>${short(t.seconds)}</b><em>${t.from > 0 && t.from !== t.to ? `${ordinal(t.from)} \u2192 ${ordinal(t.to)}` : ordinal(t.to)}</em></button>`)}</div></div>`;
}
