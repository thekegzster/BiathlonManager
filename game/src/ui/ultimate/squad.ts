// The squad: everybody's card, with their contract, energy and chemistry.
import { round } from "../../core/util.ts";
import { bestFirst, canUpgrade, chemistryOf, everybody, squadOf, wageLimit, wagesOf } from "../../ultimate/cards.ts";
import { SQUAD } from "../../ultimate/clubs.ts";
import { TRYOUT, tryout } from "../../ultimate/packs.ts";
import { inSeason, starters } from "../../ultimate/season.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { notify, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { button, energyColor, flag } from "../parts.ts";
import { athleteCard, chemistryDots, openCard } from "./card.ts";
import { inTheLab } from "./lab.ts";
import { change, money } from "./shared.ts";

export function squad(st: Ultimate): Html {
  const chem = chemistryOf(st, st.me), wages = wagesOf(st, st.me), limit = wageLimit(st);
  return html`<div class="ult-squad"><div class="ult-sums"><div><b>${everybody(st, st.me).length}</b> athletes</div><div><b class="${cls(wages > limit && "is-over")}">${wages}</b> / ${limit} in wages every weekend</div></div>
    ${(["M", "W"] as const).map((g) => {
      const team = bestFirst(st, squadOf(st, st.me, g)), first = new Set(starters(st, st.me, g));
      return html`<div class="ult-squad__head"><h2>${g === "M" ? "Men" : "Women"} <span>${team.length} / ${SQUAD.most}</span></h2>${team.length < SQUAD.most && button(html`Hold a tryout ${money(TRYOUT)}`, "ult_tryout", "bm-btn--sm", html`data-gender="${g}"`)}</div>
        <div class="ult-cards">${team.map((n) => {
          const c = st.cards[n], ends = !c.loan && c.until <= st.season;
          return html`<button type="button" class="${cls("ult-spot", !first.has(n) && "is-bench")}" data-key="${n}" data-do="ult_card" data-name="${n}" aria-label="${n}">${athleteCard(st, n)}${canUpgrade(c) && html`<span class="ult-spot__up">Upgrade</span>`}
            <span class="ult-spot__line"><span class="${cls(ends && "is-ending")}">${c.loan ? html`<span class="loan-from">${flag(c.loan.from, 14)}On loan</span>` : ends ? inSeason(st) ? "Last season" : "Leaving" : `Season ${c.until}`}</span><b style="color:${energyColor(c.energy)}">${round(c.energy)}</b></span><span class="ult-spot__line">${money(c.wage)}${chemistryDots(chem.get(n)!)}</span></button>`;
        })}${!team.length && html`<p class="hq-none">Nobody yet</p>`}</div>`;
    })}${inTheLab(st)}</div>`;
}
on({
  ult_tryout: change((st, { gender }) => {
    const name = tryout(st, gender as "M" | "W");
    if (!name) return notify("Not enough coins", "warning");
    openCard(name);
  }),
});
