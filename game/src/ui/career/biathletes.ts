// Biathletes: the teams of all countries, and the page of one athlete.
import { countryName } from "../../core/data.ts";
import { seriesTitle } from "../../career/calendar.ts";
import { countryTeams } from "../../career/career_race.ts";
import { allSeasons, flowerCeremonies } from "../../career/history.ts";
import { UNHAPPY } from "../../career/mood.ts";
import { trialGoal } from "../../career/chances.ts";
import { objectivesStatus } from "../../career/objectives.ts";
import { isUnseen } from "../../career/potential.ts";
import { GENDERS, squadKeyOf, SQUADS, trialOf } from "../../career/squads.ts";
import { pastGlobes, racesOf, soloOf, teamsOf } from "../../career/standings.ts";
import { FOCUS, focusOf } from "../../career/season_plan.ts";
import { currentAthletes, TIRED_BELOW } from "../../career/training.ts";
import type { Career, Current, SeasonLine } from "../../career/types.ts";
import type { Result, SoloResult } from "../../race/results.ts";
import { shootingFrom } from "../../core/ratings.ts";
import { groupBy, hash, ordinal, round, sum } from "../../core/util.ts";
import { venue } from "../../race/venues.ts";
import { raceLabel } from "../../race/formats.ts";
import { percentText, seasonStats } from "../athlete.ts";
import { athleteView } from "../athlete_view.ts";
import { duel } from "../rivals.ts";
import { byHandLine } from "../record.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { experienceOfAthlete, faceOf, fitName, flag, medalClass, moodFace, nationButtons, overallBadge, potentialBadge, ratingBadge, searchBox, setbackChip, skillRatings, formNumber, formColor } from "../parts.ts";
import { rebuildLine } from "./rebuild.ts";
import { seasonChart } from "./season_chart.ts";
import { medalDot, medalLines, nav, objectiveLine, press, unhappy } from "./shared.ts";

const look = { career: null as Career | null, country: "", typed: "" };
export function biathletes(st: Career): Html {
  if (look.career !== st) Object.assign(look, { career: st, country: st.nation, typed: "" });
  const a = nav.athlete && st.world.athletes.find((x) => x.fullName === nav.athlete);
  return html`<div class="bm-biathletes"><div class="bm-biathletes__top">${a && html`<button type="button" class="btn bm-btn" id="biathlete_back" data-do="athlete_back">\u2190 ${nav.back ?? "Teams"}</button>`}<div class="bm-biathletes__search">${searchBox("find_athlete", "Search any athlete by name...", look.typed, look.typed ? st.world.athletes.map((x) => ({ name: x.fullName, nation: x.nation })) : [])}</div></div>
    ${a ? html`<div data-key="${a.fullName}">${profile(st, currentAthletes(st, [a])[0])}</div>` : html`<div class="countries"><span class="no-profile" hidden></span><div class="bm-nation-list" id="country_list">${nationButtons(racing(st), "country_pick", look.country)}</div><div data-key="${look.country}">${country(st)}</div></div>`}</div>`;
}
on({
  athlete_back() {
    if (nav.back) nav.tab = nav.back;
    nav.athlete = nav.back = null;
  },
  find_athlete_type(_, el) { look.typed = (el as HTMLInputElement).value; },
  find_athlete({ name }) {
    look.typed = "";
    nav.athlete = name;
  },
  country_pick({ nation }) { look.country = nation; },
  // The flag on a profile leads to the team
  country_open({ nation }) {
    look.country = nation;
    nav.tab = "Biathletes";
    nav.athlete = nav.back = null;
    setTimeout(() => document.querySelector("#country_list .is-selected")?.scrollIntoView({ block: "nearest" }));
  },
});
/** Countries with a place somewhere. */
function racing(st: Career): string[] {
  const open = new Set(st.world.nations.filter((n) => n.wc_spots > 0 || n.spots > 0).map((n) => n.nat));
  return [...new Set(st.world.athletes.map((a) => a.nation))].filter((n) => open.has(n));
}
/** The teams of one country: men and women next to each other. */
function country(st: Career): Html {
  const teams = countryTeams(st, look.country);
  return html`<div class="country-head">${flag(look.country, 30)}<h2>${countryName(look.country)}</h2></div><div class="country-grid">${["Men", "Women"].map((x) => html`<div class="country-gender">${x}</div>`)}
    ${(["wc", "ibu"] as const).map((key) => GENDERS.map((g) => {
      const rows = teams.filter((a) => a.gender === g && a.squad === key);
      return html`<div class="country-squad"><h3>${SQUADS[key]}</h3>${!rows.length && html`<div class="country-squad__none">No team</div>`}${rows.map((a) => html`<button type="button" class="country-row" data-do="athlete" data-name="${a.fullName}">${overallBadge(st, a.fullName, a.overall_rating)}
        <span class="country-row__name"><span>${fitName(a.fullName, 21)}</span>${setbackChip(a.setback)}</span>${a.age !== null && html`<span class="country-row__age">${a.age}</span>`}<span class="country-row__place" title="${SQUADS[key]} standings">${a.place !== null && ordinal(a.place)}</span></button>`)}</div>`;
    }))}</div>`;
}

// ---- One athlete -------------------------------------------------------------

function profile(st: Career, a: Current): Html {
  const name = a.fullName, own = a.nation === st.nation, g = a.gender.toLowerCase(), stats = seasonStats(st, a), medals = st.medals.filter((m) => m.fullName === name);
  // The player's team: their squad; others: where they race
  const squad = own ? squadKeyOf(st, name) : countryTeams(st, a.nation).find((x) => x.fullName === name)?.squad, energy = round(a.energy), goals = own ? objectivesStatus(st, name) : [], spot = own && trialOf(st, a.gender) === name && trialGoal(st, a.gender);
  const status = (label: string, value: Html | string | number, style = "") => html`<div class="bm-ath-status__item"><span class="bm-ath-status__label">${label}</span><span class="bm-ath-status__val ${style}">${value}</span></div>`;
  const tile = (value: string, label: string) => html`<div class="sp-medal"><div class="sp-medal__n">${value}</div><div class="sp-medal__lbl">${label}</div></div>`;
  const cups = [["World Cup", "world_cup"], ["IBU Cup", "ibu_cup"]].flatMap(([label, key]) => {
    const s = st.standings[`${key}_${g}`]?.find((s) => s.fullName === name);
    return s ? [html`<div class="ath-cup"><b class="${cls(s.rank <= 3 && `is-${medalClass(s.rank)}`)}">${ordinal(s.rank)}</b><span class="ath-cup__name">${label}<span>Overall</span></span>${[[s.points, "Points"], [s.starts, "Starts"], [s.wins, "Wins"]].map(([n, what]) => html`<span class="ath-cup__n"><b>${n}</b>${what}</span>`)}</div>`] : [];
  });
  const last = racesRun(st, name).at(-1)?.me.bib, lead = st.standings[`world_cup_${g}`]?.[0]?.fullName === name, view = athleteView(a, +(last ?? 1 + Math.floor(90 * hash(`${name} bib`))), lead ? "yellow" : undefined);
  return html`<div class="bm-ath-profile"><div class="${cls("bm-ath-header", view && "has-scene")}">${view && html`<div class="bm-ath-header__scene">${view}</div>`}<div class="bm-ath-header__headshot">${faceOf(a, "bm-ath-headshot")}</div>
      <button type="button" class="bm-ath-header__flag" aria-label="Teams of ${a.nation}" data-do="country_open" data-nation="${a.nation}">${flag(a.nation, 30)}</button>
      <div class="bm-ath-header__info"><div class="bm-ath-header__name">${name}</div><div class="bm-ath-header__sub">${flag(st.roots[name], 14)}${a.age !== null && html`<span>Age ${a.age}</span>`}
        <span class="${cls("bm-ath-header__level", own && `bm-ath-header__level--${squad === "wc" || squad === "ibu" ? squad : "none"}`)}">${squad ? SQUADS[squad] : own && "\u2014"}</span>${setbackChip(a.setback)}${pastGlobes(st, name).map((x) => html`<span class="globe-chip">${x}</span>`)}</div></div>
      <div class="bm-ath-header__status"><div class="bm-ath-status">${own && html`${status("Focus", FOCUS[focusOf(st, name)])}${status("Form", html`<span style="color:${formColor(a.form)}">${formNumber(a.form)}</span>`)}${status("Energy", energy, `bm-ath-status__val--${energy >= TIRED_BELOW ? "good" : energy >= TIRED_BELOW / 2 ? "warn" : "bad"}`)}${status("Mood", moodFace(a.mood))}${status("Experience", experienceOfAthlete(st, name))}`}</div>
        ${own && html`<div class="bm-ath-header__potential"><span>Potential</span>${potentialBadge(st, a)}</div>`}<div class="bm-ath-header__ovr">${overallBadge(st, name, a.overall_rating)}</div></div></div>
    ${own && a.mood < UNHAPPY && unhappy(st, name)}${goals.length > 0 && html`<div class="ath-objectives"><div class="bm-ath-season__title">Objectives</div>${spot && html`<div class="objective is-spot"><div class="goal__text"><div class="goal__label">${spot.label}</div></div><span class="goal__now">${spot.now}</span></div>`}${goals.map((o) => objectiveLine(o))}</div>`}
    <div class="bm-ath-body"><div class="bm-ath-attrs"><div class="bm-ath-attrs__title">Ratings</div>${skillRatings(a, own, !isUnseen(st, name))}${own && rebuildLine(st, name)}
        <div class="sp-medals ath-stats">${tile(stats.ski === null ? "\u2013" : ordinal(stats.ski), "Ski Percentile")}${tile(percentText(stats.prone), "Prone Shooting")}${tile(percentText(stats.stand), "Standing Shooting")}${tile(String(flowerCeremonies(st, name)), "Flower Ceremonies")}</div>${byHandLine(st, name, stats)}</div>
      <div class="bm-ath-season"><div class="bm-ath-season__title">This Season</div>${cups}${seasonChart(st, racesRun(st, name), squad)}${own && st.rivals[name] && html`<div class="bm-ath-season__title">Rival</div>${duel(st, name, st.rivals[name])}`}${medals.length > 0 && html`<div class="bm-ath-season__title">Medals</div>${medalLines(medals, false)}`}</div></div>
    ${raceList(st, a)}${seasons(st, a)}</div>`;
}
/** Every race of this season with their result in it, the latest at the end. */
const racesRun = (st: Career, name: string) => racesOf(st.history).flatMap((r) => { const me = (r.results as SoloResult[]).find((x) => x.fullName === name); return me ? [{ ...r, me }] : []; });
/** Their misses at every shooting, like 0+1+0+2; in relays the penalty loops and spare rounds of their own legs. */
function shootingOf(results: Result[], a: Current): string {
  const me = soloOf(results).find((r) => r.fullName === a.fullName);
  if (me) return me.shooting;
  const stages = teamsOf(results).flatMap((t) => t.nation === a.nation ? t.legs : []).filter((l) => l.fullName === a.fullName && l.shooting).flatMap((l) => l.shooting.split("  ").map((s) => s.split("+").map(Number)));
  return `${sum(stages.map(([loops]) => loops))}+${sum(stages.map(([, extra]) => extra))}`;
}
/** The season by venue, the latest on top: every race there with the place, their misses and the gap; in relays those of the team. */
function raceList(st: Career, a: Current): Html {
  const raced = new Map(st.history.races.map((r) => [r.key, r])), runs = racesOf(st.history).flatMap((r) => {
    const me = soloOf(r.results).find((x) => x.fullName === a.fullName) ?? teamsOf(r.results).find((t) => t.nation === a.nation && t.legs.some((l) => l.fullName === a.fullName));
    return me ? [{ ...r, rank: me.rank, gap: me.gap }] : [];
  });
  const stops = [...groupBy(runs, (r) => `${r.series}|${r.round}`).values()].reverse();
  return html`<div class="bm-ath-results"><div class="bm-ath-results__title">Races This Season</div>${!stops.length && html`<div class="bm-ath-results__none">No races yet</div>`}${stops.map((races) => {
    const [{ key, series }] = races, v = venue(raced.get(key)!.venue_id);
    return html`<div class="ath-stop"><div class="ath-stop__where">${flag(v?.country, 24)}<div><b>${v?.name}</b><span>${seriesTitle(series, st.season)}</span></div></div><div class="ath-stop__races">${races.map(({ key, race_type, results, rank, gap }) => { const missed = shootingOf(results, a); return press("open_race", key, cls("ath-race", rank <= 3 && `is-${medalClass(rank)}`), html`<span class="ath-race__type">${raceLabel(race_type)}</span><b>${ordinal(rank)}</b>
      <span class="ath-race__more"><span aria-label="Misses ${missed}">${missed}</span><span>${rank === 1 ? "Winner" : gap}</span></span>`); })}</div></div>`;
  })}</div>`;
}
function seasons(st: Career, a: Current): Html | false {
  // This season's shooting as it stands on the rest of the page, with the relays
  const { prone, stand } = seasonStats(st, a), rows = allSeasons(st, a.fullName).map((r) => r.season === st.season ? { ...r, prone: prone ?? undefined, stand: stand ?? undefined } : r);
  if (!rows.length) return false;
  const cell = (x: Html | string | number | false | null, style = "") => html`<td class="${style}">${x}</td>`, ibu = rows.some((r) => r.ibu_starts > 0), wc = !ibu || rows.some((r) => r.wc_starts > 0), badge = (x: number | null | undefined) => cell(x != null && ratingBadge(x));
  // A series without a start stays empty
  const series = (r: SeasonLine, key: string) => {
    if (!r[`${key}_starts`]) return html`${cell("", "is-first")}${[1, 2, 3, 4, 5].map(() => cell(""))}`;
    const place = r[`${key}_place`], points = r[`${key}_points`];
    return html`${cell(place == null ? "\u2013" : ordinal(place), cls("is-first is-place", place >= 1 && place <= 10 && "is-top"))}${cell(points ?? (place == null ? 0 : ""), points ? "" : "is-zero")}${cell(r[`${key}_starts`])}
      ${["wins", "podiums", "top10"].map((x) => cell(r[`${key}_${x}`], r[`${key}_${x}`] ? "" : "is-zero"))}`;
  };
  const columns = html`<th class="is-first">Overall</th>${["Points", "Starts", "Wins", "Podiums", "Top 10"].map((x) => html`<th>${x}</th>`)}`, share = (x: number | null | undefined) => x == null ? "" : percentText(x);
  return html`<div class="ath-history"><div class="bm-ath-season__title">Seasons</div><div class="ath-history__wrap"><table><thead><tr><th></th><th colspan="3">Ratings</th>${wc && html`<th class="is-first" colspan="6">World Cup</th>`}${ibu && html`<th class="is-first" colspan="6">IBU Cup</th>`}
      <th class="is-first" colspan="2">Shooting</th><th class="is-first">Medals</th></tr><tr><th>Season</th><th></th><th>Ski</th><th>Shoot</th>${wc && columns}${ibu && columns}<th class="is-first">Prone</th><th>Standing</th><th class="is-first"></th></tr></thead>
    <tbody>${rows.map((r) => html`<tr>${cell(r.season, "is-year")}${badge(r.overall)}${badge(r.ski)}${badge(r.shooting && shootingFrom(r.shooting, a.shoot_speed_rating))}${wc && series(r, "wc")}${ibu && series(r, "ibu")}${cell(share(r.prone), "is-first")}${cell(share(r.stand))}
      <td class="is-first">${[r.gold, r.silver, r.bronze].map((n, i) => n > 0 && html`<span class="ath-history__medal">${medalDot(i + 1)}${n > 1 && n}</span>`)}</td></tr>`)}</tbody></table></div></div>`;
}
