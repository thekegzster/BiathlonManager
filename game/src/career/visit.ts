// A trip to a local race with the scout: a real race among the juniors, told in its big moments. On
// the climb it shows who is strong, at the last shooting who stays calm, and at the line who has given
// everything. Afterwards there is time for a word with one of them.
import type { Gender, RaceType } from "../core/types.ts";
import { chance, normal, pickOne, uniform } from "../core/rng.ts";
import { count, groupBy, ordinal, range, sortBy, sum, unique } from "../core/util.ts";
import { FORMATS } from "../race/formats.ts";
import { type Engine, type RaceEvent, runRace } from "../race/simulate.ts";
import { terrainOf } from "../race/terrain.ts";
import type { Weather } from "../race/weather.ts";
import { lookAt } from "./potential.ts";
import { raceSeen, raceStarters, ranked } from "./scouting.ts";
import { atLevel, skillLevel } from "./staff.ts";
import { type Spot, storyOf, TRAITS } from "./traits.ts";
import { talkedAtFinish } from "./wooing.ts";
import type { Career, Prospect, TraitId } from "./types.ts";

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
  shots: { at: number; hit: boolean }[];
  /** What the scout noticed, or what they said themselves. */
  says: string | null;
  trait: TraitId | null;
  kind: Spot;
  /** What is at stake when it begins. */
  stake: string;
  /** The best so far and them, before and after it. */
  before: Standing[];
  after: Standing[];
  /** For whoever talks to them later. */
  rank: number;
  misses: number;
}
export interface Standing { place: number; name: string; behind: number; me: boolean }
export interface Visit {
  region: string;
  venue: string;
  km: number;
  type: RaceType;
  events: RaceEvent[];
  engine: Engine;
  glimpses: Glimpse[];
}
const NOTICES = [0.42, 0.52, 0.62, 0.72, 0.84]; // chance to see a trait, by the scout's eye
const CLOSER = 0.7; // what a close look is worth on top
const WINDS: Record<string, [number, number]> = { Calm: [0, 0.15], Breezy: [0.25, 0.5], Windy: [0.62, 0.95] };
const FORMAT = { ...FORMATS.SP, skiKm: { M: 2.5, W: 2 }, penalty: 24 };
const REMARKS = 0.75, TALK_SHOWS = 0.55;
const LONGEST = 7; // seconds of shooting to watch
const EVERY = 15; // seconds between a man and a woman at the start

export function visitRace(st: Career, region: string): Visit | null {
  const s = st.scouting, wind = s.events[region];
  if (!wind || s.trips < 1 || raceSeen(s, region)) return null;
  s.trips--;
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
  const events = races.flatMap((r) => r.events), by = groupBy(events, (e) => e.fullName);
  const results = ranked(starters.map((p) => {
    const own = by.get(p.fullName)!, shot = own.filter((e) => e.checkpointType === "SHOOT"), misses = (part: string) => sum(shot.filter((e) => e.checkpointLabel.includes("prone") === (part === "prone")).map((e) => e.misses!));
    return { gender: p.gender, fullName: p.fullName, age: p.age!, region: p.region, time: own.at(-1)!.raceTime, ski: sum(own.filter((e) => e.checkpointType !== "SHOOT").map((e) => e.segmentSeconds)), misses_p: misses("prone"), misses_s: misses("stand"), range: sum(shot.flatMap((e) => e.shotTimes!)) };
  }));
  const rank = new Map(results.map((r) => [r.fullName, r]));

  // How they come up the hill: some are better there than their times say
  const { part, from, seconds } = course.climb, hill = (p: Prospect) => by.get(p.fullName)!.find((e) => e.checkpointType !== "SHOOT" && e.lap === 2 && e.part === part)!;
  const uphill = new Map(starters.map((p) => [p.fullName, hill(p).segmentSeconds * (p.traits?.includes("climber") ? 0.955 : p.traits?.includes("flat") ? 1.03 : 1)]));
  const climbed = (p: Prospect) => 1 + count(starters, (o) => o.gender === p.gender && uphill.get(o.fullName)! < uphill.get(p.fullName)!);

  // Nobody praises cold blood after four misses, or a climber who is last up the hill
  const shows = (p: Prospect, t: TraitId) => {
    const missed = rank.get(p.fullName)!.misses_s, third = climbed(p) / count(starters, (o) => o.gender === p.gender);
    return t === "calm" ? missed <= 1 : t === "shaky" ? missed >= 1 : t === "climber" ? third <= 0.7 : t === "flat" ? climbed(p) > 2 : true;
  };
  const news = (p: Prospect, spot?: Spot) => (p.traits ?? []).filter((t) => TRAITS[t].spot && (!spot || TRAITS[t].spot === spot) && !s.notes[p.fullName]?.traits.includes(t) && shows(p, t));
  /** Everyone of a gender who has been through a shooting, or the finish, by a certain time. */
  const standings = (g: Gender, k: number, t: number) => sortBy(events.filter((e) => e.gender === g && e.checkpointIndex === k && e.tEnd <= t), (e) => e.raceTime);
  const board = (g: Gender, k: number, t: number, me: string): Standing[] => {
    const all = standings(g, k, t).map((e, i, all) => ({ place: i + 1, name: e.fullName, behind: e.raceTime - all[0].raceTime, me: e.fullName === me }));
    return all.filter((x) => x.place <= 3 || x.me);
  };
  const shot = (p: Prospect, stance: "prone" | "stand") => by.get(p.fullName)!.find((e) => e.checkpointType === "SHOOT" && e.checkpointLabel.includes("prone") === (stance === "prone"))!, home = (p: Prospect) => by.get(p.fullName)!.at(-1)!;
  /** How much it is a story, there: a lead won or lost, the fastest up the hill, a close finish. */
  const story = (p: Prospect, spot: Spot): number => {
    const r = rank.get(p.fullName)!, field = results.filter((x) => x.gender === p.gender);
    if (spot === "climb") return [0, 1.6, 1, 0.5][climbed(p)] ?? 0;
    if (spot === "finish") return (r.rank === 1 ? 2 : 0) + (field.some((x) => x.fullName !== p.fullName && Math.abs(x.time - r.time) < 5) ? 0.9 : 0) + (r.rank <= 3 ? 0.5 : 0);
    const before = standings(p.gender, shot(p, "stand").checkpointIndex - 1, Infinity).findIndex((e) => e.fullName === p.fullName) + 1;
    return (before <= 3 ? 1 : 0) + (r.misses_s === 0 ? 0.8 : 0) + (before <= 3 && r.misses_s >= 2 ? 1.1 : 0);
  };
  // Six moments, three for the men and three for the women, each with somebody else
  const chosen = (["M", "W"] as Gender[]).flatMap((g) => {
    const own = starters.filter((p) => p.gender === g), seen = new Set<Prospect>();
    return (["finish", "range", "climb"] as Spot[]).flatMap((spot) => {
      const p = sortBy(own.filter((p) => !seen.has(p)), (p) => -(story(p, spot) + (s.starred.includes(p.fullName) ? 1.5 : 0) + (news(p, spot).length ? 1.4 : 0) + uniform(0, 0.8)))[0];
      if (!p) return [];
      seen.add(p);
      return [{ p, spot }];
    });
  });
  const eye = atLevel(NOTICES, skillLevel(st.staff.juniors, "eye")), noticed: { name: string; trait: TraitId }[] = [], said = new Set<string>();
  const notice = (p: Prospect, chances: number, spot?: Spot): TraitId | null => {
    const trait = news(p, spot).find(() => chance(chances)) ?? null;
    if (trait) noteTrait(st, p.fullName, trait);
    if (trait) noticed.push({ name: p.fullName, trait });
    return trait;
  };
  const glimpses = chosen.map(({ p, spot }): Glimpse => {
    const name = p.fullName, r = rank.get(name)!, trait = notice(p, eye + (1 - eye) * CLOSER * 0.5, spot);
    const base = { name, age: p.age!, gender: p.gender, kind: spot, shots: [] as Glimpse["shots"], trait, rank: r.rank, misses: r.misses_p + r.misses_s };
    const unsaid = trait ? TRAITS[trait].seen.filter((x) => !said.has(x)) : [];
    let says: string | null = trait && pickOne(unsaid.length ? unsaid : TRAITS[trait].seen);
    if (says) said.add(says);
    /** Something about the race, when there is nothing about the person. */
    const remark = (lines: string[]) => {
      const left = lines.filter((x) => !said.has(x));
      if (says || !left.length || !chance(REMARKS)) return;
      says = pickOne(left);
      said.add(says);
    };
    /** Where they stood when they were last timed. */
    const stood = (k: number, t: number, when: string, first: string) => {
      const all = standings(p.gender, k, t), i = all.findIndex((e) => e.fullName === name);
      return all.length < 2 ? first : `${i ? ordinal(i + 1) : "In the lead"} ${when}`;
    };
    if (spot === "range") {
      remark(r.misses_s === 0 ? ["Five shots, five hits. Write that down.", "Clean. And in no hurry at all."] : r.misses_s >= 3 ? ["That will be a long way around the loop.", "The legs are here. The head is somewhere else.", "We've all had that one."] : ["Good position. That can be built on.", "One thing at a time. It's a start."]);
      const e = shot(p, "stand"), at = range(5).map((i) => e.tStart + sum(e.shotTimes!.slice(0, i + 1))), k = e.checkpointIndex;
      return {
        ...base, from: Math.max(e.tStart + 0.5, at[4] - LONGEST), to: at[4] + 2.2, turn: at[4] - 1.9, fact: r.misses_p === 0 ? "Clean in prone" : `${r.misses_p} missed in prone`, shots: at.map((t, i) => ({ at: t, hit: e.shotHits![i] })), says,
        stake: stood(k - 1, e.tStart, "before the last shooting", "First to the last shooting"), before: board(p.gender, k - 1, e.tStart, name), after: board(p.gender, k, e.tEnd, name),
      };
    }
    if (spot === "climb") {
      remark(climbed(p) === 1 ? ["Nobody was faster up here today.", "Listen. You hardly hear the skis."] : climbed(p) > 0.7 * r.starters ? ["Started too fast. You learn that once.", "Arms only. The legs have gone home."] : ["Strong enough. The technique can be taught.", "Not the best line, but a good heart."]);
      const e = hill(p), at = e.tStart + from * e.segmentSeconds + 0.35 * seconds, last = shot(p, "prone"), now = board(p.gender, last.checkpointIndex, at, name);
      return {
        ...base, from: at, to: at + 5.8, turn: at + 2.7, fact: `${climbed(p) === 1 ? "Fastest" : ordinal(climbed(p))} up the hill, of ${r.starters}`, says,
        stake: stood(last.checkpointIndex, at, "after the first shooting", "First one on the climb"), before: now, after: now,
      };
    }
    const e = home(p), k = e.checkpointIndex, best = standings(p.gender, k, e.tEnd - 0.01)[0], now = standings(p.gender, k, e.tEnd).findIndex((x) => x.fullName === name) + 1;
    remark(r.rank === 1 ? ["That was the best race of the day.", "Remember the name."] : ["Look how deep that went.", "Not the winner. But no gift to anyone, either."]);
    return {
      ...base, from: e.tEnd - 4, to: e.tEnd + 3.2, turn: e.tEnd - 1.6, fact: standings(p.gender, k, e.tEnd).length < r.starters ? now === 1 ? "Takes the lead" : `${ordinal(now)} so far` : now === 1 ? "Wins" : `${ordinal(now)} of ${r.starters}`, says,
      stake: best ? stood(k - 1, e.tEnd, "on the last lap", "On the last lap") : "First one home", before: board(p.gender, k, e.tEnd - 0.01, name), after: board(p.gender, k, e.tEnd, name),
    };
  });
  for (const p of starters) if (!chosen.some((x) => x.p === p)) notice(p, 0.1 * eye);
  s.races.push({ season: s.season!, week: s.week, region, wind, results, ...noticed.length && { noticed } });
  lookAt(st, starters.map((p) => p.fullName));
  lookAt(st, chosen.map(({ p }) => p.fullName), CLOSER);
  // One after the other, as they come by
  return { region, venue, km: 2.2, type: "SP", events, engine: { ...races[0].engine, bibs: Object.assign({}, ...races.map((r) => r.engine.bibs)) }, glimpses: sortBy(glimpses, (g) => g.from) };
}
/** A word with one of them after the race: where they come from, and what the scout sees in them then. */
export function talkAfter(st: Career, name: string): { story: string; trait: TraitId | null } {
  const p = st.scouting.prospects.find((x) => x.fullName === name), known = st.scouting.notes[name] ??= { traits: [] }, trait = p?.traits?.find((t) => !known.traits.includes(t) && chance(TALK_SHOWS)) ?? null;
  known.story = true;
  if (trait) noteTrait(st, name, trait);
  talkedAtFinish(st, name);
  lookAt(st, [name], CLOSER);
  return { story: storyOf(name), trait };
}
export function noteTrait(st: Career, name: string, trait: TraitId): void {
  const n = st.scouting.notes[name] ??= { traits: [] };
  n.traits = unique([...n.traits, trait]);
}
