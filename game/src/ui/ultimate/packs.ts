// Buying and opening packs.
import { baseOf, bestFirst, overall, quickSale, squadOf, wageFor, wageLimit, wagesOf } from "../../ultimate/cards.ts";
import { SQUAD } from "../../ultimate/clubs.ts";
import { buyPack, cantSign, openStored, PACKS, sellCard, signCard, tierOf } from "../../ultimate/packs.ts";
import { firstWeekend } from "../../ultimate/season.ts";
import type { PackKind, Ultimate } from "../../ultimate/types.ts";
import { count, unique } from "../../core/util.ts";
import { notify, on, render, ultimate } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { because, button, flag, ratingBadge } from "../parts.ts";
import { play } from "../sound.ts";
import { athleteCard, contracts } from "./card.ts";
import { change, money, openTab } from "./shared.ts";

/** Foil with the five targets on it: the better the pack, the more are hit. */
const HITS: Record<PackKind, number> = { starter: 0, standard: 1, rare: 3, ultimate: 5 };
const teeth = (y: number, up: number) => Array.from({ length: 21 }, (_, i) => `${i * 10},${y + (i % 2 ? up : 0)}`);
export const packArt = (kind: PackKind): Html => html`<svg class="pack-art pack-art--${kind}" viewBox="0 0 200 280" aria-hidden="true"><polygon class="pack-art__foil" points="${teeth(0, 8).join(" ")} ${teeth(272, 8).reverse().join(" ")}"/><path class="pack-art__seal" d="M0 26 H200 M0 254 H200"/><path class="pack-art__slope" d="M0 200 L70 128 L104 158 L150 104 L200 150 V254 H0 Z"/>
  ${[0, 1, 2, 3, 4].map((i) => html`<circle class="${cls("pack-art__target", i < HITS[kind] && "is-hit")}" cx="${36 + 32 * i}" cy="64" r="11"/>`)}<text x="100" y="232" text-anchor="middle">${PACKS[kind].label.replace(" Pack", "").toUpperCase()}</text></svg>`;

let torn = false, key = "", busy = false;
const turned = new Set<string>();
function forget(st: Ultimate): void {
  const now = st.open?.cards.join() ?? "";
  if (now === key) return;
  key = now;
  torn = busy = false;
  turned.clear();
}
function opening(st: Ultimate): Html {
  const { kind, cards, left } = st.open!;
  if (!torn) return html`<div class="pack-stage"><button type="button" class="${cls("pack-tear", busy && "is-tearing")}" data-do="pack_tear" aria-label="Open the ${PACKS[kind].label}">${packArt(kind)}</button><div class="pack-stage__title">${PACKS[kind].label}</div></div>`;
  const all = cards.every((n) => turned.has(n));
  return html`<div class="pack-stage is-open"><div class="pack-row">${cards.map((n) => {
      const open = turned.has(n), here = left.includes(n), rating = overall(st, n), g = baseOf(st, n).gender, gone = !here && html`<div class="pack-card__done">${st.cards[n].club === st.me ? "Signed" : "Sold"}</div>`, why = here ? cantSign(st, n, 3) : null;
      return html`<div class="${cls("pack-card", !here && "is-done")}" data-key="${n}"><button type="button" class="${cls("flip", `flip--${tierOf(rating)}`, open && "is-turned")}" data-do="${open ? "ult_card" : "pack_turn"}" data-name="${n}" aria-label="${open ? n : "Turn the card"}"><span class="flip__back">${flag(st.me, 74)}</span><span class="flip__front">${open && athleteCard(st, n)}</span></button>
        <div class="pack-card__below">${open && html`<div class="pack-card__name">${n}</div>${gone || html`${why ? html`<div class="pack-card__why">${why}</div>` : contracts(n, wageFor(rating), "pack_sign")}${button(html`Sell ${money(quickSale(st, n))}`, "pack_sell", "bm-btn--sm bm-btn--ghost", html`data-name="${n}"`)}`}
          ${open && here && html`<div class="pack-card__sex">${g === "M" ? "Men" : "Women"} ${squadOf(st, st.me, g).length} / ${SQUAD.most}</div>`}`}</div></div>`;
    })}</div>${!left.length ? button(st.packs.includes("starter") ? "Next pack \u2192" : "Done", "pack_done", "bm-btn--primary bm-btn--lg") : !all && button("Turn all", "pack_all")}</div>`;
}
const team = (st: Ultimate) => html`<div class="ult-compare">${(["M", "W"] as const).map((g) => html`<div><h3>${g === "M" ? "Your men" : "Your women"}</h3>${bestFirst(st, squadOf(st, st.me, g)).map((n) => html`<button type="button" class="ult-row" data-key="${n}" data-do="ult_card" data-name="${n}">${ratingBadge(overall(st, n))}${flag(baseOf(st, n).nation, 12)}<span class="ult-row__name">${n}</span>${money(st.cards[n].wage)}</button>`)}</div>`)}</div>`;

export function packs(st: Ultimate): Html {
  forget(st);
  const wages = html`<div class="ult-sums"><div><b>${wagesOf(st, st.me)}</b> / ${wageLimit(st)} in wages every weekend</div></div>`;
  if (st.open) return html`${opening(st)}${wages}${squadOf(st, st.me).length > 0 && team(st)}`;
  return html`${st.packs.length > 0 && html`<h2 class="ult-title">Yours to open</h2><div class="pack-shelf">${unique(st.packs).map((k) => html`<button type="button" class="pack-item is-own" data-key="own ${k}" data-do="pack_open" data-kind="${k}">${packArt(k)}<span class="pack-item__name">${PACKS[k].label}</span><span class="pack-item__about">${count(st.packs, (x) => x === k)} waiting</span></button>`)}</div>`}
    ${!st.packs.includes("starter") && html`<h2 class="ult-title">Shop</h2><div class="pack-shelf">${(["standard", "rare", "ultimate"] as const).map((k) => {
      const p = PACKS[k];
      return because(st.coins < p.price && `You need ${p.price - st.coins} more coins`, html`<button type="button" class="pack-item" data-key="${k}" data-do="pack_buy" data-kind="${k}" ${st.coins < p.price && html`disabled`}>${packArt(k)}<span class="pack-item__name">${p.label}</span><span class="pack-item__about">${p.cards} athletes. ${p.about}</span><span class="pack-item__price">${money(p.price)}</span></button>`);
    })}</div>`}${wages}`;
}

const show = (names: string[]) => {
  const st = ultimate(), best = Math.max(...names.map((n) => tierOf(overall(st, n))));
  play(best >= 3 ? "cheer" : best === 2 ? "bells" : "glide");
  for (const n of names) turned.add(n);
};
on({
  pack_buy: change((st, { kind }) => { if (!buyPack(st, kind as PackKind)) notify("Not enough coins", "warning"); }),
  pack_open: change((st, { kind }) => openStored(st, kind as PackKind)),
  pack_tear() {
    if (busy) return;
    busy = true;
    play("slip");
    setTimeout(() => { torn = true; render(); }, 480);
  },
  pack_turn({ name }) { show([name]); },
  pack_all() { show(ultimate().open!.cards.filter((n) => !turned.has(n))); },
  pack_sign: change((st, { name, seasons }) => {
    const why = cantSign(st, name, +seasons);
    if (why) return notify(why, "warning");
    signCard(st, name, +seasons);
    play("round");
  }),
  pack_sell: change((st, { name }) => { sellCard(st, name); }),
  pack_done: change((st) => {
    st.open = null;
    if (st.packs.includes("starter")) return openStored(st, "starter");
    if (!st.rival) {
      firstWeekend(st);
      openTab("Club");
    }
  }),
});
