// What makes an athlete more than their ratings: up to three traits. Everyone in the world may have
// some from the start, and racing gives them more; see made.ts. They count in some races, in
// training, or under pressure, and one of them can turn to gold. Those of juniors are for the scouts to notice.
import { chance, pickOne } from "../core/rng.ts";
import { hash, sum } from "../core/util.ts";
import { terrainOf } from "../race/terrain.ts";
import { raceWeather } from "./calendar.ts";
import type { Career, Person, RaceInfo, TraitId } from "./types.ts";

/** Where at a race it can be seen; the rest only shows in a tryout. */
export type Spot = "range" | "climb" | "finish";
export interface Trait {
  label: string;
  good: boolean;
  spot?: Spot;
  /** What it does for the team. */
  does: string;
  /** What brings it in races; for a bad one, what ends it. */
  how?: string;
  /** What the scout says. */
  seen: string[];
}
export const TRAITS: Record<TraitId, Trait> = {
  calm: { label: "Ice cold", good: true, spot: "range", does: "Shoots well when it matters", how: "Clean shooting when it counts", seen: ["Look at the shoulders. Nothing moves.", "All that noise, and not one look around.", "That's someone who sleeps well the night before."] },
  shaky: { label: "Nervous", good: false, spot: "range", does: "Shoots worse when it matters", how: "Clean shooting when it counts ends it", seen: ["The finger is shaking. Did you see it?", "Too many looks at the others.", "Breathing far too fast for this."] },
  climber: { label: "Strong uphill", good: true, spot: "climb", does: "Faster on hilly courses", how: "Fast skiing on hilly courses", seen: ["Others fight this hill. That one floats.", "Same rhythm at the top as at the bottom.", "I'd like to see that on a real World Cup climb."] },
  flat: { label: "Fast on the flat", good: true, spot: "climb", does: "Faster on flat courses, slower on hilly ones", how: "Fast skiing on flat courses", seen: ["Struggles up here. But wait until it's flat.", "A long, long glide. Not made for hills."] },
  weather: { label: "Loves bad weather", good: true, spot: "climb", does: "Better in snow and wind", how: "Good races in snow and wind", seen: ["They say the best days here are the snowy ones.", "No hat, no gloves, and smiling."] },
  fighter: { label: "Never gives up", good: true, spot: "finish", does: "Faster when they race side by side", how: "Coming back from far down", seen: ["Nothing left in the legs, and still going.", "Look at that face. You can't teach that."] },
  tireless: { label: "Recovers fast", good: true, spot: "finish", does: "Loses less energy", how: "Good races at the end of a weekend", seen: ["Two minutes later, and talking already.", "Everybody lies in the snow. Except one."] },
  finisher: { label: "Finisher", good: true, does: "Faster at the end of the last lap", how: "Winning places on the last lap with an attack", seen: [] },
  engine: { label: "Engine", good: true, does: "Hangs on to faster groups", how: "Hanging on to faster groups", seen: [] },
  learner: { label: "Fast learner", good: true, does: "Improves faster in training", seen: ["Told once, done right. I like that."] },
  lazy: { label: "Skips sessions", good: false, does: "Improves slower in training", how: "Racing a lot ends it", seen: ["Late again. The talent is there, the alarm clock isn't."] },
};
const SHARE: Partial<Record<TraitId, number>> = { calm: 10, shaky: 11, climber: 11, flat: 9, weather: 8, fighter: 11, tireless: 9, learner: 8, lazy: 9 }, ALL = Object.keys(SHARE) as TraitId[];
const NEVER: TraitId[][] = [["calm", "shaky"], ["climber", "flat"], ["learner", "lazy"]], SECOND = 0.45;
const STAR = 84; // from here on they may have mastered one of them

export function drawTraits(): TraitId[] {
  const draw = (from: TraitId[]) => pickOne(from, from.map((t) => SHARE[t]!)), first = draw(ALL);
  return chance(SECOND) ? [first, draw(ALL.filter((t) => t !== first && !NEVER.some((pair) => pair.includes(t) && pair.includes(first))))] : [first];
}
const GOLD = 1.6; // so much more a golden trait does
/** How much of a trait somebody has. */
const has = (a: Person, t: TraitId): number => !a.traits?.includes(t) ? 0 : a.gold === t ? GOLD : 1;
/** Two that don't go together. */
export const clash = (a: TraitId, b: TraitId): boolean => a !== b && NEVER.some((pair) => pair.includes(a) && pair.includes(b));

/**
 * The traits somebody starts a career with: none, one or two, always the same for a name. `experience` and
 * `temper` say who keeps calm; the strong skiers are the engines and the finishers, and only the young learn fast or sleep in.
 */
export function bornWith(a: Person, experience: number, temper: number): Pick<Person, "traits" | "gold"> {
  const luck = (what: string) => hash(`${a.fullName} ${what}`), young = (a.age ?? 27) <= 24, strong = a.ski_rating >= 75 ? 1.5 : 0.5;
  const share: Partial<Record<TraitId, number>> = {
    calm: 9 * (1 + temper) * (0.4 + experience), shaky: 9 * (1 - temper) * (1.1 - experience) * (a.overall_rating >= 80 ? 0.25 : 1), climber: 9, flat: 8, weather: 8, fighter: 9, tireless: 8,
    finisher: 7 * strong, engine: 7 * strong, learner: young ? 9 : 0, lazy: young ? 6 : 1,
  };
  const many = luck("traits") + (a.overall_rating - 65) / 130, traits: TraitId[] = [];
  for (let n = many < 0.3 ? 0 : many < 0.8 ? 1 : 2; n > 0; n--) {
    const open = (Object.keys(share) as TraitId[]).filter((t) => !traits.includes(t) && !traits.some((x) => clash(t, x)));
    let at = luck(`trait ${n}`) * sum(open.map((t) => share[t]!));
    traits.push(open.find((t) => (at -= share[t]!) < 0) ?? open[0]);
  }
  const gold = traits.find((t) => TRAITS[t].good && t !== "learner");
  return { traits, ...gold && a.overall_rating >= STAR && luck("gold") < 0.25 && { gold } };
}

const STORIES = [
  "Skis to school. Eight kilometres, both ways.", "Grew up on a farm at the end of the road.", "Learned to shoot from a grandmother who still wins at the village fair.", "Played ice hockey until two winters ago.",
  "Three older brothers, and none of them was ever faster.", "Works in the sports shop to pay for wax.", "Trains with a headlamp, because the club has no lights.", "Built a shooting range behind the barn.",
  "Has had the same coach since the age of six.", "Moved here from the city, for the snow.", "Ran cross-country first, and hated the summers.", "Shares one rifle with a sister.",
  "Drives the snow groomer at five in the morning.", "Wanted to be a ski jumper until the first jump.", "The club has four members. Two are family.", "Keeps every start number on the bedroom wall.",
  "Plays the accordion, and doesn't tell anyone.", "Father was a forester. Nobody knows these woods better.", "Watched the World Cup from a tree, once.", "Studies at night, trains at noon.",
  "Came to a race to cheer for a friend, and entered it.", "Rides a bike over the pass all summer.", "Collected bottles for the first pair of good skis.", "The youngest in the club, and the first one there.",
];
/** Where somebody comes from; always the same for a name. */
export const storyOf = (name: string): string => STORIES[Math.floor(hash(`${name} story`) * STORIES.length)];

/** What the player knows of it: everything about their own athletes, and what a scout has noticed of the others. */
export const knownTraits = (st: Career, a: Person): TraitId[] => "region" in a ? (a.traits ?? []).filter((t) => st.scouting.notes[a.fullName]?.traits.includes(t)) : a.nation === st.nation ? a.traits ?? [] : [];

// ---- What they do ------------------------------------------------------------

/** Snow or a strong wind. */
const isRough = (wind: readonly number[], snow: readonly number[]): boolean => Math.max(...wind.map(Math.abs)) > 0.55 || Math.max(...snow) >= 1;
export function roughRace(st: Career, info: RaceInfo): boolean {
  const sky = raceWeather(st, info);
  return !!sky && isRough(sky.wind, sky.snow);
}
const SIDE_BY_SIDE = ["MS", "M6", "PU", "RL", "MX", "SMX"];

/** Rating points on a race day. */
export function traitPoints(a: Person, info: RaceInfo, rough: boolean): { ski: number; shoot: number } {
  if (!a.traits?.length) return { ski: 0, shoot: 0 };
  const { hills } = terrainOf(info.venue_id), on = (t: TraitId, points: number) => points * (points > 0 ? has(a, t) : Math.min(1, has(a, t)));
  return {
    ski: on("climber", 1.4 * hills + 0.6) + on("flat", 0.6 - 1.4 * hills) + on("weather", rough ? 1.5 : 0) + on("fighter", SIDE_BY_SIDE.includes(info.race_type) ? 1.5 : 0),
    shoot: on("weather", rough ? 4 : 0),
  };
}
/** The traits that count in a race, going by the course, the forecast and what is at stake. */
export function countsIn(st: Career, a: Person, info: RaceInfo, pressure: boolean): TraitId[] {
  const { hills } = terrainOf(info.venue_id), says = raceWeather(st, info)?.says, together = SIDE_BY_SIDE.includes(info.race_type);
  const counts: Partial<Record<TraitId, boolean>> = { calm: pressure, shaky: pressure, climber: hills === 1, flat: hills === -1, weather: !!says && isRough(says.wind, says.snow), fighter: together, finisher: together, engine: together };
  return (a.traits ?? []).filter((t) => counts[t]);
}
/** What they can do in the race itself. */
export const traitKnack = (a: Person): { finish: number; hold: number } | undefined =>
  has(a, "finisher") || has(a, "engine") ? { finish: 0.008 * has(a, "finisher"), hold: 0.3 * has(a, "engine") } : undefined;
/** Counts as if they had raced more, or less, when something is at stake. */
export const traitNerves = (a: Person | undefined): number => a ? 0.3 * has(a, "calm") - 0.25 * has(a, "shaky") : 0;
/** How much they take from a session, and how much of the energy it costs them. */
export const traitGain = (a: Person): number => 1 + 0.3 * has(a, "learner") - 0.25 * has(a, "lazy");
export const traitCost = (a: Person | undefined): number => a ? 1 - 0.3 * has(a, "tireless") : 1;
