// How the player's athletes feel (0-100, 60 is content). It follows from what happens to them,
// drifts back to content, and nudges their form. Rivals have no mood.
import type { Result } from "../race/results.ts";
import { clamp, last, mapValues, sortBy, top } from "../core/util.ts";
import { ownAthletes, ownSpots, ownTeam, GENDERS, isJunior, SQUAD_KEYS, allOf } from "./squads.ts";
import { venue } from "../race/venues.ts";
import { coachMoods } from "./staff.ts";
import { longsForHome } from "./traits.ts";
import { expectedRanks, getDev, TIRED_BELOW } from "./training.ts";
import type { Career, Consequence, Promised, RaceInfo, TeamLife } from "./types.ts";

export const MOOD_START = 60;
const MOOD_FADE = 0.12; // share of the way back to content every week
const MOOD_FORM = 0.35; // weekly form points of a perfect mood
const DROPPED = 9, PROMOTED = 10;
export const UNHAPPY = 45; // below this mood

export const newTeamLife = (): TeamLife => (
  { seen: [], asked: [], coach_asked: [], promises: [], away: {}, later: [], farewell: [], staying: [], comebacks: {}, cheered: [], news: [] }
);
export const getMood = (st: Career, name: string): number => getDev(st, name).mood ?? MOOD_START;

/** `why`: what they would say about it if it made them unhappy. */
export function changeMood(st: Career, names: string | string[], by: number, why?: string): void {
  for (const n of [names].flat()) {
    const d = getDev(st, n);
    d.mood = clamp((d.mood ?? MOOD_START) + by, 0, 100);
    if (by < 0 && why) d.mood_why = { ...d.mood_why, [why]: (d.mood_why?.[why] ?? 0) + by };
  }
}
/** Weekly form points from an athlete's mood. */
export const moodPush = (mood?: number): number => mood === undefined ? 0 : MOOD_FORM * clamp((mood - MOOD_START) / 40, -1, 1);
/** Unhappy athletes stop earlier, happy ones stay on. */
export const moodRetirement = (mood: number): number => mood < 30 ? 1.7 : mood >= 80 ? 0.6 : 1;
export const moodWord = (mood: number): string => mood >= 78 ? "Happy" : mood >= UNHAPPY ? "Content" : mood >= 25 ? "Unhappy" : "Fed up";

export function addNews(st: Career, name: string, text: string, did?: Consequence[]): void {
  st.team_life.news.push({ name, text, ...did && { did } });
}
/** Away this week, so not up for selection. */
export const awayNow = (st: Career): string[] => Object.keys(st.team_life.away).filter((n) => st.team_life.away[n] >= st.week);

// ---- After a race ------------------------------------------------------------

export function raceMoods(st: Career, results: Result[], info: RaceInfo, starters: string[]): void {
  const mine = new Set(ownAthletes(st).map((a) => a.fullName)), own = starters.filter((n) => mine.has(n));
  if (!own.length) return;
  for (const n of own) if (getDev(st, n).energy < 35) changeMood(st, n, -4, "You let me race on empty legs.");

  const away = venue(info.venue_id)?.country !== st.nation;
  for (const a of ownAthletes(st)) if (longsForHome(a) && own.includes(a.fullName)) changeMood(st, a.fullName, away ? -2.5 : 7, "I miss home.");

  const solo = results.flatMap((r) => "fullName" in r ? [r] : []);
  if (!solo.length) {
    const rank = results.find((r) => r.nation === st.nation)?.rank ?? 99;
    if (rank <= 3) changeMood(st, own, rank === 1 ? 7 : 4);
    return relayPromises(st, results, info, own);
  }
  const expected = expectedRanks(st, solo.map((r) => r.fullName));
  solo.forEach((r, i) => {
    if (!mine.has(r.fullName)) return;
    const better = clamp(12 * (expected[i] - r.rank) / solo.length, -4, 4);
    changeMood(st, r.fullName, better + (r.rank === 1 ? 6 : r.rank <= 3 ? 4 : 0), "My races are going badly.");
  });
}

const isHere = (p: Promised, info: RaceInfo) => p.kind !== "chance" && p.series === info.series && p.round === info.round && p.gender === info.gender;
function breakPromise(st: Career, name: string, text: string): void {
  changeMood(st, name, -14, "You broke your promise.");
  addNews(st, name, text);
}
/** Promises about this relay: who runs last, and who doesn't have to. */
function relayPromises(st: Career, results: Result[], info: RaceInfo, own: string[]): void {
  const team = results.find((r) => r.nation === st.nation), anchor = team && "legs" in team ? last(team.legs)?.fullName : undefined;
  for (const p of st.team_life.promises.filter((p) => isHere(p, info))) {
    if (p.kind === "anchor" ? anchor && anchor !== p.name : own.includes(p.name)) breakPromise(st, p.name, "You promised.");
  }
  st.team_life.promises = st.team_life.promises.filter((p) => !isHere(p, info));
}
export const relayPromise = (st: Career, info: RaceInfo, kind: Promised["kind"]): string | undefined =>
  st.team_life.promises.find((p) => p.kind === kind && isHere(p, info))?.name;

// ---- Why they are unhappy ----------------------------------------------------

const WHY_DROPPED = "I lost my place in the World Cup team.", WHY_BETTER = "I'm good enough for the World Cup.", WHY_PRACTICE = "I want to race, not only practice.";

/** The main reasons an athlete of the player is unhappy, the worst first. */
export function moodReasons(st: Career, name: string, n = 3): string[] {
  const d = getDev(st, name), why = Object.entries(d.mood_why ?? {});
  if (why.length) return sortBy(why, ([, by]) => by).slice(0, n).map(([text]) => text);
  return [d.energy < TIRED_BELOW / 2 ? "I'm worn out." : "My season isn't going well."];
}

// ---- Every week --------------------------------------------------------------

/** Everyone's place in the team since last week, and moods fading back to content. */
export function weeklyMoods(st: Career): void {
  const team = ownTeam(st), before = st.team_life.squads;
  for (const g of GENDERS) {
    const now = st.squads[g], spots = ownSpots(st, g), best = top(team.filter((a) => a.gender === g && !a.out), spots, (a) => a.overall_rating).map((a) => a.fullName);
    for (const name of allOf(now)) {
      const a = team.find((a) => a.fullName === name);
      if (!a) continue;
      const d = getDev(st, name), is = SQUAD_KEYS.find((k) => now[k].includes(name))!, was = before && SQUAD_KEYS.find((k) => before[g][k].includes(name)) || is;
      const why = Object.entries(d.mood_why ?? {}).map(([text, by]) => [text, by * (1 - MOOD_FADE)] as const).filter(([, by]) => by < -1.5);
      d.mood_why = why.length ? Object.fromEntries(why) : undefined;
      changeMood(st, name, (MOOD_START - (d.mood ?? MOOD_START)) * MOOD_FADE);
      if (was === "wc" && is === "ibu") changeMood(st, name, best.includes(name) ? -1.5 * DROPPED : -DROPPED, WHY_DROPPED);
      if (was === "ibu" && is === "wc") changeMood(st, name, PROMOTED);
      if (is === "ibu" && best.includes(name)) changeMood(st, name, -2, WHY_BETTER);
      // A break is welcome when it's needed, not when they are fit and want to race. The young know
      // that practice comes first.
      if (is === "practice" && !isJunior(a)) changeMood(st, name, d.energy < TIRED_BELOW || d.setback ? 2 : -3, WHY_PRACTICE);
    }
  }
  coachMoods(st, team.map((a) => a.fullName));
  st.team_life.squads = mapValues(st.squads, (s) => mapValues(s, (names) => [...names]));

  // A place in the World Cup team that was promised
  st.team_life.promises = st.team_life.promises.filter((p) => {
    if (p.kind !== "chance") return p.until >= st.week;
    if (GENDERS.some((g) => st.squads[g].wc.includes(p.name))) changeMood(st, p.name, 5);
    else if (st.week > p.until) breakPromise(st, p.name, "I'm still waiting for that chance.");
    else return true;
    return false;
  });
}
