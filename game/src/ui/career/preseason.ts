// The decisions and news before a season, below the first event at HQ, and when the team should
// peak. Staff and money have a screen of their own.
import { rivalPanel } from "./rival_teams.ts";
import { budgetLeft } from "../../career/budget.ts";
import { CHAMPS, champsName, seasonWeeks } from "../../career/calendar.ts";
import { choosePeak, peakCurve } from "../../career/peaks.ts";
import { isUnseen } from "../../career/potential.ts";
import { hallOfFame } from "../../career/records.ts";
import { GENDERS, ownAthletes, ownSpots, squadOf } from "../../career/squads.ts";
import { openJobs } from "../../career/staff.ts";
import type { Career, NewsAthlete } from "../../career/types.ts";
import { clamp, groupBy, range, round, sortBy, unique } from "../../core/util.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { peekDot } from "../peek.ts";
import { flag, mainSkills, overallBadge } from "../parts.ts";
import { hostPanel } from "./hosting.ts";
import { change, coins, goalLine, line, nobody, numberOf, objectiveLine, panel } from "./shared.ts";
import { logo } from "./staff.ts";

export function preseason(st: Career): Html {
  const news = st.offseason!, goals = html`${panel("Goals", (st.goals ?? []).map((g) => goalLine(g)))}${challenges(st)}`;
  // A new career has no news yet
  if (news.first) return html`<div class="preseason">${hostPanel(st)}${peaks(st)}<div class="season-grid"><div>${staffLink(st)}</div><div>${goals}</div></div></div>`;
  const famed = new Set(hallOfFame(st).map((h) => h.fullName)), all = new Map(st.world.athletes.map((a) => [a.fullName, a]));
  const aged = (who: NewsAthlete[]) => who.length ? who.map((a) => line(a.nation, famed.has(a.fullName) ? html`${a.fullName}<span class="globe-chip">Hall of Fame</span>` : a.fullName, `${a.age === null ? "" : `age ${a.age} \u00b7 `}${round(a.overall_rating)}`)) : nobody();
  const juniors = news.juniors.map((j) => {
    const a = all.get(j.fullName);
    return html`<div class="junior"><div class="junior__name">${j.fullName}${j.age !== null && html`<span class="junior__age">${j.age}</span>`}${a && peekDot(j.fullName)}</div>
      ${a && !isUnseen(st, j.fullName) && mainSkills(a)}${overallBadge(st, j.fullName, j.overall_rating)}</div>`;
  });
  return html`<div class="preseason">${hostPanel(st)}${peaks(st)}<div class="season-grid"><div>${staffLink(st)}${rivalPanel(st)}${panel("New Athletes", juniors.length ? juniors : nobody())}</div>
    <div>${goals}${news.moves.length > 0 && panel("World Cup Spots", news.moves.map((m) => line(m.nation, `${m.nation} ${m.gender === "M" ? "men" : "women"}`, html`<span class="move is-${m.up ? "up" : "down"}">${m.up ? "\u2191 World Cup" : "\u2193 IBU Cup"}</span>`, m.nation === st.nation)))}
      ${panel("Retired From Your Team", aged(news.retired))}${panel("Retired Stars", aged(news.stars.slice(0, 8)))}</div></div></div>`;
}
/** The challenges of the World Cup team, or of the best there are. */
function challenges(st: Career): Html | false {
  const wc = squadOf(st, "wc"), team = sortBy(ownAthletes(st), (a) => wc.includes(a.fullName) ? 0 : 1, (a) => -a.overall_rating);
  const goals = team.flatMap((a) => st.objectives[a.fullName]?.find((g) => g.level === "challenge") ?? []);
  return goals.length > 0 && panel("Challenges", goals.slice(0, Math.max(6, wc.length)).map((g) => objectiveLine(g, true)));
}

// ---- Staff and money ---------------------------------------------------------

/** What waits on the Staff screen. */
function staffLink(st: Career): Html {
  const open = openJobs(st).length;
  return html`<button type="button" class="season-panel staff-link" data-do="career_tab" data-tab="Staff">${st.sponsor && logo(st.sponsor.brand)}<span class="staff-link__text"><b>Staff &amp; Budget</b>${open > 0 && html`<span class="is-warning">${numberOf(open, "open job")}</span>`}</span>${coins(budgetLeft(st))}<span class="staff-link__go">\u2192</span></button>`;
}

// ---- Peak form ---------------------------------------------------------------

/** A smooth line through the points (x evenly spaced). */
export function smooth(ys: number[], x: (i: number) => number, y: (v: number) => number): string {
  const at = (i: number) => ys[clamp(i, 0, ys.length - 1)], points: string[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    for (let k = 0; k < 10; k++) {
      const t = k / 10, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
      points.push(`${round(x(i + t), 2)},${round(y(v), 2)}`);
    }
  }
  return `M0,${round(y(ys[0]), 2)} L${points.join(" L")} L${round(x(ys.length - 1), 2)},${round(y(ys.at(-1)!), 2)} L100,${round(y(ys.at(-1)!), 2)}`;
}
/** The season week by week, with the team's form above it. The championships are always a peak, and the player picks one more venue. */
function peaks(st: Career): Html {
  const weeks = seasonWeeks(st), peak = st.peaks[st.nation];
  // Teams without World Cup places go to the IBU Cup venues
  const series = GENDERS.some((g) => ownSpots(st, g) > 0) ? "World Cup" : "IBU Cup", stops = sortBy([...groupBy(st.calendar.races.filter((r) => r.series === series || r.series === CHAMPS), (r) => `${r.series}|${r.round}`).values()], (r) => Math.min(...r.map((x) => x.week)));
  return panel("Peak Form", html`<div class="peaks" style="--weeks:${weeks}"><svg class="peaks__curve" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><path d="${smooth(peakCurve(st, peak), (i) => 100 * (i + 0.5) / weeks, (v) => 27 - 5.5 * v)}"/></svg>
    ${stops.map((races) => {
      const [r] = races, champs = r.series === CHAMPS, picked = champs || r.round === peak, at = unique(races.map((x) => x.week));
      return html`<button type="button" class="${cls("peaks__stop", picked && "is-picked", champs && "is-champs")}" style="grid-column:${Math.min(...at)} / ${Math.max(...at) + 1}" ${champs && html`disabled`} aria-pressed="${String(picked)}" data-do="peak_pick" data-value="${r.round}">
        ${flag(r.country, 14)}<span>${champs ? champsName(st.season) : r.venue}</span></button>`;
    })}</div>`);
}
on({ peak_pick: change((st, r) => { if (st.offseason && !st.offseason.team) choosePeak(st, +r); }) });
