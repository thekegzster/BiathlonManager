// Rebuilding an athlete: who it is and how far they are on top of Training and on their own page,
// and the choice of what to take apart.
import { isUnseen } from "../../career/potential.ts";
import { firstWords, PARTS, REBUILD_WEEKS, rebuildBar, rebuildOdds, rebuildWorth, startRebuild, stopRebuild } from "../../career/rebuild.ts";
import { ownTeam } from "../../career/squads.ts";
import type { Career, Current, RebuildPart } from "../../career/types.ts";
import { range, round, sortBy } from "../../core/util.ts";
import { app, career, dialog, on } from "../app.ts";
import { type Html, html } from "../html.ts";
import { flag, headshot, ratingBadge } from "../parts.ts";
import { change, press } from "./shared.ts";

const KEYS = Object.keys(PARTS) as RebuildPart[];
const odds = (p: number) => p >= 0.75 ? "Very likely" : p >= 0.6 ? "Likely" : p >= 0.45 ? "Even odds" : "A gamble";
const worth = (n: number) => ["", "A little", "Quite a bit", "A lot"][n];

/** How far they are. */
function progress(st: Career): Html {
  const { name, what, weeks } = st.rebuild!;
  return html`<div class="rebuild"><div class="rebuild__what">${PARTS[what].label}</div><button type="button" class="rebuild__who" data-do="athlete" data-name="${name}">${name}</button>
    <div class="rebuild__weeks" role="img" aria-label="${weeks} of ${REBUILD_WEEKS} weeks">${range(REBUILD_WEEKS).map((i) => html`<i class="${i < weeks && "is-done"}"></i>`)}</div>${press("rebuild_stop", "", "bm-btn bm-btn--ghost", "Go back")}</div>`;
}
export const rebuildPanel = (st: Career): Html | false => st.rebuild ? html`<section class="season-panel"><div class="season-panel__title">Rebuilding</div>${progress(st)}</section>`
  : ownTeam(st).length > 0 && html`<section class="season-panel rebuild-start"><div><div class="season-panel__title">Rebuild an athlete</div><p>Worse for two months, then better for good. If it works.</p></div>${press("rebuild_open", "", "bm-btn", "Choose")}</section>`;
/** On the page of an athlete. */
export function rebuildLine(st: Career, name: string): Html | false {
  if (st.rebuild?.name === name) return html`<div class="rebuild-own">${progress(st)}</div>`;
  return !rebuildBar(st, name) && !isUnseen(st, name) && ownTeam(st).some((a) => a.fullName === name) && html`<div class="rebuild-own">${press("rebuild_open", name, "bm-btn bm-btn--ghost", "Rebuild something")}</div>`;
}

let choice: { name: string; what: RebuildPart } | null = null;
/** Everybody's ratings; a click on one takes it apart. */
function table(st: Career, only: string): Html {
  const team = sortBy(ownTeam(st).filter((a) => (!only || a.fullName === only) && !isUnseen(st, a.fullName)), (a) => a.gender === "W" ? 0 : 1, (a) => -a.overall_rating);
  const row = (a: Current) => { const bar = rebuildBar(st, a.fullName); return html`<div class="rebuild-row" data-key="${a.fullName}"><div class="rebuild-row__name">${a.fullName}<span>${a.age}</span></div>${bar ? html`<em>${bar}</em>` : KEYS.map((k) => press("rebuild_pick", k, "rebuild-pick", html`${ratingBadge(PARTS[k].of(a))}`, html`data-name="${a.fullName}" aria-label="${PARTS[k].label} of ${a.fullName}"`))}</div>`; };
  return html`<div class="rebuild-table"><div class="rebuild-row rebuild-row--head"><div></div>${["Skiing", "Prone", "Standing", "Rhythm"].map((x) => html`<div>${x}</div>`)}</div>${team.map(row)}</div>`;
}
function sure(st: Career): Html {
  const { name, what } = choice!, a = ownTeam(st).find((a) => a.fullName === name)!, now = round(PARTS[what].of(a)), photo = headshot(name), fact = (label: string, value: Html | string) => html`<div><span>${label}</span><b>${value}</b></div>`;
  return html`<div class="rebuild-ask">${photo && html`<img src="${photo}" alt="">`}<div><h3>${flag(a.nation, 20)}${name}</h3><p class="rebuild-ask__says">\u201c${firstWords(what)}\u201d</p>
    <div class="rebuild-ask__facts">${fact(PARTS[what].label, html`${ratingBadge(now)}`)}${fact("At first", "Clearly worse")}${fact("Back to normal", `${REBUILD_WEEKS} weeks`)}${fact("Could be worth", worth(rebuildWorth(a, what)))}${fact("Will it work?", odds(rebuildOdds(st, a, what)))}</div></div></div>`;
}
on({
  rebuild_open({ value }) {
    choice = null;
    app.modal = () => choice ? dialog(PARTS[choice.what].label, sure(career()), html`${press("rebuild_open", value, "btn btn-default", "Back")}${press("rebuild_start", "", "bm-btn bm-btn--primary", "Start")}`)()
      : dialog("Rebuild an athlete", table(career(), value), html`<button type="button" class="btn btn-default" data-do="modal_close">Close</button>`, "menu-modal rebuild-modal")();
  },
  rebuild_pick({ value, name }) { choice = { name, what: value as RebuildPart }; },
  rebuild_start: change((st) => {
    startRebuild(st, choice!.name, choice!.what);
    app.modal = null;
  }),
  rebuild_stop() {
    const { name, what } = career().rebuild!;
    app.modal = dialog("Go back?", html`<p>${name} goes back to how it was: ${PARTS[what].label.toLowerCase()} like before, and nothing gained.</p>`, html`<button type="button" class="btn btn-default" data-do="modal_close">Keep going</button>${press("rebuild_back", "", "bm-btn bm-btn--danger", "Go back")}`);
  },
  rebuild_back: change((st) => {
    stopRebuild(st);
    app.modal = null;
  }),
});
