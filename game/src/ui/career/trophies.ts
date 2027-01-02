// The Career tab: what the player has won, the record book and the hall of fame.
import { unknownLast } from "../../career/potential.ts";
import { careerRecord } from "../../career/job.ts";
import { BOOK_START, hallOfFame, RECORD_KINDS, recordBook, recordList, RECORDS, recordText } from "../../career/records.ts";
import type { Career, NewRecord, SeasonRecord } from "../../career/types.ts";
import { countryName } from "../../core/data.ts";
import { ordinal, sortBy } from "../../core/util.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, overallBadge, tabs, textTabs } from "../parts.ts";
import { medalDot, numberOf, picture, section, thousands } from "./shared.ts";
import { trophyRoom } from "./trophy_room.ts";

const view = { tab: "Your Career", gender: "Men", scope: "World" };
export function trophies(st: Career): Html {
  const body = { "Your Career": yourCareer, "Record Book": book, "Hall of Fame": hall }[view.tab]!;
  return html`<div class="career-page"><div class="tabbable">${tabs(["Your Career", "Record Book", "Hall of Fame"], view.tab, "trophy_tab")}<div class="tab-content"><div class="tab-pane active" data-key="${view.tab}">${body(st)}</div></div></div></div>`;
}
on({
  trophy_tab({ tab }) { view.tab = tab; },
  book_gender(_, el) { view.gender = (el as HTMLInputElement).value; },
  book_scope(_, el) { view.scope = (el as HTMLInputElement).value; },
});

// ---- The player's career -----------------------------------------------------

const won = (medals: number[]) => medals.map((n, i) => n > 0 && html`<span>${medalDot(i + 1)}${n}</span>`);
function yourCareer(st: Career): Html {
  const record = careerRecord(st);
  return html`<div class="trophies">${trophyRoom(st, record)}<div class="trophies__cols">${section("Seasons", record.length ? [...record].reverse().map(seasonRow) : html`<div class="hq-none">Your first season is ahead</div>`)}<div>${discovered(st)}</div></div></div>`;
}
/** One season: where, how it went, and the best athlete. */
function seasonRow(r: SeasonRecord): Html {
  const [best] = sortBy(r.athletes, (a) => a.place ?? Infinity);
  return html`<div class="past">${flag(r.nation, 18)}<span class="past__year">${r.season}</span><span class="past__best">${best?.place != null && html`${best.fullName}<span>${ordinal(best.place)}</span>`}</span><span class="past__medals">${won(r.medals)}</span>
    <span class="past__wins">${numberOf(r.wins, "win")}</span><span class="past__goals">${!r.running && r.goals[1] > 0 && `${r.goals[0]} / ${r.goals[1]} goals`}</span></div>`;
}
/** Juniors the player discovered, and what became of them. */
function discovered(st: Career): Html | false {
  const now = new Map(st.world.athletes.map((a) => [a.fullName, a.overall_rating])), rows = unknownLast(st, st.found.map((f) => ({ ...f, overall_rating: now.get(f.fullName) ?? 0 }))).slice(0, 10);
  return rows.length > 0 && section("Discovered", rows.map((f) => html`<div class="legend">${flag(f.nation, 13)}<span class="legend__name">${f.fullName}</span><span class="legend__n">${f.season}</span>${now.has(f.fullName) ? overallBadge(st, f.fullName, now.get(f.fullName)!) : html`<span class="legend__n">Stopped</span>`}</div>`));
}

// ---- The record book and the hall of fame ----------------------------------------

/** Not every nation of the past has a flag here. */
const PAST = new Set(["RUS", "BLR", "ROC", "SCG", "TCH", "URS", "GDR", "FRG", "EUN", "YUG"]);
const bookFlag = (nation: string, height = 14) => PAST.has(nation) ? html`<span class="book__code">${nation}</span>` : flag(nation, height);
const since = html`<div class="book__since">Since ${BOOK_START}</div>`;
const brokenLine = (r: NewRecord) => html`<div class="legend">${picture({ face: r.name })}<div class="legend__name">${r.name}<div class="legend__n">${recordText(r)}</div></div><span class="legend__n">${r.season}</span></div>`;
function book(st: Career): Html {
  const g = view.gender === "Men" ? "M" : "W", nation = view.scope === "World" ? null : st.nation, all = recordBook(st), news = st.records.filter((r) => r.gender === g && (!nation || r.nation === nation));
  return html`<div class="book-tabs">${textTabs(["Men", "Women"], view.gender, "book_gender")}${textTabs(["World", st.nation], nation ?? "World", "book_scope", "", { [st.nation]: countryName(st.nation) })}</div><div><div class="book">${RECORD_KINDS.map((what) => {
    const rows = recordList(all, what, g, nation);
    return section(RECORDS[what], rows.length ? rows.map((r) => {
      const style = cls("book__line", r.active && "is-active", r.nation === st.nation && "is-mine"), inside = html`<span class="book__place">${r.place}</span>${bookFlag(r.nation)}<span class="book__name">${r.fullName}</span><span class="book__value">${thousands(r.value)}</span>`;
      return r.active ? html`<button type="button" class="${style}" data-do="athlete" data-name="${r.fullName}">${inside}</button>` : html`<div class="${style}">${inside}</div>`;
    }) : html`<div class="hq-none">Nobody yet</div>`);
  })}</div>${news.length > 0 && section("Broken Records", [...news].reverse().slice(0, 8).map(brokenLine), "book-news")}${since}</div>`;
}
const hall = (st: Career): Html => html`<div><div class="hall">${hallOfFame(st).map((h) => html`<div class="${cls("hall__card", h.own && "is-own")}"><div class="hall__top">${bookFlag(h.nation, 18)}<span class="hall__years">${h.first <= BOOK_START ? `until ${h.last}` : `${h.first}\u2013${h.last}`}</span></div>
  <div class="hall__name">${h.fullName}</div><div class="hall__won"><span>${numberOf(h.wins, "win")}</span>${won([h.gold, h.silver, h.bronze])}</div></div>`)}</div>${since}</div>`;
export const recordNews = (r: NewRecord): Html => html`<div class="goal goal--news">${picture({ face: r.name })}<div class="goal__text"><div class="goal__from">${r.name}</div><div class="goal__label">${recordText(r)}</div></div></div>`;
