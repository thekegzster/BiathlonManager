// The club's own page: the weekend, what there is to win, and who is after them.
import { courseTraits } from "../course.ts";
import { ordinal } from "../../core/util.ts";
import { raceTitle } from "../../race/formats.ts";
import { venue } from "../../race/venues.ts";
import { bestFirst, canUpgrade, clubOf, mine, overall, squadOf, wagesOf } from "../../ultimate/cards.ts";
import { LEAGUES, MOVES, STYLES, WAGE_LIMIT, WEEKENDS } from "../../ultimate/clubs.ts";
import { cupTie } from "../../ultimate/cup.ts";
import { goalNow } from "../../ultimate/goals.ts";
import { askFor, hostOf, leaving, nextSlot, placesOf, racesOn } from "../../ultimate/season.ts";
import type { Goal, Ultimate } from "../../ultimate/types.ts";
import { app, dialog } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { button, flag, medalClass, ratingBadge } from "../parts.ts";
import { athleteCard, contracts } from "./card.ts";
import { cupNight, cupNote } from "./cup.ts";
import { flow, money, reward, section } from "./shared.ts";
import { offerView } from "./trades.ts";

const goalRow = (g: Goal, now = "") => html`<div class="${cls("ult-goal", g.done && "is-done", g.failed && "is-failed")}" data-key="${g.id}"><span class="ult-goal__text">${g.text}</span><span class="ult-goal__now">${now}</span>${reward(g)}</div>`;

function weekend(st: Ultimate): Html {
  const v = venue(st.venues[st.weekend - 1])!, host = hostOf(st), next = nextSlot(st), home = host?.code === st.me;
  return html`<div class="hq-week"><div class="hq-event"><div><div class="hq-event__venue">${v.name}</div><div class="hq-event__name"><span>${LEAGUES[mine(st).league]}, weekend ${st.weekend} of ${WEEKENDS}</span></div>${courseTraits(v.venue_id)}
      ${host && html`<div class="${cls("ult-host", home && "is-home")}">${flag(host.code, 26)}<span>${home ? "Your own fans are here" : `Home of ${host.name}`}</span></div>`}
      ${next ? html`<button type="button" class="hq-go" data-do="ult_race">${raceTitle(next.type, next.gender)}<span>\u2192</span></button>` : html`<button type="button" class="hq-go" data-do="ult_weekend">Finish weekend<span>\u2192</span></button>`}
      ${next && html`<button type="button" class="ult-skip" data-do="ult_weekend">Simulate the weekend</button>`}</div>
    <div class="hq-programme">${racesOn(st.weekend).map((r) => {
      const run = st.races.find((x) => x.weekend === st.weekend && x.slot === r.slot), best = run && Math.min(...run.results.filter((x) => x.nation === st.me).map((x) => x.rank));
      return html`<div class="${cls("ult-race", r.slot === st.slot && "is-next")}"><span>${raceTitle(r.type, r.gender)}</span>${run && html`${flag(run.results[0].nation, 22)}<b class="hq-race__best is-${medalClass(best!)}">${best === Infinity ? "\u2013" : ordinal(best!)}</b>`}</div>`;
    })}</div></div></div>`;
}
function summer(st: Ultimate): Html {
  const p = st.past.at(-1)!, out = leaving(st), left = WAGE_LIMIT[p.moved === "up" ? "wc" : p.moved === "down" ? "ibu" : p.league] - wagesOf(st, st.me);
  return html`<div class="hq-week"><div class="hq-event"><div><div class="hq-event__venue">${p.moved === "up" ? "Promoted!" : p.moved === "down" ? "Relegated" : p.place === 1 ? "Champions!" : `Season ${p.season} is over`}</div><div class="hq-event__name"><span>${ordinal(p.place)} in the ${LEAGUES[p.league]} with ${p.points} points</span></div>
      <button type="button" class="hq-go" data-do="ult_next_season">Start season ${st.season + 1}<span>\u2192</span></button></div>
    <div class="ult-honours">${(["wc", "ibu"] as const).map((l) => html`<div>${flag(p.champions[l], 60)}<b>${clubOf(st, p.champions[l]).name}</b><span>${LEAGUES[l]} champions</span></div>`)}${p.cup?.winner && html`<div>${flag(p.cup.winner, 60)}<b>${clubOf(st, p.cup.winner).name}</b><span>Cup winners</span></div>`}${p.stars.map((n) => html`<div>${ratingBadge(overall(st, n))}<b>${n}</b><span>Best of the ${LEAGUES[p.league]}</span></div>`)}</div></div></div>
    ${out.length > 0 && html`<div class="ult-leaving"><h2>Contracts running out <span>${left > 0 ? html`Room for ${money(left)} more in wages` : "No room in the wages"}</span></h2><div class="ult-cards">${out.map((n) => html`<div class="ult-stay" data-key="${n}"><button type="button" class="ult-spot" data-do="ult_card" data-name="${n}" aria-label="${n}">${athleteCard(st, n)}</button><span class="ult-stay__name">${n}</span>${contracts(n, askFor(st, n), "ult_renew")}</div>`)}</div></div>`}`;
}
export function club(st: Ultimate): Html {
  const over = st.weekend > WEEKENDS, place = [...placesOf(st)], at = place.findIndex(([c]) => c === st.me), from = Math.max(0, Math.min(at - 3, place.length - 7)), rival = clubOf(st, st.rival), up = squadOf(st, st.me).filter((n) => canUpgrade(st.cards[n])), quote = st.report?.quote, tie = cupTie(st);
  const ahead = (st.table[st.me] ?? 0) - (st.table[st.rival] ?? 0);
  return html`<div class="hq ult-hq">${over ? summer(st) : tie ? cupNight(st, tie) : weekend(st)}<div class="hq__below"><div class="ult-main">
      ${st.debt && html`<div class="ult-debt">The club is in debt. If it stays that way, somebody will be sold.</div>`}
      ${up.length > 0 && section("Ready for an upgrade", html`<div class="ult-cards is-small">${bestFirst(st, up).map((n) => html`<button type="button" class="ult-spot" data-key="${n}" data-do="ult_card" data-name="${n}" aria-label="${n}">${athleteCard(st, n)}</button>`)}</div>`)}
      ${!over && section("This weekend", st.tasks.map((t) => goalRow(t)))}${section("This season", st.goals.map((g) => goalRow(g, over ? "" : goalNow(st, g).now)))}
      ${st.offers.length > 0 && section("Offers for you", html`<div class="ult-offers">${st.offers.map((o) => offerView(st, o))}</div>`)}</div>
    <div class="hq__side">${section(LEAGUES[mine(st).league], html`${place.slice(from, from + 7).map(([code, n]) => html`<button type="button" class="${cls("hq-line", code === st.me && "is-mine", mine(st).league === "ibu" && n === MOVES && "is-up-line")}" data-key="${code}" data-do="ult_open_tab" data-tab="League"><span class="hq-line__place">${n}</span>${flag(code, 20)}<span class="hq-line__name">${clubOf(st, code).name}</span><span class="hq-line__right">${st.table[code] ?? 0}</span></button>`)}`)}
      ${!over && cupNote(st)}${section("Your rival", html`<div class="ult-rival">${flag(rival.code, 52)}<div><b>${rival.name}</b><span>${rival.boss}, ${STYLES[rival.style].label.toLowerCase()}</span><span>${ahead === 0 ? "Level on points" : ahead > 0 ? `${ahead} points behind you` : `${-ahead} points ahead of you`}</span></div></div>${quote && html`<p class="ult-quote">\u201c${quote.text}\u201d</p>`}`)}
      ${st.news.length > 0 && section("Around the league", st.news.slice(0, 5).map((n) => html`<div class="ult-news">${n.club && flag(n.club, 18)}<span>${n.text}</span></div>`))}</div></div></div>`;
}
/** How the weekend went. */
export function showReport(st: Ultimate): void {
  const r = st.report!, sum = r.prize + r.home + r.goals - r.wages, line = (label: string, n: number) => html`<div><span>${label}</span>${flow(n)}</div>`, hot = r.hot.filter((n) => st.cards[n].club === st.me);
  app.modal = dialog(`${ordinal(r.place)} of the weekend`, html`<div class="ult-book">${line("Prize money", r.prize)}${r.home > 0 && line("Home crowd", r.home)}${r.goals > 0 && line("Goals", r.goals)}${line("Wages", -r.wages)}<div class="is-sum"><span>Together</span>${flow(sum)}</div></div>
    ${hot.length > 0 && html`<h3>In form next weekend</h3><div class="ult-cards is-small">${hot.map((n) => athleteCard(st, n))}</div>`}
    ${r.quote && html`<div class="ult-rival">${flag(r.quote.club, 40)}<div><b>${clubOf(st, r.quote.club).boss}</b><span>\u201c${r.quote.text}\u201d</span></div></div>`}`, button("Continue", "modal_close", "bm-btn--primary"), "menu-modal ult-report");
}
