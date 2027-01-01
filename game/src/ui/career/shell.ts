// The frame of the career: the sidebar with its tabs, and going from week to week.
import { champsName, nextPendingRace, pendingRaces, raceInfo, raceKey, seasonWeeks, seriesTitle, weeksToChamps } from "../../career/calendar.ts";
import { canEnter, nextOwnRace, simulateWeek } from "../../career/career_race.ts";
import { canSkip, jobCoach, runsJob } from "../../career/coach_jobs.ts";
import { comebackStatus } from "../../career/comebacks.ts";
import { mustName } from "../../career/champs_team.ts";
import { confirmTeams } from "../../career/squads.ts";
import { draftPlan, planReady } from "../../career/season_plan.ts";
import { goalsStatus } from "../../career/goals.ts";
import { weekGoals } from "../../career/week_goals.ts";
import { givenObjectives } from "../../career/objectives.ts";
import { scoutingWaits } from "../../career/scouting.ts";
import { mail, tell } from "../../career/inbox.ts";
import { inSummer } from "../../career/summer.ts";
import { weekendWaits } from "../../career/weekend.ts";
import { type Before, inPreseason, needsPlayer, nextWeek, passWeeks, rememberWeek, seasonOver, startSeason, stopsAdvance, weekNews } from "../../career/season.ts";
import type { CalendarRace, Career, CheerLine, RaceInfo, Series } from "../../career/types.ts";
import { raceTitle } from "../../race/formats.ts";
import { addScreen, afterRender, app, career, dialog, go, notify, on, render, working } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag } from "../parts.ts";
import { afterRace } from "../race.ts";
import { save, saveButton } from "../saves.ts";
import { biathletes } from "./biathletes.ts";
import { calendar, drawGlobe, followWeek } from "./calendar.ts";
import { askPlan } from "./blocks.ts";
import { planDone, remindPlan } from "./plan_setup.ts";
import { canJump } from "./jump.ts";
import { hq } from "./hq.ts";
import { scouting } from "./scouting.ts";
import { ceremony, homecoming, nextScene, openingScene } from "./champs.ts";
import { nav, openTab, type Tab } from "./shared.ts";
import { teamsDialog } from "./week_teams.ts";
import { nobodyYet, remindPupils, staff, staffWaits } from "./staff.ts";
import { results, standings } from "./tables.ts";
import { myTeam, training } from "./team.ts";
import { lookBack } from "./weekend.ts";
import { prepareRace } from "./team_select.ts";
import { trophies } from "./trophies.ts";

const TABS: Record<Tab, { title: string; draw: (st: Career) => Html }> = {
  HQ: { title: "Headquarters", draw: hq }, "My Team": { title: "My Team", draw: myTeam }, Training: { title: "Training", draw: training }, Scouting: { title: "Scouting", draw: scouting }, Staff: { title: "Staff & Budget", draw: staff }, Calendar: { title: "Season Calendar", draw: calendar },
  Standings: { title: "Season Standings", draw: standings }, Results: { title: "Race Results", draw: results }, Biathletes: { title: "Biathletes", draw: biathletes }, Career: { title: "Career", draw: trophies },
};
addScreen("career", () => {
  const st = career(), before = inPreseason(st), camps = inSummer(st), { title, draw } = TABS[nav.tab], side = (action: string, label: string, style = "") => html`<button type="button" class="btn bm-btn bm-btn--sm ${style}" style="width:100%;" data-do="${action}">${label}</button>`;
  const item = (tab: Tab, more: Html | false = false) => html`<button class="${cls("career-nav-item", tab === nav.tab && "active")}" data-do="career_tab" data-tab="${tab}">${tab}${more}</button>`;
  return html`<div class="career-shell"><div class="career-sidebar"><div class="career-sidebar__header"><div class="career-sidebar__save"><div class="shiny-html-output">${flag(st.nation, 13)}<span>${st.meta.player_name}</span></div></div><div class="career-sidebar__season">Season ${st.season}</div>
        <div class="career-sidebar__week"><div class="career-sidebar__week-val">${camps ? "Summer" : before ? "Preseason" : html`<div class="career-sidebar__week-label">Week</div>${st.week} / ${seasonWeeks(st)}`}</div></div></div>
      <div class="career-nav">${item("HQ", nav.tab !== "HQ" && !before && mail(st).length > 0 && html`<span class="shiny-html-output"><span class="nav-dot" role="img" aria-label="News"></span></span>`)}${item("My Team")}${item("Training", before && !st.season_plan.set && !runsJob(st, "training") && !planDone(st) && html`<span class="shiny-html-output"><span class="nav-dot" role="img" aria-label="Not set yet"></span></span>`)}${item("Scouting", scoutingWaits(st) && html`<span class="shiny-html-output"><span class="nav-dot" role="img" aria-label="Scouts are waiting"></span></span>`)}${item("Staff", staffWaits(st) && html`<span class="shiny-html-output"><span class="nav-dot" role="img" aria-label="Something to decide"></span></span>`)}<div class="career-nav-divider"></div>
        ${item("Calendar")}${item("Standings")}${item("Results")}${item("Biathletes")}${item("Career")}</div>
      <div class="career-sidebar__actions">${side("home", "\u2190 Home", "bm-btn--ghost")}<div id="sidebar_play">${camps ? side("summer_skip", "Skip Summer \u00bb") : before ? side("advance", "Start Season \u2192", "bm-btn--primary") : html`${nav.tab !== "HQ" && side("advance", "Advance \u2192", "bm-btn--primary")}${side("simulate_week", "Simulate Week")}`}</div>${saveButton()}${side("settings", "Settings", "bm-btn--ghost")}</div></div>
    <div class="career-content"><div class="career-content__topbar"><div class="career-content__title">${nav.tab === "HQ" && before ? camps ? "Summer" : "Preseason" : title}</div></div><div class="career-content__body" data-key="${nav.tab} ${nav.athlete}">${draw(st)}</div></div></div>`;
});
let drawn = "";
afterRender(() => {
  if (app.screen !== "career") { drawn = ""; return; }
  if (nav.tab === "Calendar") drawGlobe();
  // Back from an athlete's page, a tab is where it was left
  const page = `${nav.tab} ${nav.athlete}`;
  if (page !== drawn && nav.scroll[nav.tab] && !nav.athlete) document.querySelector(".career-content__body")!.scrollTop = nav.scroll[nav.tab]!;
  if (!nav.athlete) delete nav.scroll[nav.tab];
  drawn = page;
});

// ---- News --------------------------------------------------------------------

const lineOf = (g: { from?: string; label: string }) => `${g.from} ${g.label}`;
let known: { career: Career; season: number; records: number; medals: number; goals: Set<string>; met: Set<string>; happy: Set<string> } | null = null;
/** Tells about goals, challenges and records that came true since the last call. Places in the standings can still change, so those are only settled at the end of the season. */
export function cheer(st: Career, quiet = false, more: CheerLine[] = []): void {
  const done = [...goalsStatus(st), ...weekGoals(st)].filter((g) => g.done && g.kind === "finishes"), met = givenObjectives(st).filter((g) => g.level === "challenge"), happy = [...more, ...comebackStatus(st).filter((g) => g.done)];
  if (!quiet && known?.career === st && known.season === st.season) {
    for (const r of st.records.slice(known.records)) tell(st, { kind: "record", record: r });
    const won = st.medals.slice(known.medals).filter((m) => m.nation === st.nation);
    if (won.length) ceremony(st, won);
    for (const g of done) if (!known.goals.has(lineOf(g))) tell(st, { kind: "goal", goal: g });
    for (const g of met) if (!known.met.has(lineOf(g))) tell(st, { kind: "challenge", goal: g });
    for (const g of happy) if (!known.happy.has(g.from)) tell(st, { kind: "goal", goal: g });
  }
  known = { career: st, season: st.season, records: st.records.length, medals: st.medals.length, goals: new Set(done.map(lineOf)), met: new Set(met.map(lineOf)), happy: new Set(happy.map((g) => g.from)) };
}

// ---- Weeks -------------------------------------------------------------------

/** Runs the races of this week that come before `until`, or all. */
async function runRaces(st: Career, until: RaceInfo | null = null): Promise<void> {
  let first: RaceInfo | null = nextPendingRace(st);
  if (until) {
    const [next] = pendingRaces(st, until.series, st.week);
    first = next ? raceInfo(next) : null;
  }
  if (!first || (until && raceKey(first) === raceKey(until))) return;
  let info = first;
  await working("", simulateWeek(st, until), (step) => {
    info = step.info;
    return `${raceTitle(info.race_type, info.gender)}, ${seriesTitle(info.series, st.season)}`;
  });
  cheer(st);
}
/** Pick a team for a race; earlier ones without the player's athletes are run first. */
async function startRace(st: Career, info: RaceInfo): Promise<void> {
  await runRaces(st, info);
  save();
  prepareRace(info);
}
/** The championship team has to be named before this week ends. */
function nameFirst(st: Career): boolean {
  if (!mustName(st)) return false;
  openTab("HQ");
  notify(`Name your team for the ${champsName(st.season)} first.`, "warning");
  return true;
}
/** To the next week, and on until the player is needed or `stop` says so. */
async function moveOn(st: Career, stop: (st: Career) => boolean): Promise<void> {
  const before = rememberWeek(st);
  for (;;) {
    nextWeek(st);
    if (needsPlayer(st) || seasonOver(st) || stop(st)) break;
    await runRaces(st);
  }
  arrive(st, before);
  const until = weeksToChamps(st);
  if (until === 0) openingScene(st);
  if (until === -2) homecoming(st);
}
/** News of what has happened since `before`. */
function arrive(st: Career, before: Before): void {
  followWeek(st);
  const news = weekNews(st, before);
  cheer(st, false, news.cheered);
  for (const { name, text, did } of news.words) tell(st, { kind: st.scouting.skier?.athlete.fullName === name ? "skier" : "word", who: name, text, ...did && { did } });
  if (st.team_life.moment || news.words.length) openTab("HQ");
  if (news.starsOut.length) tell(st, { kind: "stars", who: news.starsOut });
  if (news.setbacks.size) tell(st, { kind: "hurt", lines: [...news.setbacks] });
  if (news.up.length + news.rest.length) tell(st, { kind: "squads", coach: jobCoach(st, "squads")?.name ?? "", up: news.up, rest: news.rest });
}
/** Straight to a race later in the season; everything before it runs by itself. */
async function jumpTo(st: Career, race: CalendarRace): Promise<void> {
  const before = rememberWeek(st), from = st.week, info = raceInfo(race);
  await passWeeks(st, race.week, () => runRaces(st));
  if (st.week > from) arrive(st, before);
  await runRaces(st, info);
  if (canEnter(st, info)) return await startRace(st, info);
  openTab("HQ");
  notify(`None of your athletes made it into the ${raceTitle(info.race_type, info.gender)}.`, "message", 6);
}
const jump = (race: CalendarRace) => then((st) => jumpTo(st, race))();
/** Goes on with something that takes a while, then shows and saves what came out. */
const then = (work: (st: Career) => Promise<void>) => (): void => {
  const st = career();
  if (known?.career !== st) cheer(st, true);
  work(st).catch((e) => notify(`Something went wrong: ${(e as Error).message}`, "error", 12)).finally(() => {
    nextScene();
    save();
    render();
  });
};
/** Before the first race of a week the player confirms who races where; then `go` on. */
let goOn: (() => void) | null = null;
function teamsFirst(st: Career, go: () => void): boolean {
  const ask = teamsDialog(st);
  if (!ask) return false;
  app.modal = ask;
  goOn = go;
  return true;
}
const advance = then(async (st) => {
  if (inSummer(st)) return openTab("HQ");
  if (inPreseason(st)) {
    if (st.offseason!.coach_offer) {
      openTab("Staff");
      return notify("Your coach is waiting for an answer.", "warning");
    }
    if (nobodyYet(st)) return;
    // What they train comes first: it decides which coach they can work with
    if (!st.season_plan.set) {
      if (runsJob(st, "training")) draftPlan(st);
      else if (!planDone(st)) { app.modal = remindPlan(st); return; }
    }
    const free = remindPupils(st);
    if (free) { app.modal = free; return; }
    if (!st.season_plan.set) {
      openTab("Training");
      app.modal = askPlan(st);
      return;
    }
    startSeason(st);
    cheer(st, true);
  }
  // Races still to run this week come first; the rest goes on without the player's athletes
  const own = nextOwnRace(st);
  if (own) return teamsFirst(st, advance) ? undefined : await startRace(st, own);
  await runRaces(st);
  if (weekendWaits(st)) return lookBack(st, advance);
  if (seasonOver(st)) return go("season");
  if (nameFirst(st)) return;
  await moveOn(st, stopsAdvance);
});
const doSimulateWeek = then(async (st) => {
  if (!nextPendingRace(st)) return notify("No races left this week.", "message", 2);
  if (teamsFirst(st, () => doSimulateWeek())) return;
  await runRaces(st);
  openTab("HQ");
  if (weekendWaits(st)) lookBack(st, seen);
});
const ownRace = (series: Series) => then(async (st) => {
  const info = nextOwnRace(st, [series]);
  if (info && !teamsFirst(st, () => ownRace(series))) await startRace(st, info);
})();
on({
  career_tab({ tab }) { openTab(tab as Tab); },
  career_save() { save(true); },
  advance,
  teams_change() {
    app.modal = null;
    openTab("My Team");
  },
  teams_confirm() {
    app.modal = null;
    confirmTeams(career());
    goOn?.();
  },
  plan_ask() { app.modal = askPlan(career()); },
  plan_confirm() {
    const st = career();
    app.modal = null;
    if (!planReady(st)) return;
    st.season_plan.set = true;
    if (inPreseason(st)) {
      openTab("HQ");
      advance();
    } else save();
  },
  // With the coaches in charge: race and train until something needs the player
  skip_ahead: then(async (st) => {
    if (inPreseason(st) || !canSkip(st)) return;
    await runRaces(st);
    if (seasonOver(st)) return go("season");
    if (nameFirst(st)) return;
    await moveOn(st, () => false);
  }),
  // Let the rest of this week's races run without watching them
  simulate_week: () => doSimulateWeek(),
  own_race: ({ value }) => ownRace(value as Series),
  jump_race({ value }) {
    const st = career(), race = st.calendar.races.find((r) => raceKey(raceInfo(r)) === value);
    if (!race || !canJump(st, race)) return;
    const weeks = race.week - st.week;
    if (!weeks) return teamsFirst(st, () => jump(race)) ? undefined : jump(race);
    app.modal = dialog(`Skip to ${race.venue}?`, html`<p>${flag(race.country, 16)} ${raceTitle(race.race_type, race.gender)}, week ${race.week}</p><p>${weeks === 1 ? "The rest of this week goes" : `${weeks} weeks go`} by without you. Your teams race by themselves.</p>`,
      html`<button type="button" class="btn bm-btn bm-btn--ghost" data-do="modal_close">Cancel</button><button type="button" class="btn bm-btn bm-btn--primary" data-do="jump_now" data-value="${value}">Skip</button>`);
  },
  jump_now({ value }) {
    app.modal = null;
    const st = career(), race = st.calendar.races.find((r) => raceKey(raceInfo(r)) === value);
    if (race && canJump(st, race)) jump(race);
  },
  calendar_race({ value }) {
    const [race] = pendingRaces(career(), value, career().week), go = () => prepareRace(raceInfo(race));
    if (race && !teamsFirst(career(), go)) go();
  },
});
/** Back at HQ after a weekend: what else there is to see comes now. */
function seen(): void {
  openTab("HQ");
  nextScene();
  save();
}
afterRace(() => {
  const st = career();
  openTab("HQ");
  go("career");
  cheer(st);
  if (weekendWaits(st)) return lookBack(st, seen);
  nextScene();
  save();
});
