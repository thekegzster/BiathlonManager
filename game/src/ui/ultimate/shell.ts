// The frame of an Ultimate Team, and going from weekend to weekend.
import { canUpgrade, mine, squadOf } from "../../ultimate/cards.ts";
import { WEEKENDS } from "../../ultimate/clubs.ts";
import { finishWeekend, startSeason } from "../../ultimate/season.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { addScreen, app, dialog, notify, on, ultimate } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { because, button, flag } from "../parts.ts";
import { save } from "../saves.ts";
import { auction } from "./auction.ts";
import { club, showReport } from "./club.ts";
import { lab } from "./lab.ts";
import { history, league } from "./league.ts";
import { packs } from "./packs.ts";
import { complete, prepare } from "./race.ts";
import { change, money, nav, openTab, type Tab } from "./shared.ts";
import { squad } from "./squad.ts";
import { trades } from "./trades.ts";

const TABS: Record<Tab, (st: Ultimate) => Html> = { Club: club, Squad: squad, "The Lab": lab, Packs: packs, Trades: trades, Auction: auction, League: league, History: history };
addScreen("ultimate", () => {
  const st = ultimate(), own = mine(st), ready = !!st.rival, dot: Partial<Record<Tab, boolean>> = { Packs: st.packs.length > 0 || !!st.open, Trades: st.offers.length > 0, Auction: (st.market?.round ?? 3) < 3, Squad: squadOf(st, st.me).some((n) => canUpgrade(st.cards[n])) };
  const side = (action: string, label: string, style = "") => html`<button type="button" class="btn bm-btn bm-btn--sm ${style}" style="width:100%;" data-do="${action}">${label}</button>`;
  return html`<div class="career-shell ult"><div class="career-sidebar"><div class="career-sidebar__header"><div class="ult-side">${flag(own.code, 58)}<b>${own.name}</b></div><div class="ult-side__facts"><div><span>Season ${st.season}</span><span>${st.weekend > WEEKENDS ? "Summer" : `Weekend ${st.weekend} / ${WEEKENDS}`}</span></div><div class="${cls("ult-side__coins", st.coins < 0 && "is-debt")}">${money(st.coins)}</div></div></div>
      <div class="career-nav">${(Object.keys(TABS) as Tab[]).filter((t) => t !== "Auction" || !!st.market).map((t) => because(!ready && t !== "Packs" && "Open your first pack", html`<button class="${cls("career-nav-item", t === nav.tab && "active")}" data-do="ult_open_tab" data-tab="${t}" ${!ready && t !== "Packs" && html`disabled`}>${t}${dot[t] && t !== nav.tab && html`<span class="nav-dot"></span>`}</button>`))}</div>
      <div class="career-sidebar__actions">${side("home", "\u2190 Home", "bm-btn--ghost")}${side("career_save", "Save")}${side("settings", "Settings", "bm-btn--ghost")}</div></div>
    <div class="career-content"><div class="career-content__topbar"><div class="career-content__title">${nav.tab}</div></div><div class="career-content__body" data-key="${nav.tab}">${TABS[nav.tab](st)}</div></div></div>`;
});
on({
  ult_race() { prepare(ultimate()); },
  ult_weekend: change((st) => {
    if (!complete(st)) return;
    finishWeekend(st);
    openTab("Club");
    showReport(st);
  }),
  ult_rest: change((st) => {
    while (st.weekend <= WEEKENDS) finishWeekend(st);
    openTab("Club");
  }),
  ult_next_season() {
    if (ultimate().market!.round > 2) return begin();
    app.modal = dialog("Start the season?", html`<p>${ultimate().market!.keep ? `The auction goes on without you. The ${ultimate().market!.keep!.length} athletes you keep stay for another season.` : "The auction goes on without you. Athletes whose contracts ran out will leave."}</p>`, html`${button("Not yet", "modal_close", "bm-btn--ghost")}${button("Start", "ult_begin", "bm-btn--primary")}`);
  },
  ult_begin() { begin(); },
});
function begin(): void {
  const st = ultimate();
  startSeason(st);
  openTab("Club");
  save();
  notify(`Season ${st.season}`, "message", 3);
}
