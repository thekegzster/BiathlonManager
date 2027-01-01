// Before the first race of a week: who races where. After that the teams stay as they are.
import { CHAMPS, pendingRaces, SERIES } from "../../career/calendar.ts";
import { nextOwnRace } from "../../career/career_race.ts";
import { runsJob } from "../../career/coach_jobs.ts";
import { GENDERS, ownTeam, squadFor, SQUADS, teamsConfirmed } from "../../career/squads.ts";
import type { Career } from "../../career/types.ts";
import { dialog } from "../app.ts";
import { type Html, html } from "../html.ts";
import { setbackChip } from "../parts.ts";

/** Null if there is nothing to confirm: done already, a coach does it, or it is only about the championships. */
export function teamsDialog(st: Career): (() => Html) | null {
  if (teamsConfirmed(st) || runsJob(st, "squads") || !nextOwnRace(st)) return null;
  const keys = SERIES.filter((s) => s !== CHAMPS && pendingRaces(st, s, st.week).length).flatMap((s) => squadFor(s) ?? []), team = new Map(ownTeam(st).map((a) => [a.fullName, a]));
  if (!keys.length) return null;
  const squad = (g: typeof GENDERS[number], key: typeof keys[number]) => {
    const names = st.squads[g][key].filter((n) => team.has(n));
    return names.length > 0 && html`<h4>${SQUADS[key]}</h4>${names.map((n) => html`<div class="week-teams__name">${n}${setbackChip(team.get(n)!.setback)}</div>`)}`;
  };
  return dialog(`Your teams for week ${st.week}`, html`<p>Once the first race starts, nobody can change teams until the week is over.</p><div class="week-teams">${GENDERS.map((g) => html`<div><b>${g === "M" ? "Men" : "Women"}</b>${keys.map((k) => squad(g, k))}</div>`)}</div>`,
    html`<button type="button" class="btn bm-btn bm-btn--ghost" data-do="teams_change">Change Teams</button><button type="button" class="btn bm-btn bm-btn--primary" data-do="teams_confirm">Confirm</button>`);
}
