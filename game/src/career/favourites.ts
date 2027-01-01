// Who would win a race if everyone did what they can right now.
import { sortBy } from "../core/util.ts";
import { isTeamRace } from "../race/formats.ts";
import { autoPicks, careerPools, careerStartlist, teamsInOrder, teamSize } from "./career_race.ts";
import { isUnseen } from "./potential.ts";
import { availableAthletes } from "./training.ts";
import type { Starter } from "../core/types.ts";
import type { Career, RaceInfo } from "./types.ts";

export interface Favourite {
  /** Null for a relay team. */
  fullName: string | null;
  nation: string;
  place: number;
  rating: number;
  /** Seconds behind at the start of a pursuit. */
  behind: number;
}
type Who = Pick<Starter, "fullName" | "nation">;
// A pursuit: so much rating makes up for a second at the start. Simulated races were guessed best with this
const PER_SECOND = 0.1;

/** The other nations in a race, as they will be at the start. */
export function othersIn(st: Career, info: RaceInfo): Who[] {
  const pools = careerPools(st, info);
  if (!pools) return othersIn(st, { ...info, race_type: "SP" }); // a pursuit before its sprint
  return careerStartlist(st, info, autoPicks(st, info, pools.pools), pools.seed).filter((s) => s.nation !== st.nation);
}
/** The favourites, and the player's best if they aren't among them. Juniors nobody has seen race aren't talked about. */
export function favourites(st: Career, info: RaceInfo, mine: (Who & { overall_rating: number })[], others = othersIn(st, info), n = 6): Favourite[] {
  const rating = new Map([...availableAthletes(st), ...mine].map((a) => [a.fullName, a.overall_rating])), known = [...others, ...mine].filter((a) => rating.has(a.fullName) && !isUnseen(st, a.fullName));
  let list: Omit<Favourite, "place">[];
  if (isTeamRace(info.race_type)) {
    list = teamsInOrder(st, info, mine.length === teamSize(info) ? [...others, ...mine] : others).flatMap((t) => t.rating === null ? [] : [{ fullName: null, nation: t.nation, rating: t.rating, behind: 0 }]);
  } else {
    const seed = new Map(careerPools(st, info)?.seed?.map((s) => [s.fullName, s.race_seconds])), first = Math.min(...seed.values());
    list = known.map((a) => ({ fullName: a.fullName, nation: a.nation, rating: rating.get(a.fullName)!, behind: seed.has(a.fullName) ? seed.get(a.fullName)! - first : 0 }));
  }
  const order = (isTeamRace(info.race_type) ? list : sortBy(list, (f) => f.behind * PER_SECOND - f.rating)).map((f, i) => ({ ...f, place: i + 1 })), own = order.find((f) => f.nation === st.nation);
  return [...order.slice(0, n), ...own && own.place > n ? [own] : []];
}
/** The same with the team the coach would send. */
export function expected(st: Career, info: RaceInfo): Favourite[] {
  const pools = careerPools(st, info) ?? careerPools(st, { ...info, race_type: "SP" })!;
  return favourites(st, info, autoPicks(st, info, pools.pools), undefined, 5);
}
