// Up from the IBU Cup in the middle of a season. Where a nation has no World Cup place for its men
// or women, an athlete who makes the top 6 of an IBU Cup race wins one: theirs alone for the
// next two World Cup weekends. With a top 50 there the nation keeps it, this season and the next.
// The same goes for every nation.
import type { Gender, Nation } from "../core/types.ts";
import { isTeamRace, raceTitle } from "../race/formats.ts";
import { ordinal, sortBy, unique, without } from "../core/util.ts";
import { tell } from "./inbox.ts";
import { changeMood } from "./mood.ts";
import { movedUp } from "./objectives.ts";
import { closeRival } from "./rival_teams.ts";
import { ownNation, settleSquads, SQUAD_KEYS } from "./squads.ts";
import { soloOf } from "./standings.ts";
import type { Career, Goal, SpotNews, Status } from "./types.ts";

export const EARN_PLACE = 6, DEFEND_PLACE = 50;
const WEEKENDS = 2;
const LOST_MOOD = -4;

const cupWeeks = (st: Career, g: Gender, from: number): number[] =>
  unique(st.calendar.races.filter((r) => r.series === "World Cup" && r.gender === g && !isTeamRace(r.race_type) && r.week >= from).map((r) => r.week)).sort((a, b) => a - b);
/** Places of an athlete in one series since a week. */
const placesOf = (st: Career, name: string, series: string, from: number): number[] =>
  st.history.races.filter((r) => r.series === series && r.week >= from && !isTeamRace(r.race_type)).flatMap((r) => soloOf(st.history.results[r.key]).filter((x) => x.fullName === name).map((x) => x.rank));

/** Puts the player's athlete into the World Cup team, or back. */
function send(st: Career, g: Gender, name: string, to: "wc" | "ibu"): void {
  const now = st.squads[g];
  st.squads[g] = Object.fromEntries(SQUAD_KEYS.map((k) => [k, k === to ? [name, ...without(now[k], name)] : without(now[k], name)])) as typeof now;
  settleSquads(st);
}

/**
 * When a week is over: who has won a place, and who has defended theirs. `final`: the season is
 * over, so nobody gets another weekend.
 */
export function worldCupChances(st: Career, final = false): void {
  const others: SpotNews[] = [];
  const news = (n: Nation, who: string, state: SpotNews["state"], won?: string) => {
    const line: SpotNews = { who, nation: n.nat, gender: n.gender, state, ...won && { won } };
    if (n.nat === st.nation) tell(st, { kind: "spot", ...line });
    else others.push(line);
  };
  for (const n of st.world.nations) {
    if (!n.trial || !n.holder) continue;
    const who = n.holder, own = n.nat === st.nation, places = placesOf(st, who, "World Cup", n.trial.from);
    if (places.some((p) => p <= DEFEND_PLACE)) {
      delete n.trial;
      n.holds = true;
      news(n, who, "kept");
      if (!own) continue;
      for (const goal of [...st.goals ?? [], ...st.sponsor?.goals ?? []]) if (outgrown(st, n.gender, who, goal)) goal.reached = true;
      closeRival(st, n.gender);
      movedUp(st, who);
      continue;
    }
    if (!final && st.week <= n.trial.until) continue;
    // Whoever was ill the whole time gets the next weekend instead
    const [next] = final || places.length ? [] : cupWeeks(st, n.gender, st.week);
    if (next !== undefined) {
      n.trial.until = next;
      continue;
    }
    delete n.trial;
    delete n.holder;
    n.wc_spots = 0;
    news(n, who, "lost");
    if (!own) continue;
    send(st, n.gender, who, "ibu");
    // It wasn't the coach who sent them back
    if (st.team_life.squads) st.team_life.squads[n.gender] = structuredClone(st.squads[n.gender]);
    changeMood(st, who, LOST_MOOD);
  }
  if (!final) for (const n of st.world.nations) {
    if (n.wc_spots > 0) continue;
    const weeks = cupWeeks(st, n.gender, st.week).slice(0, WEEKENDS);
    if (!weeks.length) continue;
    const good = st.history.races.filter((r) => r.week === st.week - 1 && r.series === "IBU Cup" && r.gender === n.gender && !isTeamRace(r.race_type))
      .flatMap((r) => soloOf(st.history.results[r.key]).filter((x) => x.nation === n.nat && x.rank <= EARN_PLACE).map((x) => ({ who: x.fullName, rank: x.rank, race: raceTitle(r.race_type, r.gender) })));
    const [best] = sortBy(good, (p) => p.rank);
    if (!best) continue;
    Object.assign(n, { wc_spots: 1, holder: best.who, trial: { from: st.week, until: weeks.at(-1)! } });
    if (n.nat === st.nation) send(st, n.gender, best.who, "wc");
    news(n, best.who, "trial", `${best.rank === 1 ? "Won" : `${ordinal(best.rank)} in`} the ${best.race.toLowerCase()}`);
  }
  if (others.length) tell(st, { kind: "spots", lines: others });
}

/** A goal of the team in the IBU Cup that its best athlete there has left behind. */
function outgrown(st: Career, g: Gender, who: string, goal: Goal): boolean {
  if (goal.series !== "IBU Cup" || goal.round !== undefined || goal.relay) return false;
  return goal.names?.includes(who) || goal.gender === g || (!goal.gender && !goal.names && st.world.nations.every((n) => n.nat !== st.nation || n.gender === g || n.wc_spots === 0));
}

/** What the player's athlete has to do to keep the place, as a goal. */
export function trialGoal(st: Career, g: Gender): (Status & { from: string; face: string; label: string }) | null {
  const { trial, holder } = ownNation(st, g) ?? {};
  if (!trial || !holder) return null;
  const left = cupWeeks(st, g, st.week).filter((w) => w <= trial.until).length, done = placesOf(st, holder, "World Cup", trial.from).some((p) => p <= DEFEND_PLACE);
  return { from: holder, face: holder, label: `Top ${DEFEND_PLACE} to keep the World Cup spot`, now: left === 1 ? "Last weekend" : `${left} weekends`, done, missed: false };
}
