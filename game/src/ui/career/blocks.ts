// The season plan on top of Training: every week of the season, the blocks the team trains in, and
// how ready that makes it.
import { BLOCKS, blockAt, LONGEST, planBlock, PLANS, readiness, teamBlock } from "../../career/blocks.ts";
import { CHAMPS, champsAfter, champsName, seasonWeeks } from "../../career/calendar.ts";
import { jobCoach, runsJob } from "../../career/coach_jobs.ts";
import { peakCurve } from "../../career/peaks.ts";
import { GENDERS, ownSpots } from "../../career/squads.ts";
import type { Career, Plan } from "../../career/types.ts";
import { clamp, range } from "../../core/util.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag } from "../parts.ts";
import { chip } from "./effects.ts";
import { smooth } from "./preseason.ts";
import { change, press } from "./shared.ts";

const DOES: Record<Plan, () => Html[]> = {
  ski: () => [chip("Energy", -2), chip("Form", -1, "now"), chip("Form", 3, "later")], range: () => [chip("Energy", -1), chip("Shooting", 2)], sharp: () => [chip("Energy", 1), chip("Form", 2, "from hard weeks")],
  rest: () => [chip("Energy", 3)],
};
/** How a team is on the way to a race, from readiness(). */
const SHAPES: [string, number][] = [["Poor", -Infinity], ["Flat", -0.5], ["Good", 2], ["Very good", 4.5], ["Top", 7]];
const shapeWord = (x: number) => SHAPES.findLast(([, from]) => x >= from)![0];
const view = { career: null as Career | null, season: 0, from: 1, weeks: 3 };

export function seasonPlan(st: Career): Html {
  const last = seasonWeeks(st), first = Math.max(1, st.week), own = !runsJob(st, "training");
  if (view.career !== st || view.season !== st.season) Object.assign(view, { career: st, season: st.season, from: first, weeks: 3 });
  view.from = clamp(view.from, first, last);
  const to = Math.min(last, view.from + view.weeks - 1), series = GENDERS.some((g) => ownSpots(st, g) > 0) ? "World Cup" : "IBU Cup", peak = peakCurve(st, st.peaks[st.nation]);
  // What each choice would make of the season, to see before it is made
  const ready = readiness(st, peak), what = own ? BLOCKS.map((b) => { const plan = { ...st, blocks: { ...st.blocks } }; planBlock(plan, view.from, view.weeks, b); return [b, readiness(plan, peak)] as const; }) : [];
  const all = [ready, ...what.map(([, r]) => r)].flat(), low = Math.min(-3, ...all), high = Math.max(6, ...all), y = (v: number) => 37 - 34 * (v - low) / (high - low), curve = (r: number[]) => smooth(r, (i) => 100 * (i + 0.5) / last, y);
  const raceIn = (w: number) => st.calendar.races.find((r) => r.week === w && (r.series === CHAMPS || r.series === series)), other = st.calendar.races.find((r) => r.series === "World Cup" && r.round === st.peaks[st.nation])?.week;
  const champs = st.calendar.championships ? champsAfter(st.calendar) + 1 : 0, big = [...other ? [{ week: other, name: raceIn(other)?.venue ?? "" }] : [], ...champs ? [{ week: champs, name: champsName(st.season) }] : []].filter((x) => x.week >= st.week).sort((a, b) => a.week - b.week);
  const event = (w: number) => {
    const r = raceIn(w);
    return html`<div class="${cls("plan__event", r?.series === CHAMPS && "is-champs", w === other && "is-peak")}" title="${r && (r.series === CHAMPS ? champsName(st.season) : r.venue)}">${r && flag(r.country, 15)}</div>`;
  };
  // Weeks nobody has planned show what the team would do
  const same = (a: number, b: number) => teamBlock(st, a) === teamBlock(st, b) && (a in st.blocks) === (b in st.blocks);
  const blocks = range(last, 1).filter((w) => w === 1 || !same(w - 1, w)).map((w) => {
    let of = 1;
    while (w + of <= last && same(w, w + of)) of++;
    const plan = teamBlock(st, w);
    return html`<div class="${cls("plan__block", `is-${plan}`, !(w in st.blocks) && "is-open", w + of - 1 < st.week && "is-past")}" style="grid-column:${w + 1} / span ${of}"><span>${PLANS[plan].label}</span></div>`;
  });
  const { plan, nth, of } = blockAt(st), coach = jobCoach(st, "training"), side = (text: string) => html`<div class="plan__side">${text}</div>`;
  return html`<section class="season-panel plan"><div class="plan__head"><div class="season-panel__title">Team plan</div>
      <div class="${cls("plan__now", `is-${plan}`)}"><span>This week</span><b>${PLANS[plan].label}</b>${of > 1 && html`<em>${nth} of ${of}</em>`}</div>
      ${big.map((x) => html`<div class="plan__goal"><span>Shape at ${x.week === champs ? "the " : ""}${x.name}</span><b class="is-${shapeWord(ready[x.week - 1]).split(" ")[0].toLowerCase()}">${shapeWord(ready[x.week - 1])}</b></div>`)}${!own && coach && html`<div class="plan__by">Planned by ${coach.name}</div>`}</div>
    <div class="plan__weeks" style="--weeks:${last}">${side("Shape")}
      <div class="plan__graph"><svg class="plan__curve" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label="How ready the team will be"><path class="plan__usual" d="M0 ${y(0).toFixed(1)}H100"/><path d="${curve(ready)}"/>${what.map(([b, r]) => html`<path class="plan__what is-${b}" d="${curve(r)}"/>`)}</svg>${big.map((x) => html`<i class="plan__dot" style="left:${100 * (x.week - 0.5) / last}%;top:${100 * y(ready[x.week - 1]) / 40}%"></i>`)}</div>
      ${side("Races")}${range(last, 1).map(event)}${side("Training")}${blocks}
      ${side("Week")}${range(last, 1).map((w) => press("plan_from", w, cls("plan__week", w === st.week && "is-now", own && w >= view.from && w <= to && "is-picked"), String(w), html`aria-label="Week ${w}" ${(w < first || !own) && html`disabled`}`))}</div>
    ${own && html`<div class="plan__set"><div class="plan__when"><b>${to > view.from ? `Weeks ${view.from}\u2013${to}` : `Week ${to}`}</b><div class="plan__long" role="group" aria-label="How many weeks">${range(LONGEST, 1).map((n) => press("plan_weeks", n, cls(n === view.weeks && "is-picked"), String(n), html`aria-pressed="${String(n === view.weeks)}" aria-label="${n} weeks"`))}</div></div>
      ${BLOCKS.map((b) => press("plan_block", b, cls("plan__pick", `is-${b}`, range(to - view.from + 1, view.from).every((w) => st.blocks[w] === b) && "is-chosen"), html`<b>${PLANS[b].label}</b><span class="fx-row">${DOES[b]()}</span>`))}</div>`}</section>`;
}
on({
  plan_from({ value }) { view.from = +value; },
  plan_weeks({ value }) { view.weeks = +value; },
  plan_block: change((st, plan) => {
    planBlock(st, view.from, view.weeks, plan as Plan);
    // On to the weeks after it
    view.from = Math.min(seasonWeeks(st), view.from + view.weeks);
  }),
});

/** What the team is working on, at the top of HQ. */
export function blockNow(st: Career): Html {
  const { plan, nth, of } = blockAt(st), planned = st.week in st.blocks;
  return html`<button type="button" class="${cls("hq-block", planned && `is-${plan}`)}" data-do="career_tab" data-tab="Training">${planned ? html`<span>Training</span>${PLANS[plan].label}${of > 1 && html`<span>${nth} of ${of}</span>`}` : "Plan the training"}</button>`;
}
