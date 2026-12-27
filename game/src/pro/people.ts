// Who there is: archetypes, teammates with a character, and the real athletes of every league.
import { athletes, nations } from "../core/data.ts";
import { normal, pickOne, pickSome, shuffle, uniform } from "../core/rng.ts";
import type { Athlete, Gender } from "../core/types.ts";
import { clamp, mean, sortBy, top, unique } from "../core/util.ts";
import { hasNames, juniorName } from "../career/names.ts";
import { mateCards } from "./cards.ts";
import type { Arch, League, Look, Mate, Nature, Rival } from "./types.ts";

export interface ArchDef {
  name: string;
  rule: string;
  flaw: string;
  icon: string;
  /** How it is earned, for those that are not there from the start. */
  lock?: string;
}
export const ARCHS: Record<Arch, ArchDef> = {
  diesel: { name: "The Diesel", rule: "Every card wins 0.25s more with each lap", flaw: "On the first lap, 1s less", icon: "clock" },
  gun: { name: "The Gunslinger", rule: "Each fast hit wins 0.9s on the next stretch", flaw: "Penalty loops take half as long again", icon: "target" },
  leech: { name: "The Leech", rule: "Slipstream cards are free and win 2s more", flaw: "With nobody in front, cards win 0.8s less", icon: "wind" },
  goat: { name: "The Goat", rule: "Every climb gives 12 legs back", flaw: "Cards win 0.6s less on flats", icon: "peak", lock: "Reach the World Cup" },
  monk: { name: "The Monk", rule: "Pulse 25 lower at the range, and calm cards win 1.6s", flaw: "Only one attack on each stretch", icon: "cloud", lock: "Hit every target in a race" },
  gambler: { name: "The Gambler", rule: "Six cards in hand, and one of them is a surprise", flaw: "Never sees the next stretch", icon: "coin", lock: "Win a race" },
};
export const ARCH_KEYS = Object.keys(ARCHS) as Arch[];
export const LEAGUE_OF: League[] = ["junior", "ibu", "wc", "wc", "olympic"];
export const LEAGUE_NAME: Record<League, string> = { junior: "Junior Cup", ibu: "IBU Cup", wc: "World Cup", olympic: "Olympic winter" };
export const WINTERS = 5;

/** Where somebody can come from. */
export const HOMES = unique(nations.map((n) => n.nat)).filter((n) => n !== "BRT" && hasNames(n)).sort();
/** How good a country is at biathlon, 0 to 3. */
export function strengthOf(nation: string, g: Gender): number {
  const best = top(athletes.filter((a) => a.nation === nation && a.gender === g), 4, (a) => a.overall_rating).map((a) => a.overall_rating);
  if (best.length < 4) return 0;
  const m = mean(best);
  return m >= 90 ? 3 : m >= 80 ? 2 : m >= 68 ? 1 : 0;
}
const asRival = (a: Athlete): Rival => ({ name: a.fullName, nation: a.nation, ski: a.ski_rating, prone: a.prone, stand: a.stand, points: 0 });
const invented = (nation: string, g: Gender, rating: number, taken: Set<string>): Rival => {
  const name = juniorName(nation, g, taken), ski = clamp(normal(rating, 5), 35, 80);
  taken.add(name);
  return { name, nation, ski, prone: clamp(normal(0.79, 0.05), 0.6, 0.92), stand: clamp(normal(0.71, 0.06), 0.5, 0.88), points: 0 };
};
const RACERS = 29;
/** Best and weakest of a league, by overall rating. */
const LEVEL: Record<League, [number, number]> = { junior: [80, 44], ibu: [80, 57], wc: [100, 70], olympic: [100, 77] };
/** Everybody the player meets in a winter: four of the own country, and the best or a mixture of the rest. */
export function fieldFor(winter: number, nation: string, g: Gender, own: string): { field: Rival[]; team: Rival[] } {
  const league = LEAGUE_OF[winter - 1], [high, low] = LEVEL[league], taken = new Set([own, ...athletes.map((a) => a.fullName)]);
  const fits = (a: Athlete) => a.gender === g && a.fullName !== own && a.nation !== "BRT" && a.overall_rating <= high && (league !== "junior" || (a.age ?? 99) <= 23);
  const home = sortBy(athletes.filter((a) => fits(a) && a.nation === nation), (a) => -a.overall_rating).slice(0, league === "junior" || league === "ibu" ? 7 : 5), team = pickSome(home, 4).map(asRival);
  while (team.length < 4) team.push(invented(nation, g, league === "junior" ? 55 : 60, taken));
  const others = athletes.filter((a) => fits(a) && a.nation !== nation && a.overall_rating >= low), stars = top(others, winter >= 3 ? 8 : 4, (a) => a.overall_rating), rest = pickSome(others.filter((a) => !stars.includes(a)), RACERS - 4 - stars.length);
  const field = [...team, ...[...stars, ...rest].map(asRival)];
  while (field.length < RACERS) field.push(invented(pickOne(HOMES), g, uniform(48, 64), taken));
  return { field, team };
}

const NATURES: Nature[] = ["joker", "grump", "star", "veteran", "rookie"];
export const NATURE_NAME: Record<Nature, string> = { joker: "The joker", grump: "The grump", star: "The star", veteran: "The old hand", rookie: "The new one" };
export function matesFrom(team: Rival[], strong: boolean, before: Mate[] = []): Mate[] {
  const cards = mateCards(4, strong), natures = shuffle(NATURES);
  // Whoever they knew already is still the same
  return team.map((r, i) => before.find((m) => m.name === r.name) ?? { name: r.name, nature: natures[i], bond: 0, card: cards[i] });
}
type Mood = "train" | "tow" | "drop" | "beaten" | "helped";
const SAYS: Record<Nature, Record<Mood, string[]>> = {
  joker: { train: ["Race you to the sauna. Loser cooks.", "I taught a reindeer this once. It was faster than you."], tow: ["Choo choo! Next stop, the podium!", "Best taxi in the valley."], drop: ["Hey! That was my good elbow!", "I'll put a fish in your boots."], beaten: ["You left your wallet at the start. I'm rich!", "I let you win. Tell nobody."], helped: ["I kept the leg warm for you."] },
  grump: { train: ["You're late. Skis on.", "Your left pole is a disgrace."], tow: ["Hm. Not bad.", "Don't expect a thank-you card."], drop: ["I will remember this.", "Typical."], beaten: ["The snow was wrong.", "Enjoy it. It won't last."], helped: ["I did my part. Now do yours."] },
  star: { train: ["Watch closely. I only show this once.", "Try to look a bit like me."], tow: ["You may stand next to me in the photo.", "Finally, somebody who knows where I belong."], drop: ["Do you know who I am?", "My sponsor will hear about this."], beaten: ["A photographer blinded me.", "Nice race. Mine was nicer."], helped: ["You're welcome, by the way."] },
  veteran: { train: ["I learned this in a snowstorm in '09.", "Slow down first. Then go fast."], tow: ["Thank you. My knees thank you too.", "You remind me of me, with hair."], drop: ["Kids these days.", "I've been pushed by better people."], beaten: ["Good race. Now rest.", "That's how you do it."], helped: ["Brought it round safely for you."] },
  rookie: { train: ["Can I show you something? Please?", "I practised this in my kitchen!"], tow: ["This is the best day ever!", "I'm telling my mum about this!"], drop: ["But... I had your poster.", "Ow! Oh. Sorry. Was that my fault?"], beaten: ["Wow. How do you do that?", "One day I'll be behind you by less!"], helped: ["I skied so fast I forgot to breathe!"] },
};
export const say = (nature: Nature, mood: Mood): string => { const all = SAYS[nature][mood]; return all[Math.floor(Math.random() * all.length)]; };

/** Hair (1 long, 3 in braids) and what else there is (1 is a beard), as they go together. */
export const STYLES: Record<Gender, number[]> = { M: [0, 2, 4, 0, 2, 1], W: [1, 3, 1, 3, 0] }, EXTRAS: Record<Gender, number[]> = { M: [0, 1, 1, 2, 3, 4], W: [0, 2, 3, 4, 0] };
export const randomLook = (g: Gender): Look => ({ skin: Math.floor(uniform(0, 5)), hair: Math.floor(uniform(0, 7)), style: pickOne(STYLES[g]), eyes: Math.floor(uniform(0, 4)), extra: pickOne(EXTRAS[g]) });
