// What an answer does, in small signs: arrows for more or less of something, when it comes, and
// both ways it can go where that isn't sure. The same signs show what a week of training does.
import { currentAthletes } from "../../career/training.ts";
import { firstName } from "../../career/names.ts";
import { PARTS, REBUILD_WEEKS, rebuildOdds, rebuildWorth } from "../../career/rebuild.ts";
import { SQUADS } from "../../career/squads.ts";
import type { Career, Consequence, Skill } from "../../career/types.ts";
import { cls, type Html, html } from "../html.ts";
import { numberOf } from "./shared.ts";

/** One sign: `by` arrows up or down, from -3 to 3; 0 has none. */
export const chip = (what: string, by = 0, when = ""): Html => html`<span class="${cls("fx", by > 0 && "is-up", by < 0 && "is-down")}">${what}${by !== 0 && html`<i aria-label="${by > 0 ? "up" : "down"}">${(by > 0 ? "\u25b2" : "\u25bc").repeat(Math.abs(by))}</i>`}${when && html`<em>${when}</em>`}</span>`;
/** How much counts for two arrows, and for three. */
const STEPS = { mood: [7, 13], form: [1.6, 2.7], base: [0.7, 1.5], energy: [11, 19], quick: [2, 5] };
const arrows = (what: keyof typeof STEPS, by: number) => Math.sign(by) * (1 + STEPS[what].filter((x) => Math.abs(by) >= x).length);
const SKILL: Record<Skill, string> = { ski: "Skiing", prone: "Prone", stand: "Standing" };
const skill = (s: Skill[]) => s.length === 1 ? SKILL[s[0]] : s.length === 2 ? "Shooting" : "";
const LIKELY = (p: number) => p >= 0.7 ? "very likely" : p >= 0.55 ? "likely" : p >= 0.42 ? "even odds" : "a gamble";
interface Row { label: string; chips: Html[] }

/** `who`: whose name needs no mention. */
function rows(st: Career, effects: Consequence[], who: string, label = ""): Row[] {
  const now: Html[] = [], more: Row[] = [], own = (name: string[]) => name.length > 1 ? name.includes(who) ? "Team " : "Juniors " : name[0] === who ? "" : `${firstName(name[0])}: `;
  const named = (name: string[], what: string) => { const text = own(name) + what; return own(name).endsWith(": ") || own(name) === "" ? text : text[0] + text.slice(1).toLowerCase(); };
  for (const e of effects) {
    switch (e.do) {
      case "mood": now.push(chip(named(e.name, "Mood"), arrows("mood", e.by))); break;
      case "energy": now.push(chip(named(e.name, "Energy"), arrows("energy", e.by))); break;
      case "form": now.push(chip(named(e.name, `${skill(e.skills)} form`.trim().replace(/^f/, "F")), arrows("form", e.by))); break;
      case "base": now.push(chip(named(e.name, skill(e.skills) || "All skills"), arrows("base", e.by), "for good")); break;
      case "quick": now.push(chip("Shooting speed", arrows("quick", e.by), "for good")); break;
      case "away": now.push(chip(`Misses ${numberOf(e.weeks, "week")}`)); break;
      case "swap": now.push(chip(`${firstName(e.name)} into the World Cup`), chip(`${firstName(e.other)} to the IBU Cup`)); break;
      case "join": now.push(chip(`To the ${SQUADS[e.squad]}`)); break;
      case "money": now.push(chip(`${e.by > 0 ? "+" : "\u2212"}${numberOf(Math.abs(e.by), "coin")}`)); break;
      case "promise": now.push(chip({ chance: "You promise a World Cup start", anchor: "You promise the last leg", no_relay: "No relay this week" }[e.kind])); break;
      case "farewell": now.push(chip("Retires after the season")); break;
      case "staying": now.push(chip("Stays another year")); break;
      case "pupil": now.push(chip("More time with the coach")); break;
      case "later": more.push(...rows(st, e.effects, who, `In ${numberOf(e.weeks, "week")}`)); break;
      case "chance": more.push(...rows(st, e.yes, who, "If it works"), ...rows(st, e.no, who, "If not")); break;
      case "rebuild": {
        const a = currentAthletes(st, st.world.athletes.filter((a) => a.fullName === e.name))[0], what = PARTS[e.what].label;
        now.push(chip(what, -2, `${REBUILD_WEEKS} weeks`));
        if (a) more.push({ label: `If it works (${LIKELY(rebuildOdds(st, a, e.what))})`, chips: [chip(what, rebuildWorth(a, e.what), "for good")] }, { label: "If not", chips: [chip("As before")] });
      }
    }
  }
  return [...now.length ? [{ label, chips: now }] : [], ...more];
}
/** Everything an answer brings. */
export function effects(st: Career, all: Consequence[], who: string): Html {
  const list = rows(st, all, who);
  return html`<span class="fx-rows">${list.length ? list.map((r) => html`<span class="fx-row">${r.label && html`<span class="fx-row__label">${r.label}</span>`}${r.chips}</span>`) : html`<span class="fx-row">${chip("Nothing changes")}</span>`}</span>`;
}
