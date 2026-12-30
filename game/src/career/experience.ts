// What the athletes have been through: their real seasons and those raced in this career. It
// decides who keeps calm when it counts.
import { experienced, lessons, realLessons, type Stakes } from "../race/nerves.ts";
import { venue } from "../race/venues.ts";
import { CHAMPS, JUNIOR } from "./calendar.ts";
import { racesOf, soloOf, teamsOf } from "./standings.ts";
import { traitNerves } from "./traits.ts";
import { clamp } from "../core/util.ts";
import type { Career, RaceInfo } from "./types.ts";

const STARTS: Record<string, string> = { "World Cup": "wc_starts", "IBU Cup": "ibu_starts", [CHAMPS]: "champs_starts", [JUNIOR]: "junior_starts" };
function learntSoFar(st: Career): Map<string, number> {
  const out = new Map<string, number>(), add = (name: string, worth: number) => void out.set(name, (out.get(name) ?? 0) + worth);
  for (const line of st.careers) add(line.fullName, lessons(line));
  // The season that is on, until it gets its lines
  if (!st.careers.some((l) => l.season === st.season)) for (const r of racesOf(st.history)) {
    const start = lessons({ [STARTS[r.series]]: 1 }), relay = r.series === "World Cup" || r.series === CHAMPS ? lessons({ relays: 1 }) : 0;
    if (start) for (const x of soloOf(r.results)) add(x.fullName, start);
    if (relay) for (const team of teamsOf(r.results)) for (const name of new Set(team.legs.map((l) => l.fullName))) add(name, relay);
  }
  return out;
}
let known: { key: string; learnt: Map<string, number> } | null = null;
/** How much an athlete has been through, 0-1. */
export function experienceOf(st: Career): (name: string) => number {
  const key = [st.meta.save_name, st.meta.created_at, st.season, st.careers.length, st.history.races.length].join("|");
  if (known?.key !== key) known = { key, learnt: learntSoFar(st) };
  const { learnt } = known;
  return (name) => experienced(realLessons(name) + (learnt.get(name) ?? 0));
}

/** The same for a race: some have a cool head from the start, and some never get one. */
export function steadyIn(st: Career): (name: string) => number {
  const experience = experienceOf(st), people = new Map(st.world.athletes.filter((a) => a.traits).map((a) => [a.fullName, a]));
  return (name) => clamp(experience(name) + traitNerves(people.get(name)), 0, 1);
}

/** How much is at stake: most at the championships, and in front of the own crowd. */
export function stakesOf(info: RaceInfo): Stakes {
  const champs = info.series === CHAMPS, small = info.series !== "World Cup" && !champs;
  return { event: champs ? 0.25 : 0, home: champs ? 0.2 : small ? 0 : 0.2, host: venue(info.venue_id)?.country ?? "", lead: info.series === "Summer" ? 0 : small ? 0.6 : 1 };
}
