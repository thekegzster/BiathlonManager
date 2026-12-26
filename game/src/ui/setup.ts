// Setting up a race: the player's team and the field for a quick race, and the startlist.
import { athletes, nationSpots } from "../core/data.ts";
import type { Athlete, Gender, RaceType, Starter } from "../core/types.ts";
import { count, formatGap, groupBy, sortBy, sum, without } from "../core/util.ts";
import { fieldCap, isTeamRace, RACE_LABELS, relayLegs } from "../race/formats.ts";
import { canRunRelay, IBU_SPOTS, quickGender, quickStartlist } from "../race/startlists.ts";
import { addScreen, go, notify, on, render } from "./app.ts";
import { courseTraits } from "./course.ts";
import { draggable } from "./drag.ts";
import { cls, type Html, html } from "./html.ts";
import { bust, button, flag, formArrow, headshot, nationButtons, ratingBadge, searchBox, setbackChip, skillChips, withInitials } from "./parts.ts";
import { peekDot } from "./peek.ts";
import { asCurrent, findAthlete, isQuick, loadRace, newRace, now, raceAthletes, startRace } from "./race_state.ts";
import { venuePicker } from "./venue_picker.ts";

// ---- Choosing a team ---------------------------------------------------------

/** The team of a quick race, and what it is set up to be. "SPPU" is a sprint and then its pursuit. */
export const quick = { gender: null as Gender | null, nation: null as string | null, type: "IN" };
let typed = "";
const bestFirst = (from: readonly Athlete[]) => sortBy(from, (a) => -a.overall_rating, (a) => a.fullName);
const teamName = (g: string, nation: string) => `${nation} ${g === "M" ? "Men" : "Women"}`;

/** One athlete where a team or a nation is chosen. */
export function squadCard(a: Athlete): Html {
  const face = headshot(a.fullName);
  return html`<div class="bm-squad__card" data-key="${a.fullName}">${face ? html`<img class="bm-squad__photo" src="${face}" alt="" loading="lazy">` : bust(a.nation, a.gender, "bm-squad__photo")}
    <div class="bm-squad__info"><div class="bm-squad__name">${a.fullName}</div>${skillChips({ Ski: a.ski_rating, Shoot: a.shoot_accuracy_rating, Speed: a.shoot_speed_rating })}</div>${ratingBadge(a.overall_rating)}</div>`;
}

addScreen("team", () => {
  const { gender, nation } = quick, squad = gender && nation ? bestFirst(athletes.filter((a) => a.gender === gender && a.nation === nation)) : null;
  return html`<div class="bm-career"><div class="bm-career__header"><div class="bm-h1">Choose Your Team</div></div><div class="bm-career__body">
    <div class="bm-panel bm-panel--left bm-panel--team"><div class="bm-genders">${(["M", "W"] as const).map((g) => html`<button type="button" class="${cls("bm-gender", g === gender && "is-selected")}" data-do="team_gender" data-gender="${g}">${g === "M" ? "Men" : "Women"}</button>`)}</div>
      <div class="bm-panel__title">Nation</div><div class="bm-nation-list">${gender ? nationButtons(athletes.filter((a) => a.gender === gender).map((a) => a.nation), "team_nation", nation) : html`<div class="bm-empty">Choose men or women first</div>`}</div></div>
    <div class="bm-panel bm-panel--right bm-panel--squad"><div class="bm-squad-wrap">${squad
      ? html`<div class="bm-squad__header">${flag(nation, 28)}<div class="bm-h2">${teamName(gender!, nation!)}</div>${nationSpots(nation!, gender!) === 0 && html`<span class="bm-pill">IBU Cup</span>`}
          <div class="bm-squad__count">${squad.length} ${squad.length === 1 ? "athlete" : "athletes"}</div></div><div class="bm-squad">${squad.map(squadCard)}</div>`
      : html`<div class="bm-empty bm-empty--right"><div class="bm-h2">Pick a gender and a nation to see your athletes</div></div>`}</div>
      <div class="bm-actions">${button("Back", "home")}${button("Choose Race \u2192", "team_continue", "bm-btn--primary bm-btn--lg", squad ? html`` : html`disabled`)}</div></div></div></div>`;
});
on({
  home_quick() { go("team"); },
  team_gender({ gender }) {
    quick.gender = gender as Gender;
    // Not every nation has both a men's and a women's team
    if (!athletes.some((a) => a.gender === gender && a.nation === quick.nation)) quick.nation = null;
  },
  team_nation({ nation }) { quick.nation = nation; },
  team_continue() {
    quick.type = "IN";
    newRace({ nation: quick.nation!, gender: quick.gender!, race_type: "IN" });
    build();
    go("quick");
  },
});

// ---- The field ---------------------------------------------------------------

/** "Sprint & Pursuit" always begins with the sprint. */
const quickType = () => (quick.type === "SPPU" ? "SP" : quick.type) as RaceType;
/** `others`: opponents to keep; without them a new field is drawn. */
function build(others?: Starter[]): void {
  now.race_type = quickType();
  now.gender = quickGender(now.race_type, quick.gender!);
  const { roster, seed } = quickStartlist(quickType(), now.gender, now.nation, { venueId: now.venue_id, picks: now.picks, others });
  loadRace(null);
  now.seed = seed ?? null;
  now.roster = roster;
}
const own = () => now.roster.filter((s) => s.nation === now.nation).map((s) => s.fullName);
const eligible = () => now.gender === "X" ? raceAthletes() : raceAthletes().filter((a) => a.gender === now.gender);
/** Places per gender. */
function places(): [Gender, number][] {
  if (isTeamRace(now.race_type)) return relayLegs(now.race_type, now.gender === "X" ? "M" : now.gender);
  const g = now.gender as Gender, spots = nationSpots(now.nation, g); // only used in quick races
  return [[g, spots === 0 ? IBU_SPOTS : Math.max(2, spots)]];
}
const room = () => sum(places().map(([, n]) => n));

function toggleAthlete(name: string): void {
  const current = own();
  now.picks = current.includes(name) ? without(current, name) : [...current, name].slice(0, room());
  build(now.roster);
}
on({
  quick_type(_, el) {
    quick.type = (el as HTMLSelectElement).value;
    const { picks } = now;
    if (picks) {
      const type = quickType(), g = quickGender(type, quick.gender!), gender = new Map(athletes.map((a) => [a.fullName, a.gender]));
      if (isTeamRace(type)) {
        // Keep the picks if they fill a relay team, otherwise choose one
        const legs = relayLegs(type, g === "X" ? "M" : g), team = legs.map(([x, n]) => picks.filter((p) => gender.get(p) === x).slice(0, n));
        now.picks = team.every((t, i) => t.length === legs[i][1]) ? team.flat() : null;
      } else {
        // Back from a mixed relay: only their own gender can start
        const left = picks.filter((p) => gender.get(p) === g);
        now.picks = left.length ? left : null;
      }
    }
    build();
  },
  quick_venue({ venue }) { now.venue_id = venue; },
  new_field() { build(); },
  change_team() { go("team"); },
  pick_athlete({ name }, el) { if (el.ariaDisabled !== "true") toggleAthlete(name); },
  remove_athlete({ name }) {
    if (own().includes(name)) return toggleAthlete(name);
    now.roster = now.roster.filter((s) => s.fullName !== name).map((s, i) => ({ ...s, order: i + 1 }));
  },
  // Picking an opponent adds them straight away; in a full field they replace the last opponent
  add_opponent_type(_, el) { typed = (el as HTMLInputElement).value; },
  add_opponent({ name }) {
    typed = "";
    const a = eligible().find((a) => a.fullName === name), limit = now.race_type === "PU" ? 60 : fieldCap(now.race_type);
    if (!a || now.roster.some((s) => s.fullName === name)) return;
    const last = now.roster.length >= limit ? now.roster.findLastIndex((s) => s.nation !== now.nation) : -1;
    // Keep the player's starters as they are
    now.picks = own();
    build([...now.roster.filter((_, i) => i !== last), { fullName: a.fullName, nation: a.nation, gender: a.gender, order: now.roster.length + 1 }]);
  },
  race_go() {
    if (!now.roster.length) return;
    if (isQuick()) {
      const needed = isTeamRace(now.race_type) ? room() : 1;
      if (own().length < needed) return notify(needed > 1 ? `Pick ${needed} athletes for the relay.` : "Pick at least one athlete.", "warning", 3);
      if (quick.type === "SPPU") {
        now.seed = null;
        now.race_type = "SP";
      }
    }
    startRace();
  },
});

// Drag the athletes of a relay team into the order they should run
draggable({
  item: ".pick-order .pick",
  list: ".pick-order",
  fits: (from, to) => from === to,
  done() {
    now.picks = [...document.querySelectorAll<HTMLElement>(".pick-order .pick:not(.is-lifted)")].map((p) => p.dataset.name!);
    build(now.roster);
  },
});

// ---- On screen ---------------------------------------------------------------

function myTeam(): Html {
  const relay = isTeamRace(now.race_type), start = new Map(now.roster.map((s) => [s.fullName, relay ? s.leg! : s.order])), fixed = !isQuick();
  const squad = bestFirst(eligible().filter((a) => a.nation === now.nation && (!fixed || start.has(a.fullName)))), mixed = now.gender === "X", taken = squad.filter((a) => start.has(a.fullName));
  return html`<div class="pick-head"><h4>My Team</h4>${!fixed && html`<span>${taken.length} / ${Math.min(room(), squad.length)}</span>`}</div>
    ${places().map(([g, n]) => {
      const rows = squad.filter((a) => a.gender === g), full = count(rows, (a) => start.has(a.fullName)) >= n;
      const off = (a: Athlete) => fixed || (full && !start.has(a.fullName));
      const pick = (a: Athlete) => html`<button type="button" data-key="${a.fullName}" class="${cls("pick", start.has(a.fullName) && "is-picked", off(a) && "is-off")}" data-name="${a.fullName}" data-do="pick_athlete" aria-disabled="${String(off(a))}"><span class="pick__no">${start.get(a.fullName)}</span><span class="pick__name" title="${a.fullName}">${a.fullName.length > 16 ? withInitials(a.fullName, 17) : a.fullName}</span>${peekDot(a.fullName, !fixed)}${ratingBadge(a.overall_rating)}</button>`;
      // A relay team stands on top in running order, to be dragged around
      const team = relay ? sortBy(rows.filter((a) => start.has(a.fullName)), (a) => start.get(a.fullName)) : [];
      return html`${mixed && html`<div class="pick-group">${g === "W" ? "Women" : "Men"}</div>`}${relay && html`<div class="${fixed ? "pick-team" : "pick-team pick-order"}">${team.map(pick)}</div>`}${without(rows, ...team).map(pick)}`;
    })}`;
}

function shape(name: string): Html | false {
  const a = asCurrent(findAthlete(name));
  return !!a && html`${formArrow(a.form)}${setbackChip(a.setback)}`;
}
/** A relay startlist: one card per team, three to a row like the start grid. */
const relayCards = () => html`<div class="bm-startlist-cards relay-grid">${sortBy([...groupBy(now.roster, (s) => s.team_order!)], ([bib]) => bib).map(([bib, team]) => html`<div class="${cls("relay-card", team[0].nation === now.nation && "is-own")}" data-key="${team[0].nation}">
  <div class="relay-card__head"><span class="relay-card__bib">${bib}</span>${flag(team[0].nation, 40)}<span class="relay-card__nation">${team[0].nation}</span></div>
  ${sortBy(team, (s) => s.leg).map((s) => html`<div class="relay-card__athlete" role="button" tabindex="0" data-do="open_biathlete" data-name="${s.fullName}"><span class="relay-card__leg">${s.leg}</span><span class="relay-card__name">${s.fullName}${shape(s.fullName)}</span>${ratingBadge(findAthlete(s.fullName)?.overall_rating)}</div>`)}</div>`)}</div>`;

function startlistCards(): Html {
  if (!now.roster.length) return html`<div class="bm-empty">The startlist is empty.</div>`;
  if (isTeamRace(now.race_type)) return relayCards();
  const times = new Map(now.seed?.map((s) => [s.fullName, s.race_seconds])), first = Math.min(...times.values()), all = new Map(raceAthletes().map((a) => [a.fullName, a]));
  return html`<div class="bm-startlist-cards">${now.roster.map((s) => {
    const a = all.get(s.fullName)!;
    return html`<div class="${cls("bm-athrow", s.nation === now.nation && "is-highlight")}" data-key="${s.fullName}" role="button" tabindex="0" data-do="open_biathlete" data-name="${s.fullName}"><div class="bm-athrow__left"><span class="bm-athrow__bib">${s.order}</span><div class="bm-athrow__flag">${flag(s.nation, 18)}</div>
      <div class="bm-athrow__namewrap"><div class="bm-athrow__name">${s.fullName}${shape(s.fullName)}</div><div class="bm-athrow__sub">${s.nation}</div></div></div>
      <div class="bm-athrow__right">${now.seed && html`<span class="bm-pill">${formatGap(s.order, times.get(s.fullName)! - first)}</span>`}${skillChips({ Ski: a.ski_rating, Shoot: a.shoot_accuracy_rating, Speed: a.shoot_speed_rating })}${ratingBadge(a.overall_rating)}
        ${isQuick() && html`<button class="bm-athrow__remove" type="button" title="Remove from startlist" data-do="remove_athlete" data-name="${s.fullName}">\u00d7</button>`}</div></div>`;
  })}</div>`;
}

const RACE_TYPES = ["IN", "SI", "SP", "PU", "SPPU", "MS", "M6", "RL", "MX", "SMX"];
const choices = (from: [string, string][], chosen: string) => from.map(([value, label]) => html`<option value="${value}" ${value === chosen && html`selected`}>${label}</option>`);
export function setupTab(): Html {
  // Only relays the nation can fill
  const types = RACE_TYPES.filter((t) => !isTeamRace(t) || canRunRelay(now.nation, t as RaceType, quick.gender!)), there = new Set(now.roster.map((s) => s.fullName));
  const opponents = () => sortBy(eligible().filter((a) => a.nation !== now.nation && !there.has(a.fullName)), (a) => a.nation, (a) => a.fullName).map((a) => ({ name: `${a.fullName}`, label: `${a.nation} ${a.fullName}` }));
  return html`<div class="setup-shell"><div class="setup-sidebar-panel">
      ${isQuick() && html`<div class="setup-team">${flag(now.nation, 22)}<div class="setup-team__name">${now.gender === "X" ? now.nation : teamName(now.gender, now.nation)}</div>${button("Change", "change_team", "bm-btn--sm")}</div>
        <h4>Race Type</h4><div class="form-group"><select class="form-control" data-change="quick_type">${choices(types.map((t) => [t, RACE_LABELS[t]]), quick.type)}</select></div>
        <h4>Venue</h4><div class="form-group">${venuePicker("quick_venue", now.venue_id)}</div>${courseTraits(now.venue_id)}`}
      <button type="button" class="bm-btn bm-btn--primary" style="width:100%;" data-do="race_go">Continue \u2192</button><hr><div id="my_team">${myTeam()}</div></div>
    <div class="setup-main-panel"><div class="startlist-bar"><h4>Startlist</h4>${isQuick() && html`<div class="startlist-bar__tools">
        ${!isTeamRace(now.race_type) && searchBox("add_opponent", "Add an opponent", typed, typed ? opponents() : [])}${button("New Field", "new_field", "bm-btn--sm")}</div>`}</div>${startlistCards()}</div></div>`;
}
