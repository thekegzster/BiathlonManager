// The season on a globe, and the races of the chosen stop.
import { countryName } from "../../core/data.ts";
import { CHAMPS, champsAfter, champsName, eventTitle, JUNIOR, pendingRaces, raceInfo, raceKey } from "../../career/calendar.ts";
import type { CalendarRace, Career, Stop } from "../../career/types.ts";
import { ordinal, round, sortBy, unique } from "../../core/util.ts";
import { FORMATS, raceLabel } from "../../race/formats.ts";
import type { RaceType } from "../../core/types.ts";
import type { Result } from "../../race/results.ts";
import { venue } from "../../race/venues.ts";
import { on, render } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, medalClass, textTabs, withInitials } from "../parts.ts";
import { updateGlobe } from "./globe.js";
import { ownTeam } from "../../career/squads.ts";
import { canJump } from "./jump.ts";
import { press } from "./shared.ts";

const view = { series: "World Cup", round: {} as Record<string, number> };
/** The calendar follows the season: it opens at this week's round. */
export function followWeek(st: Career): void {
  const now = st.calendar.races.find((r) => r.week === st.week);
  if (now) view.round = { "World Cup": now.round, "IBU Cup": now.round };
}
function stopsOf(st: Career): Stop[] {
  const { world_cup_stops, ibu_cup_stops, junior_stops, championships } = st.calendar;
  if (view.series === JUNIOR) return junior_stops;
  // The championships appear in both lists, between the rounds before and after them
  const stops = view.series === "World Cup" ? world_cup_stops : ibu_cup_stops, races = st.calendar.races.filter((r) => r.series === "World Cup" && r.week <= champsAfter(st.calendar));
  return championships ? sortBy([...stops, championships], (s) => s.series === CHAMPS ? Math.max(...races.map((r) => r.round)) + 0.5 : s.round) : stops;
}
/** "Men's 10km Sprint" */
function raceName({ race_type, gender }: CalendarRace): string {
  if (gender === "X") return raceLabel(race_type);
  const { skiKm, laps } = FORMATS[race_type as RaceType];
  return `${gender === "M" ? "Men's" : "Women's"} ${race_type === "RL" ? "4 \u00d7 " : ""}${round(skiKm[gender] * laps, 1)}km ${raceLabel(race_type)}`;
}
/** The best placed: an athlete, or a nation in a relay. `place`: show where they came instead of their flag. */
function finisher(r: Result | undefined, place = false): Html {
  if (!r) return html`<span class="cal-race__who">\u2013</span>`;
  return html`<span class="cal-race__who">${place ? html`<b class="${cls("cal-race__place", r.rank <= 3 && `is-${medalClass(r.rank)}`)}">${ordinal(r.rank)}</b>` : flag(r.nation, 13)}<span class="cal-race__person">${"fullName" in r ? withInitials(r.fullName, 12) : !place && countryName(r.nation)}</span></span>`;
}
export function calendar(st: Career): Html {
  const stops = stopsOf(st), at = stops.find((s) => s.round === (view.round[view.series] ?? 1)) ?? stops[0], zoom = (by: number, sign: string, label: string) => html`<button type="button" data-globe-zoom="${by}" aria-label="${label}">${sign}</button>`;
  const racesOf = (s: Stop) => st.calendar.races.filter((r) => r.series === s.series && r.round === s.round);
  let n = 0;
  const buttons = stops.map((s) => {
    const champs = s.series === CHAMPS, name = champs ? `${champsName(st.season)}, ${s.name}` : s.name, weeks = racesOf(s).map((r) => r.week), v = venue(s.venue_id)!;
    return html`<button type="button" title="${name}" aria-label="${name}" aria-pressed="${String(s === at)}" class="${cls("globe-stop", s === at && "is-picked", champs && "is-champs", weeks.every((w) => w < st.week) ? "is-done" : weeks.includes(st.week) && "is-now")}"
      data-do="calendar_pick" data-round="${s.round}" data-lon="${v.lon}" data-lat="${v.lat}" data-country="${s.country}" data-name="${name}">${champs ? "\u2605" : ++n}</button>`;
  });
  const races = racesOf(at), weeks = unique(races.map((r) => r.week)), done = races.some((r) => raceKey(raceInfo(r)) in st.history.results);
  // Only the next race of the current week can be started
  const next = pendingRaces(st, at.series, st.week).find((r) => r.round === at.round)?.race_no;
  const team = ownTeam(st);
  return html`<div class="globe-page"><canvas id="globe" class="globe" role="img" aria-label="Globe with the stops of the season" data-own></canvas>${textTabs(["World Cup", "IBU Cup", JUNIOR], view.series, "calendar_series", "globe-tabs")}
    <div class="globe-zoom">${zoom(1.5, "+", "Zoom in")}${zoom(0.667, "\u2212", "Zoom out")}</div><div class="globe-panel"><div class="globe-stops" data-series="${view.series} ${st.season} ${st.meta.save_name}">${buttons}</div>
      <div class="globe-panel__head">${flag(at.country, 34)}<div><h2>${at.name}</h2><div class="globe-panel__sub">${eventTitle(at, st.season)}<span>${weeks.length > 1 ? "Weeks" : "Week"} ${unique([Math.min(...weeks), Math.max(...weeks)]).join("\u2013")}</span></div></div></div>
      ${done && html`<div class="cal-race cal-race--head"><span></span><span>Winner</span><span>Your best</span></div>`}
      ${races.map((r) => {
        const key = raceKey(raceInfo(r)), results = st.history.results[key], name = html`<span class="cal-race__name">${raceName(r)}</span>`;
        return results ? press("open_race", key, "cal-race is-run", html`${name}${finisher(results[0])}${finisher(results.find((x) => x.nation === st.nation), true)}`)
          : html`<div class="cal-race is-ahead">${name}${r.race_no === next && press("calendar_race", at.series, "bm-btn bm-btn--race", "Race")}${r.race_no !== next && canJump(st, r, team) && press("jump_race", key, "cal-jump", html`Skip to<span aria-hidden="true">\u00bb</span>`, html`aria-label="Skip to ${raceName(r)}"`)}</div>`;
      })}</div></div>`;
}
const pick = (n: number) => { view.round[view.series] = n; };
on({
  calendar_series(_, el) { view.series = (el as HTMLInputElement).value; },
  calendar_pick({ round: n }) { pick(+n); },
});
export const drawGlobe = (): void => updateGlobe((n: number) => {
  pick(n);
  render();
});
