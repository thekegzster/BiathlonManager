// Taking something apart and putting it together again: an athlete gives up how they ski, lie,
// stand or shoot for a while, two of them at a time at most. They or a coach bring it up. They are worse at once, and after two months better for
// good, or just where they were. The young learn it more easily, and so do those with room to grow.
import { chance, pickOne, uniform } from "../core/rng.ts";
import { clamp, interpolate } from "../core/util.ts";
import { tell } from "./inbox.ts";
import { changeMood } from "./mood.ts";
import { squadNames } from "./squads.ts";
import { careOf } from "./staff.ts";
import { currentAthletes, getDev, isOut } from "./training.ts";
import type { Career, Consequence, Current, Rebuild, RebuildPart } from "./types.ts";

export const PARTS: Record<RebuildPart, { label: string; of: (a: Current) => number }> = {
  ski: { label: "Skiing technique", of: (a) => a.ski_rating }, prone: { label: "Prone position", of: (a) => a.prone_rating },
  stand: { label: "Standing position", of: (a) => a.stand_rating }, speed: { label: "Shooting rhythm", of: (a) => a.shoot_speed_rating },
};
export const REBUILD_WEEKS = 8, MOST = 2;
export const SUMMER_WEEKS = 4; // what a whole summer is worth
const DROP: Record<RebuildPart, number> = { ski: 4, prone: 8, stand: 8, speed: 12 }; // rating points, at once
const LEFT = [1, 1, 1, 1, 0.8, 0.6, 0.4, 0.2]; // how much of that is still missing after each week
const GAIN: Record<RebuildPart, number> = { ski: 3.2, prone: 6, stand: 6.5, speed: 9 };
const BREAKTHROUGH = { chance: 0.2, more: 1.6 };
const AGAIN = 1; // seasons until the same athlete can do it again

const SAY: Record<RebuildPart, Record<"start" | "middle" | "great" | "good" | "none", string[]>> = {
  ski: {
    start: ["Like a beginner again, then. Left, right, left.", "I've skied like this since I was ten. Let's see."], middle: ["Everybody passes me on the hills. I keep telling myself it's temporary.", "It works when I think about it. In a race I can't think about it."],
    great: ["I went up the last hill today and nobody came with me. That has never happened.", "Why did I ever ski any other way?"], good: ["The climbs feel shorter now.", "I don't have to think about it any more. It just goes."], none: ["I'm back to my old way. My body wouldn't have it.", "We tried. I ski the way I ski."],
  },
  prone: {
    start: ["Elbows further in, then. It feels like somebody else's rifle.", "All right. I'll live on the mat for a while."], middle: ["I lie there and nothing feels like mine.", "In training it's fine. Then somebody lies down next to me."],
    great: ["Fifty shots this morning. Fifty. I counted twice.", "I lie down, and it's already in the middle."], good: ["It's quiet when I lie down now.", "The new position holds. Even when I come in dead tired."], none: ["I went back to the old position last night. Sorry.", "It never felt right. I'm lying like before."],
  },
  stand: {
    start: ["Feet, hips, shoulders. Everything new. Fine.", "Don't look at the results for now, please."], middle: ["I sway like a birch out there.", "Two steps back. Tell me the step forward is coming."],
    great: ["Let them bring the wind. I don't move any more.", "I stood there today and it was just still. All of it."], good: ["It clicked. I don't sway any more.", "I used to be afraid of the last stage. Now I look forward to it."], none: ["I stand like before again. At least I know how that feels.", "It didn't take. My legs want the old way."],
  },
  speed: {
    start: ["Shoot, breathe, shoot. No waiting. I'll try.", "Faster? You know I like to take my time."], middle: ["I rush, I miss, I get angry, I rush.", "The rhythm is there for three shots. Then it's gone."],
    great: ["I was up again before the others had fired their third.", "It goes by itself now. Five shots, one breath."], good: ["I don't wait for the perfect picture any more.", "I leave the mat earlier now, and I don't miss for it."], none: ["I'm back to my old rhythm. When I hurry, I miss.", "It's just not me. I need my time."],
  },
};
export const firstWords = (what: RebuildPart): string => SAY[what].start[0];

const person = (st: Career, name: string) => currentAthletes(st, st.world.athletes.filter((a) => a.fullName === name))[0] as Current | undefined;
function change(st: Career, name: string, what: RebuildPart, by: number): void {
  const d = getDev(st, name);
  if (what === "speed") d.quick = (d.quick ?? 0) + by;
  else d.base[what] += by;
}
/** How likely it is to work. */
export function rebuildOdds(st: Career, a: Current, what: RebuildPart): number {
  const care = careOf(st).gain(what === "speed" ? "stand" : what, a);
  return clamp(interpolate([19, 24, 28, 32, 36], [0.84, 0.75, 0.6, 0.42, 0.25], a.age ?? 26) + 0.4 * (care - 1), 0.15, 0.92);
}
const room = (a: Current, what: RebuildPart) => clamp((99 - PARTS[what].of(a)) / 22, 0.1, 1);
/** What it could be worth: 1 to 3. */
export const rebuildWorth = (a: Current, what: RebuildPart): number => room(a, what) > 0.75 ? 3 : room(a, what) > 0.4 ? 2 : 1;
/** There is room for them, and they didn't do it not long ago. */
export function canRebuild(st: Career, name: string): boolean {
  const now = st.rebuilds ?? [];
  return now.length < MOST && !now.some((r) => r.name === name) && (st.rebuilt?.[name] ?? -Infinity) + AGAIN < st.season;
}

export function startRebuild(st: Career, name: string, what: RebuildPart): void {
  if (!canRebuild(st, name) || !squadNames(st).includes(name)) return;
  (st.rebuilds ??= []).push({ name, what, weeks: 0, owed: DROP[what] });
  change(st, name, what, -DROP[what]);
}
const drop = (st: Career, r: Rebuild) => { st.rebuilds = st.rebuilds!.filter((x) => x !== r); };
function end(st: Career, r: Rebuild): void {
  change(st, r.name, r.what, r.owed);
  drop(st, r);
  (st.rebuilt ??= {})[r.name] = st.season;
}
/** Back to the old way before it is over; what was lost comes back. */
export function stopRebuild(st: Career, name: string): void {
  const r = st.rebuilds?.find((r) => r.name === name);
  if (!r) return;
  changeMood(st, name, -4);
  end(st, r);
}
/** `weeks` that have gone by. Whoever is ill can't work on it. */
export function rebuildWeeks(st: Career, weeks = 1): void {
  for (const r of st.rebuilds ?? []) goOn(st, r, weeks);
}
function goOn(st: Career, r: Rebuild, weeks: number): void {
  const there = st.world.athletes.find((a) => a.fullName === r.name);
  if (there?.nation !== st.nation) {
    // Retired, or gone to another country, which won't go on with it
    if (there) change(st, r.name, r.what, r.owed);
    return drop(st, r);
  }
  if (weeks === 1 && isOut(getDev(st, r.name))) return;
  const say = (when: "middle" | "great" | "good" | "none", did?: Consequence[]) => tell(st, { kind: "word", who: r.name, text: pickOne(SAY[r.what][when]), ...did && { did } }), before = r.weeks;
  r.weeks += weeks;
  if (r.weeks < REBUILD_WEEKS) {
    const owed = DROP[r.what] * LEFT[r.weeks];
    change(st, r.name, r.what, r.owed - owed);
    r.owed = owed;
    if (before < 3 && r.weeks >= 3 && weeks === 1) say("middle");
    return;
  }
  const a = person(st, r.name)!, p = rebuildOdds(st, a, r.what);
  end(st, r);
  if (!chance(p)) {
    changeMood(st, r.name, -6);
    return say("none");
  }
  const great = chance(BREAKTHROUGH.chance);
  const by = GAIN[r.what] * room(person(st, r.name)!, r.what) * uniform(0.75, 1.2) * (great ? BREAKTHROUGH.more : 1);
  change(st, r.name, r.what, by);
  changeMood(st, r.name, great ? 14 : 8);
  say(great ? "great" : "good", [r.what === "speed" ? { do: "quick", name: r.name, by } : { do: "base", name: [r.name], by, skills: [r.what] }]);
}
