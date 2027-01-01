// Before a race: pick the athletes, choose when they start, then race it live or simulate it.
import { racePlace, stopView } from "../place_view.ts";
import { courseTraits } from "../course.ts";
import { ensureWeather, eventTitle, raceKey, raceWeather } from "../../career/calendar.ts";
import { autoPicks, careerPools, careerStartlist, listOut, type Pools, recordRace, simulateCareerRace } from "../../career/career_race.ts";
import { coachGroups, readsSky, runsJob } from "../../career/coach_jobs.ts";
import { isUnseen, unknownLast } from "../../career/potential.ts";
import type { Career, Current, Entry, RaceInfo } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { round, toggle, unique } from "../../core/util.ts";
import { fieldCap, isMassStart, isTeamRace, raceTitle } from "../../race/formats.ts";
import type { Result } from "../../race/results.ts";
import type { Race } from "../../race/simulate.ts";
import { venue } from "../../race/venues.ts";
import { hasStartGroups, RACE_PARTS, settleGroups, START_GROUPS, type Weather } from "../../race/weather.ts";
import { addScreen, career, go, notify, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { experienceOfAthlete, energyColor, fitName, flag, formArrow, mainSkills, overallBadge, setbackChip, snowSign, windFlag } from "../parts.ts";
import { peekDot } from "../peek.ts";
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
}
let now: Pending | null = null;

/** Opens the screen for a race. */
export function prepareRace(info: RaceInfo): void {
  const st = career(), pools = careerPools(st, info);
  if (!pools) return notify("Run the sprint first.", "error");
  ensureWeather(st, info);
  const picks = Object.fromEntries(Object.entries(pools.pools).map(([g, p]) => [g, [...p!.default]]));
  // The coach also names the relay teams, in running order
  if (runsJob(st, "squads") && isTeamRace(info.race_type) && Object.values(pools.pools).every((p) => p!.cap > 0)) {
    const team = autoPicks(st, info, pools.pools);
    for (const g of Object.keys(picks)) picks[g] = team.filter((a) => a.gender === g).map((a) => a.fullName);
  }
  // What was chosen before, unless the team has changed since
  const usual = JSON.stringify(picks), before = st.entries?.[raceKey(info)], list = listOut(st, info);
  now = { ...pools, info, picks: structuredClone(before && (list || before.usual === usual) ? before.picks : picks), usual, list, wish: new Map(before?.wish), reads: before?.reads ?? (runsJob(st, "groups") ? readsSky(st) : true), done: null };
  remember();
  closeTeams();
  go("team_select");
}
/** Keeps the choices for when the player comes back to this race. */
function remember(list = now!.list): void {
  const { info, picks, usual, wish, reads } = now!;
  (career().entries ??= {})[raceKey(info)] = { picks: structuredClone(picks), usual, wish: [...wish], reads, ...(list ? { list } : {}) };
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
  const total = all.length === 1 ? `${now!.picks[all[0].g].length} / ${all[0].cap} selected` : `${all.map((p) => `${now!.picks[p.g].length}${p.g}`).join(" + ")} selected (need ${all.map((p) => `${p.cap}${p.g}`).join(" + ")})`;
  return html`<div class="mode-shell"><div class="mode-topbar"><div class="mode-topbar__left">${top("team_back", "\u2190 Back")}</div><div class="mode-topbar__center"><div class="bm-topbar__title">${v.name}  \u2014  ${title}</div></div>
      <div class="mode-topbar__right">${top("team_simulate", "Simulate")}${top("team_moments", "Big Moments")}${top("team_race", "Full Race \u2192", "is-main is-go")}${settingsButton()}</div></div>
    <div style="flex:1; overflow:hidden; padding:16px; display:flex; flex-direction:column;"><div class="bm-teamselect">
      <div class="${cls("bm-teamselect__raceinfo", view && "has-view")}">${view}<div class="bm-teamselect__raceinfo-flag">${flag(v.country, 28)}</div><div class="bm-teamselect__raceinfo-text"><div class="bm-teamselect__raceinfo-venue">${v.name}</div><div class="bm-teamselect__raceinfo-meta">${eventTitle(info, st.season)}  \u2022  ${title}</div>${courseTraits(v.venue_id)}</div></div>
      ${weather && html`<div>${hasStartGroups(info.race_type) ? html`${!now!.list && jobSwitch(st, "groups", true)}${forecast(weather, groups(st))}` : forecast(weather, null)}</div>`}
      <div class="bm-teamselect__top"><div class="bm-teamselect__hint">${hint(info, all[0].cap)}</div>${!now!.list && html`<div class="bm-teamselect__count">${total}</div>`}</div>
      ${all.length > 1 ? html`<div class="bm-teamselect__split">${all.map((p) => html`<div class="bm-teamselect__split-col"><div class="bm-teamselect__split-label">${p.g === "W" ? "\u2640 Women" : "\u2642 Men"}</div>${list(st, p.g, p.athletes)}</div>`)}</div>`
        : html`<div class="bm-teamselect__table">${list(st, all[0].g, all[0].athletes)}</div>`}</div></div></div>`;
});
function hint(info: RaceInfo, cap: number): Html | string {
  const tag = (text: string) => html`<span style="color:var(--tier-gold);font-weight:700;">${text}</span>`;
  if (cap === 0 && !isMassStart(info.race_type)) return "You have no athletes for this race. It will run without your nation.";
  if (isMassStart(info.race_type)) {
    const size = fieldCap(info.race_type);
    return html`${tag("Mass Start")}  \u2022  Top ${size * 2 / 3} overall + best ${size / 3} this week  \u2022  ${cap} qualified`;
  }
  return { PU: html`${tag("Pursuit")}  \u2022  Only your sprint top-60 qualifiers shown  \u2022  ${cap} qualified`, MX: html`${tag("Mixed Relay")}  \u2022  Pick 2 women + 2 men, in running order`, SMX: html`${tag("Single Mixed")}  \u2022  Pick 1 woman + 1 man`, RL: html`${tag("Relay")}  \u2022  Pick 4 athletes, in running order` }[info.race_type] ?? "";
}
/** The athletes to choose from; in a relay with the leg they run. */
function list(st: Career, g: Gender, athletes: Current[]): Html {
  const { event, home, host } = stakesOf(now!.info), counts = event > 0 || isTeamRace(now!.info.race_type) || (home > 0 && host === st.nation); // where nerves matter most
  const picks = now!.picks[g], relay = isTeamRace(now!.info.race_type) && now!.info.race_type !== "SMX";
  return html`<div class="dataTables_wrapper"><table class="dataTable"><tbody>${unknownLast(st, athletes).map((a) => {
    const at = picks.indexOf(a.fullName);
    return html`<tr class="${at >= 0 && "selected"}" data-key="${a.fullName}" data-do="team_pick" data-gender="${g}" data-name="${a.fullName}"><td class="bm-teamselect-col"><div class="bm-athpick bm-athpick--row"><div class="bm-athpick__left"><div class="bm-athpick__name">${relay && at >= 0 && html`<span class="pill pill-bib">${at + 1}</span> `}<span class="just-whole">${a.fullName}</span><span class="just-short">${fitName(a.fullName, 16)}</span>${formArrow(a.form)}${setbackChip(a.setback)}${peekDot(a.fullName)}</div></div>
      <div class="bm-athpick__right">${counts && html`<span class="skill-chip experience">${experienceOfAthlete(st, a.fullName)}</span>`}<span class="skill-chip">Energy <b style="color:${energyColor(a.energy)};">${round(a.energy)}</b></span>${!isUnseen(st, a.fullName) && mainSkills(a)}${overallBadge(st, a.fullName, a.overall_rating)}</div></div></td></tr>`;
  })}${!athletes.length && html`<tr><td>No eligible athletes</td></tr>`}</tbody></table></div>`;
}
/** The forecast; before a sprint or individual also who starts when. */
function forecast({ says }: Weather, who: Map<string, number> | null): Html {
  return html`<div class="${cls("forecast", !who && "is-plain")}" role="group" aria-label="${who ? "Forecast and start groups" : "Forecast"}">${(who ? START_GROUPS : RACE_PARTS).map((name, i) => html`<div class="forecast__part"><div class="forecast__top"><span class="forecast__name">${name}</span>${windFlag(says.wind[i])}
      ${snowSign(says.snow[i])}${!says.sure && i === 2 && html`<span class="forecast__unsure">Uncertain</span>`}</div>
    ${who && html`<div class="forecast__who">${[...who].filter(([, g]) => g === i).map(([n]) => {
      const move = (to: number, sign: string, label: string) => html`<button type="button" class="starter__move" ${(to < 0 || to > 2 || now!.list) && html`disabled`} aria-label="${n} ${label}" data-do="start_group" data-name="${n}" data-group="${to}">${sign}</button>`;
      return html`<div class="starter" data-key="${n}">${move(i - 1, "\u2039", "earlier")}<span>${n}</span>${move(i + 1, "\u203a", "later")}</div>`;
    })}</div>`}</div>`)}</div>`;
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
on({
  team_back() { go("career"); },
  team_pick({ gender, name }) {
    if (now!.list) return notify("The startlist is out already.", "message", 3);
    const next = toggle(now!.picks[gender], name), { cap } = pools().find((p) => p.g === gender)!;
    if (next.length > cap) return notify(`Max selections is ${cap}.`, "warning", 3);
    now!.picks[gender] = next;
    remember();
  },
  // The latest choice counts most when the groups are evened out
  start_group({ name, group }) { now!.wish = new Map([[name, +group], ...[...groups(career())].filter(([n]) => n !== name)]); remember(); },
  /** Over to the race screens. */
  team_race() { toTheRace(); },
  team_moments() { if (toTheRace()) playMoments(); },
  team_simulate() {
    if (!ready()) return;
    const st = career(), { info, seed } = now!, done = simulateCareerRace(st, info, picked(), seed, groups(st));
    recordRace(st, done.results, info, unique(done.race.events.map((e) => e.fullName)), undefined, done.race.events);
    save();
    now!.done = done;
  },
  to_hq() {
    openTab("HQ");
    go("career");
  },
});
