// The World Cup at home: the bid in the preseason, or the course once it is ours.
import { affordsBid, bids, bidWord, buildCourse, canBid, nextWorldCup, ownWorldCup, placeBid, rivalBidders } from "../../career/hosting.ts";
import type { Career } from "../../career/types.ts";
import { climbShape } from "../../race/climb.ts";
import { type Course, COURSES } from "../../race/home_venues.ts";
import { venue, withCourse } from "../../race/venues.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, windFlag } from "../parts.ts";
import { change, coins, press } from "./shared.ts";

/** The big climb from the side, as steep as it will be. */
function hill(venueId: string): Html {
  const shape = climbShape(venueId), ys = shape.reduce((all, s) => [...all, all.at(-1)! + s], [0]), at = (i: number) => `${(200 * i / shape.length).toFixed(1)},${(62 - 47 * ys[i] / shape.length).toFixed(1)}`;
  return html`<svg class="course-card__hill" viewBox="0 0 200 66" preserveAspectRatio="none" aria-hidden="true"><path d="M0,66 L${ys.map((_, i) => at(i)).join(" L")} L200,66 Z"/></svg>`;
}
function course(st: Career): Html {
  const mine = ownWorldCup(st)!, { name, country } = venue(mine.venue_id)!, week = st.calendar.races.find((r) => r.series === "World Cup" && r.round === mine.round)!.week;
  return html`<section class="season-panel host"><div class="host__top">${flag(country, 30)}<div><h2>World Cup in ${name}</h2><span>Week ${week}. Which course do you build?</span></div></div>
    <div class="host__options">${(Object.keys(COURSES) as Course[]).map((c) => press("host_course", c, cls("course-card", mine.course === c && "is-picked"), html`${hill(withCourse(mine.venue_id, c))}<span class="course-card__name">${COURSES[c].label}${!!COURSES[c].windy && windFlag(0.7)}</span><span class="course-card__text">${COURSES[c].text}</span>`,
      html`aria-pressed="${String(mine.course === c)}"`))}</div></section>`;
}
function bid(st: Career): Html {
  const now = st.hosting?.bid?.step;
  return html`<section class="season-panel host"><div class="host__top">${flag(st.nation, 30)}<div><h2>Host a World Cup in ${st.season + 1}</h2><span class="host__rivals">Also bidding ${rivalBidders(st).map((n) => html`${flag(n, 14)}${n}`)}</span></div></div>
    <div class="host__options">${bids(st).map((b) => press("host_bid", b.step, cls("bid", now === b.step && "is-picked"), html`${coins(b.pay)}<span>${bidWord(b.chance)}</span>`,
      html`aria-pressed="${String(now === b.step)}" ${now !== b.step && !affordsBid(st, b.pay) && html`disabled`}`))}</div></section>`;
}
export const hostPanel = (st: Career): Html | false => ownWorldCup(st) ? course(st) : canBid(st) && !nextWorldCup(st) && bid(st);
on({
  host_bid: change((st, step) => placeBid(st, +step)),
  host_course: change((st, c) => buildCourse(st, c as Course)),
});
