// Rivals. Nobody is given one: two athletes who keep meeting at the finish, or take a medal from
// each other, become rivals. From then on every race both start is a duel. The athlete tells the
// coach when they want to go after their rival; see coaching.ts for the race itself. A rivalry
// lasts as long as the two are close, and can end in respect.
import { chance, pickOne } from "../core/rng.ts";
import { clamp, surname } from "../core/util.ts";
import type { Result, SoloResult } from "../race/results.ts";
import { isMassStart } from "../race/formats.ts";
import { CHAMPS, JUNIOR, raceKey } from "./calendar.ts";
import { addNews, changeMood } from "./mood.ts";
import { ownAthletes } from "./squads.ts";
import { getDev } from "./training.ts";
import type { Career, RaceInfo, Rival } from "./types.ts";

const SPARK = 5; // marks until two athletes are rivals
const MAX_RIVALS = 3; // at the same time, for men and for women
const MARK_FADE = 0.95, HEAT_FADE = 0.97, SUMMER = 0.6;
const COLD = 1.5; // heat below which it is over
const RESPECT_DUELS = 8;
const SPRINT_GAP = 2; // seconds
const LISTED = 40; // places further back start nothing

/** What the coach said when the athlete wanted to go after their rival. */
export type Wish = "yes" | "no";
/** Still a fight, not only respect. */
export const activeRival = (st: Career, name: string): Rival | undefined => st.rivals[name]?.respect ? undefined : st.rivals[name];

/** How much a finish next to each other says about the two. */
function markOf(me: SoloResult, them: SoloResult, info: RaceInfo): number {
  const best = Math.min(me.rank, them.rank), next = Math.abs(me.rank - them.rank) === 1;
  if (best > LISTED || !next) return 0;
  const line = info.race_type === "PU" || isMassStart(info.race_type), gap = me.race_seconds !== null && them.race_seconds !== null ? Math.abs(me.race_seconds - them.race_seconds) : Infinity;
  const big = info.series === CHAMPS ? 2 : 1;
  // Next to each other; the medal or the win one of them took; beaten in the sprint
  return 1 + (best === 3 ? 1.5 * big : best === 1 ? big : 0) + (line && gap <= SPRINT_GAP ? 1.5 : 0);
}

const NEW = [
  (r: string) => `${r} again. I'm tired of hearing that name.`, (r: string) => `Next time I'll be in front of ${r}. Write it down.`,
  (r: string) => `${r} looked at me at the finish. I won't forget that look.`, (r: string) => `It's always ${r} and me. Always.`,
];
const RESPECT = [
  (r: string) => `I had dinner with ${r}. We laughed about all those finishes.`, (r: string) => `${r} hugged me after the race. I think we're good now.`,
  (r: string) => `Without ${r} I'd never have got this fast.`,
];
const GONE = [(r: string) => `${r} has stopped. It won't be the same without that fight.`, (r: string) => `No more ${r}. I almost miss it already.`];

/** After a race of single athletes: the duels, and what grows out of the finish. `wishes`: answers from the coach. */
export function raceRivals(st: Career, results: Result[], info: RaceInfo, wishes: ReadonlyMap<string, Wish>): void {
  if (info.series === JUNIOR) return;
  const solo = results.flatMap((r) => "fullName" in r ? [r] : []), at = new Map(solo.map((r) => [r.fullName, r]));
  const key = raceKey(info), own = ownAthletes(st), rivals = (g: string) => own.filter((a) => a.gender === g && activeRival(st, a.fullName)).length;
  for (const { fullName: name, gender } of own) {
    const me = at.get(name), rival = st.rivals[name], them = rival && at.get(rival.name);
    if (!me) continue;
    if (them) {
      const won = me.rank < them.rank, wish = wishes.get(name);
      rival[won ? "won" : "lost"]++;
      rival.last = { key, won };
      if (!rival.respect) {
        if (Math.abs(me.rank - them.rank) <= 5) rival.heat = Math.min(10, rival.heat + 0.8);
        changeMood(st, name, won ? wish === "yes" ? 10 : wish === "no" ? 6 : 4 : wish === "yes" ? -3 : -2, `${surname(rival.name)} keeps beating me.`);
      }
      // Being let go counts at once, whatever comes of it
      if (wish === "no") changeMood(st, name, -3, `You held me back against ${surname(rival.name)}.`);
    }
    if (activeRival(st, name)) continue;
    const mine = getDev(st, name).marks ?? {};
    for (const other of [solo[me.rank - 2], solo[me.rank]]) {
      if (!other || other.nation === me.nation || other.fullName === rival?.name) continue;
      const mark = markOf(me, other, info);
      if (mark) mine[other.fullName] = (mine[other.fullName] ?? 0) + mark;
    }
    getDev(st, name).marks = mine;
    const [worst] = Object.entries(mine).sort(([, a], [, b]) => b - a);
    if (!worst || worst[1] < SPARK || !at.has(worst[0]) || rivals(gender) >= MAX_RIVALS) continue;
    st.rivals[name] = { name: worst[0], since: st.season, heat: 6, won: 0, lost: 0 };
    delete getDev(st, name).marks;
    // Two rivalries that start on the same day don't start with the same words
    const said = (line: (r: string) => string) => st.team_life.news.some((n) => st.rivals[n.name] && n.text === line(surname(st.rivals[n.name].name)));
    addNews(st, name, pickOne(NEW.some((line) => !said(line)) ? NEW.filter((line) => !said(line)) : NEW)(surname(worst[0])));
  }
}

/** Every week: what isn't fed cools down. */
export function weeklyRivals(st: Career): void {
  for (const a of ownAthletes(st)) {
    const d = getDev(st, a.fullName);
    if (!d.marks) continue;
    const left = Object.entries(d.marks).map(([n, x]) => [n, x * MARK_FADE] as const).filter(([, x]) => x > 0.5);
    d.marks = left.length ? Object.fromEntries(left) : undefined;
  }
  for (const [name, r] of Object.entries(st.rivals)) {
    if (r.respect) continue;
    r.heat *= HEAT_FADE;
    if (r.heat < COLD) coolDown(st, name, r);
  }
}
/** It ends: with respect after many duels, or it is simply forgotten. */
function coolDown(st: Career, name: string, r: Rival): void {
  if (r.won + r.lost < RESPECT_DUELS) { delete st.rivals[name]; return; }
  r.respect = true;
  changeMood(st, name, 5);
  addNews(st, name, pickOne(RESPECT)(surname(r.name)));
}

/** Before a season: some have stopped or left the team, the others had a summer to calm down. */
export function summerRivals(st: Career): void {
  const here = new Set(st.world.athletes.map((a) => a.fullName)), own = new Set(ownAthletes(st).map((a) => a.fullName));
  for (const [name, r] of Object.entries(st.rivals)) {
    if (!own.has(name)) delete st.rivals[name];
    else if (!here.has(r.name)) {
      delete st.rivals[name];
      addNews(st, name, pickOne(GONE)(surname(r.name)));
    } else if (!r.respect && r.since < st.season) {
      r.heat = clamp(r.heat * SUMMER, 0, 10);
      if (r.heat < 3 && chance(0.6)) coolDown(st, name, r);
    }
  }
}
