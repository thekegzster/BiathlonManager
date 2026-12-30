// Standings and results: every table of the career.
import { champsName, JUNIOR, SERIES } from "../../career/calendar.ts";
import { realStandings } from "../../career/history.ts";
import { ownSpots } from "../../career/squads.ts";
import { juniorStandings, nationsCup, seasonMedals } from "../../career/standings.ts";
import type { Career, History, RacedLine, Series } from "../../career/types.ts";
import { KEEP_PLACE, PROMOTION_PLACE } from "../../career/world.ts";
import type { Gender, RaceType } from "../../core/types.ts";
import { placeFor } from "../tableau.ts";
import { ordinal, sortBy, unique } from "../../core/util.ts";
import { isTeamRace, raceTitle } from "../../race/formats.ts";
import type { Result } from "../../race/results.ts";
import { venue } from "../../race/venues.ts";
import { afterRender, app, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, tabs, textTabs, withInitials } from "../parts.ts";
import { closeTeams, podium, resultsTable, resultsTitle } from "../results.ts";
import { medalLines, medalTableView, nav, nobody, panel, thousands } from "./shared.ts";

// ---- Standings ---------------------------------------------------------------

const TABS = ["World Cup", "IBU Cup", "Junior Cup", "Nations Cup", "Championships"];
const view = { tab: "World Cup", inner: "Men", season: null as string | null, series: "World Cup" as Series, race: null as string | null };
export function standings(st: Career): Html {
  const cup = view.tab.endsWith("Cup") && view.tab !== "Nations Cup", inner = view.tab === JUNIOR ? ["Men", "Women"] : ["Men", "Women", "Relay"], chosen = inner.includes(view.inner) ? view.inner : "Men";
  return html`<div class="standings-container"><div class="tabbable">${tabs(TABS, view.tab, "standings_tab")}<div class="tab-content"><div class="tab-pane active">${cup
    ? html`<div class="tabbable">${tabs(inner, chosen, "standings_inner")}<div class="tab-content"><div class="tab-pane active" style="padding-top:10px;">${cupTable(st, view.tab, chosen)}</div></div></div>`
    : view.tab === "Nations Cup" ? nations(st) : championships(st)}</div></div></div></div>`;
}
on({
  standings_tab({ tab }) { view.tab = tab; },
  standings_inner({ tab }) { view.inner = tab; },
});
const OWN_SHOWN = 6; // of the player's athletes, above the table
/** What a table shows before its first race. */
const lastSeason = (st: Career, table: Html): Html => html`<div class="last-season">Final standings ${st.season - 1}</div>${table}`;
const before = (st: Career): History | undefined => st.past_seasons[st.season - 1]?.history;
function cupTable(st: Career, series: string, who: string): Html {
  const team = who === "Relay", g: Gender = who === "Women" ? "W" : "M", ibu = series === "IBU Cup", key = `${ibu ? "ibu_cup" : "world_cup"}_${team ? "relay" : g.toLowerCase()}`, now = series === JUNIOR ? juniorStandings(st, g) : st.standings[key] ?? [], past = before(st);
  const rows = now.length ? now : series === JUNIOR ? past ? juniorStandings(st, g, past) : [] : st.previous_standings?.[key]?.length ? st.previous_standings[key] : team ? [] : realStandings(st.season - 1, series, g);
  // A line under the place that brings or keeps a World Cup spot
  const line = team || series === JUNIOR || !now.length ? null : ibu ? { place: PROMOTION_PLACE, text: `Top ${PROMOTION_PLACE} earns a World Cup spot` } : ownSpots(st, g) === 1 ? { place: KEEP_PLACE, text: `Top ${KEEP_PLACE} keeps your World Cup spot` } : null;
  const earning = new Set(ibu ? st.world.nations.filter((n) => n.gender === g && n.wc_spots === 0).map((n) => n.nat) : []);
  if (!rows.length) return nobody("No races yet");
  const here = new Set(st.world.athletes.map((a) => a.fullName)), table = html`<div class="dataTables_wrapper"><table class="${cls("dataTable bm-dt", !team && "bm-standings-dt")}"><thead><tr><th class="dt-right">Rank</th><th>Nation</th>${!team && html`<th>Athlete</th>`}<th class="dt-right">Pts</th><th class="dt-right">Starts</th><th class="dt-right">Wins</th></tr></thead><tbody>
    ${rows.map((s, i) => html`<tr class="${cls(i < 3 && `bm-standings--top${i + 1}`, s.nation === st.nation && "highlight-row", s.rank === line?.place && "standings-line")}" ${here.has(s.fullName) && html`data-do="athlete" data-name="${s.fullName}"`}><td class="dt-right"><span class="bm-rank-badge">${s.rank}</span></td>
      <td><div class="bm-nationcell"><span class="bm-flag-mini">${flag(s.nation, 18)}</span><span class="bm-nationcode">${s.nation}</span></div></td>
      ${!team && html`<td ${s.rank === line?.place && html`data-line="${line!.text}"`}>${s.fullName}${line && s.rank <= line.place && s.points > 0 && earning.has(s.nation) && html`<span class="spot-chip">World Cup spot</span>`}</td>`}
      <td class="dt-right">${s.points}</td><td class="dt-right">${s.starts}</td><td class="dt-right">${s.wins}</td></tr>`)}</tbody></table></div>`;
  const own = team ? [] : rows.filter((s) => s.nation === st.nation), strip = own.length > 0 && html`<div class="own-strip">${own.slice(0, OWN_SHOWN).map((s) => html`<button type="button" class="own-strip__one" data-do="athlete" data-name="${s.fullName}" ${!here.has(s.fullName) && html`disabled`}>
    <b>${ordinal(s.rank)}</b><span class="own-strip__name">${withInitials(s.fullName, 16)}</span><span class="own-strip__points">${s.points} pts</span></button>`)}</div>`;
  return now.length ? html`${strip}${table}` : lastSeason(st, html`${strip}${table}`);
}
function nations(st: Career): Html {
  const now = nationsCup(st.history), past = before(st), table = now.length ? now : past ? nationsCup(past) : [], cell = (x: number) => html`<span class="nc__n">${thousands(x)}</span>`;
  if (!table.length) return nobody("No races yet");
  const shown = html`<div class="nc"><div class="nc__row nc__row--head"><span></span><span></span>${["Men", "Women", "Relays", "Wins", "Points"].map((x) => html`<span class="nc__n">${x}</span>`)}</div>
    ${table.map((n) => html`<div class="${cls("nc__row", n.nation === st.nation && "is-mine")}"><span class="nc__place">${n.rank}</span><span class="nc__nation">${flag(n.nation, 16)}${n.nation}</span>${cell(n.men)}${cell(n.women)}${cell(n.relay)}${cell(n.wins)}<b class="nc__n">${thousands(n.points)}</b></div>`)}</div>`;
  return now.length ? shown : lastSeason(st, shown);
}
function championships(st: Career): Html {
  const seasons = unique([...st.medals.map((m) => m.season), ...st.calendar.championships ? [st.season] : []]).sort((a, b) => b - a), mine = st.medals.filter((m) => m.nation === st.nation);
  if (!seasons.length) return nobody("No medals yet");
  return html`<div class="season-grid champs-tab"><div>${seasons.map((s) => panel(`${champsName(s)} ${s}`, medalTableView(seasonMedals(st, s), st.nation)))}</div>${panel("Your Medals", mine.length ? medalLines(mine) : nobody("No medals yet"))}</div>`;
}

// ---- Results: every race, by season and series -----------------------------------

const seasonHistory = (st: Career): History => view.season && view.season !== String(st.season) ? st.past_seasons[view.season]?.history ?? st.history : st.history;
/** Latest event first, its races in the order they were held. */
const listed = (h: History): RacedLine[] => { const all = h.races.filter((r) => r.series === view.series); return unique(all.map((r) => r.round)).sort((a, b) => b - a).flatMap((n) => all.filter((r) => r.round === n)); };
let scrollTo = false;
/** Opens a race of this season from another tab. */
export function showRace(st: Career, key: string): void {
  const race = st.history.races.find((r) => r.key === key);
  if (!race) return;
  Object.assign(view, { season: null, series: race.series, race: key });
  nav.tab = "Results";
  nav.athlete = nav.back = null;
  scrollTo = true;
  closeTeams();
}
/** How the player's nation did, under the race in the list. */
function ownPlaces(results: Result[], nation: string): Html {
  const own = results.filter((r) => r.nation === nation);
  return html`<div class="own-places">${!own.length && html`<div class="own-places__none">No starters</div>`}${own.map((r) => html`<div class="own-places__line"><span class="own-places__place">${r.rank}</span><span class="own-places__name">${"fullName" in r ? r.fullName : r.nation}</span><span>${r.gap}</span></div>`)}</div>`;
}
export function results(st: Career): Html {
  const h = seasonHistory(st), races = listed(h), past = sortBy(Object.keys(st.past_seasons), (s) => -s).filter((s) => st.past_seasons[s].history.races.length), seasons = [String(st.season), ...past], season = view.season ?? String(st.season);
  // The clicked race, or the latest one
  const shown = races.find((r) => r.key === view.race) ?? races.filter((r) => r.round === races[0].round).at(-1);
  return html`<div class="race-results"><div class="race-list">${seasons.length > 1 && html`<div class="form-group"><select class="form-control" data-change="results_season">${seasons.map((s) => html`<option value="${s}" ${s === season && html`selected`}>${s}</option>`)}</select></div>`}
      ${textTabs(SERIES, view.series, "results_series")}${!races.length && nobody("No races yet")}
      ${unique(races.map((r) => r.round)).map((n) => {
        const own = races.filter((r) => r.round === n), v = venue(own[0].venue_id);
        return html`<div class="race-list__event">${flag(v?.country, 14)}${v?.name}</div>${own.map((r) => html`<button type="button" class="${cls("race-list__race", r === shown && "is-selected")}" data-do="results_race" data-value="${r.key}"><span>${raceTitle(r.race_type, r.gender)}</span>${flag(h.results[r.key][0].nation, 12)}</button>
          ${ownPlaces(h.results[r.key], st.nation)}`)}`;
      })}</div>
    <div class="race-results__main" data-key="${shown?.key}">${shown && html`${resultsTitle(shown.race_type, shown.gender, shown.venue_id)}${podium(h.results[shown.key], st.nation, placeFor(shown.venue_id, shown.race_type as RaceType, shown.gender, shown.key, st.nation, false), shown.gender)}${resultsTable(h.results[shown.key], st.nation, isTeamRace(shown.race_type) ? undefined : "athlete")}`}</div></div>`;
}
on({
  results_season(_, el) { Object.assign(view, { season: (el as HTMLSelectElement).value, race: null }); },
  results_series(_, el) { Object.assign(view, { series: (el as HTMLInputElement).value, race: null }); },
  results_race({ value }) {
    view.race = value;
    closeTeams();
  },
  open_race({ value }) { showRace(app.career!, value); },
});
afterRender(() => {
  if (!scrollTo) return;
  scrollTo = false;
  document.querySelector(".race-list__race.is-selected + .own-places")?.scrollIntoView({ block: "nearest" });
});
