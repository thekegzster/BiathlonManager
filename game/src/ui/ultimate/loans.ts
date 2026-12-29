// Loans on screen: the reserves World Cup clubs would do without.
import { clubOf } from "../../ultimate/cards.ts";
import { action, borrow, borrowed, cantBorrow, lendable, loanWage, sendBack } from "../../ultimate/loans.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { app, notify, on } from "../app.ts";
import { type Html, html } from "../html.ts";
import { because, button, flag } from "../parts.ts";
import { athleteCard } from "./card.ts";
import { change, money } from "./shared.ts";

export function loans(st: Ultimate): Html | false {
  const all = lendable(st), here = borrowed(st);
  if (here) return html`<h2 class="ult-title">Loans <span class="ult-title__more">${here} is with you until the summer. One loan a season.</span></h2>`;
  return all.length > 0 && html`<h2 class="ult-title">Loans <span class="ult-title__more">One a season, until the summer</span></h2><div class="ult-cards">${all.map((n) => {
    const club = clubOf(st, st.cards[n].club!), { starts, of } = action(st, n), why = cantBorrow(st, n);
    return html`<div class="ult-stay" data-key="${n}"><button type="button" class="ult-spot" data-do="ult_card" data-name="${n}" aria-label="${n}">${athleteCard(st, n)}</button><span class="ult-stay__name">${n}</span>
      <span class="loan-from">${flag(club.code, 18)}${club.name}</span><span class="loan-from">${of ? `Raced ${starts} of ${of}` : "Reserve"}</span>${because(why, button(html`Borrow ${money(loanWage(st, n))}`, "ult_borrow", "bm-btn--sm bm-btn--primary", html`data-name="${n}" ${why && html`disabled`}`))}</div>`;
  })}</div>`;
}
on({
  ult_borrow: change((st, { name }) => {
    const why = borrow(st, name);
    app.modal = null;
    notify(why ?? `${name} is yours until the summer.`, why ? "warning" : "message");
  }),
  ult_send_back: change((st, { name }) => { sendBack(st, name); app.modal = null; }),
});
