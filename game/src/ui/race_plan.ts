// The race plan: before the start in full, during the race as a small strip on the athlete's card.
import { round, sum } from "../core/util.ts";
import { followThePlan, PACE_WORDS, PACES, type Plan, planLegs, SHOOT_WORDS, type Step, stepState } from "../race/plan.ts";
import { on } from "./app.ts";
import { cls, type Html, html } from "./html.ts";
import { peekDot } from "./peek.ts";
import { isTeam, now } from "./race_state.ts";
import { settings } from "./settings.ts";

const word = (s: Step) => s.kind === "ski" ? PACE_WORDS[s.pace] : s.own ? "You" : SHOOT_WORDS[s.style + 1];
const level = (s: Step) => s.kind === "ski" ? PACES.indexOf(s.pace) : s.own ? 3 : s.style + 1;
const about = (s: Step) => s.kind === "ski" ? `Lap ${s.lap}` : s.prone ? "Prone" : "Standing";

export function setPlan(name: string, plan: Plan): void {
  now.plans.set(name, plan);
  now.race = followThePlan(now.race!, name, plan, now.time);
}
/** The next choice, and round again. */
function turnOn(s: Step): Step {
  if (s.kind === "ski") return { ...s, pace: PACES[(PACES.indexOf(s.pace) + 1) % 3] };
  if (s.own) return { ...s, own: false, style: -1 };
  return s.style < 1 ? { ...s, style: s.style + 1 } : settings.shoot ? { ...s, own: true, style: 0 } : { ...s, style: -1 };
}
on({
  plan_step({ name, step }) {
    const plan = now.plans.get(name);
    if (!plan || now.auto.has(name) || now.taken.has(name) && plan[+step].kind === "shoot" || stepState(now.race!, name, plan[+step], now.time) !== "next") return;
    setPlan(name, plan.map((s, i) => i === +step ? turnOn(s) : s));
  },
  plan_copy({ name }) {
    const plan = now.plans.get(name);
    if (plan) for (const other of now.plans.keys()) if (other !== name && !now.auto.has(other)) setPlan(other, plan.map((s) => ({ ...s })));
  },
});

const steps = (name: string, plan: Plan, small: boolean) => plan.map((s, i) => {
  const state = now.time > 0 ? stepState(now.race!, name, s, now.time) : "next";
  return html`<button type="button" class="${cls("step", `step--${s.kind}`, `is-${level(s)}`, `is-${state}`)}" data-do="plan_step" data-name="${name}" data-step="${i}" ${state !== "next" && html`tabindex="-1"`} title="${small ? `${about(s)}: ${word(s)}` : ""}" aria-label="${about(s)}: ${word(s)}">
    ${!small && html`<span class="step__about">${about(s)}</span>`}<span class="step__mark"><i></i><i></i><i></i></span>${!small && html`<b>${word(s)}</b>`}</button>`;
});
const LAP = 1.35; // how much wider a lap is than a shooting
const columns = (plan: Plan) => html`style="grid-template-columns:${plan.map((s) => s.kind === "ski" ? `${LAP}fr` : "1fr").join(" ")}"`;

/** What the plan does to the legs, lap by lap. */
function legsLine(plan: Plan): { line: Html; left: number } {
  const legs = planLegs(now.race!, plan), all = sum(plan.map((s) => s.kind === "ski" ? LAP : 1)), points: [number, number][] = [[0, 1]];
  let x = 0, lap = 0;
  plan.forEach((s, i) => {
    // A new turn in the relay: they come back rested
    if (s.kind === "ski" && i && plan[i - 1].turn !== s.turn) points.push([x, legs[lap + 1] + (legs[lap] - legs[lap + 1]) * 1.6]);
    x += (s.kind === "ski" ? LAP : 1) / all;
    if (s.kind === "ski") lap++;
    points.push([x, legs[lap]]);
  });
  const left = legs[legs.length - 1], line = points.map(([x, y]) => `${round(600 * x, 1)},${round(34 - 32 * Math.min(1, y), 1)}`).join(" ");
  return { left, line: html`<svg class="${cls("plan-legs", left < 0.08 ? "is-low" : left < 0.16 && "is-short")}" viewBox="0 0 600 34" preserveAspectRatio="none" aria-hidden="true"><path d="M0,34 L${line} L600,34 Z"/><polyline points="${line}"/></svg>` };
}
export function planRows(): Html {
  const all = [...now.plans].filter(([name]) => !now.auto.has(name));
  return html`<div class="plan-rows">${all.map(([name, plan], i) => {
    const { line, left } = legsLine(plan);
    return html`<div class="plan-row" data-key="${name}"><div class="plan-row__top">${isTeam() && html`<span class="plan-row__leg">${plan[0].turn + 1}</span>`}<b>${name}</b>${peekDot(name, !now.career)}
        ${i === 0 && all.length > 1 && !isTeam() && html`<button type="button" class="plan-copy" data-do="plan_copy" data-name="${name}">Copy to all</button>`}<span class="${cls("plan-row__legs", left < 0.08 ? "is-low" : left < 0.16 && "is-short")}">Legs at the finish <b>${round(100 * left)}%</b></span></div>
      <div class="plan-steps" ${columns(plan)}>${steps(name, plan, false)}</div>${line}</div>`;
  })}</div>`;
}
/** On the card during the race; what is still to come can be changed. */
export function planStrip(name: string): Html | false {
  const plan = now.plans.get(name);
  return !!plan && html`<div class="plan-strip" ${columns(plan)}>${steps(name, plan, true)}</div>`;
}
