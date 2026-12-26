// The cup: 24 clubs, five rounds, one between every two weekends. Every tie of a round is run in
// the same single mixed relay; a club goes through when it beats the one it was drawn against.
import { pickOne, shuffle } from "../core/rng.ts";
import { clamp, sortBy } from "../core/util.ts";
import { computeResults, type Result, type TeamResult } from "../race/results.ts";
import { clubOf, mine } from "./cards.ts";
import { WEEKENDS } from "./clubs.ts";
import { ENERGY, placesOf, type RaceSetup, relaySetup, say, simulate, starters } from "./season.ts";
import type { Cup, PackKind, Tie, Ultimate } from "./types.ts";

export const CUP_ROUNDS = ["First round", "Round of 16", "Quarter-final", "Semi-final", "Final"];
export const CUP_RACE = { type: "SMX", gender: "X", slot: -1 } as const;
/** For winning a tie of each round. */
export const CUP_PRIZE: { coins: number; pack?: PackKind }[] = [{ coins: 300 }, { coins: 500 }, { coins: 900, pack: "standard" }, { coins: 1500, pack: "rare" }, { coins: 3000, pack: "ultimate" }];
const BYES = 8;
/** Early on the World Cup clubs send their reserves: which of their athletes races in each round. */
const RESTED = [3, 2, 0, 0, 0];

export const tiesNow = (cup: Cup): Tie[] => cup.rounds.at(-1) ?? [];
const has = (code: string) => (t: Tie) => t.a === code || t.b === code;
export const tieOf = (cup: Cup, code: string, round = cup.rounds.length - 1): Tie | undefined => cup.rounds[round]?.find(has(code));
export const other = (t: Tie, code: string): string => t.a === code ? t.b : t.a;
/** The player's next cup race. */
export const cupTie = (st: Ultimate): Tie | null => {
  const t = st.cup && tieOf(st.cup, st.me);
  return t && !t.winner ? t : null;
};
/** Still in it: a tie to come, or straight into the next round. */
export const inCup = (st: Ultimate): boolean => !!st.cup && !st.cup.rounds.some((r) => r.some((t) => has(st.me)(t) && t.winner && t.winner !== st.me));

/** After a weekend: who meets whom before the next one. */
export function drawCup(st: Ultimate): void {
  if (st.weekend < 2 || st.weekend > WEEKENDS) return;
  let clubs: string[];
  if (st.weekend === 2) {
    const wc = [...placesOf(st, "wc").keys()];
    st.cup = { rounds: [], byes: wc.slice(0, BYES), venue: "" };
    clubs = [...wc.slice(BYES), ...placesOf(st, "ibu").keys()];
  } else {
    if (!st.cup) return;
    clubs = [...tiesNow(st.cup).map((t) => t.winner!), ...st.cup.rounds.length === 1 ? st.cup.byes : []];
  }
  const cup = st.cup!, order = shuffle(clubs);
  cup.rounds.push(Array.from({ length: order.length / 2 }, (_, i) => ({ a: order[2 * i], b: order[2 * i + 1] })));
  // The final is on neutral ground
  cup.venue = clubOf(st, pickOne(order.length > 2 ? order : st.clubs.map((c) => c.code).filter((c) => !order.includes(c)))).home;
  if (!cupTie(st)) simulateCup(st);
}
export function cupSetup(st: Ultimate, picks?: string[]): RaceSetup {
  const cup = st.cup!, round = cup.rounds.length - 1, order = [...placesOf(st, "wc").keys(), ...placesOf(st, "ibu").keys()], clubs = order.filter((c) => tieOf(cup, c));
  const team = (code: string) => (["W", "M"] as const).map((g) => {
    const all = starters(st, code, g);
    return all[Math.min(all.length - 1, code !== st.me && clubOf(st, code).league === "wc" ? RESTED[round] : 0)];
  });
  return relaySetup(st, clubs, CUP_RACE.type, CUP_RACE.gender, cup.venue, new Map(clubs.map((c, i) => [c, i + 1])), team, picks);
}
export function simulateCup(st: Ultimate): void {
  const setup = cupSetup(st);
  finishCup(st, computeResults(simulate(setup), CUP_RACE.type, false), setup.roster.map((s) => s.fullName));
}
/** Seconds behind the first; null for those who were lapped. */
const behind = (r?: TeamResult): number | null => {
  const time = r?.gap.match(/(\d+):(\d+)/);
  return r?.rank === 1 ? 0 : time ? 60 * +time[1] + +time[2] : null;
};
/** Books the round that has just been run. */
export function finishCup(st: Ultimate, results: Result[], people: string[]): void {
  const cup = st.cup!, round = cup.rounds.length - 1, line = new Map((results as TeamResult[]).map((r) => [r.nation, r])), rank = (c: string) => line.get(c)?.rank ?? 99, places = placesOf(st, "wc");
  for (const t of tiesNow(cup)) {
    t.winner = rank(t.a) <= rank(t.b) ? t.a : t.b;
    const lost = behind(line.get(other(t, t.winner))), won = behind(line.get(t.winner));
    t.gap = lost !== null && won !== null ? lost - won : null;
    const c = clubOf(st, t.winner), prize = CUP_PRIZE[round];
    if (c.code !== st.me) c.coins = clamp(c.coins + prize.coins, 200, 9000);
    else {
      st.coins += prize.coins;
      st.book.cup = (st.book.cup ?? 0) + prize.coins;
      if (prize.pack) st.packs.push(prize.pack);
    }
  }
  cup.results = results;
  for (const n of people) st.cards[n].energy = clamp(st.cards[n].energy + ENERGY.relay, 0, 100);
  // What people talk about: the winner of the cup, or the biggest name that went out against a small club
  const upsets = tiesNow(cup).filter((t) => clubOf(st, t.winner!).league === "ibu" && clubOf(st, other(t, t.winner!)).league === "wc"), [big] = sortBy(upsets, (t) => places.get(other(t, t.winner!))!);
  if (round === CUP_ROUNDS.length - 1) say(st, `${clubOf(st, tiesNow(cup)[0].winner!).name} win the cup`, tiesNow(cup)[0].winner);
  else if (big) say(st, `Cup upset: ${clubOf(st, big.winner!).name} knock out ${clubOf(st, other(big, big.winner!)).name}`, big.winner);
}
/** How far a club came: the round it went out in, or that it won. */
export function cupRun(st: Ultimate, code: string): string {
  if (!st.cup) return "";
  const out = st.cup.rounds.findIndex((r) => r.some((t) => has(code)(t) && t.winner && t.winner !== code));
  return out >= 0 ? CUP_ROUNDS[out] : tiesNow(st.cup).length === 1 && tiesNow(st.cup)[0].winner === code ? "Winner" : "";
}
/** Whether the player has knocked out a club from the World Cup while in the IBU Cup. */
export const beatGiant = (st: Ultimate): boolean => mine(st).league === "ibu" && !!st.cup?.rounds.some((r) => r.some((t) => t.winner === st.me && clubOf(st, other(t, st.me)).league === "wc"));
