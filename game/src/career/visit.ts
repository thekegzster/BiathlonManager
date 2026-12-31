// A trip to a local race with the scout. Before every lap the player decides where to stand and whom
// to follow, and only learns about what they watch: the climb shows the legs, the range the hands,
// the finish how much is still to come. After the race one of them can be taken aside for a test.
import type { Athlete, Gender, RaceType } from "../core/types.ts";
import { chance, normal, pickOne, uniform } from "../core/rng.ts";
import { best, clamp, count, groupBy, ordinal, range, sortBy, sum, unique } from "../core/util.ts";
import { FORMATS } from "../race/formats.ts";
import { type Engine, type RaceEvent, runRace } from "../race/simulate.ts";
import { terrainOf } from "../race/terrain.ts";
import type { Weather } from "../race/weather.ts";
import { lookAt } from "./potential.ts";
import { raceSeen, raceStarters, ranked } from "./scouting.ts";
import { ownTeam } from "./squads.ts";
import { atLevel, skillLevel } from "./staff.ts";
import { knownTraits, type Spot, storyOf, TRAITS } from "./traits.ts";
import { noticedYou, takenAside } from "./wooing.ts";
import type { Career, LocalResult, Prospect, TraitId } from "./types.ts";

/** One of them, for a few seconds. */
export interface Glimpse {
  name: string;
  age: number;
  gender: Gender;
  from: number;
  to: number;
  /** When it is worth another look: the last shot, or the line. */
  turn: number;
  /** How it stands. */
  fact: string;
  /** At the range: when each shot falls, and whether it hits. */
  shots: Shot[];
  /** What the scout noticed, or has to say about the race. */
  says: string | null;
  trait: TraitId | null;
  kind: Spot;
  /** What is at stake when it begins. */
  stake: string;
  /** The best so far and them, before and after it. */
  before: Standing[];
  after: Standing[];
}
export interface Shot { at: number; hit: boolean }
export interface Standing { place: number; name: string; behind: number; me: boolean }
/** Something to film: a race, or a test after it. */
export interface Reel { type: RaceType; events: RaceEvent[]; engine: Engine }
export interface Visit extends Reel {
  region: string;
  venue: string;
  km: number;
  weather: Weather;
  starters: Prospect[];
  results: Map<string, LocalResult>;
  /** Whom the player has followed so far. */
  seen: string[];
}
const NOTICES = [0.42, 0.52, 0.62, 0.72, 0.84]; // chance to see a trait, by the scout's eye
const MISJUDGES = [0.17, 0.13, 0.09, 0.06, 0.03]; // how far off a mark is, as a share of all juniors
const CLOSER = 1.2, TEST_LOOKS = 2; // what it is worth to follow somebody, or to test them; 1 is a race from afar
const WINDS: Record<string, [number, number]> = { Calm: [0, 0.15], Breezy: [0.25, 0.5], Windy: [0.62, 0.95] };
const FORMAT = { ...FORMATS.SP, skiKm: { M: 2.5, W: 2 }, penalty: 24 };
const REMARKS = 0.75, TEST_SHOWS = 0.75;
const LONGEST = 9; // seconds of shooting to watch
const EVERY = 15; // seconds between a man and a woman at the start
export const LAPS = 3;
/** Where there is something to see, by lap. */
export const spotsOf = (lap: number): Spot[] => lap === LAPS ? ["climb", "finish"] : ["climb", "range"];

export function visitRace(st: Career, region: string): Visit | null {
  const s = st.scouting, wind = s.events[region];
  if (!wind || s.trips < 1 || raceSeen(s, region)) return null;
  const starters = raceStarters(st, region), venue = `${region.replaceAll("+", " ")}_HOME`, course = terrainOf(venue), blow = uniform(...WINDS[wind]) * pickOne([-1, 1]), snow = chance(0.25) ? pickOne([1, 2], [3, 1]) : 0;
  const same = (x: number) => [x, x, x], weather: Weather = { wind: [0, 1, 2].map(() => Math.max(-1, Math.min(1, blow + normal(0, 0.06)))), snow: same(snow), says: { wind: same(blow), snow: same(snow), sure: true } };
  // Men and women start in turns, everybody against their own
  const races = (["M", "W"] as Gender[]).flatMap((g, i) => {
    const own = starters.filter((p) => p.gender === g);
    if (!own.length) return [];
    const race = runRace(own, "SP", own.map((p, k) => ({ fullName: p.fullName, nation: p.nation, gender: g, order: k + 1 })), { weather, course, format: FORMAT, experience: () => 0 }), later = i * EVERY;
    return [{ engine: race.engine, events: race.events.map((e) => ({ ...e, tStart: e.tStart + later, tEnd: e.tEnd + later, startOffset: e.startOffset + later })) }];
  });
  if (!races.length) return null;
  s.trips--;
  const events = races.flatMap((r) => r.events), by = groupBy(events, (e) => e.fullName);
  const results = ranked(starters.map((p) => {
    const own = by.get(p.fullName)!, shot = own.filter((e) => e.checkpointType === "SHOOT"), misses = (part: string) => sum(shot.filter((e) => e.checkpointLabel.includes("prone") === (part === "prone")).map((e) => e.misses!));
    return { gender: p.gender, fullName: p.fullName, age: p.age!, region: p.region, time: own.at(-1)!.raceTime, ski: sum(own.filter((e) => e.checkpointType !== "SHOOT").map((e) => e.segmentSeconds)), misses_p: misses("prone"), misses_s: misses("stand"), range: sum(shot.flatMap((e) => e.shotTimes!)) };
  }));
  s.races.push({ season: s.season!, week: s.week, region, wind, results });
  lookAt(st, starters.map((p) => p.fullName));
  return { region, venue, km: 2.2, type: "SP", weather, starters, seen: [], events, engine: { ...races[0].engine, bibs: Object.assign({}, ...races.map((r) => r.engine.bibs)) }, results: new Map(results.map((r) => [r.fullName, r])) };
}

// ---- How it stands -----------------------------------------------------------

/** Everyone of a gender who has been through a checkpoint by a certain time. */
const standings = (v: Reel, g: Gender, k: number, t = Infinity) => sortBy(v.events.filter((e) => e.gender === g && e.checkpointIndex === k && e.tEnd <= t), (e) => e.raceTime);
function board(v: Reel, g: Gender, k: number, t: number, me: string): Standing[] {
  const all = standings(v, g, k, t).map((e, i, all) => ({ place: i + 1, name: e.fullName, behind: e.raceTime - all[0].raceTime, me: e.fullName === me }));
  return all.filter((x) => x.place <= 3 || x.me);
}
const eventsOf = (v: Reel, name: string) => v.events.filter((e) => e.fullName === name);
const shootOf = (v: Reel, name: string, lap: number) => eventsOf(v, name).filter((e) => e.checkpointType === "SHOOT")[lap - 1];
const shotsOf = (e: RaceEvent): Shot[] => range(5).map((i) => ({ at: e.tStart + sum(e.shotTimes!.slice(0, i + 1)), hit: e.shotHits![i] }));
export interface Choice { name: string; age: number; gender: Gender; bib: number; /** Their place after the last shooting, and how many they have missed. */ place: number | null; misses: number }
/** Whom to follow on a lap: those on the shortlist, those in front, and somebody new. */
export function choices(st: Career, v: Visit, lap: number): Choice[] {
  return (["W", "M"] as Gender[]).flatMap((g) => {
    const own = v.starters.filter((p) => p.gender === g), after = lap > 1 ? standings(v, g, shootOf(v, own[0]?.fullName ?? "", lap - 1)?.checkpointIndex ?? -1).map((e) => e.fullName) : [];
    const value = new Map(own.map((p) => [p, (st.scouting.starred.includes(p.fullName) ? 5 : 0) + (v.seen.includes(p.fullName) ? 1.5 : 0) + ([2.5, 1.6, 1][after.indexOf(p.fullName)] ?? 0) + 1.2 / (1 + (st.looks[p.fullName] ?? 0)) + uniform(0, 0.8)]));
    const three = sortBy(own, (p) => -value.get(p)!).slice(0, 3).map((p) => ({ name: p.fullName, age: p.age!, gender: g, bib: v.engine.bibs?.[p.fullName] ?? 0, place: after.length ? after.indexOf(p.fullName) + 1 : null, misses: sum(range(lap - 1).map((i) => shootOf(v, p.fullName, i + 1).misses!)) }));
    return sortBy(three, (c) => c.place ?? c.bib);
  });
}

// ---- What there is to find out -----------------------------------------------

export const MARKS: Record<Spot, { label: string; words: [string, string, string, string] }> = {
  climb: { label: "Legs", words: ["Weak", "Fair", "Strong", "Exceptional"] }, range: { label: "Shooting", words: ["Shaky", "Fair", "Steady", "Exceptional"] }, finish: { label: "Room to grow", words: ["Little", "Some", "Plenty", "Enormous"] },
};
const VALUE: Record<Spot, (p: Prospect) => number> = { climb: (p) => p.ski_rating, range: (p) => p.prone_rating + p.stand_rating, finish: (p) => p.potential - p.overall_rating };
const SHOWN = [0.02, 0.08, 0.25, 0.5, 0.75, 0.97]; // what so many hits in five say on their own, from 0 to 1
const RESULT = 0.7, LATER = 0.3; // of a verdict: what came out, the rest is how they do it; and of that, how good they can still get
const STEPS: Record<Spot, [number, number, number]> = { climb: [0.3, 0.6, 0.85], range: [0.3, 0.6, 0.85], finish: [0.3, 0.68, 0.92] }; // from the lowest word up
/** What they have shown so far, from 0 to 1; null before that. */
function shown(st: Career, name: string, spot: Spot): number | null {
  const { shots, hills } = st.scouting.notes[name] ?? {};
  if (spot === "climb" && hills) return 1 - hills[0] / hills[1];
  if (spot !== "range" || !shots) return null;
  const x = 5 * shots[0] / shots[1], i = Math.min(4, Math.floor(x));
  return SHOWN[i] + (SHOWN[i + 1] - SHOWN[i]) * (x - i);
}
/** Adds what was just seen to what they have shown before. */
function sees(st: Career, name: string, what: "shots" | "hills", good: number, of: number): void {
  const note = st.scouting.notes[name] ??= { traits: [] }, [a, b] = note[what] ?? [0, 0];
  note[what] = [a + good, b + of];
}
/**
 * What the scout makes of somebody, compared with all the juniors of the country: on the climb and at
 * the range most of it is the result, and the rest the position, the breathing or the technique behind it.
 * Gives back that rest as the scout sees it, from 0 to 1.
 */
function markOf(st: Career, p: Prospect, spot: Spot): number {
  const all = st.scouting.prospects.filter((x) => x.gender === p.gender), share = (value: (p: Prospect) => number) => count(all, (o) => value(o) < value(p)) / Math.max(1, all.length - 1);
  const done = shown(st, p.fullName, spot), skill = share(VALUE[spot]), under = clamp((done === null ? skill : skill + LATER * (share((o) => o.potential) - skill)) + normal(0, atLevel(MISJUDGES, skillLevel(st.staff.juniors, "eye"))), 0, 1);
  const x = done === null ? under : RESULT * done + (1 - RESULT) * under, note = st.scouting.notes[p.fullName] ??= { traits: [] };
  note.marks = { ...note.marks, [spot]: count(STEPS[spot], (from) => x >= from) };
  return under;
}
/** What the scout says about it: by what came out (bad, so-so, good), and by how it was done (badly, all right, well). */
const JUDGES: Record<"climb" | "range", [string[], string[], string[]][]> = {
  range: [
    [["Holds the breath too long, and then it shakes.", "The position falls apart after two shots."], ["The position is all right. The breathing isn\u2019t, yet.", "Rushed it. There is more in there than that."], ["Forget the misses. Look how still that rifle is.", "Bad day, good hands. The position is all there."]],
    [["Some luck in that. The rifle never lies still.", "Breathes right through the shot. That needs work."], ["A decent position. The breathing comes and goes.", "Nothing wrong with it. Nothing special, either."], ["Better than it looks. The breath stops just in time.", "That position is worth more than those hits."]],
    [["The hits are there. The position isn\u2019t.", "Lucky today. Look how the barrel wanders."], ["Good shooting. The breathing can still get calmer.", "It worked. The position still moves a little."], ["Breathes out, stops, shoots. Every time the same.", "Still as a stone before every shot. That is no luck."]],
  ],
  climb: [
    [["Arms only. The legs have gone home.", "Short steps, no glide. A long way to go."], ["Not much today. The technique is all right.", "Started too fast. You learn that once."], ["Slow today. But look how long every ski glides.", "Tired, not weak. That engine is a big one."]],
    [["Fights the hill the whole way up.", "All heart. The technique is in the way."], ["Strong enough. The technique can be taught.", "Not the best line, but a good heart."], ["There is more in those legs than today shows.", "Good balance. The speed will come."]],
    [["Fast. But that is all force, and it won\u2019t last.", "Up there today. The technique won\u2019t keep it there."], ["Quick up the hill. The glide could be longer.", "Good legs. There is still some work in the arms."], ["Listen. You hardly hear the skis.", "Breathing through the nose, on a hill like this."]],
  ],
};
const judge = (spot: "climb" | "range", result: number, under: number): string => pickOne(JUDGES[spot][result < 0.34 ? 0 : result < 0.67 ? 1 : 2][under < 0.34 ? 0 : under < 0.67 ? 1 : 2]);
function noteTrait(st: Career, name: string, trait: TraitId): void {
  const n = st.scouting.notes[name] ??= { traits: [] };
  n.traits = unique([...n.traits, trait]);
}
/** Who follows whom on a lap, from where. The scout has something to say about it. */
export function follow(st: Career, v: Visit, lap: number, spot: Spot, name: string): Glimpse {
  const p = v.starters.find((x) => x.fullName === name)!, r = v.results.get(name)!, course = terrainOf(v.venue), eye = atLevel(NOTICES, skillLevel(st.staff.juniors, "eye"));
  const { part, from, seconds } = course.climb, hill = (n: string) => eventsOf(v, n).find((e) => e.checkpointType !== "SHOOT" && e.lap === lap && e.part === part)!;
  // How they come up the hill: some are better there than their times say
  const uphill = (o: Prospect) => hill(o.fullName).segmentSeconds * (o.traits?.includes("climber") ? 0.955 : o.traits?.includes("flat") ? 1.03 : 1), climbed = 1 + count(v.starters, (o) => o.gender === p.gender && uphill(o) < uphill(p));
  const shoot = spot === "range" ? shootOf(v, name, lap) : null, missed = shoot?.misses ?? 0;
  // Nobody praises cold blood after four misses, or a climber who is last up the hill
  const shows = (t: TraitId) => t === "calm" ? missed <= 1 : t === "shaky" ? missed >= 1 : t === "climber" ? climbed / r.starters <= 0.7 : t === "flat" ? climbed > 2 : true;
  const known = knownTraits(st, p), trait = (p.traits ?? []).find((t) => TRAITS[t].spot === spot && !known.includes(t) && shows(t) && chance(eye + (1 - eye) * 0.4)) ?? null;
  if (trait) {
    noteTrait(st, name, trait);
    const race = raceSeen(st.scouting, v.region);
    if (race) race.noticed = [...race.noticed ?? [], { name, trait }];
  }
  if (shoot) sees(st, name, "shots", 5 - missed, 5);
  else if (spot === "climb") sees(st, name, "hills", (climbed - 1) / Math.max(1, r.starters - 1), 1);
  const under = markOf(st, p, spot);
  lookAt(st, [name], CLOSER);
  noticedYou(st, name);
  v.seen = unique([...v.seen, name]);
  // When it looked better or worse than it was, that has to be said
  const judged = (at: "climb" | "range", result: number) => trait && Math.abs(result - under) < 0.45 ? pickOne(TRAITS[trait].seen) : judge(at, result, under), stood = (k: number, t: number, when: string, first: string) => {
    const all = standings(v, p.gender, k, t), i = all.findIndex((e) => e.fullName === name);
    return all.length < 2 || i < 0 ? first : `${i ? ordinal(i + 1) : "In the lead"} ${when}`;
  };
  const base = { name, age: p.age!, gender: p.gender, kind: spot, trait, shots: [] as Shot[] };
  if (shoot) {
    const shots = shotsOf(shoot), end = shots[4].at, k = shoot.checkpointIndex, prone = lap === 1;
    return {
      ...base, shots, from: Math.max(shoot.tStart + 0.5, end - LONGEST), to: end + 2.4, turn: end - 1.9, fact: `${missed === 0 ? "Clean" : `${missed} missed`}, ${ordinal(standings(v, p.gender, k).findIndex((e) => e.fullName === name) + 1)} of ${r.starters}`,
      says: judged("range", SHOWN[5 - missed]),
      stake: prone ? "Lying down, for the first time today" : stood(k - 1, shoot.tStart, "before the last shooting", "Standing, for the last time today"), before: prone ? [] : board(v, p.gender, k - 1, shoot.tStart, name), after: board(v, p.gender, k, shoot.tEnd, name),
    };
  }
  if (spot === "climb") {
    const e = hill(name), at = e.tStart + from * e.segmentSeconds + 0.3 * seconds, last = lap > 1 ? shootOf(v, name, lap - 1).checkpointIndex : -1, now = last < 0 ? [] : board(v, p.gender, last, at, name);
    return {
      ...base, from: at, to: at + 7.5, turn: at + 3.6, fact: `${climbed === 1 ? "Fastest" : ordinal(climbed)} up the hill, of ${r.starters}`,
      says: judged("climb", 1 - (climbed - 1) / Math.max(1, r.starters - 1)),
      stake: last < 0 ? "The first time up the hill" : stood(last, at, `after ${lap === 2 ? "the first" : "the last"} shooting`, "First one on the climb"), before: now, after: now,
    };
  }
  const e = eventsOf(v, name).at(-1)!, k = e.checkpointIndex, so = standings(v, p.gender, k, e.tEnd), now = so.findIndex((x) => x.fullName === name) + 1;
  return {
    ...base, from: e.tEnd - 5, to: e.tEnd + 3.6, turn: e.tEnd - 1.6, fact: so.length < r.starters ? now === 1 ? "Takes the lead" : `${ordinal(now)} so far` : now === 1 ? "Wins" : `${ordinal(now)} of ${r.starters}`,
    says: trait ? pickOne(TRAITS[trait].seen) : !chance(REMARKS) ? null : pickOne(r.rank === 1 ? ["That was the best race of the day.", "Remember the name."] : ["Look how deep that went.", "Not the winner. But no gift to anyone, either."]),
    stake: so.length > 1 ? stood(k - 1, e.tEnd, "on the last lap", "On the last lap") : "First one home", before: board(v, p.gender, k, e.tEnd - 0.01, name), after: board(v, p.gender, k, e.tEnd, name),
  };
}

// ---- One of them, after the race ---------------------------------------------

export type TestKind = "tired" | "duel" | "lap";
export interface Test extends Reel {
  kind: TestKind;
  glimpse: Glimpse;
  /** The teammate next to them. */
  mate?: { name: string; shots: Shot[] };
  /** What came out, in a few words, and what the junior says. */
  verdict: string;
  story: string;
  learned: TraitId[];
}
/** Whom they could be taken aside for: a teammate of about their level. */
export function mateFor(st: Career, v: Visit, name: string): string | null {
  const p = v.starters.find((x) => x.fullName === name)!;
  return best(ownTeam(st).filter((a) => a.gender === p.gender && !a.out), (a) => -Math.abs(a.overall_rating - p.overall_rating))?.fullName ?? null;
}
const TEST_TRAITS: Record<TestKind, TraitId[]> = { tired: ["calm", "shaky", "fighter", "tireless"], duel: ["calm", "shaky", "fighter"], lap: ["climber", "flat", "tireless", "weather"] };
const ALWAYS: TraitId[] = ["learner", "lazy"]; // how they listen shows in all of them

export function testThem(st: Career, v: Visit, name: string, kind: TestKind): Test {
  const p = v.starters.find((x) => x.fullName === name)!, other = kind === "duel" ? ownTeam(st).find((a) => a.fullName === mateFor(st, v, name)) : undefined, field: Athlete[] = other ? [p, other] : [p];
  const race = runRace(field, "SP", field.map((a, i) => ({ fullName: a.fullName, nation: a.nation, gender: a.gender, order: i + 1 })), { weather: v.weather, course: terrainOf(v.venue), format: FORMAT, experience: () => 0 });
  // Both come to the mats for the standing shooting at about the same time, so that nobody has left before the other is done
  const last = (e: RaceEvent) => sum(e.shotTimes!), mats = race.events.filter((e) => e.checkpointType === "SHOOT" && e.lap === 2), [me, mate] = [mats.find((e) => e.fullName === name)!, mats.find((e) => e.fullName !== name)], wait = mate ? me.tStart + last(me) - mate.tStart - last(mate) + clamp(last(mate) - last(me), -2.5, 2.5) : 0;
  const reel: Reel = { type: "SP", events: race.events.map((e) => e.fullName === name ? e : { ...e, tStart: e.tStart + wait, tEnd: e.tEnd + wait, startOffset: e.startOffset + wait }), engine: { ...race.engine, bibs: { [name]: v.engine.bibs?.[name] ?? 1, ...other && { [other.fullName]: v.starters.length + 1 } } } }, base = { name, age: p.age!, gender: p.gender, says: null, trait: null, stake: "", before: [], after: [], fact: "" };
  const lapSec = (r: Reel, lap: number) => sum(eventsOf(r, name).filter((e) => e.checkpointType !== "SHOOT" && e.lap === lap).map((e) => e.segmentSeconds)), shoot = shootOf(reel, name, 2), shots = shotsOf(shoot), hits = count(shots, (s) => s.hit), end = shots[4].at;
  const mateShots = other && shotsOf(shootOf(reel, other.fullName, 2)), theirs = count(mateShots ?? [], (s) => s.hit), until = Math.max(end, mateShots?.[4].at ?? 0);
  let glimpse: Glimpse, verdict: string, result = SHOWN[hits];
  if (kind === "lap") {
    const { part, from, seconds } = terrainOf(v.venue).climb, e = eventsOf(reel, name).find((x) => x.checkpointType !== "SHOOT" && x.lap === LAPS && x.part === part)!, at = e.tStart + from * e.segmentSeconds + 0.2 * seconds, off = lapSec(reel, LAPS) - lapSec(v, LAPS);
    glimpse = { ...base, kind: "climb", shots: [], from: at, to: at + 9, turn: at + 4.5 };
    verdict = Math.abs(off) < 1.5 ? "As fast as the last lap of the race" : `${Math.abs(off).toFixed(0)} seconds ${off < 0 ? "faster" : "slower"} than the last lap of the race`;
  } else {
    glimpse = { ...base, kind: "range", shots, from: Math.max(shoot.tStart + 0.5, until - LONGEST - 2), to: until + 2.2, turn: until - 2.4 };
    verdict = other ? hits > theirs ? `${hits} to ${theirs}. Beat your athlete` : hits < theirs ? `${hits} to ${theirs}. Your athlete was better` : end < mateShots![4].at ? `${hits} to ${theirs}, and first to finish` : `${hits} to ${theirs}, but slower` : `${hits} of 5, with burning legs`;
  }
  const spot = kind === "lap" ? "climb" : "range";
  if (kind !== "lap") sees(st, name, "shots", hits, 5);
  else {
    // The last lap again: as good as those who were that fast in the race
    const others = v.starters.filter((o) => o.gender === p.gender && o !== p), mine = lapSec(reel, LAPS);
    const slower = count(others, (o) => sum(eventsOf(v, o.fullName).filter((e) => e.checkpointType !== "SHOOT" && e.lap === LAPS).map((e) => e.segmentSeconds)) < mine) / Math.max(1, others.length);
    sees(st, name, "hills", slower, 1);
    result = 1 - slower;
  }
  glimpse.says = judge(spot, result, markOf(st, p, spot));
  const known = knownTraits(st, p), learned = (p.traits ?? []).filter((t) => !known.includes(t) && [...TEST_TRAITS[kind], ...ALWAYS].includes(t) && chance(TEST_SHOWS));
  for (const t of learned) noteTrait(st, name, t);
  (st.scouting.notes[name] ??= { traits: [] }).story = true;
  lookAt(st, [name], TEST_LOOKS);
  takenAside(st, name);
  v.seen = unique([...v.seen, name]);
  return { ...reel, kind, glimpse, verdict, learned, story: storyOf(name), ...other && { mate: { name: other.fullName, shots: mateShots! } } };
}
