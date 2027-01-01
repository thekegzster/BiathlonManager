// Pieces of the career screens that more than one of them uses.
import { champsName } from "../../career/calendar.ts";
import { COACH_DUTIES, DUTIES, jobCoach, runsJob, setJob } from "../../career/coach_jobs.ts";
import { comebackStatus } from "../../career/comebacks.ts";
import { getMood, moodReasons } from "../../career/mood.ts";
import { medalTable } from "../../career/standings.ts";
import { coachTrait } from "../../career/staff.ts";
import type { Career, Coach, CoachJob, Duty, Goal, Medal, Objective, Status } from "../../career/types.ts";
import { groupBy, range, sortBy } from "../../core/util.ts";
import { raceLabel, raceTitle } from "../../race/formats.ts";
import { app, career, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, headshot, medalClass, moodFace, person } from "../parts.ts";
import { save } from "../saves.ts";

export type Tab = "HQ" | "My Team" | "Training" | "Scouting" | "Staff" | "Calendar" | "Standings" | "Results" | "Biathletes" | "Career";
/** Where the player is in the career screens. */
export const nav = {
  tab: "HQ" as Tab,
  /** Whose page is open, and where its Back button leads. */
  athlete: null as string | null,
  back: null as Tab | null,
  /** How far tabs were scrolled down when something in them was clicked. */
  scroll: {} as Partial<Record<Tab, number>>,
};
const page = () => document.querySelector(".career-content__body");
export function openTab(tab: Tab): void {
  nav.tab = tab;
  nav.athlete = nav.back = null;
}
export function openAthlete(name: string): void {
  if (!career().world.athletes.some((a) => a.fullName === name)) return;
  if (nav.tab !== "Biathletes") {
    nav.scroll[nav.tab] = page()?.scrollTop ?? 0;
    nav.back = nav.tab;
  }
  nav.tab = "Biathletes";
  nav.athlete = name;
}
on({ athlete({ name }) { openAthlete(name); } });

/** A button that does something with a value, or a name. */
export const press = (action: string, value: string | number, style: string, content: Html | string | (Html | string | false | null)[], more = html``): Html =>
  html`<button type="button" class="${style}" data-do="${action}" data-value="${value}" ${more}>${content}</button>`;
/** An action that changes the career, which is then saved. */
export const change = (f: (st: Career, value: string, data: Record<string, string>) => void) => (data: Record<string, string>): void => {
  if (!app.career) return;
  f(app.career, data.value, data);
  save();
};

export const numberOf = (n: number, what: string): string => `${n} ${what}${n === 1 ? "" : "s"}`;
export const thousands = (n: number): string => n.toLocaleString("en-US");
/** "Tommaso Giacomel" -> "T. Giacomel" */
export const shortName = (name: string): string => name.replace(/^(\S)\S*\s+/, "$1. ");
export const section = (title: string, content: Html | Html[], style = ""): Html => html`<div class="hq-section ${style}"><h2>${title}</h2>${content}</div>`;
export const panel = (title: string, ...content: (Html | Html[])[]): Html => html`<div class="season-panel"><div class="season-panel__title">${title}</div>${content}</div>`;
export const nobody = (text = "Nobody this year"): Html => html`<div class="sp-no-results">${text}</div>`;
/** One line: flag, name, and something on the right. */
export const line = (nation: string, name: string | Html, right: string | Html, own = false): Html =>
  html`<div class="${cls("season-line", own && "is-mine")}">${flag(nation, 14)}<span class="season-line__name">${name}</span><span class="season-line__right">${right}</span></div>`;
export const coins = (n: number, sign = false): Html => html`<span class="coins">${sign && "+"}${n}</span>`;
export function pips(left: number, all: number, label: string, note?: string): Html {
  return html`<span class="scout-pips">${note ? html`<span class="has-note" tabindex="0">${label}<span class="note" role="tooltip">${note}</span></span>` : label}<span class="scout-pips__row" aria-label="${left} of ${all} left">
    ${range(Math.max(left, all), 1).map((i) => html`<span class="${cls("pip", i <= left && "is-left")}"></span>`)}</span></span>`;
}

// ---- Goals -------------------------------------------------------------------

export function picture(goal: { face?: string; flag?: string }): Html {
  const photo = goal.face && headshot(goal.face);
  if (photo) return html`<img class="goal__picture" src="${photo}" alt="">`;
  const who = goal.face && app.career?.world.athletes.find((a) => a.fullName === goal.face);
  if (who) return person(who, "goal__picture");
  if (goal.face) return html`<span class="goal__picture goal__initial" aria-hidden="true">${goal.face[0]}</span>`;
  return html`<span class="goal__picture">${flag(goal.flag, 18)}</span>`;
}
type Shown = Partial<Goal> & Partial<Status> & { from: string; label: string };
const now = (goal: Partial<Status>) => html`<span class="goal__now">${goal.done ? html`<span aria-label="Reached">\u2713</span>` : goal.missed ? html`<span aria-label="Missed">\u2715</span>` : goal.now}</span>`;
/** Who wants it, what, and how far it is. Without pay it is about how an athlete feels. */
export const goalLine = (goal: Shown, style = ""): Html => html`<div class="${cls("goal", goal.done ? "is-done" : goal.missed && "is-missed", goal.must && "is-must", style)}">${picture(goal)}
  <div class="goal__text"><div class="goal__from">${goal.from}</div><div class="goal__label">${goal.label}</div></div>${now(goal)}${goal.pay === undefined ? moodFace(90) : goal.pay > 0 ? coins(goal.pay, true) : !goal.must && html`<span class="goal__trust">Trust</span>`}</div>`;
/** `bonus`: what reaching it does for them. A place or a hit rate can still change, so it only counts once it is given. */
export const objectiveLine = (goal: Objective & Partial<Status>, who = false, bonus?: Html): Html => {
  const done = !!goal.done && (goal.given || goal.kind === "finishes");
  return html`<div class="${cls("objective", `is-${goal.level}`, done && "is-done")}">${who && picture(goal)}
  <div class="goal__text">${who && html`<div class="goal__from">${goal.from}</div>`}<div class="goal__label">${goal.label}</div>${bonus}</div>${now({ done, now: goal.now })}${goal.pay > 0 && coins(goal.pay, true)}</div>`;
};
/** On the page of an athlete who is unhappy: why, and what would help. */
export function unhappy(st: Career, name: string): Html {
  const goal = comebackStatus(st).find((g) => g.from === name);
  return html`<div class="ath-mood"><div class="ath-mood__why">${moodFace(getMood(st, name))}<div>${moodReasons(st, name).map((why) => html`<div>\u201c${why}\u201d</div>`)}</div></div>${goal && goalLine(goal)}</div>`;
}

// ---- Medals ------------------------------------------------------------------

export const medalDot = (rank: number): Html => html`<span class="medal-dot medal-dot--${medalClass(rank)}"></span>`;
/** `n` limits it to the top nations plus the player's own. */
export function medalTableView(medals: Medal[], nation: string, n = Infinity): Html {
  const table = medalTable(medals).filter((t, i) => i < n || t.nation === nation), number = (x: number | Html) => html`<span class="medal-table__n">${x}</span>`;
  if (!table.length) return nobody("No medals yet");
  return html`<div class="medal-table"><div class="medal-table__row medal-table__row--head"><span></span><span></span><span></span>${[1, 2, 3].map((r) => number(medalDot(r)))}<span class="medal-table__n">Total</span></div>
    ${table.map((t) => html`<div class="${cls("medal-table__row", t.nation === nation && "is-mine")}"><span class="medal-table__place">${t.place}</span>${flag(t.nation, 14)}<span>${t.nation}</span>${[t.gold, t.silver, t.bronze].map(number)}
      <span class="medal-table__n medal-table__n--total">${t.total}</span></div>`)}</div>`;
}
/** One line per medal: colour, race and (unless it's one athlete's page) who won it. */
export function medalLines(medals: Medal[], names = true): Html[] {
  const seasons = sortBy([...groupBy(medals, (m) => m.season)], ([season]) => -season);
  return seasons.map(([season, all]) => html`<div class="medal-list"><div class="medal-list__event">${champsName(season)} ${season}</div>
    ${sortBy([...groupBy(all, (m) => [m.race_type, m.gender, m.rank].join()).values()], (m) => m[0].rank).map((m) => html`<div class="medal-list__row">${medalDot(m[0].rank)}
      <span class="medal-list__race">${names ? raceTitle(m[0].race_type, m[0].gender) : raceLabel(m[0].race_type)}</span>${names && html`<span class="medal-list__who">${m.map((x) => x.fullName).join(", ")}</span>`}</div>`)}</div>`);
}

// ---- Coaches -----------------------------------------------------------------

const coachLine = (c: Coach, job: CoachJob): Html => html`<div class="coach-strip__who">${flag(c.nation, 15)}<span class="coach__name">${c.name}</span><span class="coach__trait">${coachTrait(c, job)}</span></div>`;
/** Who does a job: the player or their coach. `alone`: on a screen of its own. */
export function jobSwitch(st: Career, duty: Duty, alone = false): Html | false {
  const coach = jobCoach(st, duty), { label } = COACH_DUTIES[duty], runs = runsJob(st, duty);
  const choice = (own: boolean, text: string) => html`<button type="button" class="${cls("duty__who", own === runs && "is-picked")}" aria-pressed="${String(own === runs)}" data-do="coach_job" data-duty="${duty}" data-on="${own ? 1 : 0}">${text}</button>`;
  return !!coach && html`<div class="${cls("duty", alone && "duty--alone")}" role="group" aria-label="${label}"><span class="duty__label">${label}</span><div class="duty__choice">${choice(false, "You")}${choice(true, coach.name)}</div></div>`;
}
/** During the season: who does these jobs, and what each of them can take over. */
export function coachStrip(st: Career, jobs: CoachJob[] = ["ski_coach", "shooting_coach"]): Html | false {
  const there = jobs.filter((j) => st.staff[j]);
  return there.length > 0 && html`<div class="coach-strip">${there.map((j) => html`<div class="coach-strip__coach">${coachLine(st.staff[j]!, j)}${DUTIES.filter((d) => COACH_DUTIES[d].coach === j).map((d) => jobSwitch(st, d))}</div>`)}</div>`;
}
on({ coach_job: change((st, _, { duty, on: own }) => { if (!st.offseason?.team) setJob(st, duty as Duty, own === "1"); }) });
