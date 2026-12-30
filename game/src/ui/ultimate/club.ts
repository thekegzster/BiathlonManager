// The club's own page: the weekend, what there is to win, and who is after them.
import { ordinal } from "../../core/util.ts";
import { baseOf, bestFirst, canUpgrade, clubOf, mine, overall, SKILLS, squadOf, UPGRADES } from "../../ultimate/cards.ts";
import { LEAGUES, STYLES, WEEKENDS } from "../../ultimate/clubs.ts";
import { cupOf, placesOf, stageOf } from "../../ultimate/cup.ts";
import { goalNow } from "../../ultimate/goals.ts";
import { lotsForMe } from "../../ultimate/market.ts";
import { starsNext } from "../../ultimate/stars.ts";
import { lastYear, talksOpen, talkState, wants } from "../../ultimate/talks.ts";
import type { Goal, Ultimate } from "../../ultimate/types.ts";
import { app, dialog } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { button, flag, ratingBadge } from "../parts.ts";
import { athleteCard } from "./card.ts";
import { groupBox, weekend, whatNext } from "./cup.ts";
import { labReport } from "./lab.ts";
import { allStars, starPodiums } from "./stars.ts";
import { flow, money, plural, reward, section } from "./shared.ts";
import { offerView } from "./trades.ts";

const goalRow = (g: Goal, now = "") => html`<div class="${cls("ult-goal", g.done && "is-done", g.failed && "is-failed")}" data-key="${g.id}"><span class="ult-goal__text">${g.text}</span><span class="ult-goal__now">${now}</span>${reward(g)}</div>`;

const ENDED: Record<string, string> = { Winner: "Champions!", Final: "Second in the final", Third: "Third place", Fourth: "Fourth place", "Quarter-final": "Out in the quarter-finals", Groups: "Out after the groups" };
function summer(st: Ultimate): Html {
  const p = st.past.at(-1)!, m = st.market!, lots = lotsForMe(st), own = lots.filter((n) => m.lots[n].from === st.me).length, open = m.round < 3;
  return html`<div class="hq-week"><div class="hq-event"><div><div class="hq-event__venue">${p.moved === "up" ? "Promoted!" : p.moved === "down" ? "Relegated" : ENDED[p.cup?.run ?? ""] ?? `Season ${p.season} is over`}</div><div class="hq-event__name"><span>${ordinal(p.place)} in the ${LEAGUES[p.league]}</span></div>
      ${open ? html`<p class="cup-goal">${m.keep ? "All contracts of your first team end now. Choose who stays, then see who else would like to join you." : html`${own ? `${plural(own, "contract")} of yours ran out. ` : ""}${plural(lots.length - own, "athlete")} from other clubs would like to join you.`}</p><button type="button" class="hq-go" data-do="ult_open_tab" data-tab="Auction">${m.keep ? "Choose who stays" : "To the auction"}<span>\u2192</span></button><button type="button" class="ult-skip" data-do="ult_next_season">Start season ${st.season + 1}</button>`
        : html`<button type="button" class="hq-go" data-do="ult_next_season">Start season ${st.season + 1}<span>\u2192</span></button>`}</div>
    <div class="ult-honours">${(["wc", "ibu"] as const).map((l) => html`<div>${flag(p.champions[l], 60)}<b>${clubOf(st, p.champions[l]).name}</b><span>${LEAGUES[l]} champions</span></div>`)}${p.stars.map((n) => html`<div>${ratingBadge(overall(st, n))}<b>${n}</b><span>Best of the ${LEAGUES[p.league]}</span></div>`)}</div></div></div>`;
}
/** Athletes who have earned something: what they get better at is up to the player. */
const upgrades = (names: string[], st: Ultimate) => section("Ready for an upgrade", html`<div class="ult-cards is-small">${names.map((n) => html`<div class="ult-up" data-key="${n}"><button type="button" class="ult-spot" data-do="ult_card" data-name="${n}" aria-label="${n}">${athleteCard(st, n)}</button>${upgradeChoices(n)}</div>`)}</div>`);
export const upgradeChoices = (name: string): Html => html`<div class="ult-choices is-upgrade">${SKILLS.map((u) => html`<button type="button" class="ult-choice" data-do="ult_upgrade" data-name="${name}" data-what="${u}"><b>+${UPGRADES[u].by}</b>${{ ski: "Ski", prone: "Prone", stand: "Stand", speed: "Speed" }[u]}</button>`)}</div>`;
export function club(st: Ultimate): Html {
  const over = st.weekend > WEEKENDS, rival = clubOf(st, st.rival), up = squadOf(st, st.me).filter((n) => canUpgrade(st.cards[n])), quote = st.report?.quote, place = placesOf(st), cup = cupOf(st, mine(st).league), all = [...place], at = place.get(st.me)! - 1, from = Math.max(0, Math.min(at - 3, all.length - 7));
  const same = clubOf(st, st.rival).league === mine(st).league, stage = stageOf(st.weekend);
  return html`<div class="hq ult-hq">${over ? summer(st) : starsNext(st) ? allStars(st) : weekend(st)}<div class="hq__below"><div class="ult-main">
      ${st.debt && html`<div class="ult-debt">The club is in debt. If it stays that way, somebody will be sold.</div>`}
      ${up.length > 0 && upgrades(bestFirst(st, up), st)}
      ${contractTalks(st)}${!over && st.tasks.length > 0 && section("This weekend", st.tasks.map((t) => goalRow(t)))}${section("This season", st.goals.map((g) => goalRow(g, over ? "" : goalNow(st, g).now)))}
      ${st.offers.length > 0 && section("Offers for you", html`<div class="ult-offers">${st.offers.map((o) => offerView(st, o))}</div>`)}</div>
    <div class="hq__side">${starPodiums(st)}${!cup || over ? section(over ? LEAGUES[mine(st).league] : "Seeding", html`${all.slice(from, from + 7).map(([code, n]) => html`<button type="button" class="${cls("hq-line", code === st.me && "is-mine")}" data-key="${code}" data-do="league_open" data-view="Cup"><span class="hq-line__place">${n}</span>${flag(code, 20)}<span class="hq-line__name">${clubOf(st, code).name}</span><span class="hq-line__right">${over ? "" : st.table[code] ?? 0}</span></button>`)}`)
        : stage === 1 && html`<div class="hq-section cup-groups is-side">${cup.groups.flatMap((g, i) => g.includes(st.me) ? [] : [groupBox(st, cup, i)])}</div>`}
      ${section("Your rival", html`<div class="ult-rival">${flag(rival.code, 52)}<div><b>${rival.name}</b><span>${rival.boss}, ${STYLES[rival.style].label.toLowerCase()}</span>${same && html`<span>${ordinal(place.get(rival.code)!)} now, you are ${ordinal(place.get(st.me)!)}</span>`}</div></div>${quote && html`<p class="ult-quote">\u201c${quote.text}\u201d</p>`}`)}
      ${st.news.length > 0 && section("Around the league", st.news.slice(0, 5).map((n) => html`<div class="ult-news">${n.club && flag(n.club, 18)}<span>${n.text}</span></div>`))}</div></div></div>`;
}
/** Whose contract runs out, and what they want. */
function contractTalks(st: Ultimate): Html | false {
  const names = talksOpen(st) ? lastYear(st) : [];
  return names.length > 0 && section("Last season of their contract", html`<div class="talk-list">${names.map((n) => { const over = talkState(st, n) === "over"; return html`<button type="button" class="${cls("ult-row", over && "is-over")}" data-key="${n}" data-do="ult_card" data-name="${n}">${ratingBadge(overall(st, n))}${flag(baseOf(st, n).nation, 12)}<span class="ult-row__name">${n}</span>${over ? html`<span>Waits for the auction</span>` : html`<span>Asks for</span>${money(wants(st, n))}`}</button>`; })}</div>`);
}
/** How the weekend went. */
export function showReport(st: Ultimate): void {
  const r = st.report!, sum = (r.base ?? 0) + r.prize + r.home + r.goals - r.wages, line = (label: string, n: number) => html`<div><span>${label}</span>${flow(n)}</div>`, hot = r.hot.filter((n) => st.cards[n].club === st.me);
  app.modal = dialog(r.headline ?? `${ordinal(r.place)} of the weekend`, html`${whatNext(st)}<div class="ult-book">${line("Sponsors", r.base ?? 0)}${r.prize > 0 && line("Prize money", r.prize)}${r.home > 0 && line("Home crowd", r.home)}${r.goals > 0 && line("Goals", r.goals)}${line("Wages", -r.wages)}<div class="is-sum"><span>Together</span>${flow(sum)}</div></div>
    ${labReport(st)}${hot.length > 0 && html`<h3>In form next weekend</h3><div class="ult-cards is-small">${hot.map((n) => athleteCard(st, n))}</div>`}
    ${r.quote && html`<div class="ult-rival">${flag(r.quote.club, 40)}<div><b>${clubOf(st, r.quote.club).boss}</b><span>\u201c${r.quote.text}\u201d</span></div></div>`}`, button("Continue", "modal_close", "bm-btn--primary"), "menu-modal ult-report");
}
