// Athletes remember what they were told. Some weeks later it shows whether it was right, and they
// say so. Whoever trusts the player takes a no better, and more of what is tried with them works.
import { chance, pickOne } from "../core/rng.ts";
import { clamp, mean } from "../core/util.ts";
import { addNews, changeMood } from "./mood.ts";
import { soloOf } from "./standings.ts";
import { getDev } from "./training.ts";
import type { Career, Choice, Consequence, Moment } from "./types.ts";

const TRUST_START = 50, SHOWS = [2, 4]; // weeks until it shows, or never does
const NO_RACES = 40; // the place they are compared with if they had not raced yet
const RIGHT = 9, WRONG = -7;
const TOO_MUCH: Record<string, number> = { heavy_legs: 1, never_rest: 0, extra_hours: 0, all_in: 0, big_nerves: 0 }; // answers that cost someone who is tired already
const SILENT = ["last_season", "in_demand", "helper", "too_strict", "better_barrel"]; // not about the next races
const OWN_END = ["later", "rebuild", "promise", "farewell", "staying"]; // it is told anyway how these turn out

export const trustOf = (st: Career, name: string): number => getDev(st, name).trust ?? TRUST_START;
export const changeTrust = (st: Career, name: string, by: number) => { getDev(st, name).trust = clamp(trustOf(st, name) + by, 0, 100); };
/** What they think of the player, if it is anything special. */
export const trustWord = (st: Career, name: string): "trusts" | "doubts" | null => { const t = trustOf(st, name); return t >= 62 ? "trusts" : t <= 38 ? "doubts" : null; };
/** The chance that something works, with their trust. */
export const withTrust = (st: Career, name: string, p: number): number => clamp(p + (trustOf(st, name) - TRUST_START) / 250, 0.1, 0.9);
/** How hard a no hits them. */
export const letDown = (st: Career, name: string): number => 1.3 - 0.6 * trustOf(st, name) / 100;

export function remember(st: Career, m: Moment, choice: number, { label: said, effects }: Choice): void {
  if (m.coach || m.story || SILENT.includes(m.id) || effects.some((e) => OWN_END.includes(e.do))) return;
  (st.team_life.told ??= []).push({ who: m.who, id: m.id, choice, said, week: st.week });
}
/** What they were told last, and what became of it. */
export const lastTold = (st: Career, name: string) => st.team_life.told?.filter((t) => t.who === name).at(-1);

/** Their places in races on their own, before and since, in the series they have raced in since. */
function places(st: Career, name: string, week: number): [number[], number[]] {
  const all = st.history.races.flatMap((r) => soloOf(st.history.results[r.key] ?? []).filter((x) => x.fullName === name).map((x) => ({ week: r.week, rank: x.rank, series: r.series })));
  const series = all.find((r) => r.week >= week)?.series, own = all.filter((r) => r.series === series);
  return [own.filter((r) => r.week < week).map((r) => r.rank), own.filter((r) => r.week >= week).map((r) => r.rank)];
}
const mood = (name: string, by: number): Consequence => ({ do: "mood", name: [name], by });
/** Every week: what was said some time ago shows now. */
export function whatBecame(st: Career): void {
  for (const t of st.team_life.told ?? []) {
    if (t.right !== undefined || t.over || st.week < t.week + SHOWS[0]) continue;
    if (st.week >= t.week + SHOWS[1]) t.over = true;
    const d = getDev(st, t.who);
    if (!st.world.athletes.some((a) => a.fullName === t.who && a.nation === st.nation)) continue;
    const say = (right: boolean, text: string) => {
      t.right = right;
      t.over = true;
      changeTrust(st, t.who, right ? RIGHT : WRONG);
      const by = right ? 7 : -6;
      changeMood(st, t.who, by, right ? undefined : text);
      addNews(st, t.who, text, [mood(t.who, by)]);
    };
    if (TOO_MUCH[t.id] === t.choice && d.energy < 50 && !d.setback && chance(0.45)) {
      d.setback = { name: "Cold", level: 2, cost: 4, weeks: 2 };
      say(false, pickOne([`\u2018${t.said}\u2019, you said. Now I'm lying in bed with a fever.`, `It was too much. I have a cold, and it won't go away.`]));
      continue;
    }
    const [before, since] = places(st, t.who, t.week);
    if (!since.length) continue;
    // A great or a terrible race says it at once, otherwise the weeks since do
    const late = !!t.over, usual = before.length ? mean(before) : NO_RACES, top = Math.min(...since), now = mean(since);
    if (top <= 3 || (top <= 0.6 * usual && top <= 20) || (late && now <= 0.85 * usual)) say(true, pickOne([`\u2018${t.said}\u2019, you said in week ${t.week}. You were right.`, `I thought about what you told me in week ${t.week}. It was the right call.`, `\u2018${t.said}\u2019. Best thing anyone has told me this winter.`]));
    else if (now >= (late ? 1.15 : 1.4) * usual && now > 12) say(false, pickOne([`\u2018${t.said}\u2019, you said in week ${t.week}. It hasn't worked out.`, `I keep thinking about week ${t.week}. We should have decided differently.`]));
  }
}
