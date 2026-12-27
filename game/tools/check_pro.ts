// Lives through many careers of a Pro Biathlete with a stand-in player, to see how hard it is.
//   deno run -A tools/check_pro.ts [careers] [seed] [skill 0-1] [archetype]
import { chance, random, setSeed } from "../src/core/rng.ts";
import { count, mean, range, round, sortBy } from "../src/core/util.ts";
import { canImprove, CARDS, defOf } from "../src/pro/cards.ts";
import { ARCH_KEYS, HOMES, randomLook } from "../src/pro/people.ts";
import { ahead, cantPlay, canTow, costOf, endStretch, finishRange, gainOf, hitChance, lapNow, playCard, PLAYS, type RaceState, ringSize, stanceNow, startRace, tow } from "../src/pro/race.ts";
import type { Arch, Card, Run } from "../src/pro/types.ts";
import { afterRace, buyCard, buyGear, choices, doneHere, enter, isFinal, newRun, nextWinter, nodeNow, rest, shopForget, sign, summer, takeCard, takeGear, trainForget, trainImprove, trainWith } from "../src/pro/winter.ts";

const [n = "300", seed = "1", skill = "0.8", only] = Deno.args.filter((a) => !a.startsWith("--")), SKILL = Number(skill);
setSeed(Number(seed));

/** How good a card is right now; `SKILL` is how well this is judged. */
function worth(r: RaceState, card: Card): number {
  const d = defOf(card), left = r.course.length - r.at, toRange = r.shape.each - r.at % r.shape.each, lastLap = lapNow(r) === r.shape.laps;
  const legPrice = r.legs > 13 * left ? 0.05 : r.legs > 6 * left ? 0.2 : 0.33, pulse = Math.max(0, r.pulse + d.pulse - 140) - Math.max(0, r.pulse - 140);
  let x = gainOf(r, card) - legPrice * costOf(r, card) + legPrice * Math.min(d.back ?? 0, 100 - r.legs);
  if (!lastLap) x -= pulse * (toRange === 1 ? 0.13 : toRange === 2 ? 0.07 : 0.02);
  if (r.pulse + d.pulse > 186) x -= 2.5;
  if (d.kind === "junk") x += 0.7 + 0.12 * left;
  x += (d.next ?? 0) * 0.9 + (lastLap ? 0 : (d.aim ?? 0) * 1.6 + (d.cool ?? 0) * 0.07) + (d.draw ?? 0) * 0.8 + (d.shove ? 1 : 0) + (d.many ? 1.5 : 0) + (d.block ? 0.5 : 0) + (d.free ? 1 : 0) - (d.sour ?? 0) * 1.5;
  return x + (1 - SKILL) * 5 * (random() - 0.5);
}
function ski(r: RaceState): void {
  while (r.plays < PLAYS) {
    const can = range(r.hand.length).filter((i) => !cantPlay(r, r.hand[i])), [best] = sortBy(can, (i) => -worth(r, r.hand[i])), left = r.course.length - r.at, tight = r.legs < 7 * left;
    // Not playing is a rest too
    const wait = 6 * (r.legs > 90 ? 0 : tight ? 0.33 : 0.15) + (r.shape.each - r.at % r.shape.each === 1 && lapNow(r) < r.shape.laps && r.pulse > 145 ? 0.9 : 0.2);
    if (best === undefined || worth(r, r.hand[best]) < wait) break;
    playCard(r, best);
  }
  if (canTow(r) && r.legs > 60 && chance(0.5)) tow(r);
  endStretch(r);
}
function shoot(r: RaceState): void {
  const stance = stanceNow(r), shots: boolean[] = [];
  let pulse = r.pulse, seconds = 1.5, fast = 0;
  while (shots.length < 5 + r.spares && count(shots, (x) => x) < 5) {
    // Waits a little for the pulse to come down
    const wait = r.run.arch === "gun" ? 0.8 : pulse > 165 ? 1.6 : 1.1;
    seconds += wait; pulse -= 2.2 * wait;
    const hit = chance(hitChance(pulse, ringSize(r), stance) - 0.1 * (1 - SKILL));
    if (hit && wait < 1.2 && shots.length) fast++;
    shots.push(hit);
  }
  finishRange(r, shots, fast, seconds);
}
const log = { places: [[], [], [], [], []] as number[][], finals: [[], [], [], [], []] as number[][], misses: [] as number[], legs: [] as number[], pulse: [] as number[], played: [] as number[] };
const picks = new Map<string, [number, number]>();
function live(arch: Arch, nation: string): Run {
  const run = newRun("Test Person", nation, chance(0.5) ? "M" : "W", arch, randomLook("M"));
  for (let guard = 0; guard < 400 && !run.over; guard++) {
    const p = run.pending[0];
    if (p) {
      const junk = run.deck.findIndex((c) => CARDS[c.id].kind === "junk"), value = (c: Card) => CARDS[c.id].rarity + (c.up ? 1 : 0) + (CARDS[c.id].kind === "attack" ? 0.6 : 0) + random() * (2 - SKILL), weak = sortBy(range(run.deck.length), (i) => value(run.deck[i]))[0];
      if (p.kind === "rest") rest(run);
      else if (p.kind === "cards") { const [c] = sortBy(p.cards, (c) => -value(c)); takeCard(run, run.deck.length < 17 || CARDS[c.id].rarity > 1 ? c : null); }
      else if (p.kind === "gear") takeGear(run, p.gear[0] ?? null);
      else if (p.kind === "summer") summer(run, run.trust < 35 ? "coach" : chance(0.6) ? "hills" : "lake");
      else if (p.kind === "sponsor") sign(run, p.offers.find((o) => !["bank", "library", "umbrella"].includes(o)) ?? null);
      else if (p.kind === "train") {
        const up = sortBy(range(run.deck.length).filter((i) => canImprove(run.deck[i])), (i) => -value(run.deck[i]))[0];
        if (junk >= 0) trainForget(run, junk); else if (chance(0.45)) trainWith(run, p.mates[0]); else if (up !== undefined) trainImprove(run, up); else trainForget(run, weak);
      } else {
        p.shop.gear.forEach((_, i) => buyGear(run, i));
        if (junk >= 0) shopForget(run, junk); else if (run.deck.length > 12) shopForget(run, weak);
        p.shop.cards.forEach((c, i) => { if (CARDS[c.card.id].rarity > 1) buyCard(run, i); });
        doneHere(run);
      }
      continue;
    }
    if (nextWinter(run)) continue;
    const to = choices(run), column = run.map[run.at[0] + 1], wish = (i: number) => ({ rest: run.energy < 50 ? 3 : -1, train: run.energy > 40 ? 2 : 0, shop: run.money > 90 ? 2.2 : 0, sponsor: run.sponsors.length < 2 ? 1.5 : -2, race: random(), final: 1 })[column[i].stop];
    const info = enter(run, sortBy(to, (i) => -wish(i))[0]);
    if (!info) continue;
    const final = isFinal(run), r = startRace(run, info, final);
    while (r.phase !== "done") { if (r.phase === "range") { log.pulse.push(r.pulse); shoot(r); } else ski(r); }
    log.legs.push(r.legs); log.misses.push(r.misses); log.played.push(r.cards);
    const w = run.winter - 1, a = afterRace(run, r);
    if (info.format !== "RL") (final ? log.finals : log.places)[w].push(a.place);
  }
  for (const id of new Set([...run.gear, ...run.deck.map((c) => c.id)])) { const x = picks.get(id) ?? [0, 0]; x[0]++; if (["gold", "silver", "bronze"].includes(run.over!)) x[1]++; picks.set(id, x); }
  void nodeNow; void ahead;
  return run;
}
const runs = range(Number(n)).map((i) => live(only as Arch ?? ARCH_KEYS[i % ARCH_KEYS.length], HOMES[i * 7 % HOMES.length]));
const share = (xs: Run[], f: (r: Run) => boolean) => `${round(100 * count(xs, f) / xs.length)}%`, won = (r: Run) => ["gold", "silver", "bronze"].includes(r.over!);
console.log(`skill ${skill}: medals ${share(runs, won)} | ended in winter`, [1, 2, 3, 4, 5].map((w) => `${w}: ${share(runs, (r) => r.winter === w && !won(r))}`).join(" "), "| dropped", share(runs, (r) => r.over === "dropped"), "missed", share(runs, (r) => r.over === "missed"));
if (!only) console.log("  medals by archetype", ARCH_KEYS.map((a) => `${a} ${share(runs.filter((r) => r.arch === a), won)}`).join(" "));
const avg = (xs: number[]) => xs.length ? round(mean(xs), 1) : "-";
console.log("  usual place", log.places.map(avg).join(" "), "| finals", log.finals.map(avg).join(" "), "| misses", avg(log.misses), "legs left", avg(log.legs), "pulse at the range", avg(log.pulse), "cards", avg(log.played), "races", round(mean(runs.map((r) => r.races.length)), 1), "deck", avg(runs.map((r) => r.deck.length)), "gear", avg(runs.map((r) => r.gear.length)));
if (Deno.args.includes("--cards")) console.log([...picks].filter(([, [a]]) => a > 15).sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0]).map(([id, [a, b]]) => `${id} ${round(100 * b / a)}`).join("  "));
