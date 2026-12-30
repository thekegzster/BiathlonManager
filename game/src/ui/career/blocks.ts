// The season plan on top of Training: the weekends the team wants to be at its best, the down week,
// and how ready that makes it. Before the season it can be picked here and has to be confirmed.
import { PLANS, readiness, teamBlock } from "../../career/blocks.ts";
import { champsName } from "../../career/calendar.ts";
import { jobCoach, runsJob } from "../../career/coach_jobs.ts";
import { ownPeaks } from "../../career/peaks.ts";
import { FOCUS, FOCUSES, focusOf, openWeekends, pickWeekend, planReady, type Weekend, weekends } from "../../career/season_plan.ts";
import { squadNames } from "../../career/squads.ts";
import type { Career, Plan } from "../../career/types.ts";
import { count, round } from "../../core/util.ts";
import { dialog, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag } from "../parts.ts";
import { change, press } from "./shared.ts";

/** What the team is up to. */
const phase = (plan: Plan): string => plan === "rest" ? "Down week" : PLANS[plan].label;
/** How a team is on the way to a race, from readiness(). */
const SHAPES: [string, number][] = [["Poor", -Infinity], ["Flat", -1.5], ["Good", 0.5], ["Very good", 3], ["Top", 5.5]];
const shapeWord = (x: number) => SHAPES.findLast(([, from]) => x >= from)![0];
/** The player can still choose, and hasn't left it to the coach. */
export const planOpen = (st: Career): boolean => !st.season_plan.set && !runsJob(st, "training");
const placeOf = (st: Career, w: Weekend) => w.champs ? champsName(st.season) : w.race.venue;

/** A smooth line through the points (x evenly spaced). */
function smooth(ys: number[], x: (i: number) => number, y: (v: number) => number): string {
  const at = (i: number) => ys[Math.min(ys.length - 1, Math.max(0, i))], points: string[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    for (let k = 0; k < 10; k++) {
      const t = k / 10, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
      points.push(`${round(x(i + t), 2)},${round(y(v), 2)}`);
    }
  }
  return `M0,${round(y(ys[0]), 2)} L${points.join(" L")} L${round(x(ys.length - 1), 2)},${round(y(ys.at(-1)!), 2)} L100,${round(y(ys.at(-1)!), 2)}`;
}

export function seasonPlan(st: Career): Html {
  const plan = st.season_plan, stops = weekends(st), open = planOpen(st), free = openWeekends(st).map((w) => w.week), coach = jobCoach(st, "training");
  const ready = readiness(st, ownPeaks(st)), shape = stops.map((w) => Math.max(...ready.slice(w.week - 1, w.until))), low = Math.min(-4, ...shape), high = Math.max(6, ...shape), y = (v: number) => 36 - 32 * (v - low) / (high - low);
  const big = stops.filter((w) => w.champs || plan.peaks.includes(w.week)), needed = (label: string, n: number, of: number) => html`<div class="${cls("plan__need", n >= of && "is-done")}"><span>${label}</span><b>${n} / ${of}</b></div>`;
  const card = (w: Weekend) => {
    const focus = plan.peaks.includes(w.week), down = plan.easy === w.week, can = open && free.includes(w.week), place = placeOf(st, w);
    const pick = (as: "peak" | "easy", label: string, picked: boolean) => press("plan_weekend", w.week, cls("plan__pick", `is-${as}`, picked && "is-picked"), label, html`data-as="${as}" aria-pressed="${String(picked)}" aria-label="${label}: ${place}"`);
    return html`<div class="${cls("plan__stop", w.champs ? "is-champs" : focus ? "is-peak" : down && "is-easy", w.until < st.week && "is-past", w.week <= st.week && w.until >= st.week && "is-now")}">
      <div class="plan__place">${flag(w.race.country, 16)}<b>${place.replace("Championships", "Champion\u00adships").replace("Holmenkollen", "Holmen\u00adkollen")}</b><span>Week ${w.week}</span></div>
      ${can ? html`${pick("peak", "Focus", focus)}${pick("easy", "Down week", down)}` : (w.champs || focus || down) && html`<div class="plan__tag">${down ? "Down week" : "Focus"}</div>`}</div>`;
  };
  const now = teamBlock(st);
  return html`<section class="season-panel plan"><div class="plan__head"><div class="season-panel__title">Season plan</div>
      ${plan.set ? html`<div class="${cls("plan__now", `is-${now}`)}"><span>This week</span><b>${phase(now)}</b></div>` : html`${needed("Focus weekends", plan.peaks.length, 2)}${needed("Down week", plan.easy === null ? 0 : 1, 1)}`}
      ${plan.set && big.filter((w) => w.until >= st.week).map((w) => { const word = shapeWord(ready[w.week - 1]); return html`<div class="plan__goal"><span>Shape at ${w.champs ? "the " : ""}${placeOf(st, w)}</span><b class="is-${word.split(" ")[0].toLowerCase()}">${word}</b></div>`; })}
      ${!plan.set && !open && coach && html`<div class="plan__by">Planned by ${coach.name}</div>`}${!plan.set && !st.offseason && press("plan_ask", "", "bm-btn bm-btn--primary plan__by", "Confirm plan", planReady(st) ? html`` : html`disabled`)}</div>
    <div class="plan__scroll"><div class="plan__stops" style="--stops:${stops.length}"><div class="plan__graph"><span>Shape</span><svg class="plan__curve" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="How ready the team will be"><path class="plan__usual" d="M0 ${y(0).toFixed(1)}H100"/><path d="${smooth(shape, (i) => 100 * (i + 0.5) / stops.length, y)}"/></svg>
      ${stops.map((w, i) => (w.champs || plan.peaks.includes(w.week) || plan.easy === w.week) && html`<i class="${cls("plan__dot", plan.easy === w.week && "is-easy")}" style="left:${100 * (i + 0.5) / stops.length}%;top:${100 * y(shape[i]) / 40}%"></i>`)}</div>${stops.map(card)}</div></div></section>`;
}

/** To look at once more: afterwards the plan stays for the whole season. */
export function askPlan(st: Career): () => Html {
  const { peaks, easy } = st.season_plan, stops = weekends(st), names = squadNames(st), row = (label: string, what: (Html | string | false)[]) => html`<div class="plan-ask__row"><span>${label}</span><div>${what}</div></div>`;
  const place = (w: Weekend) => html`<b>${flag(w.race.country, 15)}${placeOf(st, w)}</b>`, there = stops.filter((w) => w.champs || peaks.includes(w.week)), down = stops.find((w) => w.week === easy);
  return dialog("Confirm the season plan?", html`<div class="plan-ask">${row("At our best", there.map(place))}${down && row("Down week", [place(down)])}
      ${row("Athletes", FOCUSES.map((f) => { const n = count(names, (x) => focusOf(st, x) === f); return n > 0 && html`<b><i class="tr-dot is-${f}"></i>${FOCUS[f]} ${n}</b>`; }))}<p>It stays like this for the whole season.</p></div>`,
    html`<button type="button" class="btn bm-btn bm-btn--ghost" data-do="modal_close">Change it</button>${press("plan_confirm", "", "btn bm-btn bm-btn--primary", st.offseason ? "Confirm and start" : "Confirm")}`);
}
on({ plan_weekend: change((st, week, { as }) => { if (planOpen(st)) pickWeekend(st, +week, as as "peak" | "easy"); }) });

/** What the team is working on, at the top of HQ. */
export function blockNow(st: Career): Html {
  const now = teamBlock(st);
  return html`<button type="button" class="${cls("hq-block", `is-${now}`)}" data-do="career_tab" data-tab="Training"><span>Training</span>${phase(now)}</button>`;
}
/** In the preseason at HQ: what has been picked so far. */
export function planLink(st: Career): Html {
  const { peaks, easy } = st.season_plan, stops = weekends(st), at = (label: string, w?: Weekend) => html`<span class="plan-link__pick">${label}<b>${w ? html`${flag(w.race.country, 14)}${placeOf(st, w)}` : "\u2013"}</b></span>`, chosen = stops.filter((w) => peaks.includes(w.week));
  return html`<button type="button" class="season-panel staff-link plan-link" data-do="career_tab" data-tab="Training"><span class="staff-link__text"><b>Season plan</b>${!planReady(st) && html`<span class="is-warning">Not finished</span>`}</span>${at("Focus", chosen[0])}${at("Focus", chosen[1])}${at("Down week", stops.find((w) => w.week === easy))}<span class="staff-link__go">\u2192</span></button>`;
}
