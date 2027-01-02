// Before a race: pick the athletes, choose when they start, then race it live or simulate it.
import { racePlace, stopView } from "../place_view.ts";
import { courseTraits } from "../course.ts";
import { ensureWeather, eventTitle, raceKey, raceWeather } from "../../career/calendar.ts";
import { autoPicks, careerPools, careerStartlist, listOut, type Pools, recordRace, relayTeams, sendsSecond, simulateCareerRace, teamSize } from "../../career/career_race.ts";
import { coachGroups, readsSky, runsJob } from "../../career/coach_jobs.ts";
import { isUnseen, unknownLast } from "../../career/potential.ts";
import type { Career, Current, Entry, RaceInfo } from "../../career/types.ts";
import { countryName } from "../../core/data.ts";
import { shootingRating } from "../../core/ratings.ts";
import { favourites, othersIn } from "../../career/favourites.ts";
import type { Gender, Starter } from "../../core/types.ts";
import { formatMS, round, sortBy, toggle, unique } from "../../core/util.ts";
import { isMassStart, isTeamRace, raceTitle } from "../../race/formats.ts";
import type { Result } from "../../race/results.ts";
import type { Race } from "../../race/simulate.ts";
import { venue } from "../../race/venues.ts";
import { hasStartGroups, RACE_PARTS, settleGroups, START_GROUPS, type Weather } from "../../race/weather.ts";
import { addScreen, career, go, notify, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { experienceOfAthlete, energyColor, faceOf, fitName, flag, formColor, formNumber, overallBadge, ratingBadge, setbackChip, snowSign, windFlag } from "../parts.ts";
import { nameWithPeek, peekDot } from "../peek.ts";
import { playMoments } from "../race.ts";
import { newRace } from "../race_state.ts";
import { stakesOf } from "../../career/experience.ts";
import { closeTeams, resultsScreen } from "../results.ts";
import { save } from "../saves.ts";
import { settingsButton } from "../settings.ts";
import { jobSwitch, openTab } from "./shared.ts";

interface Pending extends Pools {
  info: RaceInfo;
  picks: Record<string, string[]>;
  usual: string;
  /** The startlist, if it is out. */
  list: Entry["list"];
  /** The start groups the player chose, by athlete, the latest choice first. */
  wish: Map<string, number>;
  /** Whether the coach reads this forecast well. */
  reads: boolean;
  done: { results: Result[]; race: Race } | null;
  /** Who the others bring. */
  others: Pick<Starter, "fullName" | "nation">[];
  /** Relays: the teams of the others, and the bibs once the startlist is out. Before that they follow from who is in the teams. */
  teams?: Starter[];
  bibs: Map<string, number> | null;
}
let now: Pending | null = null;

/** Opens the screen for a race. */
export function prepareRace(info: RaceInfo): void {
  const st = career(), pools = careerPools(st, info);
  if (!pools) return notify("Run the sprint first.", "error");
  ensureWeather(st, info);
  const picks = Object.fromEntries(Object.entries(pools.pools).map(([g, p]) => [g, [...p!.default]]));
  // What was chosen before, unless the team has changed since
  const usual = JSON.stringify(picks), before = st.entries?.[raceKey(info)], list = listOut(st, info);
  const teams = isTeamRace(info.race_type) ? relayTeams(st, info) : undefined, bibs = teams && list ? new Map(list.roster.map((s) => [s.nation, s.team_order!])) : null;
  now = { ...pools, info, picks: structuredClone(before && (list || before.usual === usual) ? before.picks : picks), usual, list, wish: new Map(before?.wish), reads: before?.reads ?? (runsJob(st, "groups") ? readsSky(st) : true), done: null, others: [], teams, bibs };
  remember();
  now.others = othersIn(st, info);
  closeTeams();
  go("team_select");
}
/** Keeps the choices for when the player comes back to this race. */
function remember(list = now!.list): void {
  const { info, picks, usual, wish, reads, teams } = now!;
  (career().entries ??= {})[raceKey(info)] = { picks: structuredClone(picks), usual, wish: [...wish], reads, ...(list ? { list } : {}), ...(teams ? { teams } : {}) };
}
const pools = () => Object.entries(now!.pools).map(([g, p]) => ({ g: g as Gender, ...p! }));
const picked = (): Current[] => pools().flatMap((p) => now!.picks[p.g].map((n) => p.athletes.find((a) => a.fullName === n)!));
function groups(st: Career): Map<string, number> {
  if (now!.list) return new Map(now!.list.groups);
  const names = picked(), wish = new Map(now!.wish);
  if (runsJob(st, "groups")) for (const [n, g] of coachGroups(st, now!.info, names, now!.reads)) if (!wish.has(n)) wish.set(n, g);
  return settleGroups(names.map((a) => a.fullName), wish);
}

addScreen("team_select", () => {
  const st = career(), { info, done } = now!;
  if (done) {
    return html`<div class="mode-shell">${resultsScreen({ ...info, nation: st.nation, place: racePlace(st, info) }, done.results, done.race.events, html`<button type="button" class="bm-btn bm-btn--primary" data-do="to_hq">Continue \u2192</button>`)}</div>`;
  }
  const v = venue(info.venue_id)!, all = pools(), title = raceTitle(info.race_type, info.gender), weather = raceWeather(st, info), view = stopView(st, info), top = (action: string, label: string, style = "") => html`<button type="button" class="btn bm-topbtn ${style}" data-do="${action}">${label}</button>`;
  const grouped = !!weather && hasStartGroups(info.race_type);
  return html`<div class="mode-shell"><div class="mode-topbar"><div class="mode-topbar__left">${top("team_back", "\u2190 Back")}</div><div class="mode-topbar__center"><div class="bm-topbar__title">${v.name}  \u2014  ${title}</div></div>
      <div class="mode-topbar__right">${all.every((p) => p.cap > 0) && all.some((p) => sendsSecond(st, info, p.g)) && top("team_sit_out", "Don't Race")}${top("team_simulate", "Simulate")}${top("team_moments", "Big Moments")}${top("team_race", "Full Race \u2192", "is-main is-go")}${settingsButton()}</div></div>
    <div class="lineup"><div class="${cls("bm-teamselect__raceinfo", view && "has-view")}">${view}<div class="bm-teamselect__raceinfo-flag">${flag(v.country, 28)}</div><div class="bm-teamselect__raceinfo-text"><div class="bm-teamselect__raceinfo-venue">${v.name}</div><div class="bm-teamselect__raceinfo-meta">${eventTitle(info, st.season)}  \u2022  ${title}</div>${courseTraits(v.venue_id)}</div>
        ${weather && !grouped && html`<div class="lineup__sky" role="group" aria-label="Forecast">${RACE_PARTS.map((name, i) => html`<div><span>${name}</span>${sky(weather, i)}</div>`)}</div>`}</div>
      <div class="lineup__main"><div class="${cls("lineup__boards", all.length > 1 && "is-split")}">${all.map((p) => board(st, p, all.length > 1, grouped ? weather : null))}</div>${favouritesPanel(st)}</div></div></div>`;
});
function hint(st: Career, info: RaceInfo, cap: number, g: Gender): string {
  const { race_type } = info;
  if (cap && sendsSecond(st, info, g)) return "Misses this week's IBU Cup relays";
  if (cap === 0) return isMassStart(race_type) ? "Nobody qualified" : "You have no athletes for this race";
  return race_type === "PU" || isMassStart(race_type) ? "qualified" : race_type === "SMX" || !isTeamRace(race_type) ? "" : "In running order";
}
const sky = ({ says }: Weather, i: number): Html => html`<span class="lineup__weather">${windFlag(says.wind[i])}${snowSign(says.snow[i])}</span>${!says.sure && i === 2 && html`<small>Uncertain</small>`}`;
/** The athletes to choose from: in a relay with the leg they run, before a sprint or individual with the group they start in. */
function board(st: Career, { g, athletes, cap }: { g: Gender; athletes: Current[]; cap: number }, split: boolean, weather: Weather | null): Html {
  const { info, list: out } = now!, { event, home, host } = stakesOf(info), counts = event > 0 || isTeamRace(info.race_type) || (home > 0 && host === st.nation); // where nerves matter most
  const picks = now!.picks[g], relay = isTeamRace(info.race_type) && info.race_type !== "SMX", when = weather && groups(st), note = hint(st, info, cap, g);
  return html`<section class="${cls("board has-form", weather && "has-groups", counts && "has-nerves")}"><div class="board__head"><div class="board__title">${split && html`<b>${g === "W" ? "Women" : "Men"}</b>`}${!out && cap > 0 && html`<b class="${picks.length === cap ? "is-full" : ""}">${picks.length} / ${cap}</b>`}${note && html`<span>${note}</span>`}${weather && !out && jobSwitch(st, "groups", true)}</div>
      ${counts && html`<span class="board__nerves"></span>`}<span>Form</span><span>Energy</span><span>Ski</span><span>Shoot</span><span>Overall</span>${weather && START_GROUPS.map((name, i) => html`<div class="board__group"><b>${name}</b>${sky(weather, i)}</div>`)}</div>
    <div class="board__rows">${unknownLast(st, athletes).map((a) => {
      const n = a.fullName, at = picks.indexOf(n), seen = !isUnseen(st, n);
      return html`<div class="${cls("board__row", at >= 0 && "is-in")}" data-key="${n}"><div class="board__who" data-do="team_pick" data-gender="${g}" data-name="${n}"><button type="button" class="board__mark" aria-pressed="${at >= 0 ? "true" : "false"}" aria-label="${n}">${at >= 0 && (relay ? at + 1 : "\u2713")}</button>${faceOf(a, "board__face")}
          <div class="board__name"><span class="just-whole">${n}</span><span class="just-short">${fitName(n, 16)}</span>${setbackChip(a.setback)}${peekDot(n)}</div></div>
        ${counts && html`<span class="board__nerves">${experienceOfAthlete(st, n)}</span>`}<b class="board__energy" style="color:${formColor(a.form)};">${formNumber(a.form)}</b><b class="board__energy" style="color:${energyColor(a.energy)};">${round(a.energy)}</b><span>${seen && ratingBadge(a.ski_rating)}</span><span>${seen && ratingBadge(shootingRating(a))}</span><span class="board__overall">${overallBadge(st, n, a.overall_rating)}</span>
        ${when && START_GROUPS.map((name, i) => html`<button type="button" class="${cls("board__start", when.get(n) === i && "is-on")}" ${out && html`disabled`} aria-pressed="${when.get(n) === i ? "true" : "false"}" aria-label="${n}: ${name}" data-do="start_group" data-gender="${g}" data-name="${n}" data-group="${i}"><span>${name}</span></button>`)}</div>`;
    })}</div></section>`;
}
/** Who is expected to win, and where the player's best is. */
function favouritesPanel(st: Career): Html | false {
  const { info, others, bibs } = now!, relay = isTeamRace(info.race_type), chosen = picked(), found = favourites(st, info, relay && chosen.length < teamSize(info) ? autoPicks(st, info, now!.pools) : chosen, others).map((f) => ({ ...f, place: bibs?.get(f.nation) ?? f.place })), all = sortBy(found, (f) => f.place);
  return all.length > 0 && html`<aside class="favs"><h3>Favorites</h3>${all.map((f) => html`<div class="${cls("favs__row", f.nation === st.nation && "is-mine", f.place > 6 && "is-far")}" data-key="${f.fullName ?? f.nation}"><span class="${relay ? "favs__bib" : "favs__place"}">${f.place}</span>${f.fullName ? faceOf({ fullName: f.fullName, nation: f.nation, gender: info.gender as Gender }, "board__face") : flag(f.nation, 24)}
      <div class="favs__who">${f.fullName ? nameWithPeek(f.fullName) : html`<span>${countryName(f.nation)}</span>`}${f.fullName && html`<small>${flag(f.nation, 11)}${info.race_type === "PU" && (f.behind > 0 ? `+${formatMS(f.behind)}` : "Starts first")}</small>`}</div>${ratingBadge(f.rating)}</div>`)}</aside>`;
}

function ready(): boolean {
  const all = pools(), relay = isTeamRace(now!.info.race_type);
  if (all.every((p) => now!.picks[p.g].length >= (relay ? p.cap : Math.min(p.cap, 1)))) return true;
  notify(relay ? "Pick a full relay team first." : "Select at least one athlete.", "warning", 3);
  return false;
}
function toTheRace(): boolean {
  if (!ready()) return false;
  const st = career(), { info, seed } = now!, who = groups(st), roster = careerStartlist(st, info, picked(), seed, who);
  now!.list ??= { roster: structuredClone(roster), groups: [...who] };
  remember();
  save();
  newRace({ career: info, race_type: info.race_type, gender: info.gender, venue_id: info.venue_id, nation: st.nation, seed, roster });
  go("career_race");
  return true;
}
function pick(gender: string, name: string, yes: boolean): boolean {
  const before = now!.picks[gender], { cap } = pools().find((p) => p.g === gender)!;
  if (before.includes(name) === yes) return true;
  if (yes && before.length >= cap) {
    notify(`Max selections is ${cap}.`, "warning", 3);
    return false;
  }
  now!.picks[gender] = toggle(before, name);
  return true;
}
on({
  team_back() { go("career"); },
  team_pick({ gender, name }) {
    if (now!.list) return notify("The startlist is out already.", "message", 3);
    pick(gender, name, !now!.picks[gender].includes(name));
    remember();
  },
  // The latest choice counts most when the groups are evened out
  start_group({ gender, name, group }) {
    if (now!.list) return notify("The startlist is out already.", "message", 3);
    const wish = [...groups(career())].filter(([n]) => n !== name);
    if (!pick(gender, name, true)) return;
    now!.wish = new Map([[name, +group], ...wish]);
    remember();
  },
  /** Over to the race screens. */
  team_race() { toTheRace(); },
  team_moments() { if (toTheRace()) playMoments(); },
  /** The race goes on without them. */
  team_sit_out() {
    const st = career(), { info } = now!, { race, results } = simulateCareerRace(st, info, []);
    recordRace(st, results, info, unique(race.events.map((e) => e.fullName)));
    save();
    openTab("HQ");
    go("career");
  },
  team_simulate() {
    if (!ready()) return;
    const st = career(), { info, seed } = now!, done = simulateCareerRace(st, info, picked(), seed, groups(st));
    recordRace(st, done.results, info, unique(done.race.events.map((e) => e.fullName)));
    save();
    now!.done = done;
  },
  to_hq() {
    openTab("HQ");
    go("career");
  },
});
