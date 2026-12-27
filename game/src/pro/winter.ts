// The way through five winters: the map, what happens at its stops, the trust of the coach, and how
// it all ends.
import { chance, pickOne, pickSome, shuffle } from "../core/rng.ts";
import type { Gender } from "../core/types.ts";
import { clamp, count, ordinal, range, round, sortBy, surname, without } from "../core/util.ts";
import { venue, venues } from "../race/venues.ts";
import { canImprove, CARDS, FIRST_DECK, offerCards, priceOfCard } from "./cards.ts";
import { GEAR, MOST_SPONSORS, offerGear, SPONSORS } from "./gear.ts";
import { ARCHS, fieldFor, LEAGUE_NAME, LEAGUE_OF, matesFrom, strengthOf, WINTERS } from "./people.ts";
import { type Line, type RaceState, resultOf } from "./race.ts";
import type { Arch, Card, Ending, Format, Look, Mate, Node, Pending, Portrait, RaceInfo, Run, Sky, Wall } from "./types.ts";

export const VERSION = 1;
export const ROUNDS = 4; // races before the final
/** What the coach wants from a usual race, and what a final asks for. */
export const GOALS = [9, 9, 11, 8, 6];
export const FINALS = [10, 8, 12, 8, 3];
export const FINAL_NAME = ["Junior World Championships", "IBU Cup Final", "World Cup Final", "World Championships", "The Olympics"];
const COST = { race: 20, train: 10 };
export const REST_ENERGY = 45, MOST = 100, REMOVE = 45, NOT_PICKED = 35;

export function newRun(name: string, nation: string, gender: Gender, arch: Arch, look: Look, unlocked: string[] = []): Run {
  const strong = strengthOf(nation, gender);
  const run: Run = {
    kind: "pro", version: VERSION, name, nation, gender, arch, look, winter: 1, trust: 68 - 5 * strong, energy: MOST, money: 60, deck: FIRST_DECK[arch].map((c) => ({ ...c })), gear: [], sponsors: [], mates: [],
    field: [], points: 0, map: [], at: [-1, 0], pending: [], races: [], boss: "", over: null, unlocked,
  };
  beginWinter(run);
  return run;
}
export function beginWinter(run: Run): void {
  const { field, team } = fieldFor(run.winter, run.nation, run.gender, run.name);
  Object.assign(run, { field, mates: matesFrom(team, strengthOf(run.nation, run.gender) >= 2, run.mates), points: 0, at: [-1, 0], pending: [] });
  run.boss = sortBy(field.filter((x) => !run.mates.some((m) => m.name === x.name)), (x) => -(x.ski + 40 * (x.prone + x.stand)))[0].name;
  run.map = drawMap(run.winter);
}

// ---- The map -----------------------------------------------------------------

const SKIES: Sky[] = ["dawn", "day", "sunset", "night", "snow", "fog"];
/** Stops and races take turns; the last is the final. Every node leads to one or two of the next. */
function drawMap(winter: number): Node[][] {
  const places = shuffle(venues.filter((v) => winter >= 3 ? v.level === "WRL" : v.level === "IBU").map((v) => v.venue_id)), columns: Node[][] = [];
  let used = 0;
  const race = (format: Format): RaceInfo => ({ format, venue: places[used++ % places.length], sky: pickOne(SKIES, [2, 4, 2.5, 2.5, 2, 1.2]) });
  for (let i = 0; i < ROUNDS; i++) {
    const stops = pickSome(["train", "rest", "shop", "sponsor"] as const, i === 0 ? 2 : 3, i === 0 ? [3, 0.01, 1, 2] : [3, 2.4, 2, 1.2]);
    columns.push(stops.map((stop) => ({ stop, to: [] })));
    // In the first race everybody starts alone; a pursuit needs something to go by
    const formats = pickSome(["SP", "PU", "MS", "IN", "RL"] as Format[], i === 0 ? 2 : 3, i === 0 ? [3, 0.001, 2, 1, 0.001] : [2, 2, 2, 1.3, 2]);
    columns.push(formats.map((f) => ({ stop: "race", to: [], race: race(f) })));
  }
  columns.push([{ stop: "rest", to: [] }, { stop: "train", to: [] }, { stop: "shop", to: [] }]);
  const last = winter === WINTERS ? pickOne(["ANT", "RUH", "OST", "OSL"]) : places[used % places.length];
  columns.push([{ stop: "final", to: [], race: { format: "MS", venue: last, sky: winter === WINTERS ? "sunset" : pickOne(SKIES, [1, 2, 2, 3, 1, 0.3]) } }]);
  columns.forEach((here, i) => {
    const next = columns[i + 1];
    if (!next) return;
    here.forEach((n, j) => {
      const straight = here.length === 1 ? 0 : Math.round(j * (next.length - 1) / (here.length - 1)), side = straight + (chance(0.5) ? 1 : -1);
      n.to = [straight];
      if (next[side] && chance(0.62)) n.to.push(side);
      n.to.sort();
    });
    // Nobody is left out
    next.forEach((_, k) => { if (!here.some((n) => n.to.includes(k))) { const from = here[Math.round(k * (here.length - 1) / Math.max(1, next.length - 1))]; from.to = [...from.to, k].sort(); } });
  });
  return columns;
}
export const nodeNow = (run: Run): Node | null => run.at[0] < 0 ? null : run.map[run.at[0]][run.at[1]];
export const choices = (run: Run): number[] => run.pending.length || run.over ? [] : run.at[0] < 0 ? range(run.map[0].length) : nodeNow(run)!.to;
/** The coach only puts those into the relay that they trust. */
export const picked = (run: Run, node: Node): boolean => node.race?.format !== "RL" || run.trust >= NOT_PICKED;

/** Moves on. Says the race if there is one to be skied. */
export function enter(run: Run, i: number): RaceInfo | null {
  if (!choices(run).includes(i)) return null;
  run.at = [run.at[0] + 1, i];
  const node = nodeNow(run)!;
  if (node.race) {
    if (picked(run, node)) { run.racing = true; return node.race; }
    run.energy = Math.min(MOST, run.energy + 15); // on the bench
    return null;
  }
  run.pending.push(pendingFor(run, node.stop as "train"));
  return null;
}
function pendingFor(run: Run, stop: "train" | "rest" | "shop" | "sponsor"): Pending {
  if (stop === "rest") return { kind: "rest" };
  if (stop === "train") return { kind: "train", mates: pickSome(run.mates.map((m) => m.name), 2) };
  if (stop === "sponsor") return { kind: "sponsor", offers: pickSome(Object.keys(SPONSORS).filter((s) => !run.sponsors.includes(s)), 3) };
  return { kind: "shop", shop: { cards: offerCards(4, run.winter).map((card) => ({ card, price: priceOfCard(card) })), gear: offerGear(2, run.gear, run.unlocked).map((id) => ({ id, price: GEAR[id].price })) } };
}
export const doneHere = (run: Run): void => void run.pending.shift();

// ---- Stops -------------------------------------------------------------------

export function rest(run: Run): void {
  run.energy = Math.min(MOST, run.energy + REST_ENERGY + (run.gear.includes("candle") ? 20 : 0));
  // Time off heals
  const sore = run.deck.findIndex((c) => c.id === "knee");
  if (sore >= 0) run.deck.splice(sore, 1);
  doneHere(run);
}
const work = (run: Run) => { run.energy = Math.max(0, run.energy - COST.train); };
export function improve(run: Run, i: number): void {
  if (!run.deck[i] || !canImprove(run.deck[i])) return;
  run.deck[i] = { ...run.deck[i], up: true };
}
export const forget = (run: Run, i: number): void => void run.deck.splice(i, 1);
export function trainImprove(run: Run, i: number): void { improve(run, i); work(run); doneHere(run); }
export function trainForget(run: Run, i: number): void { forget(run, i); work(run); doneHere(run); }
export const mateOf = (run: Run, name: string): Mate => run.mates.find((m) => m.name === name)!;
export function bond(run: Run, name: string, by: number): void { const m = mateOf(run, name); if (m) m.bond = clamp(m.bond + by, -3, 3); }
/** Friends show how it is really done. */
export const lesson = (m: Mate): Card => ({ id: m.card, up: m.bond >= 2 || undefined });
export function trainWith(run: Run, name: string): void {
  run.deck.push(lesson(mateOf(run, name)));
  bond(run, name, 1);
  work(run);
  doneHere(run);
}
export function takeCard(run: Run, card: Card | null): void {
  if (card) run.deck.push({ ...card });
  doneHere(run);
}
export function takeGear(run: Run, id: string | null): void {
  if (id) run.gear.push(id);
  doneHere(run);
}
export function sign(run: Run, id: string | null): void {
  if (id && run.sponsors.length < MOST_SPONSORS) {
    run.sponsors.push(id);
    run.money += SPONSORS[id].now ?? 0;
  }
  doneHere(run);
}
export const cancel = (run: Run, id: string): void => { run.sponsors = without(run.sponsors, id); };
export function buyCard(run: Run, i: number): boolean {
  const p = run.pending[0], x = p?.kind === "shop" ? p.shop.cards[i] : null;
  if (!x || x.sold || x.price > run.money) return false;
  run.money -= x.price;
  x.sold = true;
  run.deck.push({ ...x.card });
  return true;
}
export function buyGear(run: Run, i: number): boolean {
  const p = run.pending[0], x = p?.kind === "shop" ? p.shop.gear[i] : null;
  if (!x || x.sold || x.price > run.money) return false;
  run.money -= x.price;
  x.sold = true;
  run.gear.push(x.id);
  return true;
}
export function shopForget(run: Run, i: number): boolean {
  const p = run.pending[0];
  if (p?.kind !== "shop" || p.shop.removed || run.money < REMOVE) return false;
  run.money -= REMOVE;
  p.shop.removed = true;
  forget(run, i);
  return true;
}
/** Between two winters. */
export const SUMMERS = {
  hills: { name: "Run up mountains", text: "Two of your cards get better", icon: "peak" },
  lake: { name: "A cabin by the lake", text: "Forget two cards", icon: "leaf" },
  coach: { name: "Help at junior camp", text: "Trust +18, teammates like you more", icon: "heart" },
};
export type Summer = keyof typeof SUMMERS;
export function summer(run: Run, what: Summer): void {
  if (what === "hills") for (const i of pickSome(range(run.deck.length).filter((i) => canImprove(run.deck[i])), 2)) improve(run, i);
  if (what === "lake") for (let k = 0; k < 2; k++) {
    // The weakest go
    const [i] = sortBy(range(run.deck.length), (i) => CARDS[run.deck[i].id].kind === "junk" ? -2 : CARDS[run.deck[i].id].rarity + (run.deck[i].up ? 2 : 0) + (run.deck[i].id === "breathe" ? 0.5 : 0));
    forget(run, i);
  }
  if (what === "coach") { run.trust = Math.min(100, run.trust + 18); for (const m of run.mates) m.bond = Math.min(3, m.bond + 1); }
  doneHere(run);
}

// ---- After a race ------------------------------------------------------------

const POINTS = (place: number) => place <= 3 ? [90, 75, 65][place - 1] : place <= 10 ? 60 - 4 * (place - 3) : Math.max(1, 31 - place);
export const isFinal = (run: Run): boolean => nodeNow(run)?.stop === "final";
export const goalNow = (run: Run, info: RaceInfo): number => isFinal(run) ? FINALS[run.winter - 1] : info.format === "RL" ? Math.round(GOALS[run.winter - 1] * 0.55) : GOALS[run.winter - 1];
export interface After {
  lines: Line[];
  place: number;
  goal: number;
  money: number;
  pay: { id: string; money: number }[];
  trust: number;
  energy: number;
  sore: boolean;
  /** Ahead of all teammates. */
  bestOfTeam: boolean;
  passed: boolean;
  unlocks: string[];
}
export function afterRace(run: Run, r: RaceState): After {
  delete run.racing;
  const lines = resultOf(r), at = lines.findIndex((l) => l.me), place = at + 1, goal = goalNow(run, r.info), final = isFinal(run), relay = r.info.format === "RL";
  if (relay) for (const l of lines) for (const x of run.field) { if (x.nation === l.nation && x.name === l.name) x.points += POINTS(lines.indexOf(l) + 1) / 2; }
  else lines.forEach((l, i) => { const x = run.field.find((f) => f.name === l.name); if (x) x.points += POINTS(i + 1); });
  run.points += relay ? POINTS(place) / 2 : POINTS(place);
  const mates = lines.filter((l) => l.mate), bestOfTeam = !relay && mates.every((l) => l.t > r.t || lines.indexOf(l) > at), worst = !relay && mates.length > 2 && mates.every((l) => lines.indexOf(l) < at);
  let trust = clamp(goal >= place ? 3 + 0.9 * (goal - place) : 1.9 * (goal - place) - 2, -22, 11) + (bestOfTeam ? 3 : worst ? -3 : 0);
  if (trust < 0 && run.gear.includes("stone")) trust *= 0.67;
  trust = round(trust);
  const money = round(10 + Math.max(0, 31 - place) + (place <= 3 ? 15 : 0) + (final ? 40 : 0)), pay = run.sponsors.map((id) => ({ id, money: id === "alarm" && !r.attackFirst ? 0 : id === "tv" && (r.firstRange ?? 99) > 8 ? 0 : SPONSORS[id].pay }));
  run.money = Math.max(0, run.money + money + pay.reduce((s, p) => s + p.money, 0));
  run.trust = clamp(run.trust + trust, 0, 100);
  run.energy = Math.max(0, run.energy - COST.race);
  for (const [name, by] of Object.entries(r.bonds)) bond(run, name, by);
  const sore = run.energy < 22 && chance(0.45);
  if (sore) run.deck.push({ id: "knee" });
  run.races.push({ winter: run.winter, format: r.info.format, venue: r.info.venue, place, goal, misses: r.misses, final: final || undefined });
  const passed = !final || place <= goal, unlocks: string[] = [];
  if (r.misses === 0) unlocks.push("monk", ...(final ? ["bolt"] : []));
  if (place === 1) unlocks.push("gambler");
  if (count(run.races, (x) => x.place <= 3) >= 5) unlocks.push("moose");
  if (final && !passed) run.over = "missed";
  else if (final && run.winter === WINTERS) { run.over = (["gold", "silver", "bronze"] as Ending[])[place - 1]; unlocks.push("medal"); }
  else if (run.trust <= 0) run.over = "dropped";
  if (!run.over) {
    const coin = run.gear.includes("coin") ? 1 : 0;
    if (final) {
      run.energy = MOST;
      run.trust = Math.max(run.trust, 45);
      run.pending.push({ kind: "gear", gear: offerGear(3, run.gear, run.unlocked) }, { kind: "cards", cards: offerCards(3 + coin, run.winter, true) }, { kind: "summer" });
      if (run.winter === 2) unlocks.push("goat");
    } else {
      if (place === 1 || (place <= 3 && chance(0.2))) run.pending.push({ kind: "gear", gear: offerGear(2, run.gear, run.unlocked) });
      run.pending.push({ kind: "cards", cards: offerCards(3 + coin, run.winter) });
    }
  }
  return { lines, place, goal, money, pay, trust, energy: -COST.race, sore, bestOfTeam, passed, unlocks };
}
/** Once everything after a final is settled the next winter begins. True when it did. */
export function nextWinter(run: Run): boolean {
  if (run.over || run.pending.length || !isFinal(run)) return false;
  run.winter++;
  beginWinter(run);
  return true;
}

// ---- The wall ----------------------------------------------------------------

export const newWall = (): Wall => ({ kind: "wall", portraits: [], unlocked: [], taught: false });
/** What is new among these. */
export function unlock(wall: Wall, ids: string[]): string[] {
  const fresh = [...new Set(ids)].filter((id) => !wall.unlocked.includes(id));
  wall.unlocked.push(...fresh);
  return fresh;
}
export const UNLOCK_NAME = (id: string): string => id in ARCHS ? ARCHS[id as Arch].name : Object.values(GEAR).find((g) => g.locked === id)?.name ?? id;
export function scoreOf(run: Run): number {
  const medal = { gold: 1500, silver: 1100, bronze: 900 } as Partial<Record<Ending, number>>;
  return round((run.winter - 1) * 400 + run.races.reduce((s, x) => s + Math.max(0, 31 - x.place) * (0.6 + 0.4 * x.winter), 0) + 60 * count(run.races, (x) => x.place === 1) + (run.over ? medal[run.over] ?? 0 : 0));
}
const JOBS = [
  ["opened a waffle stand next to the range.", "moved to an island without snow.", "sells second-hand skis and first-hand stories.", "drives the snow groomer and waves at everybody.", "now teaches ducks to swim in a straight line."],
  ["coaches the local kids on Tuesdays.", "runs a small ski shop that smells of wax.", "became a postman, the fastest in the valley.", "breeds reindeer. All of them are named after coaches."],
  ["talks about biathlon on Channel 6.", "still gets free soup at every World Cup.", "got a hill at home with their name on it. It is a small hill."],
];
/** A life in two or three sentences. */
export function storyOf(run: Run): string {
  const best = sortBy(run.races, (x) => x.place, (x) => -x.winter)[0], wins = count(run.races, (x) => x.place === 1), friend = sortBy(run.mates, (m) => -m.bond)[0], foe = sortBy(run.mates, (m) => m.bond)[0], where = (id: string) => venue(id)?.name ?? "", me = surname(run.name);
  const end = run.over === "gold" ? `${me} won Olympic gold and cried into the national anthem.` : run.over === "silver" || run.over === "bronze" ? `${me} came home with Olympic ${run.over} and a sore throat from cheering.`
    : run.over === "missed" ? `${me} missed the goal at ${FINAL_NAME[run.winter - 1].replace(/^The /, "the ")}.` : run.over === "dropped" ? `The coach ran out of patience in winter ${run.winter}.` : `${me} hung up the skis in winter ${run.winter}.`;
  const high = !best ? "Never got to race." : wins > 1 ? `Won ${wins} races.` : best.place === 1 ? `Won in ${where(best.venue)}, once and for all.` : `The best day was ${ordinal(best.place)} in ${where(best.venue)}.`;
  const people = friend?.bond >= 2 ? `Still has dinner with ${friend.name}.` : foe?.bond <= -2 ? `${foe.name} does not send cards.` : "";
  const later = run.over && ["gold", "silver", "bronze"].includes(run.over) ? 2 : run.winter >= 3 ? 1 : 0;
  return [end, high, people, `Later ${pickOne(JOBS[later])}`].filter(Boolean).join(" ");
}
export function hang(wall: Wall, run: Run): Portrait {
  const [best] = sortBy(run.races, (x) => x.place, (x) => -x.winter);
  const p: Portrait = { name: run.name, nation: run.nation, gender: run.gender, arch: run.arch, look: run.look, winter: run.winter, ending: run.over ?? "quit", score: scoreOf(run), best: best ? { place: best.place, venue: best.venue, winter: best.winter } : null, wins: count(run.races, (x) => x.place === 1), races: run.races.length, text: storyOf(run), date: new Date().toISOString() };
  wall.portraits.push(p);
  return p;
}
export const leagueOf = (run: Run): string => LEAGUE_NAME[LEAGUE_OF[run.winter - 1]];
/** Where they are in the ranking of this winter. */
export const rankOf = (run: Run): number => count(run.field, (x) => x.points > run.points) + 1;
