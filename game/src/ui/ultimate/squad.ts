// The squad: everybody's card, with their contract, energy and chemistry.
import { round } from "../../core/util.ts";
import { askOf, bestFirst, canUpgrade, chemistryOf, everybody, overall, squadOf, wageDeal, wageLimit, wagesOf } from "../../ultimate/cards.ts";
import { SQUAD } from "../../ultimate/clubs.ts";
import { cantSign, holdTryout, signTrial, tierOf, trialNow, TRYOUT } from "../../ultimate/packs.ts";
import { inSeason, starters } from "../../ultimate/season.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { app, dialog, notify, on, ultimate } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { button, energyColor, flag } from "../parts.ts";
import { play } from "../sound.ts";
import { athleteCard, chemistryDots } from "./card.ts";
import { inTheLab } from "./lab.ts";
import { change, money } from "./shared.ts";

export function squad(st: Ultimate): Html {
  const chem = chemistryOf(st, st.me), wages = wagesOf(st, st.me), limit = wageLimit(st);
  return html`<div class="ult-squad"><div class="ult-sums"><div><b>${everybody(st, st.me).length}</b> athletes</div><div><b class="${cls(wages > limit && "is-over")}">${wages}</b> / ${limit} in wages every weekend</div></div>
    ${(["M", "W"] as const).map((g) => {
      const team = bestFirst(st, squadOf(st, st.me, g)), first = new Set(starters(st, st.me, g));
      return html`<div class="ult-squad__head"><h2>${g === "M" ? "Men" : "Women"} <span>${team.length} / ${SQUAD.most}</span></h2>${team.length < SQUAD.most && button(trialNow(st)?.gender === g ? "Back to the tryout" : html`Hold a tryout ${money(TRYOUT)}`, "ult_tryout", "bm-btn--sm", html`data-gender="${g}"`)}</div>
        <div class="ult-cards">${team.map((n) => {
          const c = st.cards[n], ends = !c.loan && c.until <= st.season;
          return html`<button type="button" class="${cls("ult-spot", !first.has(n) && "is-bench")}" data-key="${n}" data-do="ult_card" data-name="${n}" aria-label="${n}">${athleteCard(st, n)}${canUpgrade(c) && html`<span class="ult-spot__up">Upgrade</span>`}
            <span class="ult-spot__line"><span class="${cls(ends && "is-ending")}">${c.loan ? html`<span class="loan-from">${flag(c.loan.from, 14)}On loan</span>` : ends ? inSeason(st) ? "Last season" : "Leaving" : `Season ${c.until}`}</span><b style="color:${energyColor(c.energy)}">${round(c.energy)}</b></span><span class="ult-spot__line">${money(c.wage)}${chemistryDots(chem.get(n)!)}</span></button>`;
        })}${!team.length && html`<p class="hq-none">Nobody yet</p>`}</div>`;
    })}${inTheLab(st)}</div>`;
}
/** Three who want to race for the club: whoever is good enough can stay. */
function trial(st: Ultimate): Html {
  const t = trialNow(st), joined = !!t?.names.some((n) => st.cards[n].club === st.me);
  return dialog("Tryout", html`<div class="ult-trial">${t?.names.map((n) => {
    const here = st.cards[n].club === st.me, why = here ? null : cantSign(st, n, 1);
    return html`<div class="${cls("ult-trial__one", here && "is-in")}" data-key="${n}">${athleteCard(st, n)}<b>${n}</b>${here ? html`<span class="ult-trial__in">On your team</span>` : why ? html`<span class="ult-trial__why">${why}</span>` : button(html`Add for ${money(wageDeal(askOf(st, n), 1))} a weekend`, "trial_sign", "bm-btn--sm bm-btn--primary", html`data-name="${n}"`)}</div>`;
  })}</div>`, button(joined ? "Done" : "Take nobody", "trial_done", joined ? "bm-btn--primary" : "bm-btn--ghost"), "menu-modal ult-trial-modal")();
}
on({
  ult_tryout: change((st, { gender }) => {
    if (trialNow(st)?.gender !== gender) {
      if (!holdTryout(st, gender as "M" | "W")) return notify("Not enough coins", "warning");
      play(st.trial!.names.some((n) => tierOf(overall(st, n)) > 0) ? "bells" : "glide");
    }
    app.modal = () => trial(ultimate());
  }),
  trial_sign: change((st, { name }) => {
    if (signTrial(st, name)) play("round");
  }),
  trial_done: change((st) => {
    st.trial = undefined;
    app.modal = null;
  }),
});
