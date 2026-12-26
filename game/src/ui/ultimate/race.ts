// Before a race of the Ultimate league: who starts. Then it is raced or simulated.
import { courseTraits } from "../course.ts";
import type { Gender } from "../../core/types.ts";
import { round, toggle, unique } from "../../core/util.ts";
import { isTeamRace, raceTitle } from "../../race/formats.ts";
import { computeResults, type Result } from "../../race/results.ts";
import type { RaceEvent } from "../../race/simulate.ts";
import { venue } from "../../race/venues.ts";
import { baseOf, bestFirst, cardOf, clubOf, chemistryOf, isHot, mine, squadOf } from "../../ultimate/cards.ts";
import { SQUAD } from "../../ultimate/clubs.ts";
import { CUP_RACE, CUP_ROUNDS, cupSetup, cupTie, finishCup, other, tieOf } from "../../ultimate/cup.ts";
import { ranking } from "../../ultimate/goals.ts";
import { entries, finishRace, hostOf, nextSlot, setupRace, simulate, type Slot, usualPicks } from "../../ultimate/season.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { addScreen, app, dialog, go, notify, on, ultimate } from "../app.ts";
import { type Html, html } from "../html.ts";
import { button, energyColor, flag, ratingBadge, skillChips } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { afterLeagueRace, screen } from "../race.ts";
import { newRace, now as raceNow } from "../race_state.ts";
import { resultsScreen } from "../results.ts";
import { save } from "../saves.ts";
import { settingsButton } from "../settings.ts";
import { chemistryDots } from "./card.ts";
import { showCupResult } from "./cup.ts";
import { openTab, settle } from "./shared.ts";

let race: { slot: Slot; cup: boolean; picks: string[]; done: { results: Result[]; events: RaceEvent[] } | null } | null = null;
/** Enough athletes for every race there is? */
export function complete(st: Ultimate): boolean {
  for (const g of ["M", "W"] as const) {
    if (squadOf(st, st.me, g).length >= SQUAD.least) continue;
    notify(`You need at least ${SQUAD.least} ${g === "M" ? "men" : "women"}. Hold a tryout or open a pack.`, "warning", 6);
    openTab("Squad");
    return false;
  }
  return true;
}
export function prepare(st: Ultimate): void {
  const slot = nextSlot(st);
  if (!slot || !complete(st)) return;
  race = { slot, cup: false, picks: usualPicks(st, slot), done: null };
  go("ult_team");
}
const about = (st: Ultimate) => {
  const at = race!.cup ? st.cup!.venue : st.venues[st.weekend - 1], foe = race!.cup ? other(cupTie(st) ?? tieOf(st.cup!, st.me)!, st.me) : "";
  // In the cup the fans are those of the club that lives there
  const host = race!.cup ? st.clubs.find((c) => c.home === at && c.code === st.me) ?? st.clubs.find((c) => c.home === at) : hostOf(st);
  return { venue: venue(at)!, host, foe, title: race!.cup ? `Cup, ${CUP_ROUNDS[st.cup!.rounds.length - 1].replace("Round", "round").toLowerCase()} against ${clubOf(st, foe).name}` : raceTitle(race!.slot.type, race!.slot.gender) };
};
const setupNow = (st: Ultimate, picks: string[]) => race!.cup ? cupSetup(st, picks) : setupRace(st, mine(st).league, race!.slot, picks);
const genders = (r: Slot): [Gender, number][] => entries(ultimate(), r).legs;
const pickedOf = (st: Ultimate, g: Gender) => race!.picks.filter((n) => baseOf(st, n).gender === g);

function list(st: Ultimate, g: Gender): Html {
  const { slot } = race!, { able, fixed } = entries(st, slot), chem = chemistryOf(st, st.me), picks = pickedOf(st, g), relay = isTeamRace(slot.type) && slot.type !== "SMX";
  const all = bestFirst(st, able.filter((n) => baseOf(st, n).gender === g));
  return html`<div class="dataTables_wrapper"><table class="dataTable"><tbody>${all.map((n) => {
    const at = picks.indexOf(n), a = cardOf(st, n), { energy } = st.cards[n];
    return html`<tr class="${at >= 0 && "selected"}" data-key="${n}" ${!fixed && html`data-do="ult_pick" data-name="${n}"`}><td class="bm-teamselect-col"><div class="bm-athpick bm-athpick--row"><div class="bm-athpick__left"><div class="bm-athpick__name">${relay && at >= 0 && html`<span class="pill pill-bib">${at + 1}</span> `}${flag(a.nation, 12)} ${n} ${isHot(st, n) && html`<span class="ult-row__hot">In form</span>`}${peekDot(n)}</div></div>
      <div class="bm-athpick__right">${chemistryDots(chem.get(n)!)}<span class="skill-chip">Energy <b style="color:${energyColor(energy)};">${round(energy)}</b></span>${skillChips({ Ski: a.ski_rating, Shoot: a.shoot_accuracy_rating, Speed: a.shoot_speed_rating })}${ratingBadge(a.overall_rating)}</div></div></td></tr>`;
  })}${!all.length && html`<tr><td>Nobody of yours qualified</td></tr>`}</tbody></table></div>`;
}
addScreen("ult_team", () => {
  const st = ultimate(), { slot, done } = race!, { venue: v, title, host } = about(st), legs = genders(slot), { fixed } = entries(st, slot);
  if (done) return html`<div class="mode-shell">${resultsScreen({ race_type: slot.type, gender: slot.gender, venue_id: v.venue_id, nation: st.me }, done.results, done.events, html`<button type="button" class="bm-btn bm-btn--primary" data-do="ult_seen">Continue \u2192</button>`)}</div>`;
  const top = (action: string, label: string) => html`<button type="button" class="btn bm-topbtn" data-do="${action}">${label}</button>`;
  return html`<div class="mode-shell"><div class="mode-topbar"><div class="mode-topbar__left">${top("ult_home", "\u2190 Back")}</div><div class="mode-topbar__center"><div class="bm-topbar__title">${v.name}  \u2014  ${title}</div></div><div class="mode-topbar__right">${top("ult_simulate", "Simulate")}${top("ult_full", "Full Race \u2192")}</div></div>
    <div style="flex:1; overflow:hidden; padding:16px; display:flex; flex-direction:column;"><div class="bm-teamselect"><div class="bm-teamselect__raceinfo"><div class="bm-teamselect__raceinfo-flag">${flag(host?.code ?? v.country, 34)}</div><div class="bm-teamselect__raceinfo-text"><div class="bm-teamselect__raceinfo-venue">${v.name}</div><div class="bm-teamselect__raceinfo-meta">${host && (host.code === st.me ? "Your own fans are here" : `Home of ${host.name}`)}</div>${courseTraits(v.venue_id)}</div></div>
      <div class="bm-teamselect__top"><div class="bm-teamselect__hint">${isTeamRace(slot.type) ? "In running order" : fixed ? "Those who qualified" : ""}</div><div class="bm-teamselect__count">${legs.map(([g, n]) => `${pickedOf(st, g).length} / ${n}`).join("  +  ")}</div></div>
      ${legs.length > 1 ? html`<div class="bm-teamselect__split">${legs.map(([g]) => html`<div class="bm-teamselect__split-col"><div class="bm-teamselect__split-label">${g === "W" ? "Women" : "Men"}</div>${list(st, g)}</div>`)}</div>` : html`<div class="bm-teamselect__table">${list(st, legs[0][0])}</div>`}</div></div></div>`;
});
addScreen("ult_race", () => screen(html`<div class="mode-topbar__left"></div><div class="mode-topbar__center"><div class="bm-topbar__title">${venue(raceNow.venue_id)!.name} \u2014 ${raceTitle(raceNow.race_type, raceNow.gender)}</div></div>
  <div class="mode-topbar__right"><button type="button" class="btn bm-topbtn" data-do="ult_exit">Exit Race</button>${settingsButton()}</div>`));

/** The picks in the order they run; null if some are missing. */
function lineup(st: Ultimate): string[] | null {
  const legs = genders(race!.slot), relay = isTeamRace(race!.slot.type);
  if (legs.some(([g, n]) => pickedOf(st, g).length < (relay ? n : Math.min(1, n)))) {
    notify(relay ? "Pick a full relay team first." : "Pick at least one athlete.", "warning", 3);
    return null;
  }
  return legs.flatMap(([g]) => pickedOf(st, g));
}
const book = (st: Ultimate, results: Result[], people: string[]) => {
  settle(st, () => race!.cup ? finishCup(st, results, people) : finishRace(st, race!.slot, results, people));
  save();
};
const back = () => {
  const cup = race?.cup && !cupTie(ultimate());
  race = null;
  openTab("Club");
  go("ultimate");
  if (cup) showCupResult(ultimate());
};
on({
  ult_home: back,
  ult_cup() {
    const st = ultimate();
    if (!complete(st)) return;
    race = { slot: { ...CUP_RACE }, cup: true, picks: usualPicks(st, { ...CUP_RACE }), done: null };
    go("ult_team");
  },
  ult_pick({ name }) {
    const st = ultimate(), g = baseOf(st, name).gender, cap = genders(race!.slot).find(([x]) => x === g)![1], next = toggle(race!.picks, name);
    if (next.filter((n) => baseOf(st, n).gender === g).length > cap) return notify(`Max selections is ${cap}.`, "warning", 3);
    race!.picks = next;
  },
  ult_simulate() {
    const st = ultimate(), picks = lineup(st);
    if (!picks) return;
    const setup = setupNow(st, picks), run = simulate(setup, st.me), results = computeResults(run, race!.slot.type, !!setup.seed);
    race!.done = { results, events: run.events };
    book(st, results, setup.roster.map((s) => s.fullName));
  },
  ult_seen: back,
  ult_full() {
    const st = ultimate(), picks = lineup(st);
    if (!picks) return;
    const { slot } = race!, setup = setupNow(st, picks), { host, foe } = about(st), first = slot.gender === "X" ? undefined : ranking(st, slot.gender)[0];
    newRace({ league: { field: setup.field, host: host?.code ?? "", against: foe, bibs: { yellow: first?.points ? first.name : null, red: null } }, race_type: slot.type, gender: slot.gender, venue_id: setup.venue, nation: st.me, roster: setup.roster, seed: setup.seed });
    go("ult_race");
  },
  ult_exit() { app.modal = dialog("Exit Race?", html`Leave this race? You can start it again later.`, html`${button("Cancel", "modal_close")}${button("Leave", "ult_leave", "bm-btn--danger")}`); },
  ult_leave() {
    app.modal = null;
    newRace({});
    back();
  },
});
afterLeagueRace((results, people) => {
  book(ultimate(), results, unique(people));
  newRace({});
  back();
});
