// Trades: offers from other clubs, and putting a deal together.
import { count, ordinal, round, toggle } from "../../core/util.ts";
import { baseOf, bestFirst, clubOf, isHot, mine, overall, squadOf, wageLimit, wagesOf } from "../../ultimate/cards.ts";
import { DEADLINE, LEAGUES, STYLES, WEEKENDS } from "../../ultimate/clubs.ts";
import { placesOf } from "../../ultimate/cup.ts";
import { acceptOffer, agree, type Answer, broken, counterTo, PATIENCE, priceFor, propose, tradesOpen } from "../../ultimate/trades.ts";
import type { Club, Offer, Ultimate } from "../../ultimate/types.ts";
import { afterRender, app, dialog, notify, on, render, ultimate } from "../app.ts";
import { pips } from "../career/shared.ts";
import { cls, type Html, html } from "../html.ts";
import { because, button, flag, moodFace, ratingBadge } from "../parts.ts";
import { play } from "../sound.ts";
import { athleteCard } from "./card.ts";
import { loans } from "./loans.ts";
import { change, money, nav, openTab } from "./shared.ts";

const deal = { club: "", theirs: [] as string[], mine: [] as string[], coins: 0, said: null as Answer | null, price: null as number | null };
const start = (club: string, theirs: string[] = []) => { Object.assign(deal, { club, theirs, mine: [], coins: 0, said: null, price: null }); };
const SAYS: Record<Answer, [number, string[]]> = {
  yes: [90, ["Done. Send them over."]],
  close: [62, ["Close. A little more and we have a deal.", "Almost. Look again.", "I could sleep on it. Add something."]],
  far: [38, ["That's not enough. Not nearly.", "You'll have to do better."]],
  no: [10, ["You're joking.", "Please don't waste my time."]],
  done: [30, ["That's enough for this weekend."]],
};
const last = (st: Ultimate) => st.weekend === DEADLINE;
function windowNote(st: Ultimate): Html {
  if (st.weekend > WEEKENDS) return html`<span class="ult-window">Summer window open</span>`;
  return html`<span class="${cls("ult-window", last(st) && "is-last")}">${last(st) ? "Deadline weekend" : "Trades close when the groups are over"}</span>`;
}

const side = (st: Ultimate, title: string, names: string[], n: number) => html`<div class="ult-offer__side"><h3>${title}</h3><div class="ult-offer__cards">${names.map((x) => html`<button type="button" class="ult-offer__card" data-do="ult_card" data-name="${x}" aria-label="${x}">${athleteCard(st, x, "is-small")}<span>${money(st.cards[x].wage)}</span></button>`)}${n > 0 && html`<div class="ult-offer__coins">${money(n)}</div>`}${!names.length && n <= 0 && html`<div class="ult-offer__nothing">Nothing yet</div>`}</div></div>`;
const answers = (o: Offer) => html`${button("Decline", "offer_decline", "bm-btn--ghost", html`data-id="${o.id}"`)}${button("Counter", "offer_talk", "", html`data-id="${o.id}"`)}${button("Accept", "offer_accept", "bm-btn--primary", html`data-id="${o.id}"`)}`;
const terms = (st: Ultimate, o: Offer) => html`<div class="ult-offer__deal">${side(st, "You get", o.theirs, -o.coins)}${side(st, "You give", o.mine, o.coins)}</div>`;
/** A club comes to the player: once for every offer, when nothing else is going on. */
afterRender(() => {
  if (app.screen !== "ultimate" || app.modal || nav.tab !== "Club") return;
  const st = ultimate(), o = st.offers.find((x) => !x.seen && !broken(st, x));
  if (!o) return;
  for (const x of st.offers) x.seen = true;
  ask(st, o);
  render();
});
function ask(st: Ultimate, o: Offer): void {
  const c = clubOf(st, o.club);
  app.modal = () => dialog(`${c.name} ${o.counter ? "have another idea" : "want to trade"}`, html`<div class="ult-offer__who">${flag(c.code, 44)}<div><b>${c.boss}</b><span>\u201c${o.text}\u201d</span></div></div>${terms(st, o)}`, answers(o), "menu-modal ult-approach")();
}
export function offerView(st: Ultimate, o: Offer): Html {
  const c = clubOf(st, o.club);
  return html`<div class="ult-offer" data-key="${o.id}"><div class="ult-offer__who">${flag(c.code, 34)}<div><b>${c.name}</b><span>${c.boss}: \u201c${o.text}\u201d</span></div></div>
    ${terms(st, o)}
    <div class="ult-offer__buttons">${button("Decline", "offer_decline", "bm-btn--ghost", html`data-id="${o.id}"`)}${button("Counter", "offer_talk", "", html`data-id="${o.id}"`)}${button("Accept", "offer_accept", "bm-btn--primary", html`data-id="${o.id}"`)}</div></div>`;
}

const row = (st: Ultimate, n: string, chosen: boolean, action: string) => html`<div class="${cls("ult-row", chosen && "is-chosen")}" data-key="${n}"><button type="button" class="ult-row__main" aria-pressed="${String(chosen)}" data-do="${action}" data-name="${n}">${ratingBadge(overall(st, n))}${flag(baseOf(st, n).nation, 12)}<span class="ult-row__name">${n}</span>${isHot(st, n) && html`<span class="ult-row__hot">In form</span>`}${money(st.cards[n].wage)}<span class="ult-row__until">${st.cards[n].loan ? "On loan" : st.cards[n].until <= st.season ? "Last season" : `Season ${st.cards[n].until}`}</span></button><button type="button" class="ult-row__look" data-do="ult_card" data-name="${n}" aria-label="Look at ${n}">i</button></div>`;
const list = (st: Ultimate, club: string, chosen: string[], action: string) => (["M", "W"] as const).map((g) => html`<h3>${g === "M" ? "Men" : "Women"}</h3>${bestFirst(st, squadOf(st, club, g)).map((n) => row(st, n, chosen.includes(n), action))}`);
function bargain(st: Ultimate, c: Club): Html {
  const left = PATIENCE - (st.asked[c.code] ?? 0), over = left <= 0 || st.dealt.includes(c.code), empty = !deal.theirs.length && !deal.mine.length, why = empty ? null : broken(st, deal), [mood, lines] = deal.said ? SAYS[deal.said] : [70, []], step = (n: number) => html`<button type="button" data-do="trade_coins" data-n="${n}" aria-label="${n > 0 ? "Pay" : "Ask for"} ${Math.abs(n)} more">${n > 0 ? "+" : "\u2212"}${Math.abs(n)}</button>`;
  return html`<div class="trade"><div class="trade__list"><div class="trade__club">${flag(c.code, 40)}<div><b>${c.name}</b><span>${STYLES[c.style].label}. ${STYLES[c.style].about}</span></div></div>${list(st, c.code, deal.theirs, "trade_theirs")}</div>
    <div class="trade__table"><div class="trade__boss">${moodFace(!deal.said && over && !st.dealt.includes(c.code) ? 30 : mood)}<div><b>${c.boss}</b><p>${deal.said ? lines[(st.asked[c.code] ?? 0) % lines.length] : st.dealt.includes(c.code) ? "A pleasure. See you next weekend." : over ? SAYS.done[1][0] : "I'm listening."}</p></div>${pips(Math.max(0, left), PATIENCE, `${left} tries left`)}</div>
      ${side(st, "You get", deal.theirs, -deal.coins)}${side(st, "You give", deal.mine, deal.coins)}
      <div class="trade__coins">${step(-500)}${step(-50)}<span>${deal.coins === 0 ? "No coins" : html`${deal.coins > 0 ? "You pay" : "They pay"} ${money(Math.abs(deal.coins))}`}</span>${step(50)}${step(500)}</div>
      ${deal.price !== null && html`<div class="trade__price"><span>${deal.price >= 0 ? "They want" : "They would pay"} ${money(Math.abs(deal.price))}</span>${button("Agree", "trade_agree", "bm-btn--primary bm-btn--sm")}</div>`}
      ${why && html`<div class="trade__why">${why}</div>`}<div class="trade__go">${button("Clear", "trade_clear", "bm-btn--ghost")}${because(over ? st.dealt.includes(c.code) ? "One deal a weekend with every club" : "They are done talking until next weekend" : empty ? "Pick somebody from their list or yours first" : why, button("Propose", "trade_propose", "bm-btn--primary bm-btn--lg", empty || why || over ? html`disabled` : html``))}</div></div>
    <div class="trade__list"><div class="trade__club">${flag(st.me, 40)}<div><b>${mine(st).name}</b><span>${wagesOf(st, st.me)} / ${wageLimit(st)} in wages</span></div></div>${list(st, st.me, deal.mine, "trade_mine")}</div></div>`;
}
/** Who races for a club, while there is nothing to agree on. */
const lookAt = (st: Ultimate, c: Club): Html => html`<div class="trade__club is-wide">${flag(c.code, 64)}<div><b>${c.name}</b><span>${STYLES[c.style].label}. ${STYLES[c.style].about}</span></div></div>
  <div class="club-look">${(["M", "W"] as const).map((g) => html`<div class="trade__list"><h3>${g === "M" ? "Men" : "Women"}</h3>${bestFirst(st, squadOf(st, c.code, g)).map((n) => row(st, n, false, "ult_card"))}</div>`)}</div>`;
/** The top of the page while trades are closed. */
const closed = (st: Ultimate): Html => html`<div class="trades-shut"><div class="trades-shut__crests" aria-hidden="true">${st.clubs.filter((c) => c.code !== st.me).slice(0, 9).map((c) => flag(c.code, 46))}</div><div><h2>Trades are closed</h2><p>They open again in the summer.</p></div></div>`;
export function trades(st: Ultimate): Html {
  const club = st.clubs.find((c) => c.code === deal.club && c.code !== st.me);
  if (club) return html`<div class="ult-back">${button("\u2190 All clubs", "trade_back", "bm-btn--sm")}</div>${tradesOpen(st) ? bargain(st, club) : lookAt(st, club)}`;
  return html`${tradesOpen(st) ? html`<div class="ult-headline">${windowNote(st)}</div>` : closed(st)}${st.offers.length > 0 && html`<h2 class="ult-title">Offers for you</h2><div class="ult-offers">${st.offers.map((o) => offerView(st, o))}</div>`}${loans(st)}
    ${([mine(st).league, mine(st).league === "wc" ? "ibu" : "wc"] as const).map((l) => html`<h2 class="ult-title">${LEAGUES[l]}</h2><div class="club-grid">${[...placesOf(st, l)].filter(([c]) => c !== st.me).map(([code, place]) => {
      const c = clubOf(st, code), stars = count(squadOf(st, code), (n) => overall(st, n) >= 80);
      return html`<button type="button" class="${cls("club-tile", code === st.rival && "is-rival")}" data-key="${code}" data-do="trade_club" data-club="${code}">${flag(code, 44)}<span><b>${c.name}</b><span>${STYLES[c.style].label}</span><span>${ordinal(place)} in the ${LEAGUES[l]}${stars > 0 && html`<br>${stars} rated 80+`}</span></span></button>`;
    })}</div>`)}`;
}
function done(st: Ultimate): void {
  play("cheer", 0.5);
  notify(`Deal with ${clubOf(st, deal.club).name}.`);
  Object.assign(deal, { theirs: [], mine: [], coins: 0, price: null });
}
on({
  trade_club({ club }) { start(club); },
  trade_back() { deal.club = ""; },
  trade_clear() { start(deal.club); },
  trade_theirs({ name }) { deal.said = deal.price = null; if (deal.theirs.includes(name) || deal.theirs.length < 3) deal.theirs = toggle(deal.theirs, name); },
  trade_mine({ name }) { deal.said = deal.price = null; if (deal.mine.includes(name) || deal.mine.length < 3) deal.mine = toggle(deal.mine, name); },
  trade_coins({ n }) { deal.said = deal.price = null; deal.coins = round(deal.coins + +n); },
  trade_for({ name }) {
    start(ultimate().cards[name].club!, [name]);
    openTab("Trades");
  },
  trade_propose: change((st) => {
    deal.said = propose(st, { club: deal.club, theirs: deal.theirs, mine: deal.mine, coins: deal.coins });
    // Close enough: they say what it would take
    deal.price = deal.said === "close" || deal.said === "far" ? priceFor(st, deal) : null;
    if (deal.said === "yes") return done(st);
    // Or they come back with something else
    const idea = counterTo(st, deal, deal.said);
    if (!idea) return;
    st.offers = [...st.offers.filter((o) => !(o.counter && o.club === idea.club)), idea];
    ask(st, idea);
  }),
  trade_agree: change((st) => {
    if (deal.price === null || !agree(st, { club: deal.club, theirs: deal.theirs, mine: deal.mine, coins: deal.price })) return;
    deal.said = "yes";
    done(st);
  }),
  offer_accept: change((st, { id }) => {
    const club = st.offers.find((o) => o.id === +id)?.club, why = acceptOffer(st, +id);
    app.modal = null;
    if (!why && club === deal.club) { start(club); deal.said = "yes"; }
    if (why) notify(why, "warning"); else { play("cheer", 0.5); notify("Deal."); }
  }),
  offer_decline: change((st, { id }) => { app.modal = null; st.offers = st.offers.filter((o) => o.id !== +id); }),
  offer_talk({ id }) {
    const o = ultimate().offers.find((x) => x.id === +id)!;
    Object.assign(deal, { club: o.club, theirs: [...o.theirs], mine: [...o.mine], coins: o.coins, said: null, price: null });
    app.modal = null;
    openTab("Trades");
  },
});
/** When another team is opened. */
export const forgetTrade = (): void => start("");
