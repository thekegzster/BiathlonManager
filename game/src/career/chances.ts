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

/** `until`: the last week they have for it. `quiet`: only more time. */
interface Verdict { n: Nation; line: SpotNews; until?: number; quiet?: boolean }
/** What the races before `week` have decided: who has won a place, and who has defended theirs or lost it. */
function verdicts(st: Career, week: number, final: boolean): Verdict[] {
  const out: Verdict[] = [], lineOf = (n: Nation, who: string, state: SpotNews["state"], won?: string): SpotNews => ({ who, nation: n.nat, gender: n.gender, state, ...won && { won } });
  for (const n of st.world.nations) {
    if (!n.trial || !n.holder) continue;
    const places = placesOf(st, n.holder, "World Cup", n.trial.from);
    if (places.some((p) => p <= DEFEND_PLACE)) { out.push({ n, line: lineOf(n, n.holder, "kept") }); continue; }
    if (!final && week <= n.trial.until) continue;
    // Whoever was ill the whole time gets the next weekend instead
    const [until] = final || places.length ? [] : cupWeeks(st, n.gender, week);
    out.push(until === undefined ? { n, line: lineOf(n, n.holder, "lost") } : { n, line: lineOf(n, n.holder, "trial"), until, quiet: true });
  }
  if (final) return out;
  const lost = new Set(out.filter((v) => v.line.state === "lost").map((v) => v.n));
  for (const n of st.world.nations) {
    if (n.wc_spots > 0 && !lost.has(n)) continue;
    const weeks = cupWeeks(st, n.gender, week).slice(0, WEEKENDS);
    if (!weeks.length) continue;
    const good = st.history.races.filter((r) => r.week === week - 1 && r.series === "IBU Cup" && r.gender === n.gender && !isTeamRace(r.race_type))
      .flatMap((r) => soloOf(st.history.results[r.key]).filter((x) => x.nation === n.nat && x.rank <= EARN_PLACE).map((x) => ({ who: x.fullName, rank: x.rank, race: raceTitle(r.race_type, r.gender) })));
    const [best] = sortBy(good, (p) => p.rank);
    if (best) out.push({ n, line: lineOf(n, best.who, "trial", `${best.rank === 1 ? "Won" : `${ordinal(best.rank)} in`} the ${best.race.toLowerCase()}`), until: weeks.at(-1)! });
  }
  return out;
}
/** The same for the week that is just over, before it happens. */
export const spotsDecided = (st: Career, final: boolean): SpotNews[] => verdicts(st, st.week + 1, final).filter((v) => !v.quiet).map((v) => v.line);

/** When a week is over. `final`: the season is over, so nobody gets another weekend. */
export function worldCupChances(st: Career, final = false): void {
  const others: SpotNews[] = [];
  for (const { n, line, until, quiet } of verdicts(st, st.week, final)) {
    const { who, state } = line, own = n.nat === st.nation;
    if (quiet) { n.trial!.until = until!; continue; }
    if (own) tell(st, { kind: "spot", ...line });
    else others.push(line);
    if (state === "kept") {
      delete n.trial;
      n.holds = true;
      if (!own) continue;
      for (const goal of [...st.goals ?? [], ...st.sponsor?.goals ?? []]) if (outgrown(st, n.gender, who, goal)) goal.reached = true;
      closeRival(st, n.gender);
      movedUp(st, who);
      continue;
    }
    if (state === "trial") {
      Object.assign(n, { wc_spots: 1, holder: who, trial: { from: st.week, until } });
      if (own) send(st, n.gender, who, "wc");
      continue;
    }
    delete n.trial;
    delete n.holder;
    n.wc_spots = 0;
    if (!own) continue;
    send(st, n.gender, who, "ibu");
    // It wasn't the coach who sent them back
    if (st.team_life.squads) st.team_life.squads[n.gender] = structuredClone(st.squads[n.gender]);
    changeMood(st, who, LOST_MOOD);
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
