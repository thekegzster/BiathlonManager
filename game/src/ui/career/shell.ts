// The frame of the career: the sidebar with its tabs, and going from week to week.
import { CHAMPS, champsName, nextPendingRace, pendingRaces, raceInfo, raceKey, seasonWeeks, seriesTitle, weeksToChamps } from "../../career/calendar.ts";
import { nextOwnRace, simulateWeek } from "../../career/career_race.ts";
import { canSkip, jobCoach } from "../../career/coach_jobs.ts";
import { comebackStatus } from "../../career/comebacks.ts";
import { eventGoals, goalsStatus } from "../../career/goals.ts";
import { givenObjectives } from "../../career/objectives.ts";
import { scoutingWaits } from "../../career/scouting.ts";
import { openJobs } from "../../career/staff.ts";
import { DEPARTMENTS } from "../../career/budget.ts";
import { inSummer } from "../../career/summer.ts";
import { inPreseason, needsPlayer, nextWeek, rememberWeek, seasonOver, startSeason, stopsAdvance, weekNews } from "../../career/season.ts";
import { seasonMedals } from "../../career/standings.ts";
import type { Career, CheerLine, RaceInfo, Series } from "../../career/types.ts";
import { raceTitle } from "../../race/formats.ts";
import { addScreen, afterRender, app, career, dialog, go, notify, on, render, working } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, setbackChip } from "../parts.ts";
import { afterRace } from "../race.ts";
import { save } from "../saves.ts";
import { biathletes } from "./biathletes.ts";
import { calendar, drawGlobe, followWeek } from "./calendar.ts";
import { hq } from "./hq.ts";
import { scouting } from "./scouting.ts";
import { goalLine, medalTableView, nav, objectiveLine, openTab, type Tab } from "./shared.ts";
import { staff, staffWaits } from "./staff.ts";
import { results, standings } from "./tables.ts";
import { myTeam, training } from "./team.ts";
import { prepareRace } from "./team_select.ts";
import { recordNews, trophies } from "./trophies.ts";

const TABS: Record<Tab, { title: string; draw: (st: Career) => Html }> = {
  HQ: { title: "Headquarters", draw: hq }, "My Team": { title: "My Team", draw: myTeam }, Training: { title: "Training", draw: training }, Scouting: { title: "Scouting", draw: scouting }, Staff: { title: "Staff & Budget", draw: staff }, Calendar: { title: "Season Calendar", draw: calendar },
  Standings: { title: "Season Standings", draw: standings }, Results: { title: "Race Results", draw: results }, Biathletes: { title: "Biathletes", draw: biathletes }, Career: { title: "Career", draw: trophies },
};
addScreen("career", () => {
  const st = career(), before = inPreseason(st), camps = inSummer(st), { title, draw } = TABS[nav.tab], side = (action: string, label: string, style = "") => html`<button type="button" class="btn bm-btn bm-btn--sm ${style}" style="width:100%;" data-do="${action}">${label}</button>`;
  const item = (tab: Tab, more: Html | false = false) => html`<button class="${cls("career-nav-item", tab === nav.tab && "active")}" data-do="career_tab" data-tab="${tab}">${tab}${more}</button>`;
  return html`<div class="career-shell"><div class="career-sidebar"><div class="career-sidebar__header"><div class="career-sidebar__save"><div class="shiny-html-output">${flag(st.nation, 13)}<span>${st.meta.player_name}</span></div></div><div class="career-sidebar__season">Season ${st.season}</div>
        <div class="career-sidebar__week"><div class="career-sidebar__week-val">${camps ? "Summer" : before ? "Preseason" : html`<div class="career-sidebar__week-label">Week</div>${st.week} / ${seasonWeeks(st)}`}</div></div></div>
      <div class="career-nav">${item("HQ")}${item("My Team")}${item("Training")}${item("Scouting", scoutingWaits(st) && html`<span class="shiny-html-output"><span class="nav-dot" role="img" aria-label="Scouts are waiting"></span></span>`)}${item("Staff", staffWaits(st) && html`<span class="shiny-html-output"><span class="nav-dot" role="img" aria-label="Something to decide"></span></span>`)}<div class="career-nav-divider"></div>
        ${item("Calendar")}${item("Standings")}${item("Results")}${item("Biathletes")}${item("Career")}</div>
      <div class="career-sidebar__actions">${side("home", "\u2190 Home", "bm-btn--ghost")}<div id="sidebar_play">${camps ? side("summer_skip", "Skip Summer \u00bb") : before ? side("advance", "Start Season \u2192", "bm-btn--primary") : html`${nav.tab !== "HQ" && side("advance", "Advance \u2192", "bm-btn--primary")}${side("simulate_week", "Simulate Week")}`}</div>${side("career_save", "Save")}${side("settings", "Settings", "bm-btn--ghost")}</div></div>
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

let warned = "";
const lineOf = (g: { from?: string; label: string }) => `${g.from} ${g.label}`;
let known: { career: Career; season: number; records: number; goals: Set<string>; met: Set<string>; happy: Set<string> } | null = null;
/** Tells about goals, challenges and records that came true since the last call. Places in the standings can still change, so those are only settled at the end of the season. */
export function cheer(st: Career, quiet = false, more: CheerLine[] = []): void {
  const done = goalsStatus(st).filter((g) => g.done && g.kind === "finishes"), met = givenObjectives(st).filter((g) => g.level === "challenge"), happy = [...more, ...comebackStatus(st).filter((g) => g.done)];
  if (!quiet && known?.career === st && known.season === st.season) {
    for (const r of st.records.slice(known.records)) notify(recordNews(r), "message", 10);
    for (const g of done) if (!known.goals.has(lineOf(g))) notify(goalLine(g, "goal--news"), "message", 10);
    for (const g of met) if (!known.met.has(lineOf(g))) notify(objectiveLine({ ...g, done: true }, true), "message", 10);
    for (const g of happy) if (!known.happy.has(g.from)) notify(goalLine(g, "goal--news"), "message", 10);
  }
  known = { career: st, season: st.season, records: st.records.length, goals: new Set(done.map(lineOf)), met: new Set(met.map(lineOf)), happy: new Set(happy.map((g) => g.from)) };
}
/** Opening and closing screens of the championships. */
function champsDialog(st: Career, closing: boolean): void {
  const { country, name } = st.calendar.championships!;
  app.modal = dialog("", html`<div class="champs-modal">${flag(country, 54)}<div class="champs-modal__name">${champsName(st.season)} ${st.season}</div><div class="champs-modal__venue">${name}</div>
    ${closing && medalTableView(seasonMedals(st), st.nation, 6)}${eventGoals(st, CHAMPS).map((g) => goalLine(g))}</div>`, html`<button type="button" class="btn btn-default" data-do="modal_close">Continue</button>`, "");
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
/** To the next week, and on until the player is needed or `stop` says so. */
async function moveOn(st: Career, stop: (st: Career) => boolean): Promise<void> {
  const before = rememberWeek(st);
  for (;;) {
    nextWeek(st);
    if (needsPlayer(st) || seasonOver(st) || stop(st)) break;
    await runRaces(st);
  }
  followWeek(st);
  const news = weekNews(st, before);
  cheer(st, false, news.cheered);
  for (const { name, text } of news.words) notify(html`<b>${name}</b> \u201c${text}\u201d`, "warning", 10);
  if (st.team_life.moment) openTab("HQ");
  const until = weeksToChamps(st);
  if (until === 0 || until === -2) champsDialog(st, until === -2);
  if (news.starsOut.length) notify(html`${news.starsOut.map((a) => html`<div>${flag(a.nation, 12)} ${a.fullName} ${setbackChip(a.setback)}</div>`)}`, "message", 8);
  if (news.setbacks.size) notify(html`${[...news.setbacks].map(([what, who]) => html`<div><b>${what}</b> ${who.join(", ")}</div>`)}`, "warning", 8);
  if (news.up.length + news.rest.length) notify(html`<b>${jobCoach(st, "squads")?.name}</b>${news.up.length > 0 && html`<div>World Cup: ${news.up.join(", ")}</div>`}${news.rest.length > 0 && html`<div>Resting: ${news.rest.join(", ")}</div>`}`, "message", 8);
}
/** Goes on with something that takes a while, then shows and saves what came out. */
const then = (work: (st: Career) => Promise<void>) => (): void => {
  const st = career();
  if (known?.career !== st) cheer(st, true);
  work(st).catch((e) => notify(`Something went wrong: ${(e as Error).message}`, "error", 12)).finally(() => {
    save();
    render();
  });
};
on({
  career_tab({ tab }) { openTab(tab as Tab); },
  career_save() { save(true); },
  advance: then(async (st) => {
    if (inSummer(st)) return openTab("HQ");
    if (inPreseason(st)) {
      if (st.offseason!.coach_offer) {
        openTab("Staff");
        return notify("Your coach is waiting for an answer.", "warning");
      }
      // Open jobs can stay open, but not by accident
      const open = openJobs(st), key = `${st.meta.save_name} ${st.season} ${open}`;
      if (open.length && warned !== key) {
        warned = key;
        openTab("Staff");
        return notify(`Nobody yet: ${open.map((j) => DEPARTMENTS[j]).join(", ")}`, "warning", 6);
      }
      startSeason(st);
      cheer(st, true);
    }
    // Races still to run this week come first; the rest goes on without the player's athletes
    const own = nextOwnRace(st);
    if (own) return await startRace(st, own);
    await runRaces(st);
    if (seasonOver(st)) return go("season");
    await moveOn(st, stopsAdvance);
  }),
  // With the coaches in charge: race and train until something needs the player
  skip_ahead: then(async (st) => {
    if (inPreseason(st) || !canSkip(st)) return;
    await runRaces(st);
    if (seasonOver(st)) return go("season");
    await moveOn(st, () => false);
  }),
  // Let the rest of this week's races run without watching them
  simulate_week: then(async (st) => {
    if (!nextPendingRace(st)) return notify("No races left this week.", "message", 2);
    await runRaces(st);
    openTab("HQ");
  }),
  own_race: (data) => then(async (st) => {
    const info = nextOwnRace(st, [data.value as Series]);
    if (info) await startRace(st, info);
  })(),
  calendar_race({ value }) {
    const [race] = pendingRaces(career(), value, career().week);
    if (race) prepareRace(raceInfo(race));
  },
});
afterRace(() => {
  openTab("HQ");
  go("career");
  cheer(career());
  save();
});
