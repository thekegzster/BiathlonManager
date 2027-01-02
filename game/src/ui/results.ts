// Final results: the table of everyone, and how the player's nation did.
import type { RaceEvent } from "../race/simulate.ts";
import { countryName } from "../core/data.ts";
import { count, groupBy, formatHMS, formatMS, ordinal, sortBy, sum, toggle, unique } from "../core/util.ts";
import { isTeamRace, raceLabel, raceTitle } from "../race/formats.ts";
import { type Result, type SoloResult, spares, type TeamResult } from "../race/results.ts";
import { venue } from "../race/venues.ts";
import { app, on } from "./app.ts";
import { cls, type Html, html } from "./html.ts";
import { fitName, flag, headshot, medalClass, table, type Row } from "./parts.ts";
import { nameWithPeek } from "./peek.ts";
import { findAthlete } from "./race_state.ts";
import { tableau } from "./tableau.ts";
import { placesOf, steadyCamera, steadyHonours, theStand } from "./trackside/podium.ts";
import type { StagePlace } from "./trackside/view.ts";

const isTeamResult = (r: Result): r is TeamResult => "legs" in r;
let open: string[] = []; // relay teams whose legs are shown
on({ results_team({ nation }) { open = toggle(open, nation); } });
export const closeTeams = (): void => { open = []; };

const legDetails = (r: TeamResult) => html`<div class="leg-details"><div class="leg-details__line leg-details__head"><span>Leg</span><span>Athlete</span><span>Shooting</span><span>Behind first</span></div>
  ${r.legs.map((l, i) => html`<div class="leg-details__line"><span>${i + 1}</span><span>${nameWithPeek(l.fullName)}</span><span>${l.shooting}</span><span>${l.gap}</span></div>`)}</div>`;

/** The first three where they raced, on the real thing. */
function stand(best: Result[], nation: string, place: StagePlace, gender: string): Html | false {
  const teams = best.map((r) => ({ nation: r.nation, names: isTeamResult(r) ? unique(r.legs.map((l) => l.fullName)) : [r.fullName] })), names = teams.flatMap((t) => t.names);
  const women = new Set(names.filter((n) => (gender === "X" ? findAthlete(n)?.gender : gender) === "W")), number = new Map(best.map((r) => [r.nation + (isTeamResult(r) ? "" : r.fullName), +(r.bib ?? 0)])), h = steadyHonours(teams, women, nation), team = isTeamResult(best[0]);
  return tableau("podium_view", JSON.stringify([place, names]), place, (course, t, shape) => ({
    camera: steadyCamera(h, course, shape, t), mid: course.at(course.long - 25, 0).p, loud: 0.6, props: (...draw) => theStand(h, course, ...draw),
    actors: placesOf(h, course).map(({ name, nation, spot, flowers, seed }) => ({ name, nation, spot, stroke: t + 6 * seed, beat: 1, speed: 0, going: 0, effort: 0, number: number.get(nation + (team ? "" : name)), woman: women.has(name), flowers: { up: flowers.up * (0.5 + 0.5 * Math.sin(0.5 * t + 9 * seed) > 0.35 ? 1 : 0.55), wave: flowers.wave * Math.max(0, Math.sin(0.4 * t + 6 * seed)) } })),
  }));
}
/** The first three, on their steps. `place`: where that was, for a picture of it. */
export function podium(results: Result[], nation: string, place?: StagePlace, gender = "M"): Html {
  const best = results.filter((r) => r.rank <= 3).slice(0, 3), view = place && best.length > 0 && stand(best, nation, place, gender);
  const [first, second, third] = [1, 2, 3].map((n) => results.find((r) => r.rank === n));
  const step = (r: Result | undefined) => {
    if (!r) return "";
    const face = !isTeamResult(r) && headshot(r.fullName);
    return html`<div class="${cls("podium__one", `is-${medalClass(r.rank)}`, r.nation === nation && "is-own")}"><span class="podium__face">${face ? html`<img src="${face}" alt="">${flag(r.nation, 13)}` : flag(r.nation, 58)}</span>
      <b class="podium__name">${isTeamResult(r) ? countryName(r.nation) : nameWithPeek(r.fullName)}</b><span class="${cls("podium__sub", isTeamResult(r) && "is-team")}">${isTeamResult(r) ? unique(r.legs.map((l) => l.fullName)).map((n) => nameWithPeek(n, n.split(" ").at(-1))) : r.rank > 1 && r.gap}</span><span class="podium__step">${r.rank}</span></div>`;
  };
  if (view) {
    const plate = (r: Result | undefined) => r ? html`<div class="${cls("podium-plate", `is-${medalClass(r.rank)}`, r.nation === nation && "is-own")}"><b class="podium-plate__rank">${r.rank}</b>${flag(r.nation, 20)}<div><b>${isTeamResult(r) ? countryName(r.nation) : nameWithPeek(r.fullName, fitName(r.fullName, 20))}</b>${isTeamResult(r) ? html`<span>${unique(r.legs.map((l) => l.fullName)).map((n) => n.split(" ").at(-1)).join(", ")}</span>` : html`<span>${r.shooting}${r.rank > 1 && html`<i>${r.gap}</i>`}</span>`}</div></div>` : html`<div></div>`;
    return html`<div class="podium-live"><div class="podium-live__view">${view}</div><div class="podium-live__plates">${plate(second)}${plate(first)}${plate(third)}</div></div>`;
  }
  return html`<div class="podium">${step(second)}${step(first)}${step(third)}</div>`;
}
/** `pick`: what a click on an athlete does. */
export function resultsTable(results: Result[], nation: string, pick?: string): Html {
  if (!results.length) return html``;
  const place = app.ultimate ? "Club" : "Country", bibs = results.some((r) => r.bib), columns = (...names: string[]) => names.filter((n) => bibs || n !== "Bib"); // older saves don't have them
  if (!isTeamResult(results[0])) {
    return table(columns("Rank", "Bib", place, "Name", "Shooting", "Misses", "Gap"), (results as SoloResult[]).map((r): Row => ({
      cells: [r.rank, ...bibs ? [r.bib ?? ""] : [], flag(r.nation), nameWithPeek(r.fullName, fitName(r.fullName, 30)), r.shooting, r.total_misses, r.gap], highlight: r.nation === nation, style: pick && "is-link", more: pick ? html`data-do="${pick}" data-name="${r.fullName}"` : undefined,
    })), bibs ? "has-bibs" : "");
  }
  return html`<div class="dataTables_wrapper"><table class="${cls("display dataTable relay-results", bibs && "has-bibs")}"><thead><tr>${columns("Rank", "Bib", "", "Team", "PL+ER", "Gap").map((c) => html`<th>${c}</th>`)}</tr></thead><tbody>
    ${(results as TeamResult[]).map((r) => {
      const shown = open.includes(r.nation);
      return html`<tr data-key="${r.nation}" class="${cls(r.nation === nation && "highlight-row", shown && "is-open")}" data-do="results_team" data-nation="${r.nation}"><td>${r.rank}</td>${bibs && html`<td>${r.bib}</td>`}<td>${flag(r.nation)}</td>
        <td><button type="button" class="team-toggle" aria-expanded="${String(shown)}">${countryName(r.nation)}</button></td><td>${r.shooting}</td><td>${r.gap}</td></tr>
        ${shown && html`<tr data-key="${r.nation} legs"><td colspan="${bibs ? 6 : 5}">${legDetails(r)}</td></tr>`}`;
    })}</tbody></table></div>`;
}

export const resultsTitle = (type: string, gender: string, venueId: string): Html => html`<div class="bm-results-title"><span>${raceTitle(type, gender)}</span><span style="color:var(--text-dim); margin-left:8px; font-weight:400;">${venue(venueId)?.name}</span></div>`;

function teamPanel(results: Result[], events: RaceEvent[], type: string, nation: string): Html {
  const section = (title: string, ...parts: Html[]) => html`<div class="bm-results-team-section"><div class="bm-results-section-label">${flag(nation, 12)} ${countryName(nation)} ${title}</div>${parts}</div>`;
  const nothing = (text: string) => html`<div class="bm-results-team-empty">${text}</div>`;
  const mine = results.filter((r) => r.nation === nation);
  if (isTeamRace(type)) {
    const title = `${raceLabel(type)} Team`, team = mine[0] as TeamResult | undefined;
    if (!team) return section(title, nothing(`${countryName(nation)} did not finish the relay.`));
    const legs = sortBy([...groupBy(events.filter((e) => e.nation === nation), (e) => e.leg!)], ([leg]) => leg);
    return section(title, html`<div class="bm-results-relay-header"><div class="${cls("bm-results-team-rank", medalClass(team.rank))}">#${team.rank}</div><div class="bm-results-team-gap">${team.gap}</div>
      <div class="bm-results-team-shoot">PL+ER: ${team.shooting}</div></div>`, html`<div class="bm-results-leg-table"><div class="bm-results-leg-head"><div>Leg</div><div>Athlete</div><div>Shooting</div><div>Time</div></div>
      ${legs.map(([leg, own]) => {
        const misses = sum(own.map((e) => e.misses ?? 0));
        return html`<div class="bm-results-leg-row"><div class="bm-results-leg-num">L${leg}</div><div class="bm-results-leg-name">${nameWithPeek(own[0].fullName, fitName(own[0].fullName, 22))}</div>
          <div class="bm-results-leg-shoot">${misses}+${sum(own.map(spares))}</div><div class="bm-results-leg-time">${own.some((e) => e.isFinish) ? formatMS(sum(own.map((e) => e.segmentSeconds))) : "LAP"}</div></div>`;
      })}</div>`);
  }
  if (!mine.length) return section("Athletes", nothing(`No athletes from ${countryName(nation)} in the results.`));
  const all = (results as SoloResult[]).filter((r) => r.ski_seconds != null), home = new Set(all.map((r) => r.fullName)), skied = all.map((r) => r.ski_seconds!);
  // On the range, with the penalties for the misses
  const range = new Map([...groupBy(events.filter((e) => e.checkpointType === "SHOOT" && home.has(e.fullName)), (e) => e.fullName)].map(([n, own]) => [n, sum(own.map((e) => e.segmentSeconds))]));
  // The place, and what they lost there on the best of all
  const part = (label: string, times: number[], own: number) => { const lost = Math.round(own - Math.min(...times)); return html`<div><dt>${label}</dt><dd>${ordinal(1 + count(times, (t) => t < own))}${lost > 0 && html`<span>+${formatMS(lost)}</span>`}</dd></div>`; };
  return section("Athletes", html`<div class="own-results">${(mine as SoloResult[]).map((r) => html`<div class="own-result"><div class="own-result__top"><b class="${cls("own-result__place", medalClass(r.rank) && `is-${medalClass(r.rank)}`)}">${r.rank}</b><span class="own-result__name">${nameWithPeek(r.fullName)}</span>
      <span class="own-result__time">${r.race_seconds != null && html`<b>${formatHMS(r.race_seconds).replace(/^0?0:|^0(?=\d:)/, "")}</b>`}<span>${r.gap}</span></span></div>
    <dl class="own-result__parts"><div><dt>Misses</dt><dd>${r.shooting}</dd></div>${r.ski_seconds != null && range.has(r.fullName) && html`${part("Ski", skied, r.ski_seconds)}${part("Shooting", [...range.values()], range.get(r.fullName)!)}`}</dl></div>`)}</div>`);
}

/** The whole screen. */
export const resultsScreen = (about: { race_type: string; gender: string; venue_id: string; nation: string; place?: StagePlace }, results: Result[], events: RaceEvent[], buttons: Html): Html =>
  html`<div class="bm-results-screen"><div class="bm-results-header">${resultsTitle(about.race_type, about.gender, about.venue_id)}<div class="bm-results-buttons">${buttons}</div></div>
    <div class="bm-results-dashboard"><div class="bm-results-team-col">${teamPanel(results, events, about.race_type, about.nation)}</div>
      <div class="bm-results-full-col">${podium(results, about.nation, about.place, about.gender)}<div class="bm-results-table-wrap">${resultsTable(results, about.nation)}</div></div></div></div>`;
