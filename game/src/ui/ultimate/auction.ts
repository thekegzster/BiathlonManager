// The summer auction: marking who to bid for, then one lot after the other.
import { shortName } from "./names.ts";
import { count, sortBy } from "../../core/util.ts";
import { askOf, baseOf, clubOf, overall, squadOf, wageDeal, wageLimit, wagesOf } from "../../ultimate/cards.ts";
import { SQUAD } from "../../ultimate/clubs.ts";
import { answer, bid, cantKeep, cantTake, keepTeam, keepWages, lotsForMe, nextBid, pass, runOn, signFor, stayers, stepOf, stillIn } from "../../ultimate/market.ts";
import { isLegend, yearsOf } from "../../ultimate/retired.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { afterRender, app, notify, on, render, ultimate } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { because, button, fitName, flag, ratingBadge } from "../parts.ts";
import { save } from "../saves.ts";
import { play } from "../sound.ts";
import { athleteCard, contracts } from "./card.ts";
import { change, money, plural, settle } from "./shared.ts";

const THINKING = 850; // until another club answers
const sums = (st: Ultimate): Html => html`<div class="ult-sums auction__sums"><div>${money(st.coins)}</div><div><b>${wagesOf(st, st.me)}</b> / ${wageLimit(st)} in wages</div>${(["M", "W"] as const).map((g) => html`<div><b>${squadOf(st, st.me, g).length}</b> / ${SQUAD.most} ${g === "M" ? "men" : "women"}</div>`)}</div>`;

const lot = (st: Ultimate, n: string): Html => {
  const { from, start } = st.market!.lots[n], on = st.market!.marked.includes(n);
  return html`<div class="${cls("ult-row", on && "is-chosen", from === st.me && "is-own", isLegend(n) && "is-legend")}" data-key="${n}"><button type="button" class="ult-row__main" aria-pressed="${String(on)}" data-do="auction_mark" data-name="${n}"><span class="auction__tick" aria-hidden="true"></span>${ratingBadge(overall(st, n))}${flag(baseOf(st, n).nation, 12)}<span class="ult-row__name" title="${n}">${fitName(n, 21)}</span>${flag(from, 18)}<span class="auction__wage">${askOf(st, n)}</span><span class="auction__start">${money(start)}</span></button><button type="button" class="ult-row__look" data-do="ult_card" data-name="${n}" aria-label="Look at ${n}">i</button></div>`;
};
function choosing(st: Ultimate): Html {
  const m = st.market!, all = lotsForMe(st), marked = m.marked.length;
  return html`<div class="auction__head"><div><h2>${m.round === 1 ? "First round" : "Second round"}</h2><p>${m.round === 1 ? "They would like to race for you. Mark everybody you want to bid for." : "Still without a club, and open to joining you. They now start at half the price."}</p></div>${sums(st)}${button(marked ? `Start bidding for ${marked} \u2192` : m.round === 1 ? "Skip this round \u2192" : "End the auction \u2192", "auction_start", "bm-btn--primary bm-btn--lg")}</div>
    <div class="auction__lists">${(["M", "W"] as const).map((g) => html`<section><header><b>${g === "M" ? "Men" : "Women"}</b><span>Wage</span><span>Starts at</span></header>${all.filter((n) => baseOf(st, n).gender === g).map((n) => lot(st, n))}</section>`)}</div>`;
}
/** After the first season: the whole team, and who of them stays. */
function staying(st: Ultimate): Html {
  const keep = st.market!.keep!, all = stayers(st);
  return html`<div class="auction__head"><div><h2>Who stays?</h2><p>Whoever you keep signs for season ${st.season + 1}, without a fee. The others go into the auction.</p></div><div class="ult-sums auction__sums"><div><b>${keepWages(st)}</b> / ${wageLimit(st)} in wages</div></div>${button(keep.length ? `Keep ${keep.length} \u2192` : "Keep nobody \u2192", "keep_done", "bm-btn--primary bm-btn--lg")}</div>
    ${(["M", "W"] as const).map((g) => { const team = all.filter((n) => baseOf(st, n).gender === g); return team.length > 0 && html`<h2 class="ult-title">${g === "M" ? "Men" : "Women"}<span class="ult-title__more">${count(team, (n) => keep.includes(n))} of ${team.length} stay</span></h2><div class="ult-cards is-small">${team.map((n) => { const on = keep.includes(n); return html`<button type="button" class="${cls("ult-spot keep-spot", !on && "is-leaving")}" data-key="${n}" data-do="keep_pick" data-name="${n}" aria-pressed="${String(on)}" aria-label="${n}">${athleteCard(st, n)}<span class="keep-spot__say">${on ? "Stays" : "Leaves"}</span></button>`; })}</div>`; })}`;
}
/** Who went where: the player's own business, then the dearest. */
function soldList(st: Ultimate, others = 9): Html | false {
  const m = st.market!, sold = m.sold.filter((x) => x.from === st.me || x.to === st.me).concat(sortBy(m.sold.filter((x) => x.from !== st.me && x.to !== st.me), (x) => -x.price).slice(0, others));
  return sold.length > 0 && html`<div class="auction__sold">${sold.map((x) => html`<div class="${cls(x.to === st.me && "is-mine")}" data-key="${x.name}">${ratingBadge(overall(st, x.name))}<span>${x.name}</span>${x.from && x.from !== x.to && html`${flag(x.from, 18)}<i>\u2192</i>`}${flag(x.to, 18)}${money(x.price)}</div>`)}</div>`;
}
function bidding(st: Ultimate): Html {
  const m = st.market!, l = m.live!, a = baseOf(st, l.name), sold = l.sold ? m.sold.find((x) => x.name === l.name) : undefined, won = sold?.to === st.me, leads = l.leader === st.me, next = nextBid(st), jump = next + 2 * stepOf(next), why = sold || l.sold ? null : cantTake(st, l.name, next), still = l.sold ? [] : stillIn(st), queue = (m.queue ?? []).filter((n) => m.marked.includes(n));
  const from = sold?.from ?? m.lots[l.name]?.from ?? "";
  const middle = won ? html`<div class="auction__state is-won">Yours for ${money(sold!.price)}</div><p>For how long?</p>${contracts(l.name, askOf(st, l.name), "auction_sign")}`
    : l.sold ? html`<div class="auction__state">${sold ? html`${flag(sold.to, 30)} ${clubOf(st, sold.to).name} ${sold.to === from ? "keep" : "get"} ${shortName(st, l.name)} for ${money(sold.price)}` : "Nobody bid"}</div>${button("Next \u2192", "auction_next", "bm-btn--primary bm-btn--lg")}`
    : html`<div class="auction__price"><span>${l.leader ? leads ? "Your bid" : clubOf(st, l.leader).name : "Starts at"}</span><b data-key="${l.price}">${money(l.price)}</b></div>
      <div class="auction__go">${leads ? html`<span class="auction__wait">${still.length > 1 ? "Anybody else?" : "Going, going\u2026"}</span>` : html`${button("Drop out", "auction_pass", "bm-btn--ghost bm-btn--lg")}${because(why, button(html`Bid ${money(next)}`, "auction_bid", "bm-btn--primary bm-btn--lg", html`data-price="${next}" ${why && html`disabled`}`))}${!why && !cantTake(st, l.name, jump) && button(html`Bid ${money(jump)}`, "auction_bid", "bm-btn--lg", html`data-price="${jump}"`)}`}</div>${why && html`<p class="trade__why">${why}</p>`}`;
  return html`<div class="auction__head"><div><h2>${m.round === 1 ? "First round" : "Second round"}</h2><p>${queue.length ? `${plural(queue.length, "more athlete")} on your list` : "The last one on your list"}</p></div>${sums(st)}</div>
    <div class="auction__stage"><button type="button" class="ult-spot" data-do="ult_card" data-name="${l.name}" aria-label="${l.name}">${athleteCard(st, l.name, "is-large")}</button>
      <div class="auction__middle"><div class="auction__name">${l.name}</div><div class="auction__from">${flag(a.nation, 14)}<span>${a.age != null ? `Age ${a.age}` : yearsOf(l.name)}</span><span>Wage ${wageDeal(askOf(st, l.name), 2)}</span>${from && html`<span class="ult-row">${flag(from, 18)} ${clubOf(st, from).name}</span>`}</div>
        <div class="auction__clubs" aria-label="Clubs still bidding">${Object.keys(l.limits).map((c) => html`<span class="${cls(l.sold ? c !== sold?.to && "is-out" : !still.includes(c) && "is-out", c === l.leader && !l.sold && "is-leading")}" title="${clubOf(st, c).name}">${flag(c, 38)}</span>`)}<span class="${cls("is-me", l.sold && !won && "is-out", leads && !l.sold && "is-leading")}">${flag(st.me, 38)}</span></div>${middle}</div>
      <div class="auction__queue">${queue.length > 0 && html`<h3>Coming up</h3>${queue.slice(0, 8).map((n) => html`<div>${ratingBadge(overall(st, n))}<span>${n}</span></div>`)}`}</div></div>`;
}
export function auction(st: Ultimate): Html {
  const m = st.market!;
  if (m.keep) return html`<div class="auction">${staying(st)}</div>`;
  if (m.live) return html`<div class="auction">${bidding(st)}</div>`;
  if (m.round < 3) return html`<div class="auction">${choosing(st)}${m.sold.length > 0 && html`<h2 class="ult-title">Sold in the first round</h2>${soldList(st)}`}</div>`;
  const short = (["M", "W"] as const).filter((g) => squadOf(st, st.me, g).length < SQUAD.least);
  return html`<div class="auction"><div class="auction__head"><div><h2>The auction is over</h2><p>${count(m.sold, (x) => x.to === st.me)} signed${short.length ? `. You still need ${short.map((g) => `${SQUAD.least - squadOf(st, st.me, g).length} ${g === "M" ? "men" : "women"}`).join(" and ")}: open a pack or hold a tryout.` : ""}</p></div>${sums(st)}${button(`Start season ${st.season + 1} \u2192`, "ult_next_season", "bm-btn--primary bm-btn--lg")}</div>${soldList(st)}</div>`;
}

let timer = 0;
/** While the player leads, the others think about it. */
afterRender(() => {
  const l = app.screen === "ultimate" ? app.ultimate?.market?.live : undefined;
  if (!l || l.sold || l.leader !== app.ultimate!.me || timer) return;
  timer = setTimeout(() => {
    timer = 0;
    const st = app.ultimate;
    if (!st?.market?.live) return;
    settle(st, () => answer(st));
    if (st.market.live.sold) { play("cheer", 0.5); save(); } else play("round");
    render();
  }, THINKING);
});
on({
  auction_mark({ name }) {
    const st = ultimate(), m = st.market!, why = m.marked.includes(name) || !lotsForMe(st).includes(name) ? null : cantTake(st, name);
    if (why) return notify(why.startsWith("You already") ? `${why}. Let somebody go in your squad first.` : why, "warning");
    m.marked = m.marked.includes(name) ? m.marked.filter((n) => n !== name) : [...m.marked, name];
  },
  keep_pick({ name }) {
    const st = ultimate(), m = st.market!, on = m.keep!.includes(name), why = on ? null : cantKeep(st, name);
    if (why) return notify(why, "warning");
    m.keep = on ? m.keep!.filter((n) => n !== name) : [...m.keep!, name];
    play("round");
  },
  keep_done: change((st) => keepTeam(st)),
  auction_start: change((st) => runOn(st)),
  auction_bid({ price }) {
    if (bid(ultimate(), +price)) play("slip");
  },
  auction_pass: change((st) => pass(st)),
  auction_next: change((st) => runOn(st)),
  auction_sign: change((st, { name, seasons }) => {
    if (!signFor(st, name, +seasons)) return notify("Over the wage limit", "warning");
    runOn(st);
  }),
});
