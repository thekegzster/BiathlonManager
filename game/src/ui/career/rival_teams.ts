// The teams to beat: what is at stake, both countries under each other, and every weekend so far.
import { nationsCup } from "../../career/standings.ts";
import { type Fight, fights, rivalPays, rivalTeams } from "../../career/rival_teams.ts";
import type { Career, Stake } from "../../career/types.ts";
import { bestOverall, placesNext, PROMOTION_PLACE } from "../../career/world.ts";
import { countryName, nationSpots } from "../../core/data.ts";
import type { Gender } from "../../core/types.ts";
import { ordinal } from "../../core/util.ts";
import { cls, type Html, html } from "../html.ts";
import { flag } from "../parts.ts";
import { coins, numberOf, panel, section, thousands } from "./shared.ts";

type When = "before" | "now" | "after";
const signed = (n: number): string => n === 0 ? "0" : `${n > 0 ? "+" : "\u2212"}${thousands(Math.abs(n))}`;
const tone = (n: number | null) => n ? n > 0 ? "is-up" : "is-down" : "";
const whose = (g: Gender) => g === "M" ? "Men's" : "Women's";

function title(st: Career, stake: Stake, when: When): string {
  if (stake.kind === "cup") return st.goals?.find((g) => g.kind === "nations")?.label ?? "Nations Cup";
  return stake.kind === "places" ? `${whose(stake.gender)} World Cup places${when === "before" ? "" : " next winter"}` : `${whose(stake.gender)} first World Cup place: top ${PROMOTION_PLACE} in the IBU Cup`;
}
/** Where a nation stands in what it is about. */
function standing(st: Career, stake: Stake, raced: boolean): (nation: string) => Html | string | false {
  if (stake.kind === "cup") {
    const table = raced ? new Map(nationsCup(st.history).map((l) => [l.nation, l.rank])) : new Map<string, number>();
    return (n) => table.has(n) && ordinal(table.get(n)!);
  }
  const { gender } = stake;
  if (stake.kind === "first") return (nat) => { const best = bestOverall(st.standings, "ibu_cup", { nat, gender, spots: 0, wc_spots: 0 }); return best < Infinity && html`<span class="${cls(best <= PROMOTION_PLACE && "is-up")}">${ordinal(best)}</span>`; };
  const next = raced ? placesNext(st) : st.world.nations;
  return (n) => { const places = nationSpots(n, gender, next), was = nationSpots(n, gender, st.world.nations); return html`${numberOf(places, "place")}${places !== was && html`<i class="move is-${places > was ? "up" : "down"}">${places > was ? "\u2191" : "\u2193"}</i>`}`; };
}
/** How much better or worse than them, by weekend. */
const weekends = ({ stops }: Fight): Html => html`<div class="foe__stops">${stops.map((s) => html`<span class="${cls("foe__stop", s.by === null && "is-later", s.by !== null && !s.done && "is-live")}" title="${s.venue}">${flag(s.country, 15)}<b class="${tone(s.by)}">${s.by === null ? "\u2013" : signed(s.by)}</b></span>`)}</div>`;
function card(st: Career, fight: Fight, i: number, when: When): Html {
  const { nation, stake, mine, theirs } = fight, raced = when !== "before" && fight.stops.some((s) => s.by !== null), at = standing(st, stake, raced);
  const side = (n: string, points: number, other: number) => html`<div class="${cls("foe__team", n === st.nation && "is-own")}"><button type="button" class="foe__who" data-do="country_open" data-nation="${n}">${flag(n, 20)}${countryName(n)}</button>
    <span class="foe__at">${at(n)}</span>${raced && html`<b class="${cls("foe__points", points > other && "is-ahead")}">${thousands(points)}</b>`}</div>`;
  const rows = [{ n: st.nation, p: mine, o: theirs }, { n: nation, p: theirs, o: mine }];
  return html`<div class="foe"><div class="foe__top"><span>${title(st, stake, when)}</span>${(when !== "after" || mine > theirs) && coins(rivalPays(i), true)}</div>
    ${(theirs > mine ? rows.reverse() : rows).map((r) => side(r.n, r.p, r.o))}${raced && weekends(fight)}</div>`;
}
const cards = (st: Career, when: When) => fights(st).map((f, i) => card(st, f, i, when));
export const rivalNations = (st: Career): Html | false => rivalTeams(st).length > 0 && section("Teams to Beat", cards(st, "now"));
/** Before the season: whom to beat this winter. */
export const rivalPanel = (st: Career): Html | false => rivalTeams(st).length > 0 && panel("Teams to Beat", cards(st, "before"));
/** After it: whether that worked. */
export const rivalReview = (st: Career): Html | false => rivalTeams(st).length > 0 && panel("Teams to Beat", cards(st, "after"));
