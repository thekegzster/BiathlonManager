// The home crowd at the range. It only has eyes for one athlete at a time: the highest placed of
// the home nation who is shooting, and with equal places the better one. While the player shoots for
// one of them, it is with that athlete.
import { sortBy, sum } from "../core/util.ts";
import { type Events, latestPlaces, type Shoot } from "./live.ts";

export interface HomeRace {
  events: Events;
  shoots: Shoot[];
  /** Of the venue. */
  country: string;
  rating: (name: string) => number;
}
const lastShot = (s: Shoot) => s.tStart + sum(s.shotTimes!) + 0.01;
/** Whom the crowd watches at time `t`. `shooting`: the athlete the player shoots for. */
export function crowdWatches({ events, shoots, country, rating }: HomeRace, t: number, shooting?: string): string | null {
  if (shooting && shoots.some((s) => s.fullName === shooting && s.nation === country)) return shooting;
  const here = shoots.filter((s) => s.nation === country && s.tStart <= t && t <= lastShot(s)).map((s) => s.fullName);
  if (here.length < 2) return here[0] ?? null;
  const places = new Map(latestPlaces(events, here, t).map((p) => [p.fullName, p.place]));
  return sortBy(here, (n) => places.get(n) ?? Infinity, (n) => -rating(n))[0];
}
/** The shots the crowd reacts to after `from`, up to `to`; without those of the player. */
export function crowdShots(race: HomeRace, from: number, to: number, shooting?: string): { at: number; hit: boolean }[] {
  return race.shoots.filter((s) => s.nation === race.country && s.fullName !== shooting && s.tStart <= to && lastShot(s) > from).flatMap((s) => {
    let at = s.tStart;
    return s.shotTimes!.flatMap((seconds, i) => {
      at += seconds;
      return at > from && at <= to && crowdWatches(race, at, shooting) === s.fullName ? [{ at, hit: s.shotHits![i] }] : [];
    });
  });
}
