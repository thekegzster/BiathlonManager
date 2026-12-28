// The season plan on top of Training: every week of the season, the blocks the team trains in, and
// how ready that makes it.
import { BLOCKS, blockAt, LONGEST, planBlock, PLANS, readiness } from "../../career/blocks.ts";
import { CHAMPS, champsName, seasonWeeks } from "../../career/calendar.ts";
import { runsJob } from "../../career/coach_jobs.ts";
import { peakCurve } from "../../career/peaks.ts";
import { GENDERS, ownSpots } from "../../career/squads.ts";
import type { Career, Plan } from "../../career/types.ts";
import { clamp, range } from "../../core/util.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag } from "../parts.ts";
import { smooth } from "./preseason.ts";
import { change, press } from "./shared.ts";

const DOES: Partial<Record<Plan, string>> = { ski: "Heavy legs now, fast ones later", range: "Better and quicker shooting", sharp: "Turns hard work into form", rest: "Fills up the energy" };
const view = { career: null as Career | null, season: 0, from: 1, weeks: 3 };

export function seasonPlan(st: Career): Html {
  const last = seasonWeeks(st), first = Math.max(1, st.week), own = !runsJob(st, "training");
  if (view.career !== st || view.season !== st.season) Object.assign(view, { career: st, season: st.season, from: first, weeks: 3 });
  view.from = clamp(view.from, first, last);
  const to = Math.min(last, view.from + view.weeks - 1), series = GENDERS.some((g) => ownSpots(st, g) > 0) ? "World Cup" : "IBU Cup";
  const ready = readiness(st, peakCurve(st, st.peaks[st.nation])), low = Math.min(-3, ...ready), high = Math.max(6, ...ready);
  const event = (w: number) => {
    const r = st.calendar.races.find((r) => r.week === w && (r.series === CHAMPS || r.series === series));
    return html`<div class="${cls("plan__event", r?.series === CHAMPS && "is-champs")}" title="${r && (r.series === CHAMPS ? champsName(st.season) : r.venue)}">${r && flag(r.country, 13)}</div>`;
  };
  const blocks = range(last, 1).filter((w) => w === 1 || !(w in st.blocks) || st.blocks[w - 1] !== st.blocks[w]).map((w) => {
    const { of } = w in st.blocks ? blockAt(st, w) : { of: 1 }, plan = st.blocks[w];
    return html`<div class="${cls("plan__block", plan && `is-${plan}`, w + of - 1 < st.week && "is-past")}" style="grid-column:${w} / span ${of}">${plan && html`<span>${PLANS[plan].label}</span>`}</div>`;
  });
  return html`<section class="season-panel plan"><div class="plan__weeks" style="--weeks:${last}">
      <svg class="plan__curve" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="How ready the team will be"><path d="${smooth(ready, (i) => 100 * (i + 0.5) / last, (v) => 37 - 34 * (v - low) / (high - low))}"/></svg>
      ${range(last, 1).map(event)}${blocks}
      ${range(last, 1).map((w) => press("plan_from", w, cls("plan__week", w === st.week && "is-now", own && w >= view.from && w <= to && "is-picked"), String(w), html`aria-label="Week ${w}" ${(w < first || !own) && html`disabled`}`))}</div>
    ${own && html`<div class="plan__set"><div class="plan__when"><b>Week ${view.from}${to > view.from && `\u2013${to}`}</b><div class="plan__long" role="group" aria-label="Weeks">${range(LONGEST, 1).map((n) => press("plan_weeks", n, cls(n === view.weeks && "is-picked"), String(n), html`aria-pressed="${String(n === view.weeks)}"`))}</div></div>
      ${BLOCKS.map((b) => press("plan_block", b, `plan__pick is-${b}`, html`<b>${PLANS[b].label}</b><span>${DOES[b]}</span>`))}
      ${range(to - view.from + 1, view.from).some((w) => w in st.blocks) && press("plan_block", "steady", "plan__clear", "Clear")}</div>`}</section>`;
}
on({
  plan_from({ value }) { view.from = +value; },
  plan_weeks({ value }) { view.weeks = +value; },
  plan_block: change((st, plan) => {
    planBlock(st, view.from, view.weeks, plan as Plan);
    // On to the weeks after it
    if (plan !== "steady") view.from = Math.min(seasonWeeks(st), view.from + view.weeks);
  }),
});

/** What the team is working on, at the top of HQ. */
export function blockNow(st: Career): Html {
  const { plan, nth, of } = blockAt(st), planned = st.week in st.blocks;
  return html`<button type="button" class="${cls("hq-block", planned && `is-${plan}`)}" data-do="career_tab" data-tab="Training">${planned ? html`${PLANS[plan].label}${of > 1 && html`<span>${nth} / ${of}</span>`}` : "Plan the training"}</button>`;
}
