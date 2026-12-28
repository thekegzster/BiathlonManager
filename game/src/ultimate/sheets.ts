// The team the other club of a duel sends out. What the player sees is who they expect: the coach
// may still change one thing, and does so more often after losing the race before.
import { chance, pickOne } from "../core/rng.ts";
import type { Gender } from "../core/types.ts";
import { sortBy } from "../core/util.ts";
import { baseOf, squadOf } from "./cards.ts";
import { duelOf, other, type Slot } from "./cup.ts";
import { legsOf } from "./legs.ts";
import { legsFor, ready } from "./season.ts";
import type { Sheet, Ultimate } from "./types.ts";

const CHANGE = { usual: 0.35, beaten: 0.6 };
const CLOSE = 10; // points an athlete from the bench can be weaker and still be thought of
/** The best last, a good one first; some start with the best. */
const ORDERS: Record<number, { usual: number[]; front: number[] }> = { 4: { usual: [1, 3, 2, 0], front: [0, 3, 2, 1] }, 2: { usual: [1, 0], front: [0, 1] }, 1: { usual: [0], front: [0] } };

/** On which leg the player's strongest ran the last time they raced like this, counted within the gender. */
function theirBest(st: Ultimate, r: Slot, g: Gender): number | null {
  const last = st.races.findLast((x) => x.type === r.type && x.results.some((t) => t.nation === st.me));
  if (!last) return null;
  const own = legsOf(last.results.filter((t) => t.nation === st.me)).map((l) => l.name).filter((n) => st.cards[n] && baseOf(st, n).gender === g);
  return own.length ? own.indexOf(sortBy(own, (n) => -ready(st, n))[0]) : null;
}
function draw(st: Ultimate, r: Slot, foe: string): Sheet {
  const races = duelOf(st, foe)!.races, beaten = !!races.length && races.at(-1)!.winner !== foe, front = ["spender", "young"].includes(st.clubs.find((c) => c.code === foe)!.style);
  const team: string[] = [], others: Sheet["others"][] = [];
  for (const [g, n] of legsFor(r)) {
    const best = sortBy(squadOf(st, foe, g), (x) => -ready(st, x), (x) => x), four = best.slice(0, n), order = ORDERS[n][front ? "front" : "usual"].map((i) => four[i]), at = beaten ? theirBest(st, r, g) : null, from = team.length;
    // After a defeat their strongest goes where the player's was
    if (at !== null && at < order.length) {
      const now = order.indexOf(four[0]);
      [order[now], order[at]] = [order[at], order[now]];
    }
    team.push(...order);
    const bench = best[n], tired = sortBy(four, (x) => st.cards[x].energy)[0];
    if (bench && ready(st, bench) > ready(st, tired) - CLOSE) others.push([{ leg: from + order.indexOf(tired), name: bench }]);
    if (n > 1) {
      const a = order.indexOf(four[0]), b = pickOne(order.map((_, i) => i).filter((i) => i !== a));
      others.push([{ leg: from + a, name: order[b] }, { leg: from + b, name: order[a] }]);
    }
  }
  const change = others.length ? pickOne(others) : [], real = [...team];
  if (chance(beaten ? CHANGE.beaten : CHANGE.usual)) for (const c of change) real[c.leg] = c.name;
  return { weekend: st.weekend, slot: r.slot, club: foe, team, others: change, real };
}
/** The other club's team for a race of the player's duel; the same however often one looks. */
export function sheetFor(st: Ultimate, r: Slot): Sheet | null {
  const d = duelOf(st, st.me), foe = d && !d.winner ? other(d, st.me) : null;
  if (!foe) return null;
  const s = st.sheet, squad = new Set(squadOf(st, foe));
  if (s?.weekend === st.weekend && s.slot === r.slot && s.club === foe && [...s.team, ...s.real].every((n) => squad.has(n))) return s;
  return st.sheet = draw(st, r, foe);
}
