// The rival nations: who coaches them, and how the winter against them is going.
import { CHAMPS } from "../../career/calendar.ts";
import { type Fight, fights, rivalPays, rivalTeams, STYLES } from "../../career/rival_teams.ts";
import type { Career } from "../../career/types.ts";
import { countryName } from "../../core/data.ts";
import { portrait } from "../face.ts";
import { cls, type Html, html } from "../html.ts";
import { flag } from "../parts.ts";
import { coins, panel, section } from "./shared.ts";

function rivalLine(st: Career, i: number, fight: Fight, when: "before" | "now" | "after" = "now"): Html {
  const { nation } = rivalTeams(st)[i], c = st.rival_teams!.coaches[nation], { won, lost, rounds } = fight;
  return html`<div class="rival-team"><div class="rival-team__top">${portrait({ name: c.name, nation, gender: c.gender, age: st.season - c.born })}<div class="rival-team__who"><button type="button" data-do="country_open" data-nation="${nation}">${flag(nation, 15)}${countryName(nation)}</button><span>${c.name}</span><span>${STYLES[c.style].label}</span></div>
      ${when !== "before" && html`<span class="${cls("rival-team__score", won > lost && "is-up", won < lost && "is-down")}" aria-label="${won} to ${lost}">${won}\u2013${lost}</span>`}${(when !== "after" || won > lost) && coins(rivalPays(i), true)}</div>
    ${rounds.length > 0 && html`<div class="rival-team__rounds">${rounds.map((r) => html`<i class="${cls(r.won === true && "is-won", r.won === false && "is-lost", r.series === CHAMPS && "is-double")}" title="${r.venue}"></i>`)}</div>`}</div>`;
}
const lines = (st: Career, when?: "before" | "after") => fights(st).map((f, i) => rivalLine(st, i, f, when));
export const rivalNations = (st: Career): Html | false => rivalTeams(st).length > 0 && section("Rival nations", lines(st));
/** Before the season: whom to beat this winter. */
export const rivalPanel = (st: Career): Html | false => rivalTeams(st).length > 0 && panel("Finish Ahead Of", lines(st, "before"));
/** After it: whether that worked. */
export const rivalReview = (st: Career): Html | false => rivalTeams(st).length > 0 && panel("Rival Nations", lines(st, "after"));
