// A World Cup at home. In the preseason the player can bid for a round of next winter's World Cup;
// two other nations want it as well, and it is decided during the season. Whoever gets it builds
// the course before that season, sends at least a few athletes whatever their places, and earns
// money from the tickets.
import { chance, pickOne, pickSome } from "../core/rng.ts";
import { clamp, round, unique } from "../core/util.ts";
import type { Course } from "../race/home_venues.ts";
import { homeOf, venue, venues, withCourse } from "../race/venues.ts";
import { budgetLeft, budgetTotal } from "./budget.ts";
import { tell } from "./inbox.ts";
import { racesOf } from "./standings.ts";
import type { Career, Hosting } from "./types.ts";

export const BID_LINE = "World Cup bid", TICKETS_LINE = "Home World Cup", BACK_LINE = "Bid returned";
export const DECISION_WEEK = 5;
export const HOST_PLACES = 3; // athletes the host can always send, men and women
export const HOME_FORM = 1.5; // rating points in front of their own crowd
const CHANCES = [0.3, 0.55, 0.8], PATIENCE = 0.1; // more with every bid that was lost before
const MAX_TICKETS = 5;

const hosting = (st: Career): Hosting => st.hosting ??= { lost: 0 };
/** The player's own World Cup this season. */
export const ownWorldCup = (st: Career): Hosting["now"] => st.hosting?.now?.nation === st.nation ? st.hosting.now : undefined;
export const nextWorldCup = (st: Career): Hosting["next"] => st.hosting?.next?.nation === st.nation ? st.hosting.next : undefined;
export const isHost = (st: Career, info: { series: string; round: number }): boolean => info.series === "World Cup" && ownWorldCup(st)?.round === info.round;

// ---- The bid -----------------------------------------------------------------

/** Rich teams pay more for the same event. */
const unit = (st: Career) => clamp(round((budgetTotal(st) - (st.money.income[BID_LINE] ?? 0)) / 15), 1, 4);
export interface Bid {
  step: number;
  pay: number;
  chance: number;
}
export const bids = (st: Career): Bid[] => CHANCES.map((p, step) => ({ step, pay: (step + 1) * unit(st), chance: Math.min(0.9, p + PATIENCE * (st.hosting?.lost ?? 0)) }));
export const bidWord = (p: number): string => p < 0.45 ? "Outsider" : p < 0.7 ? "Good chance" : "Favourite";
/** Those who host this season wait a year. */
export const canBid = (st: Career): boolean => !!st.offseason && !st.offseason.team && !ownWorldCup(st) && homeOf(st.nation).length > 0;
export const affordsBid = (st: Career, pay: number): boolean => budgetLeft(st) - (st.money.income[BID_LINE] ?? 0) >= pay;
/** Who else wants it: always the same two before a season. */
export function rivalBidders(st: Career): string[] {
  const h = hosting(st);
  if (h.rivals?.season !== st.season) h.rivals = { season: st.season, nations: pickSome(unique(venues.map((v) => v.country)).filter((n) => n !== st.nation), 2) };
  return h.rivals.nations;
}
/** Choosing the same again takes it back. */
export function placeBid(st: Career, step: number): void {
  const h = hosting(st), bid = bids(st)[step];
  if (!canBid(st) || !bid || !affordsBid(st, bid.pay)) return;
  delete st.money.income[BID_LINE];
  if (h.bid?.step === step) { delete h.bid; return; }
  h.bid = { ...bid, nation: st.nation };
  st.money.income[BID_LINE] = -bid.pay;
}
/** In the middle of the season. Whoever loses gets half of the money back. */
export function decideBid(st: Career): void {
  const h = hosting(st), { bid } = h;
  if (!bid || st.week < DECISION_WEEK) return;
  const won = chance(bid.chance), nation = won ? bid.nation : pickOne(rivalBidders(st));
  h.next = { nation, venue_id: pickOne(homeOf(nation)).venue_id };
  h.lost = won ? 0 : h.lost + 1;
  if (!won) h.back = { nation: bid.nation, pay: Math.ceil(bid.pay / 2) };
  delete h.bid;
  tell(st, { kind: "host", nation, venue: venue(h.next.venue_id)!.name, season: st.season + 1, won });
}

// ---- The event ---------------------------------------------------------------

/** A new season has its calendar. */
export function openHosting(st: Career): void {
  const h = hosting(st), { next } = h, stop = next && st.calendar.world_cup_stops.find((s) => s.venue_id === next.venue_id);
  h.now = next && stop ? { ...next, round: stop.round } : undefined;
  delete h.next;
  delete h.back;
}
export function buildCourse(st: Career, course: Course): void {
  const mine = ownWorldCup(st);
  if (!mine || !st.offseason) return;
  mine.course = course;
  const venue_id = withCourse(mine.venue_id, course), here = (x: { series: string; round: number }) => x.series === "World Cup" && x.round === mine.round;
  for (const x of [...st.calendar.world_cup_stops, ...st.calendar.races]) if (here(x)) x.venue_id = venue_id;
}
/** What it brings with the next budget: more if the home team gave them something to see. */
export function hostIncome(st: Career): Record<string, number> {
  const mine = ownWorldCup(st), back = st.hosting?.back, out: Record<string, number> = {};
  if (back?.nation === st.nation) out[BACK_LINE] = back.pay;
  if (!mine) return out;
  const best = Math.min(...racesOf(st.history).filter((r) => isHost(st, r)).flatMap((r) => r.results.filter((x) => x.nation === st.nation).map((x) => x.rank)));
  out[TICKETS_LINE] = Math.min(MAX_TICKETS, 1 + unit(st) + (best === 1 ? 2 : best <= 3 ? 1 : 0));
  return out;
}
