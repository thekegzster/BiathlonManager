// How somebody is raced makes them who they are. What they do in a race counts towards the trait that
// goes with it: clean shooting when it matters makes them ice cold, hanging on to faster groups an
// engine. Once they have a trait, doing it again and again turns it to gold, but only one of them.
// A bad one goes the same way. It is the same for everyone in the world.
import { pickOne } from "../core/rng.ts";
import { count, groupBy, hash, sortBy, sum } from "../core/util.ts";
import { isTeamRace } from "../race/formats.ts";
import type { RaceEvent } from "../race/simulate.ts";
import { terrainOf } from "../race/terrain.ts";
import { experienceOf } from "./experience.ts";
import { tell } from "./inbox.ts";
import { soloOf, teamsOf } from "./standings.ts";
import { bornWith, clash, roughRace, TRAITS } from "./traits.ts";
import type { Career, Person, RaceInfo, TraitId } from "./types.ts";

export type Made = Exclude<TraitId, "learner" | "shaky">;
/** Races until they have it, or are rid of it. */
export const MADE: Record<Made, number> = { finisher: 4, calm: 5, engine: 8, climber: 3, flat: 3, weather: 4, fighter: 4, tireless: 3, lazy: 18 };
const TO_GOLD = 2; // so many times as long once more until it is gold
export const MOST = 3; // good ones
const KINDS = Object.keys(MADE) as Made[];

const WON = { together: 1, alone: 3 }; // places an attack on the last lap has to bring
const HANGING = 0.014, OFTEN = 0.25; // so much faster than alone, for this share of the way
const BAD = 2; // so many misses undo a clean shooting
const BETTER = 0.6, TOP = 3; // a good race: this share of the place their rating says, or the very front
const BACK = { places: 7, share: 0.25 }; // won back between the first shooting and the finish
const LATE = 3; // races in a weekend before it counts as the end of it

/** Who did better than their rating says. `of`: from best to worst, with the rating that counts. */
function surprises(of: readonly { name: string; rating: number }[]): Set<string> {
  const expected = new Map(sortBy(of, (x) => -x.rating).map((x, i) => [x.name, i + 1]));
  return new Set(of.filter((x, i) => i + 1 <= Math.max(TOP, BETTER * expected.get(x.name)!)).map((x) => x.name));
}

/** What one race adds for everyone in it. `late`: those who have raced enough this weekend. */
export function deeds(events: readonly RaceEvent[], people: ReadonlyMap<string, Person>, info: RaceInfo, rough: boolean, late: ReadonlySet<string>): Map<string, Partial<Record<Made, number>>> {
  const out = new Map<string, Partial<Record<Made, number>>>(), at = groupBy(events.filter((e) => !e.lapped), (e) => e.checkpointIndex), together = events.every((e) => e.raceTime === e.tEnd), solo = !isTeamRace(info.race_type);
  const place = (e: RaceEvent) => count(at.get(e.checkpointIndex)!, (x) => x.raceTime < e.raceTime), { hills } = terrainOf(info.venue_id);
  const byName = groupBy(events, (e) => e.fullName), finished = solo ? sortBy(events.filter((e) => e.isFinish && !e.lapped), (e) => e.raceTime).map((e) => e.fullName) : [];
  const rated = (names: string[], what: "ski_rating" | "overall_rating") => surprises(names.map((name) => ({ name, rating: people.get(name)?.[what] ?? 60 })));
  const good = rated(finished, "overall_rating"), fast = hills ? rated(sortBy(finished, (n) => sum(byName.get(n)!.filter((e) => e.alone !== null).map((e) => e.segmentSeconds))), "ski_rating") : new Set<string>();
  for (const [name, own] of byName) {
    const got: Partial<Record<Made, number>> = { lazy: 1 }, skied = own.filter((e) => e.alone !== null);
    // Every turn of a relay has a last lap
    for (const turn of groupBy(own, (e) => e.leg ?? 1).values()) {
      const last = turn[turn.length - 1], before = turn.findLast((e) => e.lap < e.laps);
      if (!last.isFinish || last.lapped || !before) continue;
      if (turn.some((e) => e.lap === e.laps && e.attacked) && place(before) - place(last) >= WON[together ? "together" : "alone"]) got.finisher = 1;
    }
    for (const e of own) if (e.nerves) got.calm = (got.calm ?? 0) + (e.misses === 0 && e.shotHits!.length === 5 ? 1 : e.misses! >= BAD ? -1 : 0);
    if (count(skied, (e) => !e.attacked && e.effort! <= 0.01 && e.alone! / e.segmentSeconds - 1 > HANGING) >= OFTEN * skied.length) got.engine = 1;
    if (fast.has(name)) got[hills > 0 ? "climber" : "flat"] = 1;
    if (good.has(name)) {
      if (rough) got.weather = 1;
      if (late.has(name)) got.tireless = 1;
    }
    const first = own.findIndex((e) => e.misses !== null);
    if (solo && together && first >= 0 && good.size && !own.some((e) => e.lapped)) {
      const places = own.slice(first).map(place);
      if (Math.max(...places) - places[places.length - 1] >= Math.max(BACK.places, BACK.share * finished.length)) got.fighter = 1;
    }
    out.set(name, got);
  }
  return out;
}

export interface Step { name: string; kind: Made; points: number; of: number; done: boolean; lost: boolean; gold: boolean }
/** What a race of this kind can still bring them: a new trait, gold, or the end of a bad one. */
function next(a: Person, kind: Made): Pick<Step, "of" | "lost" | "gold"> | null {
  const mine = a.traits ?? [], of = MADE[kind], open = { of, lost: false, gold: false };
  if (kind === "lazy" || (kind === "calm" && mine.includes("shaky"))) return kind !== "lazy" || mine.includes("lazy") ? { ...open, lost: true } : null;
  if (mine.includes(kind)) return a.gold ? null : { of: of * TO_GOLD, lost: false, gold: true };
  return count(mine, (t) => TRAITS[t].good) >= MOST || mine.some((t) => clash(t, kind)) ? null : open;
}
/** What they are working towards, the closest first. */
export const onTheWay = (a: Person): Step[] => sortBy(KINDS.flatMap((kind) => {
  const points = a.made?.points[kind] ?? 0, to = points > 0 && next(a, kind);
  return to ? [{ name: a.fullName, kind, points, done: false, ...to }] : [];
}), (s) => -s.points / s.of);

/** What they say when it has happened. */
const SAYS: Record<Exclude<Made, "lazy"> | "over" | "awake" | "gold", string[]> = {
  finisher: ["Nobody wants to be next to me on the last lap any more.", "I know now that I can win it at the end.", "On the last lap I stop thinking, and just go."],
  calm: ["The bigger it gets, the slower my heart beats.", "I used to hear the crowd. Now I only see the target.", "Last shooting, everything open? I like those."],
  engine: ["I can sit in any group now.", "They push, I stay. It has become normal.", "A year ago that pace would have dropped me."],
  climber: ["I look forward to the hills now.", "The steeper it is, the better I ski.", "Uphill is where I pass people."],
  flat: ["Give me a flat course and a long glide.", "On the flat I can really let the skis run.", "My technique is made for fast courses."],
  weather: ["Snow in my face? Perfect.", "When the others look at the sky, I smile.", "I had my best races on the worst days."],
  fighter: ["It's never over before the line.", "I was nowhere after the first shooting, and I still came back.", "The further back I am, the harder I ski."],
  tireless: ["Third race of the weekend, and I still feel fresh.", "Sunday is my best day now.", "I sleep one night and the legs are back."],
  over: ["My hands are quiet now. I'm not afraid of it any more.", "I noticed today that I wasn't nervous. Not once."],
  awake: ["I haven't missed a session in weeks.", "All those races taught me why we train."],
  gold: ["I don't even think about it any more. It's just who I am.", "The others have started to ask me how I do it.", "That's what they know me for now."],
};
/** Everyone who is new to the world gets the traits they always had. */
export function ensureTraits(st: Career): void {
  const fresh = st.world.athletes.filter((a) => !a.traits);
  if (!fresh.length) return;
  const experience = experienceOf(st);
  for (const a of fresh) Object.assign(a, bornWith(a, experience(a.fullName), 2 * hash(`${a.fullName} nerves`) - 1));
}
/** Over the summer half of what was on the way is lost. */
export function fadeMade(st: Career): void {
  for (const { made } of st.world.athletes) if (made) for (const k of KINDS) if (made.points[k]) made.points[k] = Math.floor(made.points[k]! / 2);
}

/** After a race: what it made of everyone. Returns whoever of the player's team came closer to something. */
export function raceMakes(st: Career, events: readonly RaceEvent[], info: RaceInfo): Step[] {
  const news: Step[] = [];
  if (!events.length) return news;
  const people = new Map(st.world.athletes.map((a) => [a.fullName, a])), raced = new Map<string, number>();
  for (const r of st.history.races) if (r.week === st.week) {
    const all = st.history.results[r.key];
    for (const n of new Set([...soloOf(all).map((x) => x.fullName), ...teamsOf(all).flatMap((t) => t.legs.map((l) => l.fullName))])) raced.set(n, (raced.get(n) ?? 0) + 1);
  }
  const late = new Set([...raced].filter(([, n]) => n >= LATE).map(([n]) => n));
  for (const [name, got] of deeds(events, people, info, roughRace(st, info), late)) {
    const a = people.get(name);
    if (!a) continue;
    for (const kind of KINDS) {
      const by = got[kind], to = by && next(a, kind);
      if (!by || !to) continue;
      const made = a.made ??= { points: {} }, points = Math.max(0, (made.points[kind] ?? 0) + by), done = points >= to.of, own = a.nation === st.nation;
      made.points[kind] = points;
      if (own && by > 0) news.push({ name, kind, points: Math.min(points, to.of), done, ...to });
      if (!done) continue;
      delete made.points[kind];
      const trait = to.lost && kind === "calm" ? "shaky" : kind;
      if (to.lost) a.traits = a.traits!.filter((t) => t !== trait);
      else if (to.gold) a.gold = kind;
      else a.traits = [...a.traits ?? [], kind];
      if (!own) continue;
      const all = SAYS[to.gold ? "gold" : trait === "shaky" ? "over" : trait === "lazy" ? "awake" : trait as Exclude<Made, "lazy">], said = new Set(st.inbox.flatMap((m) => m.kind === "made" ? [m.text] : [])), unsaid = all.filter((x) => !said.has(x));
      tell(st, { kind: "made", who: name, trait, lost: to.lost, ...to.gold && { gold: true }, text: pickOne(unsaid.length ? unsaid : all) });
    }
  }
  return sortBy(news.filter((s) => s.kind !== "lazy" || s.done), (s) => -s.points / s.of);
}
