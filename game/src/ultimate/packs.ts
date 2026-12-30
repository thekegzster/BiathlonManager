// Packs: who is inside, and signing them. Only athletes without a club can be in one.
import { pickOne, random, shuffle, uniform } from "../core/rng.ts";
import type { Gender } from "../core/types.ts";
import { level, round, sortBy } from "../core/util.ts";
import { askOf, baseOf, juniorRating, makeJunior, mine, newCard, nowMark, overall, quickSale, squadOf, wageDeal, wageLimit, wagesOf } from "./cards.ts";
import { SQUAD } from "./clubs.ts";
import { isLegend, pastOf } from "./retired.ts";
import type { PackKind, Ultimate } from "./types.ts";

export const TIERS = ["gray", "bronze", "silver", "gold", "plat"] as const;
export const tierOf = (rating: number): number => level(round(rating), [60, 70, 80, 90]);
/** `odds` of each tier for a card; one card is at least of the tier `sure`. */
export const PACKS: Record<PackKind, { label: string; price: number; cards: number; odds: number[]; sure: number; about: string }> = {
  starter: { label: "Starter Pack", price: 0, cards: 4, odds: [0.817, 0.1775, 0.0055, 0, 0], sure: 0, about: "2 men, 2 women" },
  standard: { label: "Standard Pack", price: 600, cards: 3, odds: [0.6, 0.32, 0.075, 0.005, 0], sure: 0, about: "Mostly newcomers" },
  rare: { label: "Rare Pack", price: 2600, cards: 3, odds: [0, 0.52, 0.4, 0.075, 0.005], sure: 2, about: "At least one 70+" },
  ultimate: { label: "Ultimate Pack", price: 9500, cards: 3, odds: [0, 0, 0.55, 0.35, 0.1], sure: 3, about: "At least one 80+" },
};
export const freeAgents = (st: Ultimate): string[] => Object.keys(st.cards).filter((n) => !st.cards[n].club && !st.market?.lots[n]);

const AT_HOME = 2; // athletes from the club's own country turn up this much more often
const RARE = 0.3; // a legend among the best cards
const PAST = 0.75; // and those who have stopped, a bit less often than the others
/** Free athletes who really race, or did. */
export function freeReal(st: Ultimate): string[] {
  const made = new Set(st.made.map((a) => a.fullName));
  return freeAgents(st).filter((n) => !made.has(n));
}
/** Somebody free of a tier; the next lower one if there is nobody. Only when all are taken is somebody made up. */
function draw(st: Ultimate, tier: number, g: Gender, not: string[]): string {
  const { country } = mine(st), free = freeReal(st).filter((n) => !not.includes(n) && baseOf(st, n).gender === g);
  for (let t = tier; t >= 0; t--) {
    const here = free.filter((n) => tierOf(overall(st, n)) === t);
    // The best of a tier are the rarest
    if (here.length) return pickOne(here, here.map((n) => (baseOf(st, n).nation === country ? AT_HOME : 1) * (isLegend(n) ? RARE : pastOf(n) ? PAST : 1) * 0.87 ** (overall(st, n) % 10)));
  }
  return makeJunior(st, g, Math.min(59, juniorRating()));
}
export function openPack(st: Ultimate, kind: PackKind): void {
  const { cards, odds, sure } = PACKS[kind], out: string[] = [], sexes: Gender[] = kind === "starter" ? ["M", "W", "M", "W"] : shuffle<Gender>(["M", "W", pickOne<Gender>(["M", "W"])]);
  for (let i = 0; i < cards; i++) {
    let roll = random(), tier = odds.findIndex((p) => (roll -= p) < 0);
    if (tier < 0) tier = 0;
    out.push(draw(st, i === cards - 1 && !out.some((n) => tierOf(overall(st, n)) >= sure) ? Math.max(tier, sure) : tier, sexes[i], out));
  }
  if (kind === "starter") {
    // Every new team gets a bronze: the last pack makes up for the others
    const isBronze = (n: string) => tierOf(overall(st, n)) === 1;
    if (!st.bronze && !st.packs.includes("starter") && !out.some(isBronze)) {
      const i = pickOne([0, 1, 2, 3].filter((i) => tierOf(overall(st, out[i])) === 0));
      out[i] = draw(st, 1, sexes[i], out);
    }
    st.bronze ||= out.some(isBronze);
  }
  // The best one comes last
  out.sort((a, b) => overall(st, a) - overall(st, b));
  st.open = { kind, cards: out, left: [...out] };
  st.count.packs++;
}
export function buyPack(st: Ultimate, kind: PackKind): boolean {
  const { price } = PACKS[kind];
  if (st.coins < price || st.open) return false;
  st.coins -= price;
  st.book.packs = (st.book.packs ?? 0) - price;
  openPack(st, kind);
  return true;
}
export function openStored(st: Ultimate, kind: PackKind): void {
  const i = st.packs.indexOf(kind);
  if (i < 0 || st.open) return;
  st.packs.splice(i, 1);
  openPack(st, kind);
}

/** The last season of a contract signed now; in the summer it starts with the next one. */
export const contractEnd = (st: Ultimate, seasons: number): number => st.season + seasons - (st.weekend > 6 ? 0 : 1);
/** Why somebody can't be signed; null when it works. */
export function cantSign(st: Ultimate, name: string, seasons: number): string | null {
  const g = baseOf(st, name).gender, wage = wageDeal(askOf(st, name), seasons);
  if (squadOf(st, st.me, g).length >= SQUAD.most) return `You already have ${SQUAD.most} ${g === "M" ? "men" : "women"}${st.lab || st.slot ? "" : ". The Lab has a free place."}`;
  if (wagesOf(st, st.me) + wage > wageLimit(st)) return "Over the wage limit";
  return null;
}
const take = (st: Ultimate, name: string) => {
  if (!st.open) return;
  st.open.left = st.open.left.filter((n) => n !== name);
};
export function signCard(st: Ultimate, name: string, seasons: number): boolean {
  if (!st.open?.left.includes(name) || cantSign(st, name, seasons)) return false;
  const old = st.cards[name];
  st.cards[name] = { ...newCard(st.me, st.weekend > 6 ? st.season + 1 : st.season, contractEnd(st, seasons), wageDeal(askOf(st, name), seasons)), up: old.up, xp: old.xp, hot: old.hot };
  st.count.signed++;
  take(st, name);
  return true;
}
/** The first team needs no deals: everybody from a starter pack joins for a season. */
export function signStarters(st: Ultimate): void {
  for (const n of [...st.open?.left ?? []]) if (!signCard(st, n, 1)) sellCard(st, n);
}
/** Sells the rights; they stay without a club. */
export function sellCard(st: Ultimate, name: string): number {
  if (!st.open?.left.includes(name)) return 0;
  const coins = quickSale(st, name);
  st.coins += coins;
  st.book.sales = (st.book.sales ?? 0) + coins;
  take(st, name);
  return coins;
}

export const TRYOUT = 120;
const TRIAL = { odds: [0.934, 0.06, 0.006], least: 46, remembered: 18 };
/** Three who would like to race for the club. Mostly gray cards, but never the weakest there are. */
export function holdTryout(st: Ultimate, g: Gender): boolean {
  if (st.coins < TRYOUT && squadOf(st, st.me, g).length >= SQUAD.least) return false;
  const { country } = mine(st), names: string[] = [], seen = st.seen ?? [], all = freeReal(st).filter((n) => baseOf(st, n).gender === g && !pastOf(n));
  for (let i = 0; i < 3; i++) {
    let roll = random(), tier = TRIAL.odds.findIndex((p) => (roll -= p) < 0);
    const left = all.filter((n) => !names.includes(n)), gray = left.filter((n) => tierOf(overall(st, n)) === 0), better = left.filter((n) => tier > 0 && tierOf(overall(st, n)) === tier);
    const good = gray.filter((n) => overall(st, n) >= TRIAL.least), fresh = good.filter((n) => !seen.includes(n)), from = [better, fresh, good, gray].find((x) => x.length);
    names.push(from ? pickOne(from, from.map((n) => baseOf(st, n).nation === country ? AT_HOME : 1)) : makeJunior(st, g, uniform(46, 56)));
  }
  st.coins -= TRYOUT;
  st.book.packs = (st.book.packs ?? 0) - TRYOUT;
  st.trial = { gender: g, names: sortBy(names, (n) => overall(st, n)), at: nowMark(st) };
  st.seen = [...names, ...seen].slice(0, TRIAL.remembered);
  return true;
}
/** The tryout that is going on: it is over with the weekend. */
export const trialNow = (st: Ultimate): Ultimate["trial"] => st.trial?.at === nowMark(st) ? st.trial : undefined;
/** Somebody from the tryout joins for a season. */
export function signTrial(st: Ultimate, name: string): boolean {
  if (!trialNow(st)?.names.includes(name) || st.cards[name].club || cantSign(st, name, 1)) return false;
  const { up, ups } = st.cards[name];
  st.cards[name] = { ...newCard(st.me, st.weekend > 6 ? st.season + 1 : st.season, contractEnd(st, 1), wageDeal(askOf(st, name), 1)), up, ups };
  return true;
}
