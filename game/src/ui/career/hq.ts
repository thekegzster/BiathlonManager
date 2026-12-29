// Career HQ: this week's races on top, the squad and the season below.
import { courseTraits } from "../course.ts";
import { DEPARTMENTS } from "../../career/budget.ts";
import { CHAMPS, champsName, champsOn, eventName, JUNIOR, raceInfo, raceKey, seasonWeeks, SERIES, weeksToChamps } from "../../career/calendar.ts";
import { nextOwnRace } from "../../career/career_race.ts";
import { canSkip, runsJob } from "../../career/coach_jobs.ts";
import { comebackStatus } from "../../career/comebacks.ts";
import { eventGoals, goalsStatus, goalStatus } from "../../career/goals.ts";
import { isHost } from "../../career/hosting.ts";
import { onWarning, TRUST_STAR, TRUST_WARN, trustNow } from "../../career/job.ts";
import { answerMoment } from "../../career/moments.ts";
import { awayNow, getMood } from "../../career/mood.ts";
import { inSummer } from "../../career/summer.ts";
import { inPreseason } from "../../career/season.ts";
import { GENDERS, ownSpots, ownTeam, SQUAD_KEYS, squadNames, SQUADS } from "../../career/squads.ts";
import { medalTable, racesOf, seasonMedals } from "../../career/standings.ts";
import type { CalendarRace, Career, CheerLine, Series } from "../../career/types.ts";
import { KEEP_PLACE, PROMOTION_PLACE } from "../../career/world.ts";
import { TIRED_BELOW } from "../../career/training.ts";
import type { Gender } from "../../core/types.ts";
import { count, groupBy, ordinal, round, sortBy, unique } from "../../core/util.ts";
import { raceLabel, raceTitle } from "../../race/formats.ts";
import { venue } from "../../race/venues.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, formArrow, medalClass, moodFace, setbackChip, withInitials } from "../parts.ts";
import { nameWithPeek, peekDot } from "../peek.ts";
import { duel } from "../rivals.ts";
import { blockNow } from "./blocks.ts";
import { favouritesNow, nomination } from "./champs.ts";
import { effects } from "./effects.ts";
import { canJump } from "./jump.ts";
import { inbox } from "./inbox.ts";
import { preseason } from "./preseason.ts";
import { rivalNations } from "./rival_teams.ts";
import { summer } from "./summer.ts";
import { change, goalLine, medalDot, medalTableView, numberOf, picture, press, section } from "./shared.ts";

export function hq(st: Career): Html {
  if (inSummer(st)) return summer(st);
  if (inPreseason(st)) return html`<div class="hq">${week(st)}</div>${preseason(st)}`;
  return html`<div class="hq">${nomination(st)}${moment(st)}${inbox(st)}${week(st)}<div class="hq__below">${section("Squad", squad(st), "hq-squad")}
    <div class="hq__side">${favouritesNow(st)}${federation(st)}${rivalNations(st)}${rivals(st)}${standings(st)}${section("Goals", html`${wishes(comebackStatus(st))}${[...goalsStatus(st), ...(st.sponsor?.goals ?? []).map((g) => goalStatus(g, st))].map((g) => goalLine(g))}${record(st)}`)}${latest(st)}</div></div></div>`;
}
const athlete = (name: string, style: string, content: (Html | string | false | null)[]) => html`<button type="button" class="${style}" data-do="athlete" data-name="${name}">${content}</button>`;

// ---- This week ---------------------------------------------------------------

function week(st: Career): Html {
  const { races } = st.calendar, last = st.week >= seasonWeeks(st), arrow = html`<span class="hq-go__arrow">\u2192</span>`;
  let now = races.filter((r) => r.week === st.week);
  // Before the first round there is nothing to race yet, only something to look forward to
  const coming = !now.length, next = nextOwnRace(st), before = inPreseason(st);
  if (coming) now = races.filter((r) => r.week === st.week + 1);
  let main = next ? press("own_race", next.series, "hq-go", [`Start ${raceTitle(next.race_type, next.gender)}`, arrow])
    : press("advance", "", "hq-go", [before ? "Start season" : last ? "End of season" : runsJob(st, "training") ? "Continue" : `Go to week ${st.week + 1}`, arrow]);
  if (canSkip(st) && !before && !(!next && last)) main = html`<div class="hq-go-row">${main}${press("skip_ahead", "", "hq-skip", ["Skip ahead", html`<span aria-hidden="true">\u00bb</span>`])}</div>`;
  // The event of the next race comes first
  const series = unique([...next ? [next.series] : [], ...SERIES.filter((s) => now.some((r) => r.series === s))]);
  return html`<header class="${cls("hq-week", series.includes(CHAMPS) && "is-champs")}">${series.map((s, i) => event(st, sortBy(now.filter((r) => r.series === s), (r) => r.race_no), i === 0 ? main : null, coming))}</header>`;
}
function event(st: Career, races: CalendarRace[], main: Html | null, coming: boolean): Html {
  const [info] = races, title = (eventName(info, st.season) ?? `${info.series} ${info.round}`) + (coming && !inPreseason(st) ? ", next week" : "");
  return html`<div class="${cls("hq-event", !main && "hq-event--second")}"><div class="hq-event__place"><div class="hq-event__venue">${info.venue}</div>
      <div class="hq-event__name"><span>${flag(info.country, main ? 15 : 12)}${title}</span>${main && countdown(st, info.series)}${main && !coming && info.series !== CHAMPS && st.peaks[st.nation] === info.round && html`<span class="hq-event__peak">Peak</span>`}${main && !inPreseason(st) && blockNow(st)}${main && isHost(st, info) && html`<span class="hq-event__peak is-home">Your World Cup</span>`}</div>${main && courseTraits(info.venue_id)}
      ${main}${eventGoals(st, info.series, info.round).map((g) => goalLine(g))}</div>${programme(st, races, coming)}</div>`;
}
/** The way to the championships, or the medals won there so far. */
function countdown(st: Career, series: Series): Html | false {
  const weeks = weeksToChamps(st);
  if (series === CHAMPS) {
    const [mine] = medalTable(seasonMedals(st).filter((m) => m.nation === st.nation));
    return !!mine && html`<span class="hq-event__medals">${[mine.gold, mine.silver, mine.bronze].map((n, i) => html`<span>${medalDot(i + 1)}${n}</span>`)}</span>`;
  }
  return weeks >= 1 && html`<span class="hq-event__until">${champsName(st.season)} in ${numberOf(weeks, "week")}</span>`;
}
/** The races of an event, one column per kind of race: how the player's team did, or that it's next. */
function programme(st: Career, races: CalendarRace[], coming: boolean): Html {
  const next = coming ? null : nextOwnRace(st, [races[0].series]), team = ownTeam(st);
  return html`<div class="hq-programme">${unique(races.map((r) => r.race_type)).map((type) => html`<div class="hq-race"><div class="hq-race__type">${raceLabel(type)}</div>
    ${races.filter((r) => r.race_type === type).map((r) => {
      const who = html`<span>${{ M: "Men", W: "Women", X: "Teams" }[r.gender]}</span>`, key = raceKey(raceInfo(r)), results = st.history.results[key];
      if (results) {
        const best = results.find((x) => x.nation === st.nation)?.rank;
        return press("open_race", key, "hq-race__line is-run", [who, html`<span class="${cls("hq-race__best", !!best && best <= 3 && `is-${medalClass(best)}`)}">${best ? ordinal(best) : "\u2013"}</span>`]);
      }
      return next && key === raceKey(next) ? press("own_race", r.series, "hq-race__line is-next", [who, html`<span class="hq-race__best">Next</span>`]) : canJump(st, r, team) ? press("jump_race", key, "hq-race__line is-later", [who, html`<span class="hq-race__best">Skip to</span>`]) : html`<div class="hq-race__line">${who}</div>`;
    })}</div>`)}</div>`;
}

// ---- Moments -----------------------------------------------------------------

/** An athlete, or a coach, with something to say, the player's two answers, then their reaction. */
function moment(st: Career): Html | false {
  const m = st.team_life.moment;
  if (!m || !st.world.athletes.some((a) => a.fullName === m.who && a.nation === st.nation)) return false;
  const coach = m.coach && st.staff[m.coach], name = (n: string, style = "") => html`${athlete(n, `hq-moment__name ${style}`, [n])}${peekDot(n)}${moodFace(getMood(st, n))}`;
  return html`<section class="${cls("hq-moment", m.reply && "is-answered")}" aria-live="polite">${picture({ face: m.who })}<div class="hq-moment__talk">
      ${coach && html`<div class="hq-moment__who is-coach">${flag(coach.nation, 13)}<span>${coach.name}</span><span class="coach__trait">${DEPARTMENTS[m.coach!]}</span></div>`}
      <div class="hq-moment__who">${name(m.who)}${m.other && name(m.other, "is-other")}</div><div class="hq-moment__text">\u201c${m.reply ?? m.text}\u201d</div></div>
    ${m.reply ? html`<div class="hq-moment__came"><div class="hq-moment__answer">${m.answer}</div>${m.did && effects(st, m.did, m.who)}</div>` : html`<div class="hq-moment__options">${m.options!.map((o, i) => press("moment_answer", i, "hq-moment__option", html`<b>${o.label}</b>${effects(st, o.effects, m.who)}`))}</div>`}</section>`;
}
on({ moment_answer: change((st, i) => answerMoment(st, +i)) });

// ---- Squad -------------------------------------------------------------------

function squad(st: Career): Html {
  const team = new Map(ownTeam(st).map((a) => [a.fullName, a])), gone = awayNow(st);
  if (!squadNames(st).length) return html`<div class="hq-none">Pick your squad in My Team</div>`;
  const row = (name: string) => {
    const a = team.get(name)!;
    return athlete(name, cls("hq-athlete", a.energy < TIRED_BELOW && (a.energy >= TIRED_BELOW / 2 ? "is-tired" : "is-spent")), [moodFace(a.mood), html`<span class="hq-athlete__name">${name}</span>`, peekDot(name), formArrow(a.form), setbackChip(a.setback),
      gone.includes(name) && html`<span class="setback setback--1">Away</span>`, html`<span class="hq-athlete__energy">${round(a.energy)}</span>`]);
  };
  return html`<div class="hq-squad__cols">${GENDERS.map((g) => html`<div><h3>${g === "M" ? "Men" : "Women"}</h3>${SQUAD_KEYS.map((key) => {
    const names = st.squads[g][key].filter((n) => team.has(n));
    return names.length > 0 && html`<div class="hq-squad__group">${SQUADS[key]}</div>${names.map(row)}`;
  })}</div>`)}</div>`;
}

// ---- Season ------------------------------------------------------------------

/** Whom the player's athletes want to beat, the hottest fight first. */
function rivals(st: Career): Html | false {
  const all = sortBy(Object.entries(st.rivals).filter(([, r]) => !r.respect), ([, r]) => -r.heat);
  return all.length > 0 && section("Rivals", html`${all.map(([name, r]) => duel(st, name, r))}`);
}
/** How the federation feels, and until when the contract runs. */
function federation(st: Career): Html {
  const trust = trustNow(st);
  return section("Federation", html`<button type="button" class="hq-job" data-do="career_tab" data-tab="Career">${moodFace(trust)}${trustBar(trust)}
    <span class="hq-job__until">${onWarning(st) ? html`<span class="is-warning">Final warning</span>` : `Contract to ${st.job.until}`}</span></button>`);
}
export const trustBar = (trust: number): Html => html`<div class="trust-bar" role="img" aria-label="Trust ${round(trust)} of 100"><span class="is-${trust < TRUST_WARN ? "low" : trust >= TRUST_STAR ? "high" : "fine"}" style="width:${round(trust)}%"></span></div>`;

/** Best of the overall standings, and the player's best athlete if further down. */
function standings(st: Career): Html | false {
  const medals = seasonMedals(st);
  if (champsOn(st) && medals.length) return section("Medals", medalTableView(medals, st.nation, 5));
  // Teams without World Cup places follow the IBU Cup, and the line they have to reach
  const LABEL = { world_cup: "World Cup", ibu_cup: "IBU Cup" }, series = (g: Gender) => ownSpots(st, g) > 0 ? "world_cup" : "ibu_cup", both = series("M") === series("W");
  const cols = GENDERS.flatMap((g) => {
    const all = st.standings[`${series(g)}_${g.toLowerCase()}`] ?? [], own = all.findIndex((s) => s.nation === st.nation && s.points > 0), spots = ownSpots(st, g);
    if (!all.length) return [];
    const limit = spots === 0 ? PROMOTION_PLACE : spots === 1 ? KEEP_PLACE : null, title = g === "M" ? "Men" : "Women";
    return [html`<div><h3>${title}${!both && `, ${LABEL[series(g)]}`}</h3>${all.filter((_, i) => i < 5 || i === own).map((s) => athlete(s.fullName, cls("hq-line", s.nation === st.nation && "is-mine"), [html`<span class="hq-line__place">${s.rank}</span>`, flag(s.nation, 12),
      html`<span class="hq-line__name">${withInitials(s.fullName, 12)}</span>`, html`<span class="hq-line__right">${s.points}</span>`]))}${limit && html`<div class="hq-spot"><span>World Cup spot</span><span>Top ${limit}</span></div>`}</div>`];
  });
  return cols.length > 0 && section(both ? `${LABEL[series("M")]} overall` : "Overall", html`<div class="hq-standings">${cols}</div>`);
}
/** Finishes of the player's athletes and teams this season. */
export const ownRanks = (st: Career, series: readonly string[] = SERIES.filter((s) => s !== JUNIOR)): number[] =>
  racesOf(st.history).filter((r) => series.includes(r.series)).flatMap((r) => r.results.filter((x) => x.nation === st.nation).map((x) => x.rank));
/** "2 wins, 7 podiums and 15 top 10s" */
function record(st: Career): Html | false {
  const ranks = ownRanks(st), n = (limit: number) => count(ranks, (r) => r <= limit);
  return ranks.length > 0 && html`<div class="hq-record">${numberOf(n(1), "win")}, ${numberOf(n(3), "podium")}, ${numberOf(n(10), "top 10")} this season</div>`;
}
/** What unhappy athletes want this week. Those who want the same share a line. */
function wishes(all: CheerLine[]): Html[] {
  const wish = (g: CheerLine) => `${g.label}${g.missed}`, state = (g: CheerLine) => g.done ? "reached" : g.missed ? "missed" : "";
  return [...groupBy(all, wish).values()].map((same) => same.length < 2 ? goalLine(same[0]) : html`<div class="${cls("goal goal--shared", same[0].missed && "is-missed")}"><div class="goal__text"><div class="goal__label">${same[0].label}</div>
    <div class="goal__faces">${same.map((g) => html`<button type="button" class="${cls("goal__who", g.done && "is-done")}" data-do="athlete" data-name="${g.from}" title="${g.from}" aria-label="${[g.from, state(g)].filter(Boolean).join(", ")}">${picture(g)}</button>`)}</div></div>${moodFace(90)}</div>`);
}
/** The last race: its podium and the player's best. */
function latest(st: Career): Html | false {
  const last = sortBy(st.history.races, (r) => r.week).at(-1);
  if (!last) return false;
  const results = st.history.results[last.key], own = results.findIndex((r) => r.nation === st.nation);
  return section(`${raceTitle(last.race_type, last.gender)}, ${venue(last.venue_id)?.name}`, press("open_race", last.key, "hq-latest", results.filter((_, i) => i < 3 || i === own).map((r) => (
    html`<span class="${cls("hq-line", r.nation === st.nation && "is-mine")}"><span class="hq-line__place">${r.rank}</span>${flag(r.nation, 12)}<span class="hq-line__name">${"fullName" in r ? nameWithPeek(r.fullName) : r.nation}</span><span class="hq-line__right">${r.gap}</span></span>`
  ))));
}
