// Two rivals and how their duels have gone.
import type { Career, Rival } from "../career/types.ts";
import { surname } from "../core/util.ts";
import { cls, type Html, html } from "./html.ts";
import { flag, headshot } from "./parts.ts";

const face = (name: string, nation: string | undefined) => {
  const photo = headshot(name);
  return html`<span class="duel__face">${photo ? html`<img src="${photo}" alt="">` : flag(nation, 20)}</span>`;
};
export function duel(st: Career, name: string, rival: Rival): Html {
  const nation = (who: string) => st.world.athletes.find((a) => a.fullName === who)?.nation, them = nation(rival.name);
  const side = (who: string, of: string | undefined, right = false) => html`<button type="button" class="${cls("duel__side", right && "is-right")}" data-do="athlete" data-name="${who}">${face(who, of)}<span class="duel__name">${right && headshot(who) && flag(of, 11)}${surname(who)}</span></button>`;
  return html`<div class="${cls("duel", rival.respect && "is-respect")}">${side(name, nation(name))}<span class="duel__score"><b class="${rival.won > rival.lost && "is-ahead"}">${rival.won}</b>\u2013<b class="${rival.lost > rival.won && "is-behind"}">${rival.lost}</b></span>${side(rival.name, them, true)}</div>`;
}
