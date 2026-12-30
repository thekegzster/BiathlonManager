// Trades. Every club looks at a deal in its own way: what it gets against what it gives, by its
// style and by what its squad needs.
import { chance, pickOne, pickSome, shuffle, uniform } from "../core/rng.ts";
import { round, sortBy, sum } from "../core/util.ts";
import { baseOf, clubOf, overall, squadOf, valueOf, wageLimit, wagesOf } from "./cards.ts";
import { DEADLINE, SQUAD, WEEKENDS } from "./clubs.ts";
import { suits } from "./mix.ts";
import { say } from "./season.ts";
import type { Deal, Offer, Ultimate } from "./types.ts";

export const tradesOpen = (st: Ultimate): boolean => st.weekend <= DEADLINE || st.weekend > WEEKENDS;
export const PATIENCE = 3; // proposals a club listens to on a weekend
const MARGIN = { spender: 1.02, young: 1.08, bargain: 1.2, loyal: 1.08, steady: 1.12 };

const isYoung = (st: Ultimate, n: string) => (baseOf(st, n).age ?? 27) < 24;
/** What a card is worth to a club that gets it, or has it. */
function worth(st: Ultimate, club: string, name: string, has: boolean): number {
  const c = clubOf(st, club), rating = overall(st, name), team = squadOf(st, club, baseOf(st, name).gender).filter((n) => n !== name), better = team.filter((n) => overall(st, n) >= rating).length;
  let x = valueOf(st, name);
  if (c.style === "spender") x *= rating >= 80 ? 1.2 : 0.8;
  if (c.style === "young") x *= isYoung(st, name) ? 1.35 : 0.9;
  if (c.style === "loyal") x *= baseOf(st, name).nation === c.country ? 1.35 : 0.92;
  if (c.style === "bargain") x *= has ? 1.05 : 0.95;
  // A starter for them, or one more for the bench; nobody gives away their best for nothing
  return x * (has ? better < 2 ? 1.18 : 1 : better < 2 ? 1.05 : better < 4 ? 0.85 : 0.45);
}
const pile = (xs: number[]) => sum([...xs].sort((a, b) => b - a).map((x, i) => x * [1, 0.6, 0.35][i])); // three small ones don't make a star
/** What the other club gets against what it gives; 1 or more is fair for them. */
export function fairness(st: Ultimate, d: Deal): number {
  const get = pile(d.mine.map((n) => worth(st, d.club, n, false))) + Math.max(0, d.coins), give = sum(d.theirs.map((n) => worth(st, d.club, n, true))) + 1.3 * Math.max(0, -d.coins);
  return get / Math.max(1, give) / MARGIN[clubOf(st, d.club).style];
}
/** Rules both clubs have to keep to; null when all is well. */
export function broken(st: Ultimate, d: Deal): string | null {
  const club = clubOf(st, d.club);
  if (!d.theirs.length && !d.mine.length) return "Nothing to trade";
  if (d.mine.some((n) => st.cards[n]?.club !== st.me) || d.theirs.some((n) => st.cards[n]?.club !== d.club)) return "Somebody has left in the meantime";
  if ([...d.mine, ...d.theirs].some((n) => st.cards[n].loan)) return "Nobody can trade an athlete on loan";
  if (d.mine.some((n) => n === st.lab?.name)) return "Somebody in The Lab can't be traded";
  if (d.coins > Math.max(0, st.coins)) return "You don't have the coins";
  if (-d.coins > club.coins) return `They only have ${round(club.coins)} coins`;
  for (const g of ["M", "W"] as const) {
    const mineIn = d.theirs.filter((n) => baseOf(st, n).gender === g).length, mineOut = d.mine.filter((n) => baseOf(st, n).gender === g).length, change = mineIn - mineOut, who = g === "M" ? "men" : "women";
    if (change > 0 && squadOf(st, st.me, g).length + change > SQUAD.most) return `You can't have more than ${SQUAD.most} ${who}`;
    if (change < 0 && squadOf(st, st.me, g).length + change < SQUAD.least) return `You need at least ${SQUAD.least} ${who}`;
    if (change > 0 && squadOf(st, d.club, g).length - change < SQUAD.least) return `They need at least ${SQUAD.least} ${who}`;
    if (change < 0 && squadOf(st, d.club, g).length - change > SQUAD.most) return `They have no room for more ${who}`;
  }
  const wages = (names: string[]) => sum(names.map((n) => st.cards[n].wage)), after = wagesOf(st, st.me) + wages(d.theirs) - wages(d.mine);
  if (after > wageLimit(st) && after > wagesOf(st, st.me)) return "Over your wage limit";
  const theirs = wagesOf(st, d.club) + wages(d.mine) - wages(d.theirs);
  if (theirs > 1.1 * wageLimit(st, d.club) && theirs > wagesOf(st, d.club)) return "Over their wage limit";
  return null;
}
/** To another club. In another league they start without points. */
function move(st: Ultimate, name: string, to: string, since: number): void {
  if (clubOf(st, st.cards[name].club!).league !== clubOf(st, to).league) delete st.solo[name];
  Object.assign(st.cards[name], { club: to, since });
}
function change(st: Ultimate, d: Deal): void {
  const season = st.weekend > WEEKENDS ? st.season + 1 : st.season;
  for (const [names, to] of [[d.theirs, st.me], [d.mine, d.club]] as const) for (const n of names) move(st, n, to, season);
  st.coins -= d.coins;
  clubOf(st, d.club).coins += d.coins;
  st.book.trades = (st.book.trades ?? 0) - d.coins;
  st.count.trades++;
  st.dealt.push(d.club);
  st.offers = st.offers.filter((o) => o.club !== d.club && ![...o.mine, ...o.theirs].some((n) => d.mine.includes(n) || d.theirs.includes(n)));
  const list = (names: string[]) => names.join(", ") || "coins";
  say(st, `${clubOf(st, d.club).name}: ${list(d.theirs)} for ${list(d.mine)}`, d.club);
}
/** What it would take for them to say yes, in coins from the player; null when coins don't help. */
export function priceFor(st: Ultimate, d: Deal): number | null {
  const more = (coins: number) => ({ ...d, coins }), from = 10 * Math.ceil(d.coins / 10);
  for (let coins = from; coins <= from + 4000; coins += 10) if (fairness(st, more(coins)) >= 1) return broken(st, more(coins)) ? null : coins;
  return null;
}
/** The price they named themselves. */
export function agree(st: Ultimate, d: Deal): boolean {
  if (st.dealt.includes(d.club) || !tradesOpen(st) || broken(st, d) || fairness(st, d) < 1) return false;
  change(st, d);
  return true;
}
export type Answer = "yes" | "close" | "far" | "no" | "done";
export function propose(st: Ultimate, d: Deal): Answer {
  if ((st.asked[d.club] ?? 0) >= PATIENCE || st.dealt.includes(d.club)) return "done";
  if (broken(st, d) || !tradesOpen(st)) return "no";
  const fair = fairness(st, d);
  if (fair >= 1) {
    change(st, d);
    return "yes";
  }
  st.asked[d.club] = (st.asked[d.club] ?? 0) + 1;
  return fair > 0.85 ? "close" : fair > 0.55 ? "far" : "no";
}

const COUNTERS = { close: 0.65, far: 0.6, no: 0.5 }; // how often they come back with something else
const OTHER_IDEA = ["How about this instead?", "Not that. But this I would do.", "Let me turn it around."], CHEEKY = ["You called me, so I pick.", "That's my price. Take it or leave it.", "Cheeky? Maybe. Think about it."];
/** What they would do instead of a deal they turned down: other athletes, and coins to go with it. Always good for them, and often better than fair. */
export function counterTo(st: Ultimate, d: Deal, said: Answer): Offer | null {
  if (said === "yes" || said === "done" || !chance(COUNTERS[said])) return null;
  const free = (club: string) => squadOf(st, club).filter((n) => !st.cards[n].loan), swap = (names: string[], out: string, by: string) => names.map((n) => n === out ? by : n);
  const own = free(st.me).filter((n) => !d.mine.includes(n)), wanted = sortBy(own, (n) => -worth(st, d.club, n, false) / valueOf(st, n) - uniform(0, 0.4)).slice(0, 6), ideas: Deal[] = [];
  for (const n of wanted) {
    for (const out of d.mine) if (baseOf(st, out).gender === baseOf(st, n).gender) ideas.push({ ...d, mine: swap(d.mine, out, n) });
    if (d.theirs.length && d.mine.length < 3) ideas.push({ ...d, mine: [...d.mine, n] });
  }
  for (const out of d.theirs) {
    for (const n of shuffle(free(d.club).filter((n) => !d.theirs.includes(n) && baseOf(st, n).gender === baseOf(st, out).gender && Math.abs(overall(st, n) - overall(st, out)) < 9)).slice(0, 3)) ideas.push({ ...d, theirs: swap(d.theirs, out, n) });
  }
  const cheeky = chance(0.4), goal = cheeky ? uniform(1.15, 1.5) : uniform(1, 1.08), total = (names: string[]) => sum(names.map((n) => valueOf(st, n))), found: Deal[] = [];
  for (const idea of shuffle(ideas)) {
    // The least that is worth it to them, within what both could and would pay
    const pay = 10 * Math.floor(clubOf(st, d.club).coins * 0.08), most = Math.min(st.coins, 0.6 * total([...idea.mine, ...idea.theirs]) + 100), enough = (coins: number) => fairness(st, { ...idea, coins }) >= goal;
    let low = -pay / 10, high = Math.floor(most / 10);
    if (high <= low || enough(10 * low) || !enough(10 * high)) continue;
    while (high - low > 1) {
      const mid = Math.floor((low + high) / 2);
      if (enough(10 * mid)) high = mid; else low = mid;
    }
    const coins = 10 * high;
    if (!broken(st, { ...idea, coins })) found.push({ ...idea, coins });
    if (cheeky && found.length) break;
  }
  // A cheeky club names the first thing it thinks of, the others what suits the player best
  const [best] = sortBy(found, (x) => -(total(x.theirs) + Math.max(0, -x.coins)) / (total(x.mine) + Math.max(0, x.coins)));
  return best ? { ...best, id: st.count.next++, text: pickOne(cheeky ? CHEEKY : OTHER_IDEA), seen: true, counter: true } : null;
}

// ---- Offers to the player ----------------------------------------------------

const LINES = {
  spender: ["We like this one. Name me a reason to say no.", "Money isn't the problem. Think about it."], young: ["We're building something. This one fits.", "The future belongs with us."],
  bargain: ["A small deal between friends.", "I shouldn't even offer this much."], loyal: ["This one belongs with us.", "Our fans have been asking."], steady: ["A fair deal for both of us.", "It makes sense. Look at it."],
};
const LAST_DAYS = ["The window closes on Sunday. Now or never.", "Last chance. My phone is on all night."];
/** Something a club would do, for one of the player's athletes. */
function offerFrom(st: Ultimate, club: string): Offer | null {
  const c = clubOf(st, club), own = squadOf(st, st.me).filter((n) => !st.cards[n].loan).filter((n) => st.cards[n].until > st.season || st.weekend <= WEEKENDS), wanted = sortBy(own, (n) => -worth(st, club, n, false) / valueOf(st, n) - uniform(0, 0.35)).slice(0, 3);
  if (!wanted.length) return null;
  const want = pickOne(wanted), pay = worth(st, club, want, false) / MARGIN[c.style], g = baseOf(st, want).gender, lack = squadOf(st, st.me, g).length <= SQUAD.least;
  const back = shuffle(squadOf(st, club).filter((n) => worth(st, club, n, true) <= pay * 0.98 && (!lack || baseOf(st, n).gender === g))), first = back.find((n) => worth(st, club, n, true) > pay * 0.6) ?? (lack ? back[0] : undefined);
  const theirs = first && (lack || chance(0.75)) ? [first] : [], rest = pay - sum(theirs.map((n) => worth(st, club, n, true))), coins = -Math.max(0, 10 * Math.floor(Math.min(rest / 1.3 * uniform(0.75, 1), c.coins * 0.8) / 10));
  if (!theirs.length && -coins < 0.4 * valueOf(st, want)) return null;
  const d: Offer = { id: st.count.next++, club, theirs, mine: [want], coins, text: pickOne(st.weekend === DEADLINE ? LAST_DAYS : LINES[c.style]) };
  return broken(st, d) ? null : d;
}
const PITCH = ["We have too many good ones. You don't.", "Not racing enough here. With you, that changes.", "You could use this one. We could use the money."];
/** An athlete of theirs who would start for the player, for coins and maybe somebody in return. */
function pitchFrom(st: Ultimate, club: string): Offer | null {
  const c = clubOf(st, club), g = pickOne(["M", "W"] as const), own = sortBy(squadOf(st, st.me, g).filter((n) => !st.cards[n].loan), (n) => -overall(st, n)), need = own[2] ? overall(st, own[2]) : 0;
  const [first] = shuffle(squadOf(st, club, g).filter((n) => !st.cards[n].loan && overall(st, n) > need + 1 && overall(st, n) < need + 14 && valueOf(st, n) < 1.5 * st.coins + 600));
  if (!first) return null;
  const price = worth(st, club, first, true) * MARGIN[c.style], swap = chance(0.6) ? shuffle(own.slice(2)).find((n) => worth(st, club, n, false) < price) : undefined;
  const d: Offer = { id: st.count.next++, club, theirs: [first], mine: swap ? [swap] : [], coins: 0, text: pickOne(PITCH) }, coins = priceFor(st, d);
  if (coins === null) return null;
  d.coins = coins;
  return broken(st, d) ? null : d;
}
export function makeOffers(st: Ultimate): void {
  st.offers = [];
  if (!tradesOpen(st)) return;
  const n = st.weekend === DEADLINE ? 3 : chance(0.65) ? chance(0.25) ? 2 : 1 : 0;
  for (const c of pickSome(st.clubs.filter((c) => c.code !== st.me), 12)) {
    if (st.offers.length >= n) break;
    const o = chance(0.4) ? pitchFrom(st, c.code) : offerFrom(st, c.code);
    if (o && !st.offers.some((x) => [...x.mine, ...x.theirs].some((n) => o.mine.includes(n) || o.theirs.includes(n)))) st.offers.push(o);
  }
}
export function acceptOffer(st: Ultimate, id: number): string | null {
  const o = st.offers.find((x) => x.id === id);
  if (!o) return "The offer is gone";
  const why = broken(st, o);
  if (!why) change(st, o);
  return why;
}

/** Clubs deal with each other, too: most of all just before the deadline. */
export function clubTrades(st: Ultimate): void {
  if (!tradesOpen(st)) return;
  for (let i = 0; i < (st.weekend === DEADLINE ? 4 : 1); i++) {
    const [a, b] = pickSome(st.clubs.filter((c) => c.code !== st.me), 2), mineOf = shuffle(squadOf(st, a.code));
    for (const x of mineOf.slice(0, 5)) {
      const y = squadOf(st, b.code).find((n) => baseOf(st, n).gender === baseOf(st, x).gender && Math.abs(valueOf(st, n) / valueOf(st, x) - 1) < 0.15 && suits(st, a.code, x, b.code, n));
      if (!y) continue;
      move(st, x, b.code, st.season);
      move(st, y, a.code, st.season);
      say(st, `${x} to ${b.name}, ${y} to ${a.name}`, a.code);
      break;
    }
  }
}
