// My Team: the four squads, to be dragged around. Training: the season plan of the team, and the
// athletes who do something else.
import { projectedEnergy } from "../../career/career_race.ts";
import { seasonSoFar } from "../../career/goals.ts";
import { objectivesStatus } from "../../career/objectives.ts";
import { isUnseen, knownRating } from "../../career/potential.ts";
import { GENDERS, moveTo, ownPlaces, ownTeam, SQUAD_KEYS, squadNames, SQUADS } from "../../career/squads.ts";
import { juniorStandings } from "../../career/standings.ts";
import { BLOCKS } from "../../career/blocks.ts";
import { getPlan } from "../../career/training.ts";
import type { Career, Current, Plan, Squad } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { shootingRating } from "../../core/ratings.ts";
import { ordinal, round, sortBy } from "../../core/util.ts";
import { percentText, seasonStats } from "../athlete.ts";
import { app, career, on } from "../app.ts";
import { draggable } from "../drag.ts";
import { cls, type Html, html, morph } from "../html.ts";
import { energyColor, flag, formArrow, headshot, moodFace, overallBadge, potentialBadge, ratingBadge, setbackChip, skillRatings, tabs, unknownBadge, withInitials } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { save } from "../saves.ts";
import { seasonPlan } from "./blocks.ts";
import { rebuildPanel } from "./rebuild.ts";
import { change, coachStrip, jobSwitch, numberOf, objectiveLine } from "./shared.ts";

// ---- Squads ------------------------------------------------------------------

/** A long name comes with a short one for narrow cards; the CSS shows one of them. */
const cardName = (name: string) => name.length <= 11 || !name.includes(" ") ? name : html`<span class="name-full">${name}</span><span class="name-short">${withInitials(name)}</span>`;
/** Someone ill or injured has that across the card. */
const card = (st: Career, a: Current) => html`<div class="rank-list-item" data-key="${a.fullName}" data-name="${a.fullName}"><div class="mt-card" data-name="${a.fullName}" tabindex="0" role="button" aria-label="${a.fullName}" data-do="athlete">
  <div class="mt-card__top">${overallBadge(st, a.fullName, a.overall_rating)}<div class="mt-card__name">${cardName(a.fullName)}</div>${peekDot(a.fullName)}${moodFace(a.mood)}</div>
  ${a.setback && html`<div class="mt-ill mt-ill--${a.setback.level}"><span>${a.setback.name}</span><span>${numberOf(a.setback.weeks, "week")}</span></div>`}</div></div>`;
export function myTeam(st: Career): Html {
  const team = new Map(ownTeam(st).map((a) => [a.fullName, a]));
  return html`<div>${jobSwitch(st, "squads", true)}<div class="mt-assign"><div class="mt-assign__grid">${GENDERS.map((g) => {
    const places = ownPlaces(st, g);
    return html`<div class="mt-assign__col"><div class="mt-assign__col-header"><div class="mt-assign__col-title">${g === "M" ? "Men" : "Women"}</div></div><div class="bucket-list bucket-list-container bucket-list-horizontal mt-bucket">
      ${SQUAD_KEYS.map((key, i) => {
        const names = st.squads[g][key].filter((n) => team.has(n));
        return html`<div class="rank-list-container column_${i + 1}"><div class="rank-list-title">${SQUADS[key]}<span class="${cls("mt-count", names.length > places[key] && "is-over")}">${names.length}${Number.isFinite(places[key]) && ` / ${places[key]}`}</span></div>
          <div class="rank-list" data-squad="${key}" data-gender="${g}">${names.map((n) => card(st, team.get(n)!))}</div></div>`;
      })}</div></div>`;
  })}</div></div></div>`;
}

draggable({
  item: ".mt-bucket .rank-list-item",
  list: ".mt-bucket .rank-list",
  fits: (from, to) => from.dataset.gender === to.dataset.gender,
  done(item) {
    const { squad, gender } = item.parentElement!.dataset, before = (item.nextElementSibling as HTMLElement | null)?.dataset.name ?? null;
    moveTo(career(), gender as Gender, item.dataset.name!, squad as Squad, before);
    save();
  },
});

// ---- Training ----------------------------------------------------------------

let shown: Gender = "M";
const SHORT: Record<Plan, string> = { ski: "Ski", range: "Shoot", sharp: "Sharpen", rest: "Rest", steady: "Steady" };
/** `own`: somebody who doesn't follow the team. */
const planButtons = (target: string, chosen: Plan | null, own = false, before = "", off = false) => html`<div class="tr-plans">${BLOCKS.map((key) => html`<button type="button" class="${cls("tr-plan", key === chosen && "is-selected", key === chosen && !own && "is-team")}" data-do="training_pick" data-target="${target}" data-value="${key}" aria-pressed="${String(key === chosen)}" ${off && html`disabled`}>${before}${SHORT[key]}</button>`)}</div>`;
export function training(st: Career): Html {
  const projected = projectedEnergy(st), team = sortBy(ownTeam(st).filter((a) => a.gender === shown), (a) => -knownRating(st, a));
  const row = (a: Current) => {
    const after = round(projected[a.fullName] ?? a.energy), known = !isUnseen(st, a.fullName);
    return html`<div class="${cls("tr-row", a.out && "is-out")}"><div class="tr-name">${moodFace(a.mood)}<span class="tr-open" role="button" tabindex="0" data-do="athlete" data-name="${a.fullName}">${a.fullName}</span>${peekDot(a.fullName)}${setbackChip(a.setback)}</div><div class="tr-num tr-num--dim">${a.age ?? "\u2013"}</div><div class="tr-num">${overallBadge(st, a.fullName, a.overall_rating)}</div>
      ${[[a.ski_rating, a.ski_form], [shootingRating(a), (a.prone_form + a.stand_form) / 2]].map(([value, form]) => html`<div class="tr-num tr-skill">${known ? ratingBadge(value) : unknownBadge()}${formArrow(form)}</div>`)}
      ${[a.prone_rating, a.stand_rating, a.shoot_speed_rating].map((x) => html`<div class="tr-num tr-part">${known ? round(x) : "?"}</div>`)}
      <div class="tr-energy"><span class="tr-energy__now" style="color:${energyColor(a.energy)}">${round(a.energy)}</span><span class="tr-energy__after" style="color:${energyColor(after)}">\u2192 ${after}</span></div>${planButtons(a.fullName, getPlan(st, a.fullName), a.fullName in st.plans, "", a.out)}</div>`;
  };
  const squad = (key: Squad) => {
    const rows = team.filter((a) => st.squads[shown][key].includes(a.fullName));
    return rows.length > 0 && html`<div class="tr-squad"><div class="tr-row tr-row--head"><div class="tr-name">${SQUADS[key]}</div>${["Age", "OVR", "Ski", "Shoot", "Prone", "Stand", "Speed"].map((x) => html`<div class="tr-num">${x}</div>`)}<div class="tr-energy">Energy</div>${planButtons(`squad:${key}`, null, false, "All ")}</div>${rows.map(row)}</div>`;
  };
  return html`${coachStrip(st)}${seasonPlan(st)}${rebuildPanel(st)}<div class="tabbable">${tabs(["Men", "Women"], shown === "M" ? "Men" : "Women", "training_tab")}<div class="tab-content"><div class="tab-pane active">${squadNames(st, [shown]).length ? html`${SQUAD_KEYS.map(squad)}` : html`<div class="bm-empty">No athletes in this squad.</div>`}</div></div></div>`;
}
on({
  training_tab({ tab }) { shown = tab === "Men" ? "M" : "W"; },
  // A choice applies to one athlete, or to a whole squad ("squad:wc"). The same again: back to the team
  training_pick: change((st, plan, { target }) => {
    const names = target.startsWith("squad:") ? st.squads[shown][target.slice(6) as Squad] : [target], back = names.every((n) => st.plans[n] === plan);
    for (const name of names) back ? delete st.plans[name] : st.plans[name] = plan as Plan;
  }),
});
