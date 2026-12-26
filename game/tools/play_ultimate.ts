// Plays an Ultimate Team with a sensible stand-in player, to see how fast a club can grow.
// deno run -A tools/play_ultimate.ts <seasons> <seed> [saver|shopper]
import { setSeed } from "../src/core/rng.ts";
import type { Gender } from "../src/core/types.ts";
import { mean, round, sortBy, sum } from "../src/core/util.ts";
import { baseOf, bestFirst, buyout, canUpgrade, mine, overall, squadOf, upgradeCard, upgradesOf, wagesOf } from "../src/ultimate/cards.ts";
import { DEADLINE, SQUAD, WEEKENDS } from "../src/ultimate/clubs.ts";
import { buyPack, cantSign, openStored, PACKS, sellCard, signCard, tryout } from "../src/ultimate/packs.ts";
import { askFor, finishWeekend, firstWeekend, leaving, newUltimate, placesOf, release, renew, starters, startSeason } from "../src/ultimate/season.ts";
import { cupRun } from "../src/ultimate/cup.ts";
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
    const g = baseOf(st, n).gender, team = bestFirst(st, squadOf(st, st.me, g)), worst = team.at(-1)!, need = team.length < 6;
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
  for (const n of squadOf(st, st.me)) while (canUpgrade(st.cards[n])) upgradeCard(st.cards[n], "ski");
  const [help] = lendable(st).filter((n) => !cantBorrow(st, n));
  if (help) { borrow(st, help); console.log("loan", help, round(overall(st, help)), "team", round(power(st.me))); }
  const reserve = 1.5 * wagesOf(st, st.me), kinds = way === "saver" ? ["ultimate", "rare"] as const : ["rare", "standard"] as const;
  for (const k of kinds) while (st.coins - PACKS[k].price > reserve) { buyPack(st, k); deal(); if (way !== "saver" && k === "standard") break; }
  for (const o of [...st.offers]) if (sum(o.theirs.map((n) => valueOf(st, n))) - o.coins > 1.0 * sum(o.mine.map((n) => valueOf(st, n)))) acceptOffer(st, o.id);
  if (st.weekend <= DEADLINE) swap(st);
  for (const g of GENDERS) while (squadOf(st, st.me, g).length < SQUAD.least) tryout(st, g);
}
while (st.packs.length) { openStored(st, "starter"); for (const n of [...st.open!.left]) if (!cantSign(st, n, 2)) signCard(st, n, 2); else sellCard(st, n); st.open = null; }
firstWeekend(st);
console.log("start", round(power(st.me)), "of", st.clubs.filter((c) => c.league === "ibu").map((c) => round(power(c.code))).join(" "), "| wc", st.clubs.filter((c) => c.league === "wc").map((c) => round(power(c.code))).join(" "), "wages", wagesOf(st, st.me));
for (let s = 1; s <= Number(seasons); s++) {
  const began = performance.now(), from = power(st.me);
  let tasks = 0;
  while (st.weekend <= WEEKENDS) { manage(); finishWeekend(st); tasks += st.report!.goals; }
  console.log("cup", st.past.at(-1)!.cup!.run, "| won by", st.clubs.find((c) => c.code === st.past.at(-1)!.cup!.winner)!.league, st.past.at(-1)!.cup!.winner, "giant", st.milestones.includes("giant"));
  const p = st.past.at(-1)!, wages = wagesOf(st, st.me), team = bestFirst(st, squadOf(st, st.me));
  console.log(`S${s} ${p.league} place ${p.place} ${p.moved ?? ""} team ${round(from, 1)}->${round(power(st.me), 1)} wages ${wages} coins ${round(st.coins)} tasks ${tasks} goals ${st.goals.filter((g) => g.done).length}/4 best ${team.slice(0, 3).map((n) => round(overall(st, n))).join("/")} ups ${round(sum(team.map((n) => upgradesOf(st.cards[n]))))} trades ${st.count.trades} ms ${st.milestones.length} ${JSON.stringify(st.book)} champ ${p.champions.wc} | league ${[...placesOf(st).keys()].map((c) => c + round(power(c))).join(" ")} ${round((performance.now() - began) / 1000)}s`);
  for (const n of sortBy(leaving(st), (n) => -overall(st, n))) if (overall(st, n) >= power(st.me) - 6) renew(st, n, 2, Math.max(1, round(askFor(st, n))));
  manage();
  startSeason(st);
}
console.log("cards", Object.keys(st.cards).length, "save", round(JSON.stringify(st).length / 1000), "kB");
