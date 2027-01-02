// The decisions and news before a season, below the first event at HQ. Staff and money, and the
// season plan, have a screen of their own.
import { rivalPanel } from "./rival_teams.ts";
import { budgetLeft } from "../../career/budget.ts";
import { isUnseen, unknownLast } from "../../career/potential.ts";
import { hallOfFame } from "../../career/records.ts";
import { ownAthletes, squadOf } from "../../career/squads.ts";
import { freeCoaches, openJobs } from "../../career/staff.ts";
import type { Career, NewsAthlete } from "../../career/types.ts";
import { countryName } from "../../core/data.ts";
import { round, sortBy } from "../../core/util.ts";
import { type Html, html } from "../html.ts";
import { peekDot } from "../peek.ts";
import { mainSkills, overallBadge } from "../parts.ts";
import { planLink } from "./blocks.ts";
import { hostPanel } from "./hosting.ts";
import { coins, goalLine, line, nobody, numberOf, objectiveLine, panel } from "./shared.ts";
import { logo } from "./staff.ts";

export function preseason(st: Career): Html {
  const news = st.offseason!, goals = html`${panel("Goals", (st.goals ?? []).map((g) => goalLine(g)))}${challenges(st)}`;
  // A new career has no news yet
  if (news.first) return html`<div class="preseason">${hostPanel(st)}${planLink(st)}<div class="season-grid"><div>${staffLink(st)}${rivalPanel(st)}</div><div>${goals}</div></div></div>`;
  const famed = new Set(hallOfFame(st).map((h) => h.fullName)), all = new Map(st.world.athletes.map((a) => [a.fullName, a]));
  const aged = (who: NewsAthlete[]) => who.length ? who.map((a) => line(a.nation, famed.has(a.fullName) ? html`${a.fullName}<span class="globe-chip">Hall of Fame</span>` : a.fullName, `${a.age === null ? "" : `age ${a.age} \u00b7 `}${round(a.overall_rating)}`)) : nobody();
  const juniors = news.juniors.map((j) => {
    const a = all.get(j.fullName);
    return html`<div class="junior"><div class="junior__name">${j.fullName}${j.age !== null && html`<span class="junior__age">${j.age}</span>`}${a && peekDot(j.fullName)}</div>
      ${a && !isUnseen(st, j.fullName) && mainSkills(a)}${overallBadge(st, j.fullName, j.overall_rating)}</div>`;
  });
  const places = news.places ?? [], moves = news.moves.filter((m) => m.nation !== st.nation || !places.some((p) => p.gender === m.gender));
  return html`<div class="preseason">${hostPanel(st)}${planLink(st)}<div class="season-grid"><div>${staffLink(st)}${rivalPanel(st)}${panel("New Athletes", juniors.length ? juniors : nobody())}</div>
    <div>${goals}${places.length + moves.length > 0 && panel("World Cup Spots", places.map((p) => line(st.nation, `${countryName(st.nation)} ${p.gender === "M" ? "men" : "women"}`, html`${p.now !== p.was && html`<span class="move is-${p.now > p.was ? "up" : "down"}">${p.was} \u2192 </span>`}<b>${p.now}</b>`, true)), moves.map((m) => line(m.nation, `${countryName(m.nation)} ${m.gender === "M" ? "men" : "women"}`, html`<span class="move is-${m.up ? "up" : "down"}">${m.up ? "\u2191 World Cup" : "\u2193 IBU Cup"}</span>`, m.nation === st.nation)))}
      ${panel("Retired From Your Team", aged(news.retired))}${panel("Retired Stars", aged(news.stars.slice(0, 8)))}</div></div></div>`;
}
/** The challenges of the World Cup team, or of the best there are. */
function challenges(st: Career): Html | false {
  const wc = squadOf(st, "wc"), team = sortBy(unknownLast(st, ownAthletes(st)), (a) => wc.includes(a.fullName) ? 0 : 1);
  const goals = team.flatMap((a) => st.objectives[a.fullName]?.find((g) => g.level === "challenge") ?? []);
  return goals.length > 0 && panel("Challenges", goals.slice(0, Math.max(6, wc.length)).map((g) => objectiveLine(g, true)));
}

// ---- Staff and money ---------------------------------------------------------

/** What waits on the Staff screen. */
function staffLink(st: Career): Html {
  const open = openJobs(st).length, free = freeCoaches(st).length;
  return html`<button type="button" class="season-panel staff-link" data-do="career_tab" data-tab="Staff">${st.sponsor && logo(st.sponsor.brand)}<span class="staff-link__text"><b>Staff &amp; Budget</b>${open > 0 && html`<span class="is-warning">${numberOf(open, "open job")}</span>`}${free > 0 && html`<span class="is-warning">${free === 1 ? "A coach has" : "Coaches have"} free places</span>`}</span>${coins(budgetLeft(st))}<span class="staff-link__go">\u2192</span></button>`;
}
