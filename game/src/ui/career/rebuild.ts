// Athletes who are learning something anew: how far they are, on Training and on their own page.
import { MOST, PARTS, REBUILD_WEEKS, stopRebuild } from "../../career/rebuild.ts";
import type { Career, Rebuild } from "../../career/types.ts";
import { range } from "../../core/util.ts";
import { app, career, dialog, on } from "../app.ts";
import { type Html, html } from "../html.ts";
import { change, numberOf, press } from "./shared.ts";

const progress = ({ name, what, weeks }: Rebuild): Html => html`<div class="rebuild" data-key="${name}"><button type="button" class="rebuild__who" data-do="athlete" data-name="${name}">${name}</button><div class="rebuild__what">${PARTS[what].label}</div>
    <div class="rebuild__weeks" role="img" aria-label="${weeks} of ${REBUILD_WEEKS} weeks">${range(REBUILD_WEEKS).map((i) => html`<i class="${i < weeks && "is-done"}"></i>`)}</div><span class="rebuild__left">${numberOf(REBUILD_WEEKS - weeks, "week")} left</span>${press("rebuild_stop", name, "bm-btn bm-btn--ghost", "Go back")}</div>`;
export const rebuildOf = (st: Career, name: string): Rebuild | undefined => st.rebuilds?.find((r) => r.name === name);
/** Only while there is somebody. */
export const rebuildPanel = (st: Career): Html | false => !!st.rebuilds?.length && html`<section class="season-panel rebuilds"><div class="season-panel__title">Rebuilding<span>${st.rebuilds.length} / ${MOST}</span></div>${st.rebuilds.map(progress)}</section>`;
/** On the page of an athlete. */
export function rebuildLine(st: Career, name: string): Html | false {
  const r = rebuildOf(st, name);
  return !!r && html`<div class="rebuild-own">${progress(r)}</div>`;
}
on({
  rebuild_stop({ value: name }) {
    const { what } = rebuildOf(career(), name)!;
    app.modal = dialog("Go back?", html`<p>${name} goes back to how it was: ${PARTS[what].label.toLowerCase()} like before, and nothing gained.</p>`, html`<button type="button" class="btn btn-default" data-do="modal_close">Keep going</button>${press("rebuild_back", name, "bm-btn bm-btn--danger", "Go back")}`);
  },
  rebuild_back: change((st, name) => {
    stopRebuild(st, name);
    app.modal = null;
  }),
});
