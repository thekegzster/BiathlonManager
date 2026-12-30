// Plays an Ultimate Team with a sensible stand-in player, to see how fast a club can grow.
// deno run -A tools/play_ultimate.ts <seasons> <seed> [saver|shopper]
import { setSeed } from "../src/core/rng.ts";
import type { Gender } from "../src/core/types.ts";
import { count, mean, round, sum } from "../src/core/util.ts";
import { baseOf, bestFirst, buyout, canUpgrade, mine, overall, priceOf, squadOf, upgradeCard, upgradesOf, wagesOf } from "../src/ultimate/cards.ts";
import { DEADLINE, SQUAD, WEEKENDS } from "../src/ultimate/clubs.ts";
import { buyPack, cantSign, holdTryout, openStored, PACKS, sellCard, signCard, signStarters, signTrial } from "../src/ultimate/packs.ts";
import { finishWeekend, firstWeekend, newUltimate, release, starters, startSeason } from "../src/ultimate/season.ts";
import { placesOf } from "../src/ultimate/cup.ts";
import { enterLab } from "../src/ultimate/lab.ts";
import { answer, bid, cantTake, keepTeam, lotsForMe, lotsNow, nextBid, pass, runOn, signFor } from "../src/ultimate/market.ts";
import { borrow, cantBorrow, lendable } from "../src/ultimate/loans.ts";
import { acceptOffer, fairness, propose } from "../src/ultimate/trades.ts";
import type { Deal, Ultimate } from "../src/ultimate/types.ts";
import { valueOf } from "../src/ultimate/cards.ts";

const [seasons = "6", seed = "1", way = "shopper"] = Deno.args;
setSeed(Number(seed));
const st = newUltimate("test", "Test", { name: "Test Club", code: "TST", colors: ["#111111", "#eeeeee"], symbol: "star", home: "MART" }), GENDERS: Gender[] = ["M", "W"];
const power = (code: string) => mean(GENDERS.flatMap((g) => starters(st, code, g).map((n) => overall(st, n))));
function deal(): void {
  for (const n of bestFirst(st, st.open!.left)) {
    const g = baseOf(st, n).gender, team = bestFirst(st, squadOf(st, st.me, g)), worst = team.at(-1)!, need = team.length < SQUAD.most;
    if (!need && overall(st, n) > overall(st, worst) + 2) {
      const cost = buyout(st, worst);
      if (st.coins > cost + 100) { st.coins -= cost; release(st, worst); }
    }
    if ((need || overall(st, n) > overall(st, worst) + 2) && !cantSign(st, n, 2)) signCard(st, n, 2); else sellCard(st, n);
  }
  st.open = null;
}
/** Tries to swap a pair of its middling athletes for a better one. */
function swap(st: Ultimate): void {
  for (const c of st.clubs.filter((c) => c.code !== st.me && c.league === mine(st).league)) for (const g of GENDERS) {
    const own = bestFirst(st, squadOf(st, st.me, g)), other = bestFirst(st, squadOf(st, c.code, g));
    for (const y of other.slice(1, 5)) for (const x of own.slice(0, 4)) {
      if (overall(st, y) < overall(st, x) + 1) continue;
      const d: Deal = { club: c.code, theirs: [y], mine: [x], coins: 0 };
      for (const coins of [0, 200, 500]) if (coins < st.coins - 400 && fairness(st, { ...d, coins }) >= 1 && propose(st, { ...d, coins }) === "yes") return;
    }
  }
}
function manage(): void {
  while (st.packs.length) { openStored(st, st.packs[0]); deal(); }
  for (const n of squadOf(st, st.me)) while (canUpgrade(st.cards[n])) upgradeCard(st.cards[n], st.cards[n].up.prone > st.cards[n].up.stand ? "stand" : "prone");
  // A reserve works in The Lab
  if (!st.lab) for (const n of GENDERS.flatMap((g) => bestFirst(st, squadOf(st, st.me, g)).slice(4))) if (!enterLab(st, n)) break;
  const [help] = lendable(st).filter((n) => !cantBorrow(st, n));
  if (help) { borrow(st, help); console.log("loan", help, round(overall(st, help)), "team", round(power(st.me))); }
  const reserve = 1.5 * wagesOf(st, st.me), kinds = way === "saver" ? ["ultimate", "rare"] as const : ["rare", "standard"] as const;
  for (const k of kinds) while (st.coins - PACKS[k].price > reserve) { buyPack(st, k); deal(); if (way !== "saver" && k === "standard") break; }
  for (const o of [...st.offers]) if (sum(o.theirs.map((n) => valueOf(st, n))) - o.coins > 1.0 * sum(o.mine.map((n) => valueOf(st, n)))) acceptOffer(st, o.id);
  if (st.weekend <= DEADLINE) swap(st);
  for (const g of GENDERS) while (squadOf(st, st.me, g).length < SQUAD.least) {
    holdTryout(st, g);
    if (!signTrial(st, st.trial!.names[2])) break;
  }
}
while (st.packs.length) { openStored(st, "starter"); signStarters(st); st.open = null; }
firstWeekend(st);
console.log("start", round(power(st.me)), "of", st.clubs.filter((c) => c.league === "ibu").map((c) => round(power(c.code))).join(" "), "| wc", st.clubs.filter((c) => c.league === "wc").map((c) => round(power(c.code))).join(" "), "wages", wagesOf(st, st.me));
/** Bids for everybody who would race for the club, up to a price that makes sense. */
function auction(): string {
  const m = st.market!, own = lotsNow(st).filter((n) => m.lots[n].from === st.me).length, before = st.coins, all = lotsNow(st).length;
  if (m.keep) {
    m.keep = m.keep.filter((n) => overall(st, n) > 60);
    keepTeam(st);
  }
  let clicks = 0, live = 0;
  while (m.round < 3) {
    const g4 = (g: Gender) => overall(st, bestFirst(st, squadOf(st, st.me, g))[3] ?? "") || 0, want = (n: string) => overall(st, n) > (squadOf(st, st.me, baseOf(st, n).gender).length > 3 ? g4(baseOf(st, n).gender) : 45);
    m.marked = lotsForMe(st).filter((n) => !cantTake(st, n) && want(n)).slice(0, 14);
    do {
      runOn(st);
      const l = m.live;
      if (!l) break;
      live++;
      const most = Math.min(st.coins * 0.55, 0.75 * priceOf(overall(st, l.name)));
      while (!l.sold) { if (nextBid(st) <= most && bid(st, nextBid(st))) { clicks++; answer(st); } else pass(st); }
      if (st.cards[l.name].club === st.me) signFor(st, l.name, 2);
    } while (m.queue);
  }
  const mine = m.sold.filter((x) => x.to === st.me), rate = (r: number) => { const s = m.sold.filter((x) => x.round === r); return `${s.length} at ${round(mean(s.map((x) => x.price / priceOf(overall(st, x.name)))), 2)}`; };
  return `auction ${all} lots, ${own} own; sold r1 ${rate(1)}, r2 ${rate(2)}; live ${live}, bids ${clicks}; won ${mine.map((x) => `${round(overall(st, x.name))}@${x.price}${x.from === st.me ? "*" : ""}`).join(" ")} spent ${before - st.coins}`;
}
for (let s = 1; s <= Number(seasons); s++) {
  const began = performance.now(), from = power(st.me);
  const ups = new Map(Object.entries(st.cards).map(([n, c]) => [n, upgradesOf(c)])), rated = new Map(Object.keys(st.cards).map((n) => [n, overall(st, n)]));
  let tasks = 0, tired = 0;
  while (st.weekend <= WEEKENDS) { manage(); finishWeekend(st); tasks += st.report!.goals; tired += count(squadOf(st, st.me), (n) => st.cards[n].energy < 60); }
  const grew = (who: string, f: (club: string) => boolean) => { const names = Object.keys(st.cards).filter((n) => ups.has(n) && f(st.cards[n].club ?? st.market!.lots[n]?.from ?? "")); return `${who} ${round(mean(names.map((n) => upgradesOf(st.cards[n]) - ups.get(n)!)), 2)} (${round(mean(names.map((n) => overall(st, n) - rated.get(n)!)), 2)})`; }, leagueIs = (l: string) => (code: string) => code !== st.me && st.clubs.some((c) => c.code === code && c.league === l);
  console.log("upgrades each (and overall):", grew("own", (c) => c === st.me), grew("ibu", leagueIs("ibu")), grew("wc", leagueIs("wc")), "tired", tired);
  const p = st.past.at(-1)!, wages = wagesOf(st, st.me), team = bestFirst(st, squadOf(st, st.me));
  console.log(`S${s} ${p.league} place ${p.place} ${p.cup!.run} seeded ${st.cups![p.league]!.seeds.indexOf(st.me) + 1} races ${st.races.filter((r) => r.results.some((x) => x.nation === st.me)).length} ${p.moved ?? ""} team ${round(from, 1)}->${round(power(st.me), 1)} wages ${wages} coins ${round(st.coins)} tasks ${tasks} goals ${st.goals.filter((g) => g.done).length}/4 best ${team.slice(0, 3).map((n) => round(overall(st, n))).join("/")} ups ${round(sum(team.map((n) => upgradesOf(st.cards[n]))))} trades ${st.count.trades} ms ${st.milestones.length} ${JSON.stringify(st.book)} champ ${p.champions.wc} | other ${st.clubs.filter((c) => c.league !== p.league).map((c) => round(power(c.code))).sort((a, b) => b - a).join(" ")} | league ${[...placesOf(st, p.league).keys()].map((c) => c + round(power(c))).join(" ")} ${round((performance.now() - began) / 1000)}s`);
  if (st.lab) console.log("lab", st.lab.name, st.lab.skill, "upgrades", upgradesOf(st.cards[st.lab.name]) - (ups.get(st.lab.name) ?? 0));
  console.log(auction());
  manage();
  startSeason(st);
}
console.log("cards", Object.keys(st.cards).length, "save", round(JSON.stringify(st).length / 1000), "kB");
