// The end of a race weekend: who won, how the team did, and what it has changed.
import { SERIES, seriesTitle } from "../../career/calendar.ts";
import { type Leader, lookedBack, ownBest, resultsOf, type Weekend, weekend } from "../../career/weekend.ts";
import type { Career, RacedLine } from "../../career/types.ts";
import { countryName } from "../../core/data.ts";
import { groupBy, ordinal, sortBy, surname } from "../../core/util.ts";
import { isTeamRace, raceLabel, raceTitle } from "../../race/formats.ts";
import { venue } from "../../race/venues.ts";
import { addScreen, career, go, on } from "../app.ts";
import { farewellCard, farewellLine } from "../farewell.ts";
import { cls, type Html, html } from "../html.ts";
import { fitName, flag, medalClass } from "../parts.ts";
import { nameWithPeek } from "../peek.ts";
import { racePlace } from "../place_view.ts";
import { podium } from "../results.ts";
import { save } from "../saves.ts";
import { SPOT } from "./inbox.ts";
import { goalLine, objectiveLine, panel } from "./shared.ts";

const GOALS = 5;
let shown: { of: Career; week: number; all: Weekend } | null = null, picked = "", then: () => void = () => {};
/** `next`: what comes when the player has seen it. */
export function lookBack(st: Career, next: () => void): void {
  [shown, picked, then] = [null, "", next];
  lookedBack(st);
  save();
  go("weekend");
}
const all = (st: Career): Weekend => {
  if (shown?.of !== st || shown.week !== st.week) shown = { of: st, week: st.week, all: weekend(st) };
  return shown.all;
};

/** A race and who won it; a click puts its best three on the podium. */
function raceLine(st: Career, race: RacedLine, on: boolean): Html {
  const first = resultsOf(st, race).find((r) => r.rank === 1), own = ownBest(st, race);
  return html`<button type="button" class="${cls("wkd-race", on && "is-on")}" aria-pressed="${String(on)}" data-do="weekend_race" data-value="${race.key}"><span class="wkd-race__what">${raceTitle(race.race_type, race.gender)}</span>
    <span class="wkd-race__won">${first && html`${flag(first.nation, 14)}<b>${"fullName" in first ? fitName(first.fullName, 22) : countryName(first.nation)}</b>`}</span>
    <span class="${cls("wkd-race__own", own && medalClass(own.rank) && `is-${medalClass(own.rank)}`)}">${own && html`${flag(st.nation, 11)}${ordinal(own.rank)}${"race" in own && !isTeamRace(race.race_type) && html`<span>${surname(own.names[0])}</span>`}`}</span></button>`;
}
const leaderLine = (st: Career, l: Leader) => html`<div class="${cls("wkd-bib", l.nation === st.nation && "is-mine")}"><i class="wkd-bib__bib" aria-hidden="true"></i><div><b>${flag(l.nation, 14)}${nameWithPeek(l.fullName)}</b>
  <span>${l.before === null ? "First of the season" : l.before === l.fullName ? `Keeps it, ${l.lead} ${l.lead === 1 ? "point" : "points"} ahead` : `Takes it from ${l.before}`}</span></div>${l.before !== null && l.before !== l.fullName && html`<em>New</em>`}</div>`;

addScreen("weekend", () => {
  const st = career(), w = all(st), order = (r: RacedLine) => SERIES.indexOf(r.series);
  // The races of the highest level the team was at, or else the World Cup; of the others only how the team did
  const levels = sortBy([...groupBy(w.races, (r) => r.series)], ([, rs]) => order(rs[0])), [series, races] = levels.find(([, rs]) => rs.some((r) => ownBest(st, r))) ?? levels[0];
  const others = levels.filter(([s]) => s !== series).flatMap(([, rs]) => { const [b] = sortBy(rs.flatMap((r) => ownBest(st, r) ?? []), (b) => b.rank); return b ? [b.race] : []; });
  const on = w.races.find((r) => r.key === picked) ?? (w.best && w.best.rank <= 3 ? w.best.race : races.filter((r) => !isTeamRace(r.race_type)).at(-1) ?? races[0]);
  const ours = w.farewells.filter((n) => st.world.athletes.some((a) => a.fullName === n && a.nation === st.nation)), rest = w.farewells.filter((n) => !ours.includes(n));
  const met = w.met.slice(0, Math.max(1, GOALS - w.goals.length)), { best } = w;
  const moved = (g: Weekend["goals"][number]) => goalLine(!g.done && !g.missed && /\d/.test(g.was) && g.now && g.was !== g.now ? { ...g, now: `${g.was.replace(/ \/ .*/, "")} \u2192 ${g.now}` } : g);
  return html`<div class="mode-shell"><div class="season-topbar"><div class="bm-h1">${venue(races[0].venue_id)?.name ?? ""}<span class="wkd__sub">${seriesTitle(series, st.season)}</span></div><button type="button" class="bm-btn bm-btn--primary" data-do="weekend_done">Continue \u2192</button></div>
    <div class="season-body" data-key="weekend"><div class="wkd"><div class="wkd__races"><div class="wkd__title">${raceTitle(on.race_type, on.gender)}${on.series !== series && html`<span>${seriesTitle(on.series, st.season)}</span>`}</div>${podium(resultsOf(st, on), st.nation, racePlace(st, on), on.gender)}
        <div class="wkd__list">${races.map((r) => raceLine(st, r, r === on))}${others.map((r) => html`<div class="wkd__level">${seriesTitle(r.series, st.season)}</div>${raceLine(st, r, r === on)}`)}</div></div>
      <div class="wkd__more">${best && html`<div class="${cls("wkd-best", medalClass(best.rank) && `is-${medalClass(best.rank)}`)}"><b class="wkd-best__rank">${ordinal(best.rank)}</b><div><span>Your best result</span><b>${best.names.length > 1 ? st.nation : nameWithPeek(best.names[0])}</b><span>${raceLabel(best.race.race_type)}${best.race.series !== series && `, ${seriesTitle(best.race.series, st.season)}`}</span></div></div>`}
        ${w.leaders.length > 0 && panel("Yellow bibs", html`${w.leaders.map((l) => leaderLine(st, l))}`)}
        ${w.spots.length > 0 && panel("World Cup spots", html`${w.spots.map((s) => html`<div class="${cls("wkd-spot", s.nation === st.nation && "is-mine")}">${flag(s.nation, 14)}<div><b>${nameWithPeek(s.who)}</b>${s.won && html`<span>${s.won}</span>`}</div><span class="spot-chip is-${s.state}">${SPOT[s.state]}</span></div>`)}`)}
        ${w.goals.length + met.length > 0 && panel("Your goals", html`${w.goals.slice(0, GOALS).map(moved)}${met.map((g) => objectiveLine({ ...g, done: true }, true))}`)}
        ${ours.map((n) => farewellCard(st, n))}
        ${rest.length > 0 && panel("Last races", html`${rest.map((n) => farewellLine(st, n))}`)}</div></div></div></div>`;
});
on({
  weekend_race({ value }) { picked = value; },
  weekend_done() {
    shown = null;
    go("career");
    then();
  },
});
