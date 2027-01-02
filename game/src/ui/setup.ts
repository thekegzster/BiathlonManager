// Setting up a race: the player's team and the field for a quick race, and the startlist.
import { venue } from "../race/venues.ts";
import { setupView } from "./place_view.ts";
import { athletes, countryName, nationSpots } from "../core/data.ts";
import { pickOne } from "../core/rng.ts";
import type { Athlete, Gender, RaceType, Starter } from "../core/types.ts";
import { count, formatGap, groupBy, sortBy, sum, unique, without } from "../core/util.ts";
import { fieldCap, isTeamRace, RACE_LABELS, relayLegs } from "../race/formats.ts";
import { canRunRelay, IBU_SPOTS, quickGender, quickStartlist } from "../race/startlists.ts";
import { addScreen, go, notify, on } from "./app.ts";
import { courseTraits } from "./course.ts";
import { draggable } from "./drag.ts";
import { cls, type Html, html } from "./html.ts";
import { button, fitName, flag, flagPicks, formChip, headshot, mainSkills, person, ratingBadge, searchBox, setbackChip, withInitials } from "./parts.ts";
import { peekDot } from "./peek.ts";
import { playMoments } from "./race.ts";
import { asCurrent, findAthlete, isQuick, loadRace, newRace, now, raceAthletes, startRace } from "./race_state.ts";
import { venuePicker } from "./venue_picker.ts";

// ---- Choosing a team ---------------------------------------------------------

/** What a quick race is set up to be. "SPPU" is a sprint and then its pursuit. */
export const quick = { gender: "M" as Gender, nation: "", type: "SP", venue: "OST" };
let typed = "";
const bestFirst = (from: readonly Athlete[]) => sortBy(from, (a) => -a.overall_rating, (a) => a.fullName);
const teamName = (g: string, nation: string) => `${countryName(nation)} ${g === "M" ? "Men" : "Women"}`;

/** One athlete where a team or a nation is chosen. */
export function squadCard(a: Athlete): Html {
  const face = headshot(a.fullName);
  return html`<div class="bm-squad__card" data-key="${a.fullName}">${face ? html`<img class="bm-squad__photo" src="${face}" alt="" loading="lazy">` : person(a, "bm-squad__photo")}
    <div class="bm-squad__info"><div class="bm-squad__name">${a.fullName}</div>${mainSkills(a)}</div>${ratingBadge(a.overall_rating)}</div>`;
}

/** The nations with a team, World Cup nations first. */
const nationsOf = (g: Gender) => {
  const all = sortBy(unique(athletes.filter((a) => a.gender === g).map((a) => a.nation)), countryName);
  return [all.filter((n) => nationSpots(n, g) > 0), all.filter((n) => nationSpots(n, g) === 0)];
};
const RACE_TYPES = ["SP", "SPPU", "PU", "IN", "SI", "MS", "M6", "RL", "MX", "SMX"];
/** Only relays the nation can fill. */
const typesFor = (nation: string, g: Gender) => RACE_TYPES.filter((t) => !isTeamRace(t) || canRunRelay(nation, t as RaceType, g));
function chooseTeam(g: Gender, nation: string): void {
  // Not every nation has both a men's and a women's team
  const [worldCup, ibuCup] = nationsOf(g);
  Object.assign(quick, { gender: g, nation: [...worldCup, ...ibuCup].includes(nation) ? nation : pickOne(worldCup) });
  if (!typesFor(quick.nation, g).includes(quick.type)) quick.type = "SP";
}

addScreen("team", () => {
  const { gender, nation, type, venue } = quick, [worldCup, ibuCup] = nationsOf(gender), mixed = quickGender(type, gender) === "X", types = typesFor(nation, gender);
  const pick = (label: string, chosen: boolean, action: string, value: string, off = false) => html`<button type="button" class="${cls("plain-pick", chosen && "is-chosen")}" aria-pressed="${String(chosen)}" data-do="${action}" data-value="${value}" ${off && html`disabled`}>${label}</button>`;
  const squad = (g: Gender) => html`<div class="race-maker__squad">${bestFirst(athletes.filter((a) => a.gender === g && a.nation === nation)).map(squadCard)}</div>`;
  return html`<div class="bm-career"><div class="bm-career__header"><div class="bm-h1">Quick Race</div></div><div class="bm-career__body"><div class="bm-panel bm-panel--right career-maker race-maker">
      <div class="career-maker__form"><div class="form-group"><span class="control-label">Team</span><div class="plain-picks">${pick("Men", gender === "M", "team_gender", "M")}${pick("Women", gender === "W", "team_gender", "W")}</div></div>
        ${flagPicks("World Cup nations", worldCup, "team_nation", nation)}${flagPicks("IBU Cup nations", ibuCup, "team_nation", nation)}</div>
      <div class="race-maker__race"><div class="form-group"><span class="control-label">Venue</span>${venuePicker("team_venue", venue)}${courseTraits(venue)}</div>
        <div class="form-group"><span class="control-label">Race</span><div class="plain-picks is-list">${RACE_TYPES.map((t) => pick(RACE_LABELS[t], t === type, "team_type", t, !types.includes(t)))}</div></div></div>
      <div class="career-maker__show"><div class="career-maker__nation" data-key="${nation}">${flag(nation, 84)}<div><b>${countryName(nation)}</b><span>${mixed ? "Mixed team" : `${gender === "M" ? "Men" : "Women"}, ${nationSpots(nation, gender) ? "World Cup" : "IBU Cup"}`}</span></div></div>
        <div class="race-maker__squads" data-key="${nation} ${mixed ? "X" : gender}">${mixed ? (["W", "M"] as const).map((g) => html`<div class="bm-roster__title">${g === "M" ? "Men" : "Women"}</div>${squad(g)}`) : squad(gender)}</div></div>
      <div class="bm-actions">${button("\u2190 Back", "home")}${button("Choose Athletes \u2192", "team_continue", "bm-btn--primary bm-btn--lg")}</div></div></div></div>`;
});
on({
  home_quick() {
    chooseTeam(quick.gender, quick.nation);
    go("team");
  },
  team_gender({ value }) { chooseTeam(value as Gender, quick.nation); },
  team_nation({ nation }) { chooseTeam(quick.gender, nation); },
  team_type({ value }) { quick.type = value; },
  team_venue({ venue }) { quick.venue = venue; },
  team_continue() {
    newRace({ nation: quick.nation, venue_id: quick.venue });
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
  now.gender = quickGender(now.race_type, quick.gender);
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
      const type = quickType(), g = quickGender(type, quick.gender), gender = new Map(athletes.map((a) => [a.fullName, a.gender]));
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
  quick_venue({ venue }) { now.venue_id = quick.venue = venue; },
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
  race_go({ how }) {
    if (!now.roster.length) return;
    if (isQuick()) {
      const needed = isTeamRace(now.race_type) ? room() : 1;
      if (own().length < needed) return notify(needed > 1 ? `Pick ${needed} athletes for the relay.` : "Pick at least one athlete.", "warning", 3);
      if (quick.type === "SPPU") {
        now.seed = null;
        now.race_type = "SP";
      }
    }
    if (how === "moments") playMoments();
    else startRace();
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
  // By bib once there are some; those who don't start come after them
  const squad = sortBy(bestFirst(eligible().filter((a) => a.nation === now.nation && (!fixed || start.has(a.fullName)))), (a) => start.get(a.fullName) ?? Infinity), mixed = now.gender === "X", taken = squad.filter((a) => start.has(a.fullName));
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
  return !!a && html`${a.nation === now.nation && !!now.career && formChip(a.form)}${setbackChip(a.setback)}`;
}
/** A relay startlist: one card per team, three to a row like the start grid. */
const relayCards = () => html`<div class="bm-startlist-cards relay-grid">${sortBy([...groupBy(now.roster, (s) => s.team_order!)], ([bib]) => bib).map(([bib, team]) => html`<div class="${cls("relay-card", team[0].nation === now.nation && "is-own")}" data-key="${team[0].nation}">
  <div class="relay-card__head"><span class="relay-card__bib">${bib}</span>${flag(team[0].nation, 40)}<span class="relay-card__nation">${countryName(team[0].nation)}</span></div>
  ${sortBy(team, (s) => s.leg).map((s) => html`<div class="relay-card__athlete" role="button" tabindex="0" data-do="open_biathlete" data-name="${s.fullName}"><span class="relay-card__leg">${s.leg}</span><span class="relay-card__name">${fitName(s.fullName, shape(s.fullName) ? 16 : 20)}${shape(s.fullName)}</span>${ratingBadge(findAthlete(s.fullName)?.overall_rating)}</div>`)}</div>`)}</div>`;

function startlistCards(): Html {
  if (!now.roster.length) return html`<div class="bm-empty">The startlist is empty.</div>`;
  if (isTeamRace(now.race_type)) return relayCards();
  const times = new Map(now.seed?.map((s) => [s.fullName, s.race_seconds])), first = Math.min(...times.values()), all = new Map(raceAthletes().map((a) => [a.fullName, a]));
  return html`<div class="bm-startlist-cards">${now.roster.map((s) => {
    const a = all.get(s.fullName)!;
    return html`<div class="${cls("bm-athrow", s.nation === now.nation && "is-highlight")}" data-key="${s.fullName}" role="button" tabindex="0" data-do="open_biathlete" data-name="${s.fullName}"><div class="bm-athrow__left"><span class="bm-athrow__bib">${s.order}</span><div class="bm-athrow__flag">${flag(s.nation, 18)}</div>
      <div class="bm-athrow__namewrap"><div class="bm-athrow__name">${s.fullName}${shape(s.fullName)}</div><div class="bm-athrow__sub">${countryName(s.nation)}</div></div></div>
      <div class="bm-athrow__right">${now.seed && html`<span class="bm-pill">${formatGap(s.order, times.get(s.fullName)! - first)}</span>`}${mainSkills(a)}${ratingBadge(a.overall_rating)}
        ${isQuick() && html`<button class="bm-athrow__remove" type="button" title="Remove from startlist" data-do="remove_athlete" data-name="${s.fullName}">\u00d7</button>`}</div></div>`;
  })}</div>`;
}

/** The stadium of the race, with its name on it. */
function placeBanner(): Html | false {
  const view = setupView(), v = venue(now.venue_id);
  return view && !!v && html`<div class="setup-place">${view}<div class="setup-place__name">${v.country && flag(v.country, 24)}<b>${v.name}</b>${!isQuick() && courseTraits(now.venue_id)}</div></div>`;
}
const choices = (from: [string, string][], chosen: string) => from.map(([value, label]) => html`<option value="${value}" ${value === chosen && html`selected`}>${label}</option>`);
export function setupTab(): Html {
  const there = new Set(now.roster.map((s) => s.fullName));
  const opponents = () => sortBy(eligible().filter((a) => a.nation !== now.nation && !there.has(a.fullName)), (a) => a.nation, (a) => a.fullName).map((a) => ({ name: a.fullName, nation: a.nation }));
  return html`<div class="setup-shell"><div class="setup-sidebar-panel">
      ${isQuick() && html`<div class="setup-team">${flag(now.nation, 22)}<div class="setup-team__name">${now.gender === "X" ? now.nation : teamName(now.gender, now.nation)}</div>${button("Change", "change_team", "bm-btn--sm")}</div>
        <h4>Race Type</h4><div class="form-group"><select class="form-control" data-change="quick_type">${choices(typesFor(now.nation, quick.gender).map((t) => [t, RACE_LABELS[t]]), quick.type)}</select></div>
        <h4>Venue</h4><div class="form-group">${venuePicker("quick_venue", now.venue_id)}</div>${courseTraits(now.venue_id)}`}
      <button type="button" class="bm-btn bm-btn--primary" style="width:100%;" data-do="race_go">Full Race \u2192</button><button type="button" class="bm-btn" style="width:100%; margin-top:8px; text-align:center; justify-content:center;" data-do="race_go" data-how="moments">Big Moments</button><hr><div id="my_team">${myTeam()}</div></div>
    <div class="setup-main-panel">${placeBanner()}<div class="startlist-bar"><h4>Startlist</h4>${isQuick() && html`<div class="startlist-bar__tools">
        ${!isTeamRace(now.race_type) && searchBox("add_opponent", "Add an opponent", typed, typed ? opponents() : [])}${button("New Field", "new_field", "bm-btn--sm")}</div>`}</div>${startlistCards()}</div></div>`;
}
