// Setting up the training of a season, one question at a time: the weekends to be at our best, the
// down week, and then what every athlete works on. The coach can answer any of them.
import { coachPlan, jobCoach } from "../../career/coach_jobs.ts";
import { isUnseen, unknownLast } from "../../career/potential.ts";
import { FOCUS, FOCUSES, pickFocus, pickWeekend, planReady, toPick } from "../../career/season_plan.ts";
import { ownTeam, SQUAD_KEYS, SQUADS } from "../../career/squads.ts";
import type { Career, Current, Focus } from "../../career/types.ts";
import { shootingRating } from "../../core/ratings.ts";
import { sortBy } from "../../core/util.ts";
import { app, dialog, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { faceOf, overallBadge, ratingBadge, unknownBadge } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { planOpen, planStops } from "./blocks.ts";
import { change, openTab, press } from "./shared.ts";

const STEPS = { peaks: "Focus weekends", easy: "Down week", focus: "Athletes" } as const;
type Step = keyof typeof STEPS;
const view = { career: null as Career | null, step: null as Step | null, name: "" };

/** Everyone who trains, the World Cup team first. */
function everyone(st: Career): { a: Current; squad: string }[] {
  const team = sortBy(unknownLast(st, ownTeam(st)), (a) => a.gender === "W" ? 1 : 0);
  return SQUAD_KEYS.flatMap((key) => team.filter((a) => st.squads[a.gender][key].includes(a.fullName)).map((a) => ({ a, squad: SQUADS[key] })));
}
const chosen = (st: Career, name: string): Focus | undefined => st.season_plan.focus[name];
const unasked = (st: Career) => everyone(st).find(({ a }) => !chosen(st, a.fullName));
/** Every question has an answer. */
export const planDone = (st: Career): boolean => planReady(st) && !unasked(st);
/** The next question that is still open. */
const nextStep = (st: Career): Step | null => st.season_plan.peaks.length < toPick(st).peaks ? "peaks" : !planReady(st) ? "easy" : unasked(st) ? "focus" : null;

/** The question to ask now, or nothing when there is only the plan to look at. */
export function planSetup(st: Career): Html | false {
  if (!planOpen(st)) return false;
  if (view.career !== st) Object.assign(view, { career: st, step: null, name: "" });
  const step = view.step ?? nextStep(st);
  if (!step) return false;
  view.step = step;
  const { peaks, easy } = st.season_plan, need = toPick(st), all = Object.keys(STEPS) as Step[], at = all.indexOf(step), reached = nextStep(st), limit = reached ? all.indexOf(reached) : all.length;
  const crumbs = html`<nav class="setup__steps" aria-label="Season plan">${all.map((s, i) => html`<button type="button" class="${cls("setup__step", s === step && "is-on", i < limit && "is-done")}" data-do="setup_step" data-value="${s}" ${i > limit && html`disabled`} ${s === step && html`aria-current="step"`}><i>${i < limit && s !== step ? "\u2713" : i + 1}</i>${STEPS[s]}</button>`)}</nav>`;
  const coach = jobCoach(st, "training"), help = (label: string) => press("setup_coach", step, "setup__coach", coach ? `Let ${coach.name} ${label}` : label === "pick" ? "Pick for me" : "Pick the rest for me");
  const next = (ready: boolean) => press("setup_next", "", "bm-btn bm-btn--primary bm-btn--lg", "Next \u2192", ready ? html`` : html`disabled`), back = at > 0 && press("setup_step", all[at - 1], "bm-btn bm-btn--ghost", "\u2190 Back");
  if (step === "focus") return html`<section class="setup">${crumbs}${athlete(st, help("decide the rest"))}</section>`;
  const [title, note, ready, label] = step === "peaks"
    ? [`Where do we want to be at our best?`, need.peaks === 1 ? "Pick one weekend." : `Pick ${need.peaks === 2 ? "two" : need.peaks} weekends. ${peaks.length} of ${need.peaks} so far.`, peaks.length >= need.peaks, "pick"] as const
    : ["Which week do we take it easy?", "Everyone rests, and form drops for a moment.", easy !== null || !need.easy, "pick"] as const;
  return html`<section class="setup">${crumbs}<div class="setup__ask" data-key="${step}"><h2>${title}</h2><p>${note}</p></div>${planStops(st, step === "peaks" ? "peak" : "easy")}
    <div class="setup__foot">${back}${help(label)}${next(ready)}</div></section>`;
}
/** One of them, with what they are good at now. */
function athlete(st: Career, help: Html): Html {
  const all = everyone(st), i = Math.max(0, all.findIndex(({ a }) => a.fullName === (view.name || unasked(st)?.a.fullName))), one = all[i];
  if (!one) return html`<div class="bm-empty">Nobody is on your team.</div>`;
  const { a, squad } = one, known = !isUnseen(st, a.fullName), now = chosen(st, a.fullName), rating = (label: string, x: number) => html`<div class="setup__rating"><span>${label}</span>${known ? ratingBadge(x) : unknownBadge()}</div>`;
  view.name = a.fullName;
  return html`<div class="setup__ask"><h2>What does everyone work on?</h2><p>${i + 1} of ${all.length}</p></div>
    <div class="setup__who" data-key="${a.fullName}"><div class="setup__face">${faceOf(a, "setup__photo")}</div>
      <div class="setup__about"><div class="setup__name"><b>${a.fullName}</b>${a.age && html`<span>${a.age}</span>`}${peekDot(a.fullName)}</div><div class="setup__squad">${squad}</div>
        <div class="setup__ratings"><div class="setup__rating"><span>Overall</span>${overallBadge(st, a.fullName, a.overall_rating)}</div>${rating("Skiing", a.ski_rating)}${rating("Shooting", shootingRating(a))}</div></div></div>
    <div class="setup__choices" role="group" aria-label="What ${a.fullName} works on">${FOCUSES.map((f) => press("setup_focus", f, cls("setup__choice", `is-${f}`, f === now && "is-picked"), html`<i class="tr-dot is-${f}"></i>${FOCUS[f]}`, html`aria-pressed="${String(f === now)}"`))}</div>
    <div class="setup__dots">${all.map(({ a: x }) => html`<button type="button" class="${cls("setup__dot", chosen(st, x.fullName) && `is-${chosen(st, x.fullName)}`, x === a && "is-on")}" data-do="setup_athlete" data-value="${x.fullName}" title="${x.fullName}" aria-label="${x.fullName}${chosen(st, x.fullName) ? `, ${FOCUS[chosen(st, x.fullName)!]}` : ""}"></button>`)}</div>
    <div class="setup__foot">${press("setup_back", "", "bm-btn bm-btn--ghost", "\u2190 Back")}${unasked(st) ? help : html`<span></span>`}${!!now && press("setup_next", "", "bm-btn bm-btn--primary bm-btn--lg", unasked(st) || i < all.length - 1 ? "Next \u2192" : "See the plan \u2192")}</div>`;
}
/** To the one after `name`, or to those who were left out; and then it is done. */
function goOn(st: Career, name: string): void {
  const all = everyone(st), i = all.findIndex(({ a }) => a.fullName === name), next = all[i + 1] ?? unasked(st);
  view.name = next?.a.fullName ?? "";
  if (!next) view.step = null;
}
on({
  setup_step({ value }) { Object.assign(view, { step: value as Step, name: "" }); },
  setup_athlete({ value }) { Object.assign(view, { step: "focus", name: value }); },
  setup_back() {
    const st = app.career!, all = everyone(st), i = all.findIndex(({ a }) => a.fullName === view.name);
    if (i > 0) view.name = all[i - 1].a.fullName;
    else Object.assign(view, { step: "easy", name: "" });
  },
  setup_next() {
    const st = app.career!;
    if (view.step === "focus") return goOn(st, view.name);
    Object.assign(view, { step: view.step === "peaks" ? "easy" : "focus", name: "" });
  },
  setup_weekend: change((st, week, { as }) => { if (planOpen(st)) pickWeekend(st, +week, as as "peak" | "easy"); }),
  setup_focus: change((st, focus) => {
    if (!planOpen(st)) return;
    pickFocus(st, [view.name], focus as Focus);
    goOn(st, view.name);
  }),
  setup_coach: change((st, part) => {
    if (!planOpen(st)) return;
    coachPlan(st, part as Step);
    if (part === "focus") Object.assign(view, { step: null, name: "" });
  }),
  /** From the plan back to the questions. */
  setup_again() { Object.assign(view, { step: "peaks", name: "" }); },
  setup_open() {
    app.modal = null;
    Object.assign(view, { step: null, name: "" });
    openTab("Training");
  },
  setup_all: change((st) => {
    app.modal = null;
    for (const part of Object.keys(STEPS) as Step[]) coachPlan(st, part);
    Object.assign(view, { step: null, name: "" });
    openTab("Training");
  }),
});
/** Before a season starts without a plan. */
export function remindPlan(st: Career): () => Html {
  const coach = jobCoach(st, "training");
  return dialog("Training isn't set yet", html`<p>Before the first race, decide when the team should be at its best and what everyone works on.</p>`,
    html`${press("setup_all", "", "btn bm-btn bm-btn--ghost", coach ? `Let ${coach.name} do it` : "Do it for me")}${press("setup_open", "", "btn bm-btn bm-btn--primary", planReady(st) ? "Finish it" : "Set it now")}`);
}
