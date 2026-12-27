// A race as a game of cards. The course is a row of stretches; on each one the player plays up to
// two cards, then everybody else moves. All that counts is `t`, seconds behind or ahead of a steady
// race: lower is better. Hard cards win time but drive up the pulse, and the pulse decides how fast
// the sight swings at the range.
import { binomial, chance, normal, pickOne, random, shuffle, uniform } from "../core/rng.ts";
import { clamp, count, mean, range, sortBy, sum } from "../core/util.ts";
import { terrainOf } from "../race/terrain.ts";
import { CARDS, defOf } from "./cards.ts";
import type { Card, CardDef, Format, Ground, RaceInfo, Rival, Run, Sky } from "./types.ts";

export const PLAYS = 2, HAND = 5, NEAR = 5, LEGS = 100;
export const REST = { legs: 4, pulse: 9 }; // for every card not played
const PULSE = { start: 128, low: 105, high: 196, red: 188 };
export const LOOP_SEC = 9, FINE_SEC = 13, FAST_WINS = 0.9;
export const HELD_JUNK = ["heavy", "sour", "knee", "nerves"];

interface Shape { name: string; laps: number; each: number; ranges: ("prone" | "stand")[] }
export const FORMATS: Record<Format, Shape> = {
  SP: { name: "Sprint", laps: 3, each: 4, ranges: ["prone", "stand"] },
  PU: { name: "Pursuit", laps: 4, each: 3, ranges: ["prone", "prone", "stand"] },
  MS: { name: "Mass start", laps: 4, each: 3, ranges: ["prone", "stand", "stand"] },
  IN: { name: "Individual", laps: 4, each: 3, ranges: ["prone", "stand", "prone"] },
  RL: { name: "Relay", laps: 3, each: 4, ranges: ["prone", "stand"] },
};
export type Intent = "steady" | "push" | "easy" | "sprint" | "tired";
export const INTENT_GAIN: Record<Intent, number> = { steady: 0, push: 2.2, easy: -1.6, sprint: 3.6, tired: -2.6 };
export type Power = "kick" | "ice" | "start" | "mirror";
export const POWERS: Record<Power, { name: string; text: string }> = {
  kick: { name: "The final kick", text: "Wins 3s on every stretch of the last lap" },
  ice: { name: "Ice veins", text: "Never misses" },
  start: { name: "The flying start", text: "Wins 3s on every stretch of the first lap" },
  mirror: { name: "The mirror", text: "Goes along whenever you win more than 6s" },
};
export interface Racer extends Rival {
  t: number;
  intent: Intent;
  mate: boolean;
  boss?: Power;
  misses: number;
  /** How this day is. */
  form: number;
}
export interface Stretch { ground: Ground; lap: number }
export interface RaceState {
  info: RaceInfo;
  shape: Shape;
  course: Stretch[];
  /** The stretch they are on, and how many shootings are done. */
  at: number;
  shot: number;
  phase: "ski" | "range" | "done";
  t: number;
  legs: number;
  pulse: number;
  draw: Card[];
  hand: Card[];
  used: Card[];
  plays: number;
  /** Cards this stretch, lap and race. */
  stretchCards: string[];
  lapCards: number;
  cards: number;
  attacks: number;
  attackFirst: boolean;
  next: number;
  aim: number;
  cool: number;
  free: boolean;
  last: Card | null;
  block: boolean;
  grown: Record<string, number>;
  won: number;
  racers: Racer[];
  run: Run;
  hits: number;
  misses: number;
  spares: number;
  scarf: boolean;
  hat: boolean;
  firstRange: number | null;
  /** Relay: which leg it is. */
  leg: number;
  bonds: Record<string, number>;
  special: { high: boolean; windy: boolean; soft: boolean };
}
const has = (r: RaceState, id: string) => r.run.gear.includes(id);
const paid = (r: RaceState, id: string) => r.run.sponsors.includes(id);

/** What a rival wins on a usual stretch. */
const paceOf = (ski: number) => 2.55 + 0.052 * (ski - 60);
/** How much more the others put in, winter by winter: their decks grow too. */
const EXTRA = [1.1, 2.5, 4.1, 5.6, 6.8];
/** What the athlete does without any card; they grow up a little every winter. */
const OWN_PACE = [0.55, 0.85, 1.35, 1.55, 1.75];
export const RELAY_TEAMS = 16;

export function startRace(run: Run, info: RaceInfo, final = false): RaceState {
  const shape = FORMATS[info.format], place = terrainOf(info.venue), n = shape.laps * shape.each;
  // Every lap is the same, as on a real course
  const weights = [2 + place.hills, 2 - place.hills, 1.6, 1.4], kinds: Ground[] = ["climb", "flat", "down", "turns"], lap: Ground[] = [];
  while (lap.length < shape.each) {
    const g = pickOne(kinds, weights.map((w, i) => lap.at(-1) === kinds[i] ? 0 : w));
    lap.push(g);
  }
  if (!lap.includes("climb")) lap[Math.floor(random() * lap.length)] = "climb";
  const legs = Math.min(LEGS, 42 + 0.38 * run.energy + (run.gear.includes("honey") ? 15 : 0)) - (run.sponsors.includes("cheese") ? 10 : 0);
  const relay = info.format === "RL", mates = new Set(run.mates.map((m) => m.name)), leg = relay ? Math.floor(uniform(1, 5)) : 0;
  const racer = (r: Rival): Racer => ({ ...r, t: 0, intent: "steady", mate: mates.has(r.name), misses: 0, form: normal(0, 0.45) });
  let racers = run.field.map(racer);
  if (relay) {
    // One of every other nation is on this leg
    const others = shuffle(racers.filter((r) => !r.mate)), seen = new Set<string>([run.nation]);
    racers = others.filter((r) => !seen.has(r.nation) && seen.add(r.nation)).slice(0, RELAY_TEAMS - 1);
  }
  const r: RaceState = {
    info, shape, course: range(n).map((i) => ({ ground: lap[i % shape.each], lap: Math.floor(i / shape.each) + 1 })), at: 0, shot: 0, phase: "ski", t: 0, legs, pulse: PULSE.start + (run.sponsors.includes("loud") ? 25 : 0),
    draw: shuffle(run.deck.map((c) => ({ ...c }))), hand: [], used: [], plays: 0, stretchCards: [], lapCards: 0, cards: 0, attacks: 0, attackFirst: false, next: 0, aim: 0, cool: 0, free: false, last: null, block: false, grown: {}, won: 0,
    racers, run, hits: 0, misses: 0, spares: relay ? 3 : 0, scarf: false, hat: false, firstRange: null, leg, bonds: {}, special: { high: place.high, windy: place.wind === 1, soft: place.soft },
  };
  if (info.format === "PU") {
    // Off in the order of the winter so far
    const order = sortBy([...racers.map((x) => ({ x: x as Racer | null, p: x.points })), { x: null, p: run.points }], (o) => -o.p, () => random());
    order.forEach(({ x }, i) => { const gap = Math.min(24, 1.1 * i); if (x) x.t = gap; else r.t = gap; });
  } else if (relay) {
    // What the teammates before have left them with
    const before = run.mates.slice(0, leg - 1).map((m) => { const f = run.field.find((x) => x.name === m.name)!; return -(paceOf(f.ski) - paceOf(mean(racers.map((x) => x.ski)))) * 5 - 1.5 * m.bond + normal(0, 4); });
    r.t = sum(before);
    for (const x of racers) x.t = sum(range(leg - 1).map(() => normal(0, 7)));
  }
  if (!relay && info.format !== "PU") for (const x of r.racers) x.t = uniform(-2.4, 2.4);
  if (final) {
    const boss = racers.find((x) => x.name === run.boss);
    if (boss) boss.boss = powerOf(boss);
  }
  deal(r);
  plan(r);
  return r;
}
/** The special move of a great athlete goes by what they are best at. */
export function powerOf(x: Rival): Power {
  const shoot = x.prone + x.stand;
  return shoot > 1.77 ? "ice" : x.ski > 93 ? "kick" : x.name.length % 2 ? "start" : "mirror";
}

export const handSize = (r: RaceState): number => HAND + (r.run.arch === "gambler" ? 1 : 0);
function pull(r: RaceState, n: number): void {
  for (let i = 0; i < n; i++) {
    if (!r.draw.length) { r.draw = shuffle(r.used); r.used = []; }
    const c = r.draw.pop();
    if (!c) return;
    r.hand.push(c);
  }
}
function deal(r: RaceState): void {
  if (r.run.arch === "gambler" && r.at > 0) {
    // The surprise lasts for a stretch
    r.hand = r.hand.filter((c) => !(c as Wild).wild);
    r.hand.push({ id: pickOne(Object.keys(CARDS).filter((id) => CARDS[id].rarity === 1 || CARDS[id].rarity === 2)), wild: true } as Wild);
  }
  pull(r, handSize(r) - r.hand.length);
}
export type Wild = Card & { wild?: boolean };

/** What the others are up to on this stretch. */
function plan(r: RaceState): void {
  const lap = r.course[r.at].lap, final = lap === r.shape.laps;
  for (const x of r.racers) x.intent = final && r.at >= r.course.length - 2 && chance(0.45) ? "sprint" : pickOne(["steady", "push", "easy", "tired"] as Intent[], [5, 2.4, 2, final ? 1 : 0.6]);
}

// ---- Who is where ------------------------------------------------------------

export const placeOf = (r: RaceState): number => count(r.racers, (x) => x.t < r.t) + 1;
/** The one right in front, and the one behind, if they are close enough to matter. */
export const ahead = (r: RaceState): Racer | undefined => sortBy(r.racers.filter((x) => x.t < r.t && r.t - x.t <= NEAR), (x) => -x.t)[0];
export const behind = (r: RaceState): Racer | undefined => sortBy(r.racers.filter((x) => x.t >= r.t && x.t - r.t <= NEAR), (x) => x.t)[0];
export const around = (r: RaceState): Racer[] => sortBy(r.racers.filter((x) => Math.abs(x.t - r.t) <= NEAR), (x) => Math.abs(x.t - r.t));
export const ground = (r: RaceState): Ground => r.course[Math.min(r.at, r.course.length - 1)].ground;
export const lapNow = (r: RaceState): number => r.course[Math.min(r.at, r.course.length - 1)].lap;
/** How many stretches ahead can be seen. */
export function sight(r: RaceState): number {
  if (r.run.arch === "gambler") return 0;
  if (has(r, "sketch")) return r.shape.each;
  return r.info.sky === "fog" ? 0 : 3;
}

// ---- Cards -------------------------------------------------------------------

export function costOf(r: RaceState, card: Card): number {
  const d = defOf(card);
  if (d.kind === "junk") return d.legs;
  if (r.free || (d.draft && r.run.arch === "leech") || (d.kind === "attack" && has(r, "sticker") && r.attacks === 0)) return 0;
  return d.legs + (r.special.soft && d.kind === "attack" && ground(r) === "flat" ? 1 : 0);
}
/** What a card would win right now. */
export function gainOf(r: RaceState, card: Card): number {
  const d = defOf(card), g = ground(r), front = ahead(r), { arch } = r.run, lap = lapNow(r);
  if (d.again) return r.last ? gainOf(r, r.last) : 0;
  let x = d.gain;
  if (d.kind === "junk") return x;
  if (d.on?.includes(g) && !(g === "down" && paid(r, "umbrella"))) x += d.bonus!;
  if (d.draft && front) x += d.draft + Math.max(0, INTENT_GAIN[front.intent]) + (has(r, "rope") ? 1.2 : 0) + (arch === "leech" ? 2 : 0) + (front.mate && bondOf(r, front.name) >= 2 ? 1.5 : 0);
  if (d.sneak && front && INTENT_GAIN[front.intent] <= 0) x += d.sneak;
  if (d.alone && !around(r).length) x += d.alone;
  if (d.crowd) x += d.crowd * Math.min(6, around(r).length);
  if (d.chain) x += d.chain * r.stretchCards.length;
  if (d.flow) x += d.flow * r.lapCards;
  if (d.lap) x += d.lap * (lap - 1);
  if (d.last && lap === r.shape.laps) x += d.last;
  if (d.hot && r.pulse >= 170) x += d.hot;
  if (d.grow) x += r.grown[card.id] ?? 0;
  if (arch === "monk" && d.kind === "calm") x += 1.6;
  // From here on only cards that win something
  if (x <= 0) return x;
  if (arch === "diesel") x += lap === 1 ? -1 : 0.25 * (lap - 1);
  if (arch === "goat" && g === "flat") x -= 0.6;
  if (arch === "leech" && !front) x -= 0.8;
  if (has(r, "wax") && g === "climb") x += 1;
  if (has(r, "poles") && g === "flat") x += 1;
  if (has(r, "boots") && d.legs <= 4) x += 0.7;
  if (has(r, "drum") && r.cards % 3 === 2) x += 2.5;
  if (paid(r, "fizz")) x += lap === 1 ? 0.6 : lap === r.shape.laps ? -0.6 : 0;
  if (r.info.sky === "snow" && d.kind === "attack") x -= 0.3;
  if (d.kind === "attack" && has(r, "sticker") && r.attacks === 0) x *= 2;
  return Math.max(0, x);
}
export const bondOf = (r: RaceState, name: string): number => (r.run.mates.find((m) => m.name === name)?.bond ?? 0) + (r.bonds[name] ?? 0);
const oneAttack = (r: RaceState) => r.run.arch === "monk" || paid(r, "library");
/** Why a card can't be played; null when it can. */
export function cantPlay(r: RaceState, card: Card): string | null {
  if (r.phase !== "ski") return "Not now";
  if (r.plays >= PLAYS) return "Two cards a stretch";
  if (costOf(r, card) > r.legs) return "Not enough legs";
  if (defOf(card).kind === "attack" && oneAttack(r) && r.stretchCards.some((id) => CARDS[id].kind === "attack")) return "Only one attack";
  return null;
}
export interface Played { gain: number; shoved: Racer[]; mate?: Racer }
export function playCard(r: RaceState, i: number): Played | null {
  const card = r.hand[i];
  if (!card || cantPlay(r, card)) return null;
  const d = defOf(card), gain = gainOf(r, card), same = d.again && r.last ? defOf(r.last) : d, out: Played = { gain, shoved: [] };
  r.legs -= costOf(r, card);
  if (r.free && d.kind !== "junk") r.free = false;
  r.hand.splice(i, 1);
  move(r, gain);
  shiftPulse(r, d.pulse);
  effects(r, same, out);
  if (d.grow) r.grown[card.id] = (r.grown[card.id] ?? 0) + d.grow;
  if (d.again && same.grow && r.last) r.grown[r.last.id] = (r.grown[r.last.id] ?? 0) + same.grow;
  if (d.kind === "attack") { if (r.cards === 0 || r.at === 0) r.attackFirst = true; r.attacks++; }
  r.plays++;
  r.cards++;
  r.lapCards++;
  r.stretchCards.push(card.id);
  if (!d.once && !(card as Wild).wild) r.used.push(card);
  if (d.kind !== "junk" && !d.again) r.last = card;
  tired(r);
  return out;
}
function effects(r: RaceState, d: CardDef, out: Played): void {
  const front = ahead(r) ?? around(r)[0];
  if (d.back) r.legs = Math.min(LEGS + 15, r.legs + d.back);
  if (d.still) r.pulse = Math.min(r.pulse, d.still);
  if (d.next) r.next += d.next;
  if (d.aim) r.aim += d.aim;
  if (d.cool) r.cool += d.cool;
  if (d.free) r.free = true;
  if (d.block) r.block = true;
  if (d.draw) pull(r, d.draw);
  if (d.sour) for (let i = 0; i < d.sour; i++) r.used.push({ id: "sour" });
  const hurt = d.shove && front ? [front] : d.many ? around(r).slice(0, 3) : [];
  for (const x of hurt) {
    x.t += d.shove ?? d.many!;
    out.shoved.push(x);
    if (x.mate) { r.bonds[x.name] = (r.bonds[x.name] ?? 0) - 1; out.mate = x; }
  }
}
function move(r: RaceState, gain: number): void {
  r.t -= gain;
  r.won += gain;
}
function shiftPulse(r: RaceState, by: number): void {
  r.pulse = clamp(r.pulse + by, PULSE.low, PULSE.high);
}
function tired(r: RaceState): void {
  if (r.legs < 3 && has(r, "scarf") && !r.scarf) { r.scarf = true; r.legs += 30; }
}
/** A teammate right behind can be pulled along. */
export const TOW = { legs: 7, wins: 4 };
export const canTow = (r: RaceState): Racer | null => { const b = sortBy(r.racers.filter((x) => x.mate && x.t >= r.t && x.t - r.t <= NEAR + 2), (x) => x.t)[0]; return b && r.at > 0 && r.phase === "ski" && r.legs >= TOW.legs && r.bonds[b.name] === undefined ? b : null; };
export function tow(r: RaceState): Racer | null {
  const b = canTow(r);
  if (!b) return null;
  r.legs -= TOW.legs;
  b.t = Math.max(r.t + 0.2, b.t - TOW.wins);
  r.bonds[b.name] = 1;
  return b;
}

// ---- The end of a stretch ----------------------------------------------------

export interface Moved { before: number; after: number; rested: number; junk: number; red: boolean }
export function endStretch(r: RaceState): Moved {
  const before = placeOf(r), spare = PLAYS - r.plays, g = ground(r), lap = lapNow(r), inHand = r.hand.filter((c) => defOf(c).kind === "junk");
  // Cards left over are a rest
  r.legs = Math.min(LEGS + 15, r.legs + spare * (REST.legs + (has(r, "thermos") ? 4 : 0)) + (r.run.arch === "goat" && g === "climb" ? 12 : 0));
  shiftPulse(r, -spare * REST.pulse + (r.special.high ? 3 : 0) - (has(r, "harmonica") ? 4 : 0) + 2);
  const junk = has(r, "magnet") ? 0 : sum(inHand.map((c) => defOf(c).held!));
  let own = OWN_PACE[r.run.winter - 1] - junk + r.next;
  r.next = 0;
  if (has(r, "necklace")) own += 0.4 * Math.min(6, around(r).length);
  if (has(r, "sled") && g === "down") own += 2.5;
  if (has(r, "medal") && r.racers.some((x) => x.boss)) own += 1;
  const red = r.pulse >= PULSE.red;
  if (red) { own -= 1.5; r.used.push({ id: "sour" }); }
  move(r, own);
  const follower = behind(r);
  if (follower && has(r, "socks")) follower.t += 1;
  const back = new Set(r.block ? r.racers.filter((x) => x.t >= r.t) : []);
  for (const x of r.racers) {
    let pace = paceOf(x.ski) + EXTRA[r.run.winter - 1] + x.form + INTENT_GAIN[x.intent] + normal(0, 0.9);
    if (x.boss === "kick" && lap === r.shape.laps) pace += 3;
    if (x.boss === "start" && lap === 1) pace += 3;
    if (x.boss === "mirror" && r.won > 6) pace += 3;
    if (x.mate && bondOf(r, x.name) <= -2 && x.t < r.t && r.t - x.t < 3) r.t += 0.6; // somebody bears a grudge
    x.t -= pace;
    if (back.has(x)) x.t = Math.max(x.t, r.t + 0.2);
  }
  // Only the distances matter
  const middle = mean(r.racers.map((x) => x.t));
  r.t -= middle;
  for (const x of r.racers) x.t -= middle;
  Object.assign(r, { plays: 0, stretchCards: [], won: 0, block: false, free: false });
  r.at++;
  if (r.at % r.shape.each === 0) r.lapCards = 0;
  const after = placeOf(r);
  if (r.at >= r.course.length) r.phase = "done";
  else if (r.at % r.shape.each === 0) {
    r.phase = "range";
    shiftPulse(r, -r.cool - (r.run.arch === "monk" ? 25 : 0));
    r.cool = 0;
  } else { deal(r); plan(r); }
  return { before, after, rested: spare, junk, red };
}

// ---- The range ---------------------------------------------------------------

export const stanceNow = (r: RaceState): "prone" | "stand" => r.shape.ranges[r.shot];
/** How big the target is against the usual one. */
export const ringSize = (r: RaceState): number => 1 + 0.22 * Math.min(3, r.aim) + (has(r, "glasses") ? 0.16 : 0);
/** Seconds on the mat that cost nothing. */
const CALM_SEC = 6;
export interface Shooting { missed: number; loops: number; fast: number; saved: boolean }
/** `shots`: hits and misses in order, `fast`: hits right after the one before, `seconds`: on the player's clock. */
export function finishRange(r: RaceState, shots: boolean[], fast: number, seconds: number): Shooting {
  const relay = r.spares > 0, hits = count(shots, (x) => x);
  let missed = 5 - hits, saved = false;
  if (missed > 0 && has(r, "hat") && !r.hat) { missed--; r.hat = true; saved = true; }
  r.misses += missed;
  r.hits += 5 - missed;
  r.t += clamp((seconds - CALM_SEC) * 0.55, -1.5, 12);
  if (r.info.format === "IN") r.t += FINE_SEC * missed;
  else {
    r.t += LOOP_SEC * missed * (r.run.arch === "gun" ? 1.5 : 1);
    for (let i = 0; i < Math.min(2, missed); i++) r.used.push({ id: "heavy" });
  }
  if (r.run.arch === "gun") r.next += FAST_WINS * fast;
  if (missed === 0 && has(r, "bolt")) r.next += 5;
  // Meanwhile the others
  const stance = stanceNow(r);
  for (const x of r.racers) {
    const p = 1 - x[stance], first = x.boss === "ice" ? 0 : binomial(5, p), left = relay ? Math.max(0, first - (3 - binomial(3, p))) : first;
    x.misses += left;
    x.t += left * (r.info.format === "IN" ? FINE_SEC : LOOP_SEC) + normal(0, 1.4) + (relay ? 1.2 * (first - left) : 0);
  }
  r.shot++;
  r.aim = 0;
  r.pulse = Math.max(118, r.pulse - 22);
  r.firstRange ??= placeOf(r);
  r.phase = "ski";
  deal(r);
  if (has(r, "whistle")) pull(r, 2);
  plan(r);
  return { missed, loops: missed, fast, saved };
}

// ---- The end -----------------------------------------------------------------

export interface Line { name: string; nation: string; t: number; me: boolean; mate: boolean; boss: boolean; misses: number }
/** The result. In a relay the teammates after have a say too, and it is nations that count. */
export function resultOf(r: RaceState): Line[] {
  let t = r.t;
  const lines: Line[] = r.racers.map((x) => ({ name: x.name, nation: x.nation, t: x.t, me: false, mate: x.mate, boss: !!x.boss, misses: x.misses }));
  if (r.info.format === "RL") {
    const usual = paceOf(mean(r.racers.map((x) => x.ski)));
    for (const m of r.run.mates.slice(r.leg - 1, 3)) { const f = r.run.field.find((x) => x.name === m.name)!; t += -(paceOf(f.ski) - usual) * 5 - 1.5 * bondOf(r, m.name) + normal(0, 4); }
    for (const l of lines) l.t += sum(range(4 - r.leg).map(() => normal(0, 7)));
  }
  lines.push({ name: r.run.name, nation: r.run.nation, t, me: true, mate: false, boss: false, misses: r.misses });
  return sortBy(lines, (l) => l.t);
}
/** How likely a shot is to hit for somebody with good hands; the screen is made to match. */
export const hitChance = (pulse: number, size: number, stance: "prone" | "stand"): number => clamp((stance === "prone" ? 0.965 : 0.93) - 0.0046 * Math.max(0, pulse - 125) * (1 / size) + 0.05 * (size - 1), 0.25, 0.985);
export const SKY_TEXT: Record<Sky, string> = { dawn: "Early morning", day: "Clear", sunset: "Evening sun", night: "Under the lights", snow: "Snowfall", fog: "Fog" };
