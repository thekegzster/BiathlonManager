// Standings and results: every table of the career.
import { CHAMPS, champsName, JUNIOR } from "../../career/calendar.ts";
import { realStandings } from "../../career/history.ts";
import { juniorStandings, nationsCup, racesOf, seasonMedals, soloOf } from "../../career/standings.ts";
import type { Career, History, RacedLine, Series } from "../../career/types.ts";
import { placesNext, PROMOTION_PLACE, spotLine } from "../../career/world.ts";
import type { Gender, RaceType } from "../../core/types.ts";
import { placeFor } from "../tableau.ts";
import { countryName, nationSpots } from "../../core/data.ts";
import { ordinal, sortBy, unique } from "../../core/util.ts";
import { isTeamRace, raceTitle } from "../../race/formats.ts";
import type { Result } from "../../race/results.ts";
import { venue } from "../../race/venues.ts";
import { afterRender, app, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { faceOf, flag, medalClass, textTabs, withInitials } from "../parts.ts";
import { nameWithPeek } from "../peek.ts";
import { closeTeams, podium, resultsTable, resultsTitle } from "../results.ts";
import { medalLines, medalTableView, nav, nobody, panel, thousands } from "./shared.ts";

// ---- Standings ---------------------------------------------------------------

const TABS = ["World Cup", "IBU Cup", "Junior Cup", "Nations Cup", "Championships"];
/** What the Nations Cup is sorted by. */
type By = "points" | "men" | "women";
const view = { tab: "World Cup", inner: "Men", season: null as string | null, nations: "points" as By, series: "World Cup" as Series, race: null as string | null };
export function standings(st: Career): Html {
  const cup = view.tab.endsWith("Cup") && view.tab !== "Nations Cup", inner = view.tab === JUNIOR ? ["Men", "Women"] : ["Men", "Women", "Relay"], chosen = inner.includes(view.inner) ? view.inner : "Men";
  return html`<div class="st"><div class="st__tabs">${textTabs(TABS, view.tab, "standings_tab", "st__series")}${cup && html`<div class="st__who" role="group" aria-label="Who">${inner.map((w) => html`<button type="button" data-do="standings_inner" data-tab="${w}" aria-pressed="${w === chosen ? "true" : "false"}">${w}</button>`)}</div>`}</div>
    <div class="st__body" data-key="${view.tab} ${chosen}">${cup ? cupTable(st, view.tab, chosen) : view.tab === "Nations Cup" ? nations(st) : championships(st)}</div></div>`;
}
on({
  standings_tab(_, el) { view.tab = (el as HTMLInputElement).value; },
  standings_inner({ tab }) { view.inner = tab; },
  nations_by({ by }) { view.nations = view.nations === by ? "points" : by as By; },
});
const OWN_SHOWN = 6, RECENT = 5; // of the player's athletes, above the table; last races of everybody
/** What a table shows before its first race. */
const lastSeason = (st: Career, table: Html): Html => html`<div class="last-season">Final standings ${st.season - 1}</div>${table}`;
const before = (st: Career): History | undefined => st.past_seasons[st.season - 1]?.history;
/** The best three, with their faces or flags. */
interface Best { rank: number; nation: string; name: Html; person?: Parameters<typeof faceOf>[0]; points: number; wins: number }
const bestThree = (three: Best[], own: string, here: Set<string>): Html => html`<div class="st-top">${three.map((b) => html`<div class="${cls("st-top__one", `is-${medalClass(b.rank) || "close"}`, b.nation === own && "is-own", !b.person && "is-team")}" ${b.person && here.has(b.person.fullName) && html`data-do="athlete" data-name="${b.person.fullName}" role="button" tabindex="0"`}>
  <b class="st-top__place">${b.rank}</b><div class="st-top__who"><div class="st-top__name">${b.name}</div>${b.person && html`<div class="st-top__nation">${flag(b.nation, 14)}${countryName(b.nation)}</div>`}<div class="st-top__points"><b>${thousands(b.points)}</b> pts${b.wins > 0 && html`<span>${b.wins} ${b.wins === 1 ? "win" : "wins"}</span>`}</div></div>
  ${b.person ? faceOf(b.person, "st-top__face") : html`<span class="st-top__flag">${flag(b.nation, 60)}</span>`}</div>`)}</div>`;
/** The last places of everybody in a series, the latest at the end. */
function recentPlaces(st: Career, series: string, g: Gender): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const r of racesOf(st.history).filter((r) => r.series === series && r.gender === g && !isTeamRace(r.race_type))) for (const x of soloOf(r.results)) out.set(x.fullName, [...out.get(x.fullName) ?? [], x.rank].slice(-RECENT));
  return out;
}
function cupTable(st: Career, series: string, who: string): Html {
  const team = who === "Relay", g: Gender = who === "Women" ? "W" : "M", ibu = series === "IBU Cup", key = `${ibu ? "ibu_cup" : "world_cup"}_${team ? "relay" : g.toLowerCase()}`, now = series === JUNIOR ? juniorStandings(st, g) : st.standings[key] ?? [], past = before(st);
  const rows = now.length ? now : series === JUNIOR ? past ? juniorStandings(st, g, past) : [] : st.previous_standings?.[key]?.length ? st.previous_standings[key] : team ? [] : realStandings(st.season - 1, series, g);
  // A line under the place that brings or keeps a World Cup spot
  const keep = spotLine(st, g, series), line = team || series === JUNIOR || !now.length ? null : ibu ? { place: PROMOTION_PLACE, text: `Top ${PROMOTION_PLACE} earns a World Cup spot` } : keep ? { place: keep, text: `Top ${keep} keeps your World Cup spot` } : null;
  const earning = new Set(ibu ? st.world.nations.filter((n) => n.gender === g && (n.wc_spots === 0 || n.trial)).map((n) => n.nat) : []);
  if (!rows.length) return nobody("No races yet");
  const here = new Set(st.world.athletes.map((a) => a.fullName)), recent = team || !now.length ? null : recentPlaces(st, series, g), most = rows[0].points;
  const three = bestThree(rows.slice(0, 3).map((s) => ({ rank: s.rank, nation: s.nation, points: s.points, wins: s.wins, ...team ? { name: html`${countryName(s.nation)}` } : { name: nameWithPeek(s.fullName!), person: { fullName: s.fullName!, nation: s.nation, gender: g } } })), st.nation, here);
  const table = html`<div class="${cls("st-list", recent && "has-recent")}"><div class="st-row st-row--head"><span>Rank</span><span>${team ? "Nation" : "Athlete"}</span>${recent && html`<span>Last races</span>`}<span>Starts</span><span>Wins</span><span>Points</span><span>Behind</span></div>
    ${rows.map((s) => html`<div class="${cls("st-row", s.nation === st.nation && "is-own", s.rank === line?.place && "is-line")}" ${!team && here.has(s.fullName!) && html`data-do="athlete" data-name="${s.fullName}" role="button" tabindex="0"`} ${s.rank === line?.place && html`data-line="${line!.text}"`}><b class="${cls("st-row__place", medalClass(s.rank) && `is-${medalClass(s.rank)}`)}">${s.rank}</b>
      <span class="st-row__who">${flag(s.nation, 15)}${team ? html`<span>${countryName(s.nation)}</span>` : nameWithPeek(s.fullName!)}${line && s.rank <= line.place && s.points > 0 && earning.has(s.nation) && html`<span class="spot-chip">World Cup spot</span>`}</span>
      ${recent && html`<span class="st-row__recent">${(recent.get(s.fullName!) ?? []).map((n) => html`<i class="${cls(medalClass(n) && `is-${medalClass(n)}`, n > 3 && n <= 10 && "is-good")}">${n}</i>`)}</span>`}
      <span>${s.starts}</span><span>${s.wins || "\u2013"}</span><b>${thousands(s.points)}</b><span>${s.points === most ? "\u2013" : `\u2212${thousands(most - s.points)}`}</span></div>`)}</div>`;
  const own = team ? [] : rows.filter((s) => s.nation === st.nation && s.rank > 3), strip = own.length > 0 && html`<div class="own-strip">${own.slice(0, OWN_SHOWN).map((s) => html`<button type="button" class="own-strip__one" data-do="athlete" data-name="${s.fullName}" ${!here.has(s.fullName!) && html`disabled`}>
    <b>${ordinal(s.rank)}</b><span class="own-strip__name">${nameWithPeek(s.fullName!, withInitials(s.fullName!, 16))}</span><span class="own-strip__points">${s.points} pts</span></button>`)}</div>`, all = html`${three}${strip}${table}`;
  return now.length ? all : lastSeason(st, all);
}
const sorter = ([by, label]: readonly [By, string]): Html => html`<span><button type="button" class="st-sort" data-do="nations_by" data-by="${by}" aria-pressed="${view.nations === by ? "true" : "false"}">${label}</button></span>`;
function nations(st: Career): Html {
  const now = nationsCup(st.history), past = before(st), table = now.length ? now : past ? nationsCup(past) : [];
  if (!table.length) return nobody("No races yet");
  // World Cup places: those of the next season as it stands, or this season's before it has started
  const next = now.length ? placesNext(st) : st.world.nations, move = (a: number, b: number) => a !== b && html`<i class="move is-${a > b ? "up" : "down"}">${a > b ? "\u2191" : "\u2193"}</i>`;
  const spots = (nat: string) => (["M", "W"] as const).map((g) => { const n = nationSpots(nat, g, next); return html`<span>${g === "M" ? "Men" : "Women"} <b>${n || "\u2013"}</b>${move(n, nationSpots(nat, g, st.world.nations))}</span>`; });
  const shown = html`${bestThree(table.slice(0, 3).map((n) => ({ rank: n.rank, nation: n.nation, name: html`${countryName(n.nation)}`, points: n.points, wins: n.wins })), st.nation, new Set())}
    <div class="st-list is-nations"><div class="st-row st-row--head"><span>Rank</span><span>Nation</span>${([["men", "Men"], ["women", "Women"]] as const).map(sorter)}${["Relays", "Wins"].map((x) => html`<span>${x}</span>`)}${sorter(["points", "Points"])}${[`World Cup spots ${now.length ? st.season + 1 : st.season}`].map((x) => html`<span>${x}</span>`)}</div>
    ${sortBy(table, (n) => -n[view.nations], (n) => n.rank).map((n) => html`<div data-key="${n.nation}" class="${cls("st-row", n.nation === st.nation && "is-own")}"><b class="${cls("st-row__place", medalClass(n.rank) && `is-${medalClass(n.rank)}`)}">${n.rank}</b><span class="st-row__who">${flag(n.nation, 15)}<span>${countryName(n.nation)}</span></span>${[n.men, n.women, n.relay].map((x) => html`<span>${thousands(x)}</span>`)}<span>${n.wins || "\u2013"}</span><b>${thousands(n.points)}</b><span class="st-row__spots">${spots(n.nation)}</span></div>`)}</div>`;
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
/** As on the standings page. */
const ORDER: Series[] = ["World Cup", "IBU Cup", JUNIOR, CHAMPS];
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
  return html`<div class="own-places">${!own.length && html`<div class="own-places__none">No starters</div>`}${own.map((r) => html`<div class="own-places__line"><span class="own-places__place">${r.rank}</span><span class="own-places__name">${"fullName" in r ? r.fullName : countryName(r.nation)}</span><span>${r.gap}</span></div>`)}</div>`;
}
export function results(st: Career): Html {
  const h = seasonHistory(st), races = listed(h), past = sortBy(Object.keys(st.past_seasons), (s) => -s).filter((s) => st.past_seasons[s].history.races.length), seasons = [String(st.season), ...past], season = view.season ?? String(st.season);
  // The clicked race, or the latest one
  const shown = races.find((r) => r.key === view.race) ?? races.filter((r) => r.round === races[0].round).at(-1);
  return html`<div class="race-results"><div class="race-list">${seasons.length > 1 && html`<div class="form-group"><select class="form-control" data-change="results_season">${seasons.map((s) => html`<option value="${s}" ${s === season && html`selected`}>${s}</option>`)}</select></div>`}
      ${textTabs(ORDER, view.series, "results_series")}${!races.length && nobody("No races yet")}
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
