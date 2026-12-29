// A trip to a local race with the scout: a real race among the juniors, and what there is to see
// from where the player stands. At the range it is who stays calm, on the climb who is strong, and
// behind the finish line who has given everything, and who has a word for the visitors.
import type { Gender, RaceType } from "../core/types.ts";
import { chance, normal, pickOne, uniform } from "../core/rng.ts";
import { count, groupBy, range, sortBy, sum, unique } from "../core/util.ts";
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
  says: { text: string; own: boolean } | null;
  trait: TraitId | null;
}
export interface Visit {
  region: string;
  venue: string;
  km: number;
  type: RaceType;
  events: RaceEvent[];
  engine: Engine;
  glimpses: Glimpse[];
}
const EACH = 3; // men, and as many women
const NOTICES = [0.42, 0.52, 0.62, 0.72, 0.84]; // chance to see a trait, by the scout's eye
const CLOSER = 0.7; // what a close look is worth on top
const WINDS: Record<string, [number, number]> = { Calm: [0, 0.15], Breezy: [0.25, 0.5], Windy: [0.62, 0.95] };
const FORMAT = { ...FORMATS.SP, skiKm: { M: 2.5, W: 2 }, penalty: 24 };
const REMARKS = 0.75;
const LONGEST = 4.6; // seconds of shooting to watch
const EVERY = 15; // seconds between a man and a woman at the start

export function visitRace(st: Career, region: string, spot: Spot): Visit | null {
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

  // Whom they see up close: those on the shortlist, those who stand out there, and somebody nobody would have looked at
  // Nobody praises cold blood after four misses, or a climber who is last up the hill
  const shows = (p: Prospect, t: TraitId) => {
    const missed = rank.get(p.fullName)!.misses_s, third = climbed(p) / count(starters, (o) => o.gender === p.gender);
    return t === "calm" ? missed <= 1 : t === "shaky" ? missed >= 1 : t === "climber" ? third <= 0.7 : t === "flat" ? climbed(p) > 2 : true;
  };
  const news = (p: Prospect) => (p.traits ?? []).filter((t) => TRAITS[t].spot === spot && !s.notes[p.fullName]?.traits.includes(t) && shows(p, t));
  const stands = (p: Prospect) => spot === "climb" ? climbed(p) <= 2 : spot === "range" ? rank.get(p.fullName)!.misses_s === 0 : rank.get(p.fullName)!.rank <= 2;
  const chosen = (["M", "W"] as Gender[]).flatMap((g) => sortBy(starters.filter((p) => p.gender === g), (p) => -((s.starred.includes(p.fullName) ? 3 : 0) + (stands(p) ? 1.3 : 0) + (news(p).length ? 1.8 : 0) + uniform(0, 1.6))).slice(0, EACH));
  const eye = atLevel(NOTICES, skillLevel(st.staff.juniors, "eye")), noticed: { name: string; trait: TraitId }[] = [], said = new Set<string>();
  const notice = (p: Prospect, chances: number): TraitId | null => {
    const trait = news(p).find(() => chance(chances)) ?? null;
    if (trait) noteTrait(st, p.fullName, trait);
    if (trait) noticed.push({ name: p.fullName, trait });
    return trait;
  };
  const glimpses = chosen.map((p): Glimpse => {
    const name = p.fullName, own = by.get(name)!, r = rank.get(name)!, base = { name, age: p.age!, gender: p.gender, shots: [] as Glimpse["shots"] }, trait = notice(p, eye + (1 - eye) * CLOSER * 0.5);
    const unsaid = trait ? TRAITS[trait].seen.filter((x) => !said.has(x)) : [], text = trait && pickOne(unsaid.length ? unsaid : TRAITS[trait].seen);
    if (text) said.add(text);
    let says: Glimpse["says"] = text ? { text, own: false } : null;
    /** Something about the race, when there is nothing about the person. */
    const remark = (lines: string[]) => {
      const left = lines.filter((x) => !said.has(x));
      if (says || !left.length || !chance(REMARKS)) return;
      const text = pickOne(left);
      said.add(text);
      says = { text, own: false };
    };
    if (spot === "range") {
      remark(r.misses_s === 0 ? ["Five shots, five hits. Write that down.", "Clean. And in no hurry at all."] : r.misses_s >= 3 ? ["That will be a long way around the loop.", "The legs are here. The head is somewhere else.", "We've all had that one."] : ["Good position. That can be built on.", "One thing at a time. It's a start."]);
      const e = own.findLast((e) => e.checkpointType === "SHOOT")!, at = range(5).map((i) => e.tStart + sum(e.shotTimes!.slice(0, i + 1)));
      return { ...base, from: Math.max(e.tStart + 0.5, at[2] - 1.4, at[4] - LONGEST), to: at[4] + 1.3, turn: at[4] - 1.9, fact: r.misses_p === 0 ? "Clean in prone" : `${r.misses_p} missed in prone`, shots: at.map((t, i) => ({ at: t, hit: e.shotHits![i] })), says, trait };
    }
    if (spot === "climb") {
      remark(climbed(p) === 1 ? ["Nobody was faster up here today.", "Listen. You hardly hear the skis."] : climbed(p) > 0.7 * r.starters ? ["Started too fast. You learn that once.", "Arms only. The legs have gone home."] : ["Strong enough. The technique can be taught.", "Not the best line, but a good heart."]);
      const e = hill(p), at = e.tStart + from * e.segmentSeconds + 0.35 * seconds;
      return { ...base, from: at, to: at + 5.4, turn: at + 2.7, fact: `${["", "Fastest", "2nd", "3rd"][climbed(p)] || `${climbed(p)}th`} up the hill, of ${r.starters}`, says, trait };
    }
    // Behind the line they talk
    const e = own.at(-1)!;
    (s.notes[name] ??= { traits: [] }).story = true;
    talkedAtFinish(st, name);
    says ??= { text: storyOf(name), own: true };
    return { ...base, from: e.tEnd - 3.4, to: e.tEnd + 2.8, turn: e.tEnd - 1.6, fact: r.rank === 1 ? "Wins" : `${r.rank === 2 ? "2nd" : r.rank === 3 ? "3rd" : `${r.rank}th`} of ${r.starters}`, says, trait };
  });
  for (const p of starters) if (!chosen.includes(p)) notice(p, 0.1 * eye);
  s.races.push({ season: s.season!, week: s.week, region, wind, results, ...noticed.length && { noticed } });
  lookAt(st, starters.map((p) => p.fullName));
  lookAt(st, chosen.map((p) => p.fullName), CLOSER);
  // One after the other, as they come by
  return { region, venue, km: 2.2, type: "SP", events, engine: races[0].engine, glimpses: sortBy(glimpses, (g) => g.from) };
}
export function noteTrait(st: Career, name: string, trait: TraitId): void {
  const n = st.scouting.notes[name] ??= { traits: [] };
  n.traits = unique([...n.traits, trait]);
}
