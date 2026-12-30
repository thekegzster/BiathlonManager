// The league: tables of the clubs and athletes, and every result of the season.
import { sortBy, unique } from "../../core/util.ts";
import { raceTitle } from "../../race/formats.ts";
import { venue } from "../../race/venues.ts";
import { baseOf, clubOf, mine, overall } from "../../ultimate/cards.ts";
import { LEAGUES, MOVES, STYLES } from "../../ultimate/clubs.ts";
import { MILESTONES, ranking } from "../../ultimate/goals.ts";
import { inKnockout, placesOf, racesOn, runOf, STAGES, stageOf } from "../../ultimate/cup.ts";
import { hostOf } from "../../ultimate/season.ts";
import type { League, Raced, Ultimate } from "../../ultimate/types.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, ratingBadge, table, textTabs } from "../parts.ts";
import { podium, resultsTable } from "../results.ts";
import { cupTab } from "./cup.ts";
import { flow, openTab, reward } from "./shared.ts";

const VIEWS = ["Cup", "Clubs", "Men", "Women", "Results", "Season"] as const;
const look = { league: "" as League | "", view: "Cup" as typeof VIEWS[number], race: "" };
const keyOf = (r: { weekend: number; slot: number }) => `${r.weekend}-${r.slot}`;

function clubs(st: Ultimate, l: League): Html {
  const place = placesOf(st, l), all = [...place];
  return table(["", "", "Club", "Style", "Seeding points", ""], all.map(([code, n]) => { const c = clubOf(st, code); return { cells: [n, flag(code, 24), html`<b>${c.name}</b>${code === st.rival && html` <span class="ult-tag">Rival</span>`}`, code === st.me ? "" : STYLES[c.style].label, st.table[code] ?? 0, inKnockout(st.weekend) ? runOf(st, code) : ""], highlight: code === st.me, style: cls(l === "ibu" && n === MOVES && "is-up-line", l === "wc" && n === all.length - MOVES && "is-down-line"), more: html`data-key="${code}"` }; }), "ult-table");
}
const people = (st: Ultimate, l: League, g: "M" | "W") => {
  const rows = ranking(st, g, l).slice(0, 60);
  return rows.length ? table(["", "", "Name", "", "Fastest legs", "Top 3", "Points"], rows.map((r) => ({ cells: [r.place, flag(st.cards[r.name].club ?? st.market?.lots[r.name]?.from ?? "", 22), html`${flag(baseOf(st, r.name).nation, 12)} ${r.name}`, ratingBadge(overall(st, r.name)), r.wins || "", r.podiums || "", r.points], highlight: st.cards[r.name].club === st.me, style: "is-link", more: html`data-key="${r.name}" data-do="ult_card" data-name="${r.name}"` })), "ult-table") : html`<p class="hq-none">No races yet</p>`;
};
function results(st: Ultimate, l: League): Html {
  const races = sortBy(l === mine(st).league ? st.races : st.elsewhere, (r) => -r.weekend, (r) => -r.slot), shown = races.find((r) => keyOf(r) === look.race) ?? races[0];
  if (!shown) return html`<p class="hq-none">No races yet</p>`;
  return html`<div class="ult-results"><div class="ult-results__list">${unique(races.map((r) => r.weekend)).map((w) => html`<h3>${STAGES[stageOf(w)]}</h3>${races.filter((r) => r.weekend === w).map((r) => raceLine(st, r, r === shown))}`)}</div>
    <div><h2>${raceTitle(shown.type, shown.gender)}</h2>${podium(shown.results, st.me)}${shown.results.length > 3 && resultsTable(shown.results, st.me)}</div></div>`;
}
const raceLine = (st: Ultimate, r: Raced, open: boolean) => html`<button type="button" class="${cls("ult-row", open && "is-chosen")}" data-key="${keyOf(r)}" data-do="league_race" data-race="${keyOf(r)}"><span class="ult-row__name">${raceTitle(r.type, r.gender)}</span>${flag(r.results[0].nation, 18)}${Math.min(...r.results.filter((x) => x.nation === st.me).map((x) => x.rank)) <= 3 && html`<span class="ult-tag">Podium</span>`}</button>`;
const season = (st: Ultimate) => html`<div class="ult-season">${st.venues.map((id, i) => {
  const v = venue(id)!, host = hostOf(st, i + 1);
  return html`<div class="${cls("ult-week", i + 1 === st.weekend && "is-now", i + 1 < st.weekend && "is-past")}"><span class="ult-week__no">${i + 1}</span>${host && flag(host.code, 34)}<div><b>${STAGES[stageOf(i + 1)]}</b><span>${v.name}. ${host?.code === st.me ? "Your home" : host && `Home of ${host.name}`}</span></div><span class="ult-week__races">${racesOn(i + 1).map((r) => raceTitle(r.type, r.gender)).join(", ")}</span></div>`;
})}</div>`;
export function league(st: Ultimate): Html {
  const l = look.league || mine(st).league;
  return html`<div class="ult-league">${textTabs(["wc", "ibu"], l, "league_pick", "ult-tabs is-big", LEAGUES)}${textTabs(VIEWS, look.view, "league_view", "ult-tabs")}
    ${look.view === "Clubs" ? clubs(st, l) : look.view === "Results" ? results(st, l) : look.view === "Season" ? season(st) : look.view === "Cup" ? cupTab(st, l) : people(st, l, look.view === "Men" ? "M" : "W")}</div>`;
}
on({
  league_pick(_, el) { look.league = (el as HTMLInputElement).value as League; look.race = ""; },
  league_view(_, el) { look.view = (el as HTMLInputElement).value as typeof look.view; },
  league_race({ race }) { look.race = race; },
  league_open({ view }) { look.league = ""; look.view = view as typeof look.view; openTab("League"); },
});
export const forgetLeague = (): void => { Object.assign(look, { league: "", view: "Cup", race: "" }); };

const BOOK: Record<string, string> = { sponsors: "Sponsors and fans", prizes: "Prizes", goals: "Goals", sales: "Sold cards", trades: "Trades", auction: "Auction", wages: "Wages", packs: "Packs and tryouts", releases: "Releases" };
export function history(st: Ultimate): Html {
  const stars = sortBy(Object.values(st.totals), (l) => -l.points).slice(0, 10), lines = Object.entries(BOOK).filter(([k]) => st.book[k]);
  return html`<div class="ult-history"><div><h2 class="ult-title">Milestones</h2>${MILESTONES.map((m) => html`<div class="${cls("ult-goal", st.milestones.includes(m.id) && "is-done")}"><span class="ult-goal__text">${m.text}</span>${reward(m)}</div>`)}</div>
    <div><h2 class="ult-title">Seasons</h2>${st.past.length ? table(["Season", "League", "Place", "Knockout", "Best athlete", ""], [...st.past].reverse().map((p) => ({ cells: [p.season, LEAGUES[p.league], p.place, p.cup?.run ?? "", p.best, p.moved === "up" ? "Promoted" : p.moved === "down" ? "Relegated" : ""] })), "ult-table") : html`<p class="hq-none">Your first season</p>`}
      <h2 class="ult-title">Best athletes of the club</h2>${stars.length ? table(["Name", "Points", "Fastest legs", "Top 3"], stars.map((l) => ({ cells: [l.name, l.points, l.wins, l.podiums] })), "ult-table ult-stars") : html`<p class="hq-none">Nobody has raced yet</p>`}
      ${!!st.starWins?.length && html`<h2 class="ult-title">All-star races</h2>${table(["Season", "", "Winner", "Club"], [...st.starWins].reverse().slice(0, 12).map((w) => ({ cells: [w.season, w.gender === "M" ? "Men" : "Women", w.name, html`${flag(w.club, 20)} ${clubOf(st, w.club).name}`] })), "ult-table")}`}
      <h2 class="ult-title">Coins this season</h2><div class="ult-book">${lines.map(([k, label]) => html`<div><span>${label}</span>${flow(st.book[k])}</div>`)}${!lines.length && html`<p class="hq-none">Nothing yet</p>`}</div></div></div>`;
}
