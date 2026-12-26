// The cup on screen: the next tie, how the last one ended, and every round so far.
import { ordinal } from "../../core/util.ts";
import { venue } from "../../race/venues.ts";
import { clubOf } from "../../ultimate/cards.ts";
import { LEAGUES } from "../../ultimate/clubs.ts";
import { CUP_PRIZE, CUP_ROUNDS, cupRun, cupTie, inCup, other, tieOf } from "../../ultimate/cup.ts";
import { placesOf } from "../../ultimate/season.ts";
import type { Tie, Ultimate } from "../../ultimate/types.ts";
import { app, dialog } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { button, flag } from "../parts.ts";
import { reward, section } from "./shared.ts";

const RESTING = ["We're sending the reserves. Nothing personal.", "My best two have the weekend to think about.", "A small club? The youngsters can have this one."];
const SERIOUS = ["Nobody gets a day off for this one.", "I want that cup. You're in the way.", "No friends today."];
const boss = (st: Ultimate, code: string, round: number) => { const lines = clubOf(st, code).league === "wc" && round < 2 ? RESTING : SERIOUS; return lines[(st.season + code.charCodeAt(0)) % lines.length]; };
const standing = (st: Ultimate, code: string) => { const { league } = clubOf(st, code); return `${ordinal(placesOf(st, league).get(code)!)} in the ${LEAGUES[league]}`; };
const gapText = (t: Tie) => t.gap == null ? "Lapped" : `+${Math.floor(t.gap / 60)}:${String(t.gap % 60).padStart(2, "0")}`;

/** In place of the weekend, while there is a tie to race. */
export function cupNight(st: Ultimate, t: Tie): Html {
  const round = st.cup!.rounds.length - 1, foe = other(t, st.me), v = venue(st.cup!.venue)!, club = (code: string) => html`<div class="cup-duel__club">${flag(code, 84)}<b>${clubOf(st, code).name}</b><span>${standing(st, code)}</span></div>`;
  return html`<div class="hq-week"><div class="hq-event"><div><div class="hq-event__venue">${round === 4 ? "Cup Final" : CUP_ROUNDS[round]}</div><div class="hq-event__name">${round < 4 && html`<span>Cup</span>`}<span>${v.name}</span></div>
      <div class="cup-prize">${reward(CUP_PRIZE[round])}</div><button type="button" class="hq-go" data-do="ult_cup">Single Mixed Relay<span>\u2192</span></button></div>
    <div><div class="cup-duel">${club(st.me)}<i>v</i>${club(foe)}</div><p class="cup-boss">${clubOf(st, foe).boss}: \u201c${boss(st, foe, round)}\u201d</p></div></div></div>`;
}
/** Where the club stands in the cup, beside everything else. */
export function cupNote(st: Ultimate): Html | false {
  if (!st.cup || cupTie(st)) return false;
  const run = cupRun(st, st.me), round = st.cup.rounds.length, last = tieOf(st.cup, st.me);
  return section("Cup", html`<button type="button" class="ult-news cup-note" data-do="league_open" data-view="Cup">${run === "Winner" ? "Cup winners" : !inCup(st) ? `Out in the ${CUP_ROUNDS.indexOf(run) > 1 ? run.toLowerCase() : run.replace("First", "first").replace("Round", "round")}` : last ? `Through to the ${CUP_ROUNDS[round].replace("Round", "round").toLowerCase()}` : "Straight into the round of 16"}</button>`);
}
/** Right after the race: through or out. */
export function showCupResult(st: Ultimate): void {
  const cup = st.cup!, round = cup.rounds.length - 1, t = tieOf(cup, st.me)!, won = t.winner === st.me, foe = other(t, st.me);
  app.modal = dialog(won ? round === 4 ? "You win the cup!" : "Through!" : "Out of the cup", html`<div class="cup-duel is-result">${[st.me, foe].map((c) => html`<div class="${cls("cup-duel__club", c !== t.winner && "is-out")}">${flag(c, 72)}<b>${clubOf(st, c).name}</b><span>${c === t.winner ? "" : gapText(t)}</span></div>`)}</div>
    ${won && html`<div class="cup-prize">${reward(CUP_PRIZE[round])}</div>`}`, button("Continue", "modal_close", "bm-btn--primary"), "menu-modal ult-report");
}
/** Every round there has been, the latest first. */
export function cupTab(st: Ultimate): Html {
  if (!st.cup) return html`<p class="hq-none">${st.weekend === 1 ? "The cup starts after this weekend" : "The next cup starts next season"}</p>`;
  const side = (t: Tie, code: string) => html`<span class="${cls("cup-tie__club", t.winner && t.winner !== code && "is-out", code === st.me && "is-mine")}">${flag(code, 22)}${clubOf(st, code).name}</span>`;
  return html`<div class="cup-rounds">${st.cup.rounds.map((ties, i) => html`<section data-key="${i}"><h2 class="ult-title">${CUP_ROUNDS[i]}</h2><div class="${cls("cup-ties", ties.length < 3 && "is-few")}">${ties.map((t) =>
    html`<div class="${cls("cup-tie", (t.a === st.me || t.b === st.me) && "is-mine")}">${side(t, t.a)}<span class="cup-tie__gap">${t.winner ? gapText(t) : "v"}</span>${side(t, t.b)}</div>`)}</div></section>`).reverse()}</div>`;
}
