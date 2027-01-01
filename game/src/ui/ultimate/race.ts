// Before a race of the Ultimate league: who starts. Then it is raced or simulated.
import { clubView } from "../place_view.ts";
import { courseTraits } from "../course.ts";
import type { Gender, RaceType } from "../../core/types.ts";
import { placeFor } from "../tableau.ts";
import { round, toggle, unique } from "../../core/util.ts";
import { raceTitle } from "../../race/formats.ts";
import { computeResults, type Result } from "../../race/results.ts";
import type { RaceEvent } from "../../race/simulate.ts";
import { venue } from "../../race/venues.ts";
import { baseOf, bestFirst, cardOf, chemistryOf, clubOf, isHot, mine, squadOf } from "../../ultimate/cards.ts";
import { SQUAD } from "../../ultimate/clubs.ts";
import { cupOf, duelOf, groupOf, inKnockout, other, type Slot, stageOf, winsIn } from "../../ultimate/cup.ts";
import { finishRace, hostOf, legsFor, nextSlot, setupRace, simulate, usualPicks } from "../../ultimate/season.ts";
import { sheetFor } from "../../ultimate/sheets.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { addScreen, app, dialog, go, notify, on, ultimate } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { button, energyColor, flag, mainSkills, ratingBadge } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { afterLeagueRace, playMoments, screen } from "../race.ts";
import { newRace, now as raceNow } from "../race_state.ts";
import { resultsScreen } from "../results.ts";
import { save } from "../saves.ts";
import { settingsButton } from "../settings.ts";
import { chemistryDots } from "./card.ts";
import { roundName, showCupResult } from "./cup.ts";
import { starsDone } from "./stars.ts";
import { openTab, settle } from "./shared.ts";

/** The leg that is about to change places with another. */
let moving: string | null = null;
let race: { slot: Slot; picks: string[]; done: { results: Result[]; events: RaceEvent[] } | null } | null = null;
/** Enough athletes for every race there is? */
export function complete(st: Ultimate): boolean {
  for (const g of ["M", "W"] as const) {
    const n = squadOf(st, st.me, g).length, who = g === "M" ? "men" : "women";
    if (n >= SQUAD.least && n <= SQUAD.most) continue;
    notify(n > SQUAD.most ? `You can have ${SQUAD.most} ${who}. Open a card to let somebody go for free.` : `You need at least ${SQUAD.least} ${who}. Hold a tryout or open a pack.`, "warning", 6);
    openTab("Squad");
    return false;
  }
  return true;
}
const raceOf = (st: Ultimate) => [st.season, st.weekend, st.slot].join("|");
const isOut = () => { if (!ultimate().entry?.roster) return false; notify("The startlist is out already.", "message", 3); return true; };
/** Keeps the team for when the player comes back to this race. */
const remember = (st: Ultimate, roster = st.entry?.roster) => { st.entry = { race: raceOf(st), picks: [...race!.picks], ...(roster ? { roster: structuredClone(roster) } : {}) }; };
export function prepare(st: Ultimate): void {
  const slot = nextSlot(st);
  if (!slot || !complete(st)) return;
  // What was picked before, as long as they are all in the team
  const before = st.entry?.race === raceOf(st) && st.entry.picks.every((n) => st.cards[n]?.club === st.me) ? st.entry : null;
  if (!before) delete st.entry;
  race = { slot, picks: before ? [...before.picks] : usualPicks(st, slot), done: null };
  moving = null;
  go("ult_team");
}
const about = (st: Ultimate) => {
  const d = duelOf(st, st.me), cup = cupOf(st, mine(st).league), foe = d ? other(d, st.me) : "", group = cup && !inKnockout(st.weekend) ? cup.groups[groupOf(cup, st.me)] : undefined, what = raceTitle(race!.slot.type, race!.slot.gender);
  return { venue: venue(st.venues[st.weekend - 1])!, host: hostOf(st), foe, group, title: d ? `${what}, ${roundName(st).toLowerCase()} against ${clubOf(st, foe).name}${winsIn(d, st.me) + winsIn(d, foe) ? `, ${winsIn(d, st.me)}\u2013${winsIn(d, foe)}` : ""}` : `${what}, ${stageOf(st.weekend) ? "group race" : "seeding"}` };
};
const setupNow = (st: Ultimate, picks: string[]) => { const s = setupRace(st, mine(st).league, race!.slot, picks); return st.entry?.roster ? { ...s, roster: structuredClone(st.entry.roster) } : s; };
const pickedOf = (st: Ultimate, g: Gender) => race!.picks.filter((n) => baseOf(st, n).gender === g);

function list(st: Ultimate, g: Gender): Html {
  const { slot } = race!, chem = chemistryOf(st, st.me), picks = pickedOf(st, g), relay = slot.type !== "SMX";
  const all = bestFirst(st, squadOf(st, st.me, g));
  return html`<div class="dataTables_wrapper"><table class="dataTable"><tbody>${all.map((n) => {
    const at = picks.indexOf(n), a = cardOf(st, n), { energy } = st.cards[n];
    return html`<tr class="${at >= 0 && "selected"}" data-key="${n}" data-do="ult_pick" data-name="${n}"><td class="bm-teamselect-col"><div class="bm-athpick bm-athpick--row"><div class="bm-athpick__left"><div class="bm-athpick__name">${relay && at >= 0 && html`<span class="pill pill-bib">${at + 1}</span> `}${flag(a.nation, 12)} ${n} ${isHot(st, n) && html`<span class="ult-row__hot">In form</span>`}${peekDot(n)}</div></div>
      <div class="bm-athpick__right">${chemistryDots(chem.get(n)!)}<span class="skill-chip">Energy <b style="color:${energyColor(energy)};">${round(energy)}</b></span>${mainSkills(a)}${ratingBadge(a.overall_rating)}</div></div></td></tr>`;
  })}</tbody></table></div>`;
}
/** Leg by leg against the other club, as far as anybody knows. */
function facing(st: Ultimate): Html | false {
  const sheet = sheetFor(st, race!.slot);
  if (!sheet) return false;
  const own = legsFor(race!.slot).flatMap(([g, n]) => { const p = pickedOf(st, g); return Array.from({ length: n }, (_, i) => p[i] as string | undefined); });
  const who = (n: string) => { const energy = st.cards[n].energy; return html`<b>${n}</b><small>Energy <i style="color:${energyColor(energy)};">${round(energy)}</i></small>`; };
  const rating = (n: string) => ratingBadge(cardOf(st, n).overall_rating);
  return html`<div class="face-off" style="--legs:${sheet.team.length}"><div class="face-off__clubs">${flag(st.me, 34)}<i>v</i>${flag(sheet.club, 34)}</div>${sheet.team.map((n, i) => {
    const me = own[i], maybe = sheet.others.find((o) => o.leg === i);
    return html`<div class="face-off__leg">${me ? html`<button type="button" class="${cls("face-off__side", moving === me && "is-moving")}" data-do="ult_move" data-name="${me}" aria-pressed="${moving === me ? "true" : "false"}">${rating(me)}<span>${who(me)}</span></button>` : html`<div class="face-off__side is-empty"></div>`}
      <div class="face-off__side">${rating(n)}<span>${who(n)}${maybe && html`<em>or ${maybe.name}</em>`}</span>${peekDot(n)}</div></div>`;
  })}</div>`;
}
/** What the other club changed after all. */
function tellChange(st: Ultimate): void {
  const s = sheetFor(st, race!.slot), i = s ? s.real.findIndex((n, k) => n !== s.team[k]) : -1;
  if (s && i >= 0) notify(`${clubOf(st, s.club).name} changed their team: ${s.real[i]} ${s.real.length > 2 ? `on leg ${i + 1}` : "races"}.`, "message", 7);
}
addScreen("ult_team", () => {
  const st = ultimate(), { slot, done } = race!, { venue: v, title, host } = about(st), legs = legsFor(slot);
  if (done) return html`<div class="mode-shell">${resultsScreen({ race_type: slot.type, gender: slot.gender, venue_id: v.venue_id, nation: st.me, place: placeFor(v.venue_id, slot.type as RaceType, slot.gender, v.venue_id, v.country, host?.code === st.me) }, done.results, done.events, html`<button type="button" class="bm-btn bm-btn--primary" data-do="ult_seen">Continue \u2192</button>`)}</div>`;
  const view = clubView(v.venue_id, slot.type, slot.gender, v.country), top = (action: string, label: string, style = "") => html`<button type="button" class="btn bm-topbtn ${style}" data-do="${action}">${label}</button>`;
  return html`<div class="mode-shell"><div class="mode-topbar"><div class="mode-topbar__left">${top("ult_home", "\u2190 Back")}</div><div class="mode-topbar__center"><div class="bm-topbar__title">${v.name}  \u2014  ${title}</div></div><div class="mode-topbar__right">${top("ult_simulate", "Simulate")}${top("ult_moments", "Big Moments")}${top("ult_full", "Full Race \u2192", "is-main is-go")}${settingsButton()}</div></div>
    <div style="flex:1; overflow:hidden; padding:16px; display:flex; flex-direction:column;"><div class="bm-teamselect"><div class="${cls("bm-teamselect__raceinfo", view && "has-view")}">${view}<div class="bm-teamselect__raceinfo-flag">${flag(host?.code ?? v.country, 34)}</div><div class="bm-teamselect__raceinfo-text"><div class="bm-teamselect__raceinfo-venue">${v.name}</div><div class="bm-teamselect__raceinfo-meta">${host && (host.code === st.me ? "Your own fans are here" : `Home of ${host.name}`)}</div>${courseTraits(v.venue_id)}</div></div>
      ${facing(st)}<div class="bm-teamselect__top"><div class="bm-teamselect__hint">${moving ? "Now the one to swap with" : "In running order"}</div><div class="bm-teamselect__count">${st.entry?.roster ? "The startlist is out" : legs.map(([g, n]) => `${pickedOf(st, g).length} / ${n}`).join("  +  ")}</div></div>
      ${legs.length > 1 ? html`<div class="bm-teamselect__split">${legs.map(([g]) => html`<div class="bm-teamselect__split-col"><div class="bm-teamselect__split-label">${g === "W" ? "Women" : "Men"}</div>${list(st, g)}</div>`)}</div>` : html`<div class="bm-teamselect__table">${list(st, legs[0][0])}</div>`}</div></div></div>`;
});
addScreen("ult_race", () => screen(html`<div class="mode-topbar__left"></div><div class="mode-topbar__center"><div class="bm-topbar__title">${venue(raceNow.venue_id)!.name} \u2014 ${raceTitle(raceNow.race_type, raceNow.gender)}</div></div>
  <div class="mode-topbar__right"><button type="button" class="btn bm-topbtn is-main" data-do="ult_exit">Exit Race</button>${settingsButton()}</div>`));

/** The picks in the order they run; null if some are missing. */
function lineup(st: Ultimate): string[] | null {
  const legs = legsFor(race!.slot);
  if (legs.some(([g, n]) => pickedOf(st, g).length < n)) {
    notify("Pick a full relay team first.", "warning", 3);
    return null;
  }
  return legs.flatMap(([g]) => pickedOf(st, g));
}
const book = (st: Ultimate, results: Result[], people: string[]) => {
  delete st.entry;
  settle(st, () => finishRace(st, race!.slot, results, people));
  save();
};
const back = () => {
  const st = ultimate(), decided = race && st.slot > race.slot.slot && duelOf(st, st.me)?.winner;
  race = null;
  openTab("Club");
  go("ultimate");
  if (decided) showCupResult(st);
};
function toTheRace(): boolean {
  const st = ultimate(), picks = lineup(st);
  if (!picks) return false;
  const { slot } = race!, setup = setupNow(st, picks), { host, foe, group } = about(st);
  newRace({ league: { field: setup.field, host: host?.code ?? "", against: foe, group, bibs: { yellow: null, red: null } }, race_type: slot.type, gender: slot.gender, venue_id: setup.venue, nation: st.me, roster: setup.roster, seed: setup.seed });
  if (!st.entry?.roster) tellChange(st);
  remember(st, setup.roster);
  save();
  go("ult_race");
  return true;
}
on({
  ult_home: back,
  ult_pick({ name }) {
    if (isOut()) return;
    const st = ultimate(), g = baseOf(st, name).gender, cap = legsFor(race!.slot).find(([x]) => x === g)![1], next = toggle(race!.picks, name);
    if (next.filter((n) => baseOf(st, n).gender === g).length > cap) return notify(`Max selections is ${cap}.`, "warning", 3);
    race!.picks = next;
    moving = null;
    remember(st);
  },
  ult_move({ name }) {
    if (isOut()) return;
    const st = ultimate(), { picks } = race!, from = moving;
    moving = from === name ? null : name;
    if (!from || from === name || baseOf(st, from).gender !== baseOf(st, name).gender) return;
    race!.picks = picks.map((n) => n === from ? name : n === name ? from : n);
    moving = null;
    remember(st);
  },
  ult_simulate() {
    const st = ultimate(), picks = lineup(st);
    if (!picks) return;
    const setup = setupNow(st, picks), run = simulate(setup, st.me), results = computeResults(run, race!.slot.type, !!setup.seed);
    tellChange(st);
    race!.done = { results, events: run.events };
    book(st, results, setup.roster.map((s) => s.fullName));
  },
  ult_seen: back,
  ult_full() { toTheRace(); },
  ult_moments() { if (toTheRace()) playMoments(); },
  ult_exit() { app.modal = dialog("Exit Race?", html`Leave this race? You can start it again later.`, html`${button("Cancel", "modal_close")}${button("Leave", "ult_leave", "bm-btn--danger")}`); },
  ult_leave() {
    app.modal = null;
    newRace({});
    back();
  },
});
afterLeagueRace((results, people) => {
  if (!race) return starsDone(results);
  book(ultimate(), results, unique(people));
  newRace({});
  back();
});
