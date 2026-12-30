// The all-star race on screen: who of the player's is in it, racing or simulating it, the podiums.
import type { Gender } from "../../core/types.ts";
import { ordinal, round } from "../../core/util.ts";
import { raceTitle } from "../../race/formats.ts";
import { computeResults, type Result } from "../../race/results.ts";
import type { RaceEvent } from "../../race/simulate.ts";
import { venue } from "../../race/venues.ts";
import { mine, overall } from "../../ultimate/cards.ts";
import { LEAGUES } from "../../ultimate/clubs.ts";
import { hostOf, simulate } from "../../ultimate/season.ts";
import { finishStars, ownStars, restStar, setupStars, simulateStars, STAR_ENERGY, starPrize, starsNext } from "../../ultimate/stars.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { addScreen, app, dialog, go, on, ultimate } from "../app.ts";
import { courseTraits } from "../course.ts";
import { cls, type Html, html } from "../html.ts";
import { button, energyColor, flag, ratingBadge } from "../parts.ts";
import { playMoments } from "../race.ts";
import { newRace } from "../race_state.ts";
import { resultsScreen } from "../results.ts";
import { save } from "../saves.ts";
import { placeFor } from "../tableau.ts";
import { change, money, openTab, section, settle } from "./shared.ts";

const WHO: Record<Gender, string> = { M: "Men", W: "Women" };
let seen: { gender: Gender; venue: string; results: Result[]; events: RaceEvent[] } | null = null;

/** Instead of the weekend at the top of the club's page, until both races are run. */
export function allStars(st: Ultimate): Html {
  const g = starsNext(st)!, v = venue(st.venues[st.weekend - 1])!, { league } = mine(st), racing = ownStars(st, g).some((s) => !st.stars!.resting.includes(s.name));
  const list = (x: Gender) => { const own = ownStars(st, x); return html`<section><h3>${WHO[x]}</h3>${own.map(({ name, place }) => { const rests = st.stars!.resting.includes(name), { energy } = st.cards[name]; return html`<button type="button" class="${cls("star-field__one", rests && "is-resting")}" data-key="${name}" data-do="star_rest" data-name="${name}" aria-pressed="${String(!rests)}">${ratingBadge(overall(st, name))}<span class="star-field__name">${name} <small>${ordinal(place)}</small></span><small>Energy <b style="color:${energyColor(energy)}">${round(energy)}</b></small><em>${rests ? "Rests" : "Races"}</em></button>`; })}${!own.length && html`<p class="star-field__none">Nobody of yours is in the top 30</p>`}</section>`; };
  return html`<div class="hq-week"><div class="hq-event is-cup"><div><div class="hq-event__venue">All-star race</div><div class="hq-event__name"><span>${LEAGUES[league]}, before the quarter-finals</span><span>${v.name}</span></div>${courseTraits(v.venue_id)}
      <p class="cup-goal">The 30 best of the season so far, in a mass start. The winner is in form for the quarter-finals, but the race takes ${STAR_ENERGY} energy.</p><div class="cup-prize star-prize">${[1, 2, 3].map((p) => html`<span>${ordinal(p)} ${money(starPrize(league, p))}</span>`)}</div>
      <button type="button" class="hq-go" data-do="${racing ? "star_ask" : "star_simulate"}">${raceTitle("MS", g)}<span>\u2192</span></button><button type="button" class="ult-skip" data-do="star_skip">Simulate ${g === "M" ? "both races" : "the race"}</button></div>
    <div class="star-field">${(["M", "W"] as const).filter((x) => !st.stars!.podiums[x]).map(list)}</div></div></div>`;
}
/** How it ended, as long as the quarter-finals last. */
export const starPodiums = (st: Ultimate): Html | false => {
  const done = (["M", "W"] as const).filter((g) => st.stars?.podiums[g]?.length);
  return st.weekend === 4 && done.length > 0 && section("All-star race", done.map((g) => html`<h3 class="star-side">${WHO[g]}</h3>${st.stars!.podiums[g]!.map((p, i) => html`<button type="button" class="${cls("hq-line", p.club === st.me && "is-mine")}" data-key="${p.name}" data-do="ult_card" data-name="${p.name}"><span class="hq-line__place">${i + 1}</span>${flag(p.club, 20)}<span class="hq-line__name">${p.name}</span></button>`)}`));
};
const back = () => {
  seen = null;
  openTab("Club");
  go("ultimate");
};
const book = (g: Gender, results: Result[]) => {
  const st = ultimate();
  settle(st, () => finishStars(st, g, results));
  save();
};
/** After a race the player was at. */
export function starsDone(results: Result[]): void {
  book(starsNext(ultimate())!, results);
  newRace({});
  back();
}
function toTheRace(): void {
  const st = ultimate(), gender = starsNext(st)!, setup = setupStars(st, gender);
  app.modal = null;
  newRace({ league: { field: setup.field, host: hostOf(st)?.code ?? "", bibs: { yellow: setup.roster[0]?.fullName ?? null, red: null } }, race_type: "MS", gender, venue_id: setup.venue, nation: st.me, roster: setup.roster, seed: null });
  go("ult_race");
}
addScreen("ult_stars", () => {
  const { gender, venue: at, results, events } = seen!, v = venue(at)!, st = ultimate(), host = hostOf(st)?.code;
  return html`<div class="mode-shell">${resultsScreen({ race_type: "MS", gender, venue_id: at, nation: st.me, place: placeFor(at, "MS", gender, at, v.country, host === st.me) }, results, events, html`<button type="button" class="bm-btn bm-btn--primary" data-do="star_seen">Continue \u2192</button>`)}</div>`;
});
on({
  star_rest: change((st, { name }) => restStar(st, name)),
  star_ask() { const g = starsNext(ultimate())!; app.modal = dialog(raceTitle("MS", g), html`<p>All-star race at ${venue(ultimate().venues[ultimate().weekend - 1])!.name}</p>`, html`${button("Simulate", "star_simulate", "bm-btn--ghost")}${button("Big Moments", "star_moments")}${button("Full Race \u2192", "star_full", "bm-btn--primary")}`); },
  star_simulate() {
    const st = ultimate(), gender = starsNext(st)!, setup = setupStars(st, gender), run = simulate(setup, st.me), results = computeResults(run, "MS", false);
    app.modal = null;
    seen = { gender, venue: setup.venue, results, events: run.events };
    book(gender, results);
    go("ult_stars");
  },
  star_skip: change((st) => simulateStars(st)),
  star_full: toTheRace,
  star_moments() { toTheRace(); playMoments(); },
  star_seen: back,
});
