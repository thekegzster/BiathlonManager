// What the coach says before a big moment of a race the player hasn't watched so far: where their
// athlete is, how it got there, and what the next minutes are about. Only what can be known by then.
import { count, ordinal, sum, surname } from "../core/util.ts";
import type { BigMoment } from "./big_moments.ts";
import { type Other, othersAround } from "./coaching.ts";
import { FORMATS } from "./formats.ts";
import { legsWord } from "./legs.ts";
import { spares } from "./results.ts";
import { athleteFeeling, type Race, type RaceEvent } from "./simulate.ts";

/** One shooting or the finish, in the order they come; `misses` once it is done. */
export interface Stop { label: string; misses: number | null; spares: number; now: boolean }
export interface Line { name: string; nation: string; place: number; /** Seconds in front of the athlete it is about, negative behind. */ ahead: number; me: boolean }
export interface Briefing {
  lap: number;
  laps: number;
  leg: number;
  legs: number;
  place: number;
  lines: Line[];
  stops: Stop[];
  words: string[];
}
const TOGETHER = 3; // seconds: one group
const CLIMBED = 5; // places worth telling
const seconds = (x: number) => x < 60 ? `${Math.max(1, Math.round(x))} second${Math.round(x) > 1 ? "s" : ""}` : `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;

/** The podium, and whoever is around `me`. */
function table(me: Omit<Line, "place">, others: Other[]): Line[] {
  const ahead = others.filter((o) => o.ahead >= 0), all = [...ahead, null, ...others.slice(ahead.length)].map((o, i): Line => o ? { name: o.fullName, nation: o.nation, ahead: o.ahead, me: false, place: i + 1 } : { ...me, place: i + 1 });
  const at = ahead.length;
  return all.filter((_, i) => i < 3 || Math.abs(i - at) <= (at < 3 ? 3 : 2)).slice(0, 8);
}

/** `country`: the name of a nation, for relays. */
export function briefing(race: Race, m: BigMoment, wins: boolean, t: number, country: (nation: string) => string): Briefing {
  const { events, engine } = race, format = FORMATS[engine.draws[0]!.raceType], own = events.filter((e) => e.fullName === m.name), here = own.find((e) => e.checkpointIndex === m.checkpoint)!, relay = here.leg !== undefined, mine = own.filter((e) => e.leg === here.leg);
  const others = othersAround(events, m.name, t, wins), name = (o: { fullName: string; nation: string }) => relay ? country(o.nation) : surname(o.fullName), who = name(here), place = count(others, (o) => o.ahead >= 0) + 1;
  const shots = mine.filter((e) => e.checkpointType === "SHOOT"), done = shots.filter((e) => e.tEnd <= t), stops = shots.map((e): Stop => ({ label: e.checkpointLabel.includes("prone") ? "Prone" : "Standing", misses: done.includes(e) ? e.misses! : null, spares: done.includes(e) ? spares(e) : 0, now: e === here }));
  if (m.kind !== "shoot") stops.push({ label: m.kind === "climb" ? "Climb" : "Sprint", misses: null, spares: 0, now: true });

  const words: string[] = [], front = others.filter((o) => o.ahead >= 0).at(-1), back = others.find((o) => o.ahead < 0), group = wins ? others.filter((o) => Math.abs(o.ahead) <= TOGETHER) : [];
  // Where they are
  if (!others.length || m.place === null) words.push(`${surname(m.name)} started early. Most of the others are still to come.`);
  else if (group.length >= 3) words.push(place <= group.length + 1 && others.every((o) => o.ahead <= TOGETHER) ? `${who} is in the front group with ${group.length} others.` : `${who} is ${ordinal(place)}, in a group of ${group.length + 1}.`);
  else if (place === 1) words.push(back && -back.ahead > 1 ? `${who} leads, ${seconds(-back.ahead)} ahead of ${name(back)}.` : back ? `${who} leads, with ${name(back)} right behind.` : `${who} leads.`);
  else if (place > 3) words.push(`${who} is ${ordinal(place)}, ${seconds(others[2].ahead)} from the podium.`);
  else if (front!.ahead <= 1) words.push(`${who} is ${ordinal(place)}, ${wins ? "side by side" : "level"} with ${name(front!)}.`);
  else words.push(`${who} is ${ordinal(place)}, ${seconds(front!.ahead)} behind ${name(front!)}.`);
  // How it went so far
  const misses = sum(done.map((e) => e.misses!)), used = sum(done.map(spares)), legs = athleteFeeling(race, m.name, t)?.legs ?? 1, word = legsWord(legs), first = done[0] && placeAt(events, done[0]);
  const shooting = !done.length ? "" : misses + used === 0 ? done.length > 1 ? "Not a single miss all day" : "Clean so far" : misses === 0 ? `No penalty loop so far` : `${misses} ${relay ? "penalty loop" : "miss"}${misses > 1 ? relay ? "s" : "es" : ""} so far`;
  const body = word === "Empty" ? "there's nothing left in the legs" : word === "Heavy" ? "the legs are heavy" : word === "Tiring" ? "the legs are getting tired" : "";
  if (shooting) words.push(body ? `${shooting}, ${misses ? "and" : "but"} ${body}.` : `${shooting}.`);
  else if (body) words.push(`${body[0].toUpperCase()}${body.slice(1)}.`);
  if (first && m.place !== null && done.length > 1 && first - place >= CLIMBED) words.push(`We were ${ordinal(first)} after the first shooting.`);
  // What it is about
  words.push(atStake(m, here, { place, front, back, group, others, name, cost: format.penalty, last: stops.at(-1)!.now, spare: format.spares > 0, wins }));
  return { lap: here.lap, laps: Math.max(...mine.map((e) => e.lap)), leg: here.leg ?? 0, legs: Math.max(0, ...events.map((e) => e.leg ?? 0)), place, lines: table({ name: m.name, nation: here.nation, ahead: 0, me: true }, others), stops, words: words.filter(Boolean) };
}
const placeAt = (events: readonly RaceEvent[], e: RaceEvent) => 1 + count(events, (x) => x.checkpointIndex === e.checkpointIndex && !x.lapped && x.raceTime < e.raceTime);

interface Around { place: number; front?: Other; back?: Other; group: Other[]; others: Other[]; name: (o: Other) => string; cost: number; last: boolean; spare: boolean; wins: boolean }
function atStake(m: BigMoment, e: RaceEvent, { place, front, back, group, others, name, cost, last, spare, wins }: Around): string {
  if (m.kind === "sprint") return front && front.ahead < 6 ? `Get past ${name(front)} before the line.` : back && back.ahead > -6 ? `Hold off ${name(back)} to the line.` : "Everything that is left, all the way to the line.";
  if (m.kind === "climb") return place > 3 && others[2].ahead < 10 ? "This hill can take us to the podium." : group.length ? `If we want to get rid of ${group.length === 1 ? name(group[0]) : "them"}, this is the place.` : front && front.ahead < 15 ? wins ? `${name(front)} can be caught on this hill.` : `This hill can win back time on ${name(front)}.` : `Don't let ${back ? name(back) : "anyone"} come back here.`;
  const miss = spare ? "One penalty loop" : "One miss", lost = `${miss} costs ${cost === 60 ? "a minute" : `${cost > 30 ? "" : "about "}${Math.round(cost)} seconds`}`;
  if (m.place === null) return "Set a time that hurts the others.";
  if (group.length >= 3) return `${last ? "Whoever hits everything here wins this" : "Whoever misses here is out of the group"}.`;
  if (place === 1) return back && -back.ahead < cost ? `${lost}. That would be the lead.` : !back || -back.ahead > 2 * cost ? "The lead is big. Stay calm and take your time." : `${lost}. We could afford one, but not two.`;
  if (place > 3 && others[2].ahead < cost) return `${lost}. Hit all five, and the podium is possible.`;
  if (front && front.ahead < cost && front.nation === e.nation) return `${lost}. Hit all five, and you both stay up there.`;
  if (front && front.ahead < cost) return `${lost}. If ${name(front)} makes a mistake, we go past.`;
  return `${lost}. ${last ? "It's the last chance to move up." : `There ${e.checkpointLabel.includes("prone") ? "are more shots to come" : "is still time to move up"}.`}`;
}
