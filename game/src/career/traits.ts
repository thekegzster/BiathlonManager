// What makes a junior more than two ratings: one or two traits, and where they come from. Scouts
// notice them bit by bit; whoever joins the team keeps them, and they count there: in some races,
// in training, or in how they feel. The real athletes only have
// those that racing gave them; see made.ts.
import { chance, pickOne } from "../core/rng.ts";
import { hash } from "../core/util.ts";
import { terrainOf } from "../race/terrain.ts";
import { venue } from "../race/venues.ts";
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
  /** What the scout says. */
  seen: string[];
}
export const TRAITS: Record<TraitId, Trait> = {
  calm: { label: "Ice cold", good: true, spot: "range", does: "Shoots well when it matters", seen: ["Look at the shoulders. Nothing moves.", "All that noise, and not one look around.", "That's someone who sleeps well the night before."] },
  shaky: { label: "Nervous", good: false, spot: "range", does: "Shoots worse when it matters", seen: ["The finger is shaking. Did you see it?", "Too many looks at the others.", "Breathing far too fast for this."] },
  climber: { label: "Strong uphill", good: true, spot: "climb", does: "Faster on hilly courses", seen: ["Others fight this hill. That one floats.", "Same rhythm at the top as at the bottom.", "I'd like to see that on a real World Cup climb."] },
  flat: { label: "Fast on the flat", good: true, spot: "climb", does: "Faster on flat courses, slower on hilly ones", seen: ["Struggles up here. But wait until it's flat.", "A long, long glide. Not made for hills."] },
  weather: { label: "Loves bad weather", good: true, spot: "climb", does: "Better in snow and wind", seen: ["They say the best days here are the snowy ones.", "No hat, no gloves, and smiling."] },
  fighter: { label: "Never gives up", good: true, spot: "finish", does: "Faster when they race side by side", seen: ["Nothing left in the legs, and still going.", "Look at that face. You can't teach that."] },
  tireless: { label: "Recovers fast", good: true, spot: "finish", does: "Loses less energy", seen: ["Two minutes later, and talking already.", "Everybody lies in the snow. Except one."] },
  homesick: { label: "Homesick", good: false, spot: "finish", does: "Better at home, unhappy far away", seen: ["The whole family is here. That says a lot.", "First thing after the line: a call home."] },
  finisher: { label: "Finisher", good: true, does: "Faster at the end of the last lap", seen: [] },
  engine: { label: "Engine", good: true, does: "Hangs on to faster groups", seen: [] },
  learner: { label: "Fast learner", good: true, does: "Improves faster in training", seen: ["Told once, done right. I like that."] },
  lazy: { label: "Skips sessions", good: false, does: "Improves slower in training", seen: ["Late again. The talent is there, the alarm clock isn't."] },
};
const SHARE: Partial<Record<TraitId, number>> = { calm: 10, shaky: 11, climber: 11, flat: 9, weather: 8, fighter: 11, tireless: 9, homesick: 9, learner: 8, lazy: 9 }, ALL = Object.keys(SHARE) as TraitId[];
const NEVER: TraitId[][] = [["calm", "shaky"], ["climber", "flat"], ["learner", "lazy"]], SECOND = 0.45;

export function drawTraits(): TraitId[] {
  const draw = (from: TraitId[]) => pickOne(from, from.map((t) => SHARE[t]!)), first = draw(ALL);
  return chance(SECOND) ? [first, draw(ALL.filter((t) => t !== first && !NEVER.some((pair) => pair.includes(t) && pair.includes(first))))] : [first];
}
const has = (a: Person, t: TraitId): boolean => !!a.traits?.includes(t);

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

/** Rating points on a race day. */
export function traitPoints(st: Career, a: Person, info: RaceInfo): { ski: number; shoot: number } {
  if (!a.traits?.length) return { ski: 0, shoot: 0 };
  const { hills } = terrainOf(info.venue_id), sky = raceWeather(st, info), rough = sky ? Math.max(...sky.wind.map(Math.abs)) > 0.55 || Math.max(...sky.snow) >= 1 : false;
  return {
    ski: (has(a, "climber") ? 1.4 * hills + 0.6 : 0) + (has(a, "flat") ? 0.6 - 1.4 * hills : 0) + (has(a, "weather") && rough ? 1.5 : 0) + (has(a, "fighter") && ["MS", "M6", "PU", "RL", "MX", "SMX"].includes(info.race_type) ? 1.5 : 0) + (has(a, "homesick") && venue(info.venue_id)?.country === a.nation ? 2 : 0),
    shoot: has(a, "weather") && rough ? 4 : 0,
  };
}
/** What they can do in the race itself. */
export const traitKnack = (a: Person): { finish: number; hold: number } | undefined =>
  has(a, "finisher") || has(a, "engine") ? { finish: has(a, "finisher") ? 0.008 : 0, hold: has(a, "engine") ? 0.3 : 0 } : undefined;
/** Counts as if they had raced more, or less, when something is at stake. */
export const traitNerves = (a: Person | undefined): number => !a ? 0 : has(a, "calm") ? 0.3 : has(a, "shaky") ? -0.25 : 0;
/** How much they take from a session, and how much of the energy it costs them. */
export const traitGain = (a: Person): number => has(a, "learner") ? 1.3 : has(a, "lazy") ? 0.75 : 1;
export const traitCost = (a: Person | undefined): number => a && has(a, "tireless") ? 0.7 : 1;
export const longsForHome = (a: Person): boolean => has(a, "homesick");
