// The race only stops when something happens: a shooting that changed everything, a last shooting with
// a good place in reach, legs that won't last, a rival, a fight for a medal, the climb. The more
// often it has stopped already, the more there has to be at stake.
import { count, ordinal, sortBy, unique } from "../core/util.ts";
import type { Situation } from "./coaching.ts";
import { type Call, latestPlaces, livePlaces } from "./live.ts";
import type { Race, RaceEvent } from "./simulate.ts";

const FIRST = 0.42, MORE = 0.055; // what has to be at stake for the first stop, and how much more each time

export interface Stakes {
  /** How well a race of theirs usually goes (place), by athlete or by nation in relays. */
  usual: Map<string, number>;
  firstWins: boolean;
  /** Stops so far. */
  asked: number;
}

/** A place each could expect here from their rating. `rating`: by athlete. */
export function usualPlaces(events: readonly RaceEvent[], rating: (name: string) => number): Map<string, number> {
  const names = new Map<string, Set<string>>();
  for (const e of events) names.set(e.id, (names.get(e.id) ?? new Set()).add(e.fullName));
  const best = sortBy([...names].map(([id, own]) => ({ id, all: [...own].reduce((s, n) => s + rating(n), 0) / own.size })), (x) => -x.all);
  return new Map(best.map((x, i) => [x.id, i + 1]));
}

/** Where they are, or against the clock where that would leave them among all who start. */
export function placeAt({ events }: Race, name: string, t: number, firstWins: boolean): { place: number; heading: number; gap: number } | null {
  const mine = events.find((e) => e.fullName === name);
  if (!mine) return null;
  if (firstWins) { const p = livePlaces(events, t).find((p) => p.id === mine.id); return p ? { place: p.place, heading: p.place, gap: p.gap } : null; }
  const p = latestPlaces(events, [name], t)[0];
  if (!p) return null;
  const k = Math.max(...events.filter((e) => e.fullName === name && e.tEnd <= t).map((e) => e.checkpointIndex));
  const there = count(events, (e) => e.checkpointIndex === k && e.tEnd <= t), all = unique(events.map((e) => e.id)).length;
  return { place: p.place, heading: 1 + (p.place - 1) * all / there + (1 - there / all) * 3, gap: p.gap };
}

/** What there is to decide, or null when they go on as they are. `here`: who is around, for calls about skiing. */
export function bigMoment(race: Race, call: Call, stakes: Stakes, here: Situation | null, rivalAsked: boolean): string | null {
  const { events } = race, { firstWins } = stakes, own = events.filter((e) => e.fullName === call.name), next = own.find((e) => e.tEnd > call.at);
  const spot = placeAt(race, call.name, call.at, firstWins);
  if (!next || !spot) return null;
  if (here && here.choices.length < 2 && call.kind !== "pace") return null; // nothing to choose
  const usual = stakes.usual.get(next.id) ?? 30, { place, heading } = spot, enough = (stake: number) => stake >= FIRST + MORE * stakes.asked;
  // From 0 to 1: close to a medal, or far better than usual
  // Whoever does best for the team always counts for something
  const team = unique(events.filter((e) => e.nation === own[0].nation && e.fullName !== call.name).map((e) => e.fullName));
  const best = next.leg !== undefined || !team.some((n) => (placeAt(race, n, call.at, firstWins)?.heading ?? Infinity) < heading);
  const worth = (heading: number) => heading <= 3 ? 1 : heading <= 6 ? 0.85 : heading <= 10 ? 0.62 : best ? 0.6 : heading <= 0.7 * usual ? 0.56 : 0.2, good = worth(heading), where = ordinal(place);
  const legs = Math.max(...events.map((e) => e.leg ?? 1)), lastLeg = (next.leg ?? 1) === legs;
  const ask = (stake: number, title: string) => enough(stake) ? title : null;
  switch (call.kind) {
    case "shoot": {
      const last = !events.some((e) => e.fullName === call.name && e.checkpointType === "SHOOT" && e.tStart > call.at + 60);
      return last ? ask(good * (lastLeg ? 1 : 0.75), `${next.leg && !lastLeg ? "Before the changeover" : "The last shooting"}, in ${where}`) : ask(0.55 * good, `${call.title}, in ${where}`);
    }
    case "climb": return ask((call.slot === "last" ? 0.85 : 0.7) * good, call.slot === "last" ? `The last time up the climb, in ${where}` : `The big climb, in ${where}`);
    case "sprint": return call.title;
    case "strain": case "chase": return ask(0.75, call.title);
    case "caught": return ask(0.8 * good, `Caught from behind, in ${where}`);
    case "moment": return ask(call.note ? 1 : here?.choices.some((c) => c.id === "now") ? good : 0.75 * good, call.note ? call.title : `Half a lap to go, in ${where}`);
    case "pace": {
      if (call.legs) return ask(0.45 + 0.4 * good, call.legs === "short" ? "The legs won't last" : "Plenty left in the legs");
      const rival = !rivalAsked && here?.choices.find((c) => c.rival)?.who;
      if (rival) return ask(0.8, `${rival.name} is right there`);
      // What the shooting did to their race
      const shot = own.find((e) => e.checkpointType === "SHOOT" && e.lap === next.lap - 1 && e.leg === next.leg), before = shot && placeAt(race, call.name, shot.tStart, firstWins);
      if (shot && before) {
        const misses = shot.misses!, down = heading - before.heading, what = shot.leg === undefined ? misses === 1 ? "miss" : "misses" : misses === 1 ? "penalty loop" : "penalty loops";
        const text = `${["Clean", "One", "Two", "Three", "Four", "Five"][misses]}${misses ? ` ${what}` : ""}, ${down >= 1 ? "down to" : down <= -1 ? "up to" : "still"} ${where}`;
        const why = misses > 1 || (misses && down >= 4) ? ask(0.35 + 0.4 * worth(before.heading), text) : !misses && down <= -3 ? ask(0.72 * good, text) : null;
        if (why) return why;
      }
      // Company they could use, on the last two laps
      return next.lap >= next.laps - 1 && lastLeg && here?.choices.some((c) => c.who) ? ask(0.72 * good, `${call.title}, in ${where}`) : null;
    }
  }
}
