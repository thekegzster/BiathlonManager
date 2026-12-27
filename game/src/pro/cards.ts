// Every card of Pro Biathlete, and what is written on it.
import { chance, pickOne, pickSome } from "../core/rng.ts";
import type { Arch, Card, CardDef } from "./types.ts";

export const CARDS: Record<string, CardDef> = {
  // What everybody can do
  push: { name: "Push", kind: "attack", rarity: 0, legs: 8, pulse: 12, gain: 3, pose: "skate", icon: "bolt", up: { gain: 4.2 } },
  stride: { name: "Long stride", kind: "attack", rarity: 0, legs: 5, pulse: 6, gain: 1.8, on: ["flat"], bonus: 1, pose: "skate", icon: "ski", up: { gain: 2.6 } },
  steps: { name: "Short steps", kind: "attack", rarity: 0, legs: 6, pulse: 10, gain: 2, on: ["climb"], bonus: 2, pose: "climb", icon: "peak", up: { bonus: 3.2 } },
  tuck: { name: "Tuck", kind: "tactic", rarity: 0, legs: 0, pulse: -6, gain: 0.8, on: ["down"], bonus: 1.7, pose: "tuck", icon: "wind", up: { bonus: 3 } },
  draft: { name: "Slipstream", kind: "tactic", rarity: 0, legs: 2, pulse: 2, gain: 0, draft: 2.2, pose: "tuck", icon: "wind", up: { draft: 3.2 } },
  breathe: { name: "Deep breath", kind: "calm", rarity: 0, legs: 0, pulse: -20, gain: -0.5, back: 3, pose: "rest", icon: "cloud", up: { gain: 0, pulse: -26 } },
  // Common
  pole: { name: "Double pole", kind: "attack", rarity: 1, legs: 9, pulse: 10, gain: 3, on: ["flat"], bonus: 1.8, pose: "pole", icon: "bolt", up: { bonus: 3.2 } },
  corner: { name: "Cut the corner", kind: "attack", rarity: 1, legs: 4, pulse: 5, gain: 1.2, on: ["turns"], bonus: 2.8, pose: "skate", icon: "bend", up: { bonus: 4.2 } },
  skate: { name: "One skate", kind: "attack", rarity: 1, legs: 6, pulse: 8, gain: 2.4, on: ["flat", "turns"], bonus: 1.2, pose: "skate", icon: "ski", up: { gain: 3.4 } },
  jump: { name: "Jump skate", kind: "attack", rarity: 1, legs: 10, pulse: 16, gain: 3.8, on: ["climb"], bonus: 2, pose: "climb", icon: "peak", up: { gain: 5 } },
  brave: { name: "No brakes", kind: "attack", rarity: 1, legs: 2, pulse: 10, gain: 1.4, on: ["down"], bonus: 3, pose: "tuck", icon: "wind", up: { bonus: 4.4 } },
  shake: { name: "Shake it out", kind: "calm", rarity: 1, legs: 0, pulse: -12, gain: 0, back: 8, pose: "rest", icon: "leaf", up: { back: 13 } },
  soup: { name: "Blueberry soup", kind: "calm", rarity: 1, legs: 0, pulse: -5, gain: 0, back: 16, once: true, pose: "rest", icon: "cup", up: { back: 26 } },
  shadow: { name: "Shadow", kind: "tactic", rarity: 1, legs: 0, pulse: 0, gain: 0, draft: 1.2, back: 5, pose: "tuck", icon: "eye", up: { draft: 2.4 } },
  count: { name: "Count to three", kind: "calm", rarity: 1, legs: 0, pulse: -8, gain: 0, aim: 1, pose: "stand", icon: "target", up: { aim: 2 } },
  rhythm: { name: "Rhythm", kind: "attack", rarity: 1, legs: 5, pulse: 6, gain: 1.4, chain: 2.2, pose: "skate", icon: "note", up: { chain: 3.4 } },
  glance: { name: "Look around", kind: "tactic", rarity: 1, legs: 0, pulse: 0, gain: 0, draw: 2, pose: "rest", icon: "eye", up: { draw: 3 } },
  // Uncommon
  attack: { name: "All out", kind: "attack", rarity: 2, legs: 14, pulse: 22, gain: 6.2, pose: "skate", icon: "flame", up: { gain: 8 } },
  sneak: { name: "Surprise!", kind: "attack", rarity: 2, legs: 8, pulse: 12, gain: 2.6, sneak: 3.4, pose: "skate", icon: "eye", up: { sneak: 5 } },
  elbows: { name: "Elbows out", kind: "attack", rarity: 2, legs: 4, pulse: 8, gain: 1.4, shove: 3, pose: "pole", icon: "fist", up: { shove: 4.5 } },
  door: { name: "Close the door", kind: "tactic", rarity: 2, legs: 3, pulse: 4, gain: 1.4, block: true, pose: "skate", icon: "door", up: { gain: 2.6 } },
  wind2: { name: "Second wind", kind: "calm", rarity: 2, legs: 0, pulse: 0, gain: 0, back: 26, once: true, pose: "cheer", icon: "leaf", up: { back: 40 } },
  hum: { name: "Hum a tune", kind: "calm", rarity: 2, legs: 0, pulse: -6, gain: 0, cool: 14, draw: 1, pose: "stand", icon: "note", up: { cool: 22 } },
  metronome: { name: "Metronome", kind: "attack", rarity: 2, legs: 5, pulse: 6, gain: 1.4, grow: 0.9, pose: "skate", icon: "clock", up: { grow: 1.5 } },
  snowball: { name: "Snowball", kind: "attack", rarity: 2, legs: 5, pulse: 7, gain: 1.2, lap: 1.4, pose: "climb", icon: "flake", up: { lap: 2.1 } },
  hothead: { name: "Hothead", kind: "attack", rarity: 2, legs: 7, pulse: 14, gain: 2.4, hot: 3.4, pose: "skate", icon: "flame", up: { hot: 5 } },
  wolf: { name: "Lone wolf", kind: "attack", rarity: 2, legs: 6, pulse: 8, gain: 2, alone: 3, pose: "skate", icon: "moon", up: { alone: 4.6 } },
  wax: { name: "Kick wax", kind: "tactic", rarity: 2, legs: 0, pulse: 0, gain: 0.8, free: true, pose: "rest", icon: "wax", up: { gain: 2 } },
  smell: { name: "Smell the finish", kind: "attack", rarity: 2, legs: 6, pulse: 10, gain: 2, last: 4, pose: "pole", icon: "flag", up: { last: 6 } },
  sling: { name: "Slingshot", kind: "tactic", rarity: 2, legs: 4, pulse: 5, gain: 0, draft: 2, next: 2.4, pose: "tuck", icon: "bend", up: { next: 4 } },
  bells: { name: "Cowbell alley", kind: "attack", rarity: 2, legs: 5, pulse: 9, gain: 1, crowd: 0.9, pose: "cheer", icon: "bell", up: { crowd: 1.4 } },
  moose: { name: "Moose call", kind: "tactic", rarity: 2, legs: 0, pulse: 4, gain: 0, many: 3, once: true, pose: "cheer", icon: "moose", up: { many: 4.5 } },
  mitten: { name: "Warm mitten", kind: "calm", rarity: 2, legs: 0, pulse: -16, gain: 0, back: 9, aim: 1, pose: "stand", icon: "mitten", up: { back: 15 } },
  // Rare
  fly: { name: "Flying skate", kind: "attack", rarity: 3, legs: 15, pulse: 22, gain: 8.5, pose: "skate", icon: "star", up: { gain: 11 } },
  empty: { name: "Empty head", kind: "calm", rarity: 3, legs: 0, pulse: 0, gain: 0, still: 112, once: true, draw: 1, pose: "stand", icon: "cloud", up: { back: 14 } },
  reindeer: { name: "Reindeer legs", kind: "attack", rarity: 3, legs: 0, pulse: 18, gain: 6, once: true, pose: "climb", icon: "moose", up: { gain: 9 } },
  twin: { name: "Once more", kind: "tactic", rarity: 3, legs: 4, pulse: 4, gain: 0, again: true, pose: "cheer", icon: "again", up: { legs: 0 } },
  avalanche: { name: "Avalanche", kind: "attack", rarity: 3, legs: 9, pulse: 12, gain: 1.5, flow: 1, pose: "tuck", icon: "peak", up: { flow: 1.5 } },
  ice: { name: "Ice in the veins", kind: "calm", rarity: 3, legs: 0, pulse: 0, gain: 0, aim: 2, cool: 30, once: true, pose: "prone", icon: "flake", up: { once: false } },
  borrow: { name: "Borrowed time", kind: "attack", rarity: 3, legs: 0, pulse: 10, gain: 7, sour: 1, pose: "pole", icon: "clock", up: { gain: 9 } },
  train: { name: "Ghost train", kind: "tactic", rarity: 3, legs: 0, pulse: 2, gain: 0, draft: 5, next: 1.5, pose: "tuck", icon: "wind", up: { draft: 7 } },
  // What nobody wants
  heavy: { name: "Heavy legs", kind: "junk", rarity: 0, legs: 0, pulse: 0, gain: 0, held: 1, once: true, pose: "rest", icon: "stone" },
  sour: { name: "Sour legs", kind: "junk", rarity: 0, legs: 4, pulse: 0, gain: 0, held: 0.8, once: true, pose: "rest", icon: "flame" },
  knee: { name: "Sore knee", kind: "junk", rarity: 0, legs: 0, pulse: 0, gain: -1, held: 0.8, once: true, pose: "rest", icon: "cross" },
  nerves: { name: "Nerves", kind: "junk", rarity: 0, legs: 0, pulse: 8, gain: 0, held: 0.4, once: true, pose: "stand", icon: "heart" },
};
/** A card as it is now, with what training has done to it. */
export function defOf(card: Card): CardDef {
  const def = CARDS[card.id];
  return card.up && def.up ? { ...def, ...def.up } : def;
}
export const nameOf = (card: Card): string => CARDS[card.id].name + (card.up ? "+" : "");
export const canImprove = (card: Card): boolean => !card.up && !!CARDS[card.id].up;

const GROUND = { climb: "climbs", flat: "flats", down: "downhills", turns: "corners" };
const sec = (x: number) => `${x > 0 ? "+" : ""}${Number.isInteger(x) ? x : x.toFixed(1)}s`;
/** What it does, one thing on each line. */
export function linesOf(card: Card): string[] {
  const d = defOf(card), out: string[] = [];
  if (d.kind === "junk") return [`In hand: ${sec(-d.held!)}`, "Play it to be rid of it"];
  if (d.draft) out.push(`Behind a rival: ${sec(d.draft)} and their push`);
  if (d.bonus) out.push(`${sec(d.bonus)} on ${d.on!.map((g) => GROUND[g]).join(", ")}`);
  if (d.sneak) out.push(`${sec(d.sneak)} if the one in front is not pushing`);
  if (d.alone) out.push(`${sec(d.alone)} with nobody near`);
  if (d.crowd) out.push(`${sec(d.crowd)} for each rival near you`);
  if (d.shove) out.push(`The one in front loses ${d.shove}s`);
  if (d.many) out.push(`Three rivals near you lose ${d.many}s`);
  if (d.block) out.push("Nobody can pass on this stretch");
  if (d.chain) out.push(`${sec(d.chain)} for each card before it`);
  if (d.flow) out.push(`${sec(d.flow)} for each card this lap`);
  if (d.lap) out.push(`${sec(d.lap)} for each lap done`);
  if (d.last) out.push(`${sec(d.last)} on the last lap`);
  if (d.hot) out.push(`${sec(d.hot)} if your pulse is over 170`);
  if (d.grow) out.push(`${sec(d.grow)} more each time you play it`);
  if (d.next) out.push(`${sec(d.next)} on the next stretch`);
  if (d.back) out.push(`Legs +${d.back}`);
  if (d.still) out.push(`Pulse down to ${d.still}`);
  if (d.cool) out.push(`Pulse -${d.cool} at the next range`);
  if (d.aim) out.push(d.aim > 1 ? "Much bigger targets next time" : "Bigger targets next time");
  if (d.draw) out.push(`Draw ${d.draw}`);
  if (d.free) out.push("Your next card costs no legs");
  if (d.again) out.push("Does what your last card did");
  if (d.sour) out.push("Adds Sour legs");
  if (d.once) out.push("Once a race");
  return out;
}

const deck = (text: string): Card[] => text.split(" ").flatMap((x) => { const [id, n = "1"] = x.split("*"); return Array.from({ length: +n }, () => ({ id })); });
export const FIRST_DECK: Record<Arch, Card[]> = {
  diesel: deck("push*3 stride*2 steps draft breathe*2 snowball"),
  gun: deck("push*3 stride tuck draft breathe*2 count skate"),
  leech: deck("push*2 stride*2 draft*3 breathe*2 shadow"),
  goat: deck("push*2 steps*3 tuck*2 breathe*2 jump"),
  monk: deck("push*3 stride*2 tuck draft breathe*2 count"),
  gambler: deck("push*3 stride*2 corner draft breathe*2 glance"),
};
const byRarity = (r: number) => Object.keys(CARDS).filter((id) => CARDS[id].rarity === r && CARDS[id].kind !== "junk");
/** Different cards to choose from; better ones as the winters go by. */
export function offerCards(n: number, winter: number, great = false): Card[] {
  const out: string[] = [], odds = great ? [0, 0.4, 0.6] : [0.62 - 0.07 * winter, 0.33 + 0.03 * winter, 0.05 + 0.04 * winter];
  while (out.length < n) {
    const id = pickOne(byRarity(pickOne([1, 2, 3], odds)));
    if (!out.includes(id)) out.push(id);
  }
  return out.map((id) => ({ id, up: winter > 1 && chance(0.06 * winter) || undefined }));
}
/** What teammates can teach. */
export const mateCards = (n: number, strong: boolean): string[] => pickSome([...byRarity(2), ...(strong ? byRarity(3) : byRarity(1))], n);
export const priceOfCard = (card: Card): number => [0, 40, 65, 105][CARDS[card.id].rarity] + (card.up ? 20 : 0);
