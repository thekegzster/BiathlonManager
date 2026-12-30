// Buying and opening packs.
import { shootingRating } from "../../core/ratings.ts";
import { askOf, baseOf, bestFirst, cardOf, clubOf, mine, overall, quickSale, squadOf, wageLimit, wagesOf } from "../../ultimate/cards.ts";
import { SQUAD } from "../../ultimate/clubs.ts";
import { buyPack, cantSign, openStored, PACKS, sellCard, signCard, signStarters, tierOf } from "../../ultimate/packs.ts";
import { firstWeekend } from "../../ultimate/season.ts";
import type { PackKind, Ultimate } from "../../ultimate/types.ts";
import { count, unique } from "../../core/util.ts";
import { notify, on, render, ultimate } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { because, button, flag, ratingBadge } from "../parts.ts";
import { play } from "../sound.ts";
import { athletePicture } from "../trackside/portrait.ts";
import { athleteCard, contracts } from "./card.ts";
import { change, money, nav, openTab } from "./shared.ts";

/** Foil with the five targets on it: the better the pack, the more are hit. */
const HITS: Record<PackKind, number> = { starter: 0, standard: 1, rare: 3, ultimate: 5 };
const teeth = (y: number, up: number) => Array.from({ length: 21 }, (_, i) => `${i * 10},${y + (i % 2 ? up : 0)}`);
/** Who is on the front. */
const FRONT: Record<PackKind, [nation: string, woman: boolean]> = { starter: ["NOR", true], standard: ["SWE", false], rare: ["FRA", true], ultimate: ["ITA", false] };
const SEAM = 34;
/** The strip at the top and the rest are apart, so that it can be torn off. */
export const packArt = (kind: PackKind): Html => {
  const [nation, woman] = FRONT[kind], picture = athletePicture(`On the ${kind} pack`, nation, woman);
  return html`<svg class="pack-art pack-art--${kind}" viewBox="0 0 200 280" aria-hidden="true"><defs><linearGradient id="foil_${kind}" x1="0" y1="0" x2="1" y2="0.35"><stop offset="0" class="pack-art__a"/><stop offset="0.3" class="pack-art__b"/><stop offset="0.52" class="pack-art__a"/><stop offset="0.74" class="pack-art__b"/><stop offset="1" class="pack-art__c"/></linearGradient><clipPath id="front_${kind}"><rect x="0" y="${SEAM}" width="200" height="186"/></clipPath></defs>
  <g class="pack-art__body"><polygon points="0,${SEAM} 200,${SEAM} ${teeth(272, 8).reverse().join(" ")}" fill="url(#foil_${kind})"/><g clip-path="url(#front_${kind})"><path class="pack-art__rays" d="${Array.from({ length: 12 }, (_, i) => { const at = (k: number) => { const a = Math.PI * (k / 12); return `${100 - 260 * Math.cos(a)} ${190 - 260 * Math.sin(a)}`; }; return `M100 190 L${at(i + 0.1)} L${at(i + 0.55)} Z`; }).join(" ")}"/>
    <path class="pack-art__slope" d="M0 176 L46 112 L74 140 L122 78 L164 130 L200 100 V226 H0 Z"/>${picture && html`<image href="${picture}" x="6" y="58" width="184" height="172"/>`}</g>
    <path class="pack-art__band" d="M0 212 L200 200 V246 L0 252 Z"/><text x="100" y="236" text-anchor="middle" transform="rotate(-2.600 100 236)">${PACKS[kind].label.replace(" Pack", "").toUpperCase()}</text><path class="pack-art__seal" d="M0 262 H200"/></g>
  <g class="pack-art__top"><polygon points="${teeth(0, 8).join(" ")} 200,${SEAM + 0.5} 0,${SEAM + 0.5}" fill="url(#foil_${kind})"/>${[0, 1, 2, 3, 4].map((i) => html`<circle class="${cls("pack-art__target", i < HITS[kind] && "is-hit")}" cx="${60 + 20 * i}" cy="20" r="6.500"/>`)}</g></svg>`;
};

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
  if (!torn) return html`<div class="pack-stage"><button type="button" class="${cls("pack-tear", busy && "is-tearing")}" data-do="pack_tear" aria-label="Open the ${PACKS[kind].label}"><i class="pack-tear__light"></i>${packArt(kind)}</button><div class="pack-stage__title">${PACKS[kind].label}</div></div>`;
  const all = cards.every((n) => turned.has(n)), first = kind === "starter";
  return html`<div class="pack-stage is-open"><div class="pack-row">${cards.map((n) => {
      const open = turned.has(n), here = left.includes(n), rating = overall(st, n), g = baseOf(st, n).gender, gone = !here && html`<div class="pack-card__done">${st.cards[n].club === st.me ? "Signed" : "Sold"}</div>`, why = here ? cantSign(st, n, 3) : null;
      return html`<div class="${cls("pack-card", !here && "is-done", open && tierOf(rating) >= 2 && `is-great is-great--${tierOf(rating)}`)}" data-key="${n}"><button type="button" class="${cls("flip", `flip--${tierOf(rating)}`, open && "is-turned")}" data-do="${open ? "ult_card" : "pack_turn"}" data-name="${n}" aria-label="${open ? n : "Turn the card"}"><span class="flip__back"><i></i>${flag(st.me, 82)}</span><span class="flip__front">${open && athleteCard(st, n)}</span></button>
        <div class="pack-card__below">${open && html`<div class="pack-card__name">${n}</div>${gone || first && html`<div class="pack-card__done">Joins your team</div>` || html`${why ? html`<div class="pack-card__why">${why}</div>` : contracts(n, askOf(st, n), "pack_sign")}${button(html`Sell ${money(quickSale(st, n))}`, "pack_sell", "bm-btn--sm bm-btn--ghost", html`data-name="${n}"`)}`}
          ${open && here && !first && html`<div class="pack-card__sex">${g === "M" ? "Men" : "Women"} ${squadOf(st, st.me, g).length} / ${SQUAD.most}</div>`}`}</div></div>`;
    })}</div>${!left.length || (first && all) ? button(st.packs.includes("starter") ? "Next pack \u2192" : "Done", "pack_done", "bm-btn--primary bm-btn--lg") : !all && button("Turn all", "pack_all")}</div>`;
}
/** Everybody from the starter packs together for the first time. */
function meet(st: Ultimate): Html {
  const all = squadOf(st, st.me), top = (value: (n: string) => number) => all.reduce((a, b) => value(b) > value(a) ? b : a), rival = clubOf(st, st.rival);
  const skier = top((n) => cardOf(st, n).ski_rating), shooter = top((n) => shootingRating(cardOf(st, n))), row = (g: "M" | "W") => html`<div class="meet__row">${bestFirst(st, squadOf(st, st.me, g)).map((n) => html`<button type="button" class="ult-spot" data-key="${n}" data-do="ult_card" data-name="${n}" aria-label="${n}">${athleteCard(st, n)}${n === skier || n === shooter ? html`<span class="meet__best">${n !== shooter ? "Best skier" : n !== skier ? "Best shooter" : "Best at both"}</span>` : false}</button>`)}</div>`;
  return html`<div class="pack-stage meet"><div class="meet__head">${flag(st.me, 64)}<h2>${mine(st).name}</h2></div>${row("M")}${row("W")}
    <div class="meet__foot"><div class="ult-rival">${flag(rival.code, 46)}<div><b>${rival.name}</b><span>Your first rival</span></div></div>${button("To the first race \u2192", "meet_done", "bm-btn--primary bm-btn--lg")}</div></div>`;
}
const team = (st: Ultimate) => html`<div class="ult-compare">${(["M", "W"] as const).map((g) => html`<div><h3>${g === "M" ? "Your men" : "Your women"}</h3>${bestFirst(st, squadOf(st, st.me, g)).map((n) => html`<button type="button" class="ult-row" data-key="${n}" data-do="ult_card" data-name="${n}">${ratingBadge(overall(st, n))}${flag(baseOf(st, n).nation, 12)}<span class="ult-row__name">${n}</span>${money(st.cards[n].wage)}</button>`)}</div>`)}</div>`;

export function packs(st: Ultimate): Html {
  forget(st);
  if (nav.meet) return meet(st);
  const wages = html`<div class="ult-sums"><div><b>${wagesOf(st, st.me)}</b> / ${wageLimit(st)} in wages every weekend</div></div>`;
  if (st.open) return html`${opening(st)}${st.open.kind !== "starter" && wages}${squadOf(st, st.me).length > 0 && team(st)}`;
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
    setTimeout(() => { torn = true; render(); }, 900);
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
  meet_done() { openTab("Club"); },
  pack_done: change((st) => {
    if (st.open?.kind === "starter") signStarters(st);
    st.open = null;
    if (st.packs.includes("starter")) return openStored(st, "starter");
    if (!st.rival) {
      firstWeekend(st);
      nav.meet = true;
      play("cheer", 0.6);
    }
  }),
});
