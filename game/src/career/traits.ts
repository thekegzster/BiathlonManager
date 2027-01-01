// What makes a junior more than two ratings: one or two traits, and where they come from. Scouts
// notice them bit by bit. They say what somebody is like as a junior; on a team nobody has them, and
// who keeps calm there comes with experience.
import { chance, pickOne } from "../core/rng.ts";
import { hash } from "../core/util.ts";
import type { Career, Prospect, TraitId } from "./types.ts";

/** Where at a race it can be seen; the rest only shows in a tryout. */
export type Spot = "range" | "climb" | "finish";
export interface Trait {
  label: string;
  good: boolean;
  spot?: Spot;
  /** What it means, in a few words. */
  does: string;
  /** What the scout says. */
  seen: string[];
}
export const TRAITS: Record<TraitId, Trait> = {
  calm: { label: "Ice cold", good: true, spot: "range", does: "Quiet hands under pressure", seen: ["Look at the shoulders. Nothing moves.", "All that noise, and not one look around.", "That's someone who sleeps well the night before."] },
  shaky: { label: "Nervous", good: false, spot: "range", does: "Hands shake when it counts", seen: ["The finger is shaking. Did you see it?", "Too many looks at the others.", "Breathing far too fast for this."] },
  climber: { label: "Strong uphill", good: true, spot: "climb", does: "The steeper, the better", seen: ["Others fight this hill. That one floats.", "Same rhythm at the top as at the bottom.", "I'd like to see that on a real World Cup climb."] },
  flat: { label: "Fast on the flat", good: true, spot: "climb", does: "Flies on the flat, loses time uphill", seen: ["Struggles up here. But wait until it's flat.", "A long, long glide. Not made for hills."] },
  weather: { label: "Loves bad weather", good: true, spot: "climb", does: "At their best in snow and wind", seen: ["They say the best days here are the snowy ones.", "No hat, no gloves, and smiling."] },
  fighter: { label: "Never gives up", good: true, spot: "finish", does: "Goes to the limit every time", seen: ["Nothing left in the legs, and still going.", "Look at that face. You can't teach that."] },
  tireless: { label: "Recovers fast", good: true, spot: "finish", does: "Fresh again minutes after a race", seen: ["Two minutes later, and talking already.", "Everybody lies in the snow. Except one."] },
  learner: { label: "Fast learner", good: true, does: "Picks things up at once", seen: ["Told once, done right. I like that."] },
  lazy: { label: "Skips sessions", good: false, does: "Misses a session now and then", seen: ["Late again. The talent is there, the alarm clock isn't."] },
};
const SHARE: Partial<Record<TraitId, number>> = { calm: 10, shaky: 11, climber: 11, flat: 9, weather: 8, fighter: 11, tireless: 9, learner: 8, lazy: 9 }, ALL = Object.keys(SHARE) as TraitId[];
const NEVER: TraitId[][] = [["calm", "shaky"], ["climber", "flat"], ["learner", "lazy"]], SECOND = 0.45;

export function drawTraits(): TraitId[] {
  const draw = (from: TraitId[]) => pickOne(from, from.map((t) => SHARE[t]!)), first = draw(ALL);
  return chance(SECOND) ? [first, draw(ALL.filter((t) => t !== first && !NEVER.some((pair) => pair.includes(t) && pair.includes(first))))] : [first];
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

/** What a scout has noticed. */
export const knownTraits = (st: Career, a: Pick<Prospect, "fullName" | "traits">): TraitId[] => (a.traits ?? []).filter((t) => st.scouting.notes[a.fullName]?.traits.includes(t));
