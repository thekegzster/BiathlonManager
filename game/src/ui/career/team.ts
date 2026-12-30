// My Team: the four squads, to be dragged around. Training: the season plan of the team, and the
// what every athlete works on.
import { projectedEnergy } from "../../career/career_race.ts";
import { isUnseen, knownRating } from "../../career/potential.ts";
import { GENDERS, moveTo, ownPlaces, ownTeam, SQUAD_KEYS, squadNames, SQUADS } from "../../career/squads.ts";
import { PLANS } from "../../career/blocks.ts";
import { FOCUS, FOCUSES, focusOf, pickFocus } from "../../career/season_plan.ts";
import { getPlan, mustRest } from "../../career/training.ts";
import type { Career, Current, Focus, Squad } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { shootingRating } from "../../core/ratings.ts";
import { round, sortBy, unique } from "../../core/util.ts";
import { career, on } from "../app.ts";
import { draggable } from "../drag.ts";
import { cls, type Html, html } from "../html.ts";
import { energyColor, faceOf, fitName, formArrow, moodFace, overallBadge, ratingBadge, setbackChip, tabs, unknownBadge } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { save } from "../saves.ts";
import { planOpen, seasonPlan } from "./blocks.ts";
import { rebuildOf, rebuildPanel } from "./rebuild.ts";
import { change, coachStrip, jobSwitch, numberOf, press } from "./shared.ts";

// ---- Squads ------------------------------------------------------------------

/** In full: the first names small, the surname below them. */
const cardName = (name: string) => { const at = name.lastIndexOf(" "); return html`${at > 0 && html`<span>${name.slice(0, at)}</span>`}<b>${name.slice(at + 1)}</b>`; };
/** Someone ill or injured has that across the card. */
const card = (st: Career, a: Current) => html`<div class="rank-list-item" data-key="${a.fullName}" data-name="${a.fullName}"><div class="mt-card" data-name="${a.fullName}" tabindex="0" role="button" aria-label="${a.fullName}" data-do="athlete">
  <div class="mt-card__top"><span class="mt-card__photo">${faceOf(a, "mt-card__face")}</span><div class="mt-card__name">${cardName(a.fullName)}</div><div class="mt-card__side">${overallBadge(st, a.fullName, a.overall_rating)}<span>${peekDot(a.fullName)}${moodFace(a.mood)}</span></div></div>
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
/** What somebody works on all season. Until the plan is confirmed it can be picked, for one or a whole squad. */
const focusPick = (target: string, now: Focus | null, label: string) => html`<div class="tr-focus" role="group" aria-label="${label}">${FOCUSES.map((f) => html`<button type="button" class="${cls("tr-focus__pick", `is-${f}`, f === now && "is-picked")}" data-do="training_focus" data-target="${target}" data-value="${f}" aria-pressed="${String(f === now)}">${FOCUS[f]}</button>`)}</div>`;
const focusTag = (st: Career, name: string) => { const f = focusOf(st, name); return html`<div class="tr-focus__tag"><i class="tr-dot is-${f}"></i>${FOCUS[f]}</div>`; };
/** This week, and a week off for those who could train. */
function weekCell(st: Career, a: Current): Html {
  const plan = getPlan(st, a.fullName), off = a.fullName in st.plans, must = mustRest(st, a.fullName);
  return html`<div class="tr-week"><span class="tr-week__now is-${plan}">${must ? a.setback ? "Not fit" : "Too tired" : PLANS[plan].label}</span>${must || (plan === "rest" && !off) ? html`<span></span>` : press("training_rest", a.fullName, cls("tr-rest", off && "is-picked"), off ? "Resting" : "Give rest", html`aria-pressed="${String(off)}" aria-label="A week of rest for ${a.fullName}"`)}</div>`;
}
export function training(st: Career): Html {
  const projected = projectedEnergy(st), team = sortBy(ownTeam(st).filter((a) => a.gender === shown), (a) => -knownRating(st, a)), open = planOpen(st);
  const shared = (rows: Current[]) => { const [f, ...more] = unique(rows.map((a) => focusOf(st, a.fullName))); return more.length ? null : f; };
  const kind = open ? "tr-row--pick" : st.offseason ? "tr-row--tag" : false;
  const row = (a: Current) => {
    const after = round(projected[a.fullName] ?? a.energy), known = !isUnseen(st, a.fullName);
    return html`<div class="${cls("tr-row", kind, a.out && "is-out")}"><div class="tr-name">${moodFace(a.mood)}<span class="tr-open" role="button" tabindex="0" data-do="athlete" data-name="${a.fullName}">${fitName(a.fullName)}</span>${peekDot(a.fullName)}${setbackChip(a.setback)}${rebuildOf(st, a.fullName) && html`<span class="tr-rebuild">Rebuilding</span>`}</div><div class="tr-num tr-num--dim">${a.age ?? "\u2013"}</div><div class="tr-num">${overallBadge(st, a.fullName, a.overall_rating)}</div>
      ${[[a.ski_rating, a.ski_form], [shootingRating(a), (a.prone_form + a.stand_form) / 2]].map(([value, form]) => html`<div class="tr-num tr-skill">${known ? ratingBadge(value) : unknownBadge()}${formArrow(form)}</div>`)}
      ${[a.prone_rating, a.stand_rating, a.shoot_speed_rating].map((x) => html`<div class="tr-num tr-part">${known ? round(x) : "?"}</div>`)}
      <div class="tr-energy"><span class="tr-energy__now" style="color:${energyColor(a.energy)}">${round(a.energy)}</span><span class="tr-energy__after" style="color:${energyColor(after)}">\u2192 ${after}</span></div>${open ? focusPick(a.fullName, focusOf(st, a.fullName), a.fullName) : focusTag(st, a.fullName)}${!open && !st.offseason && weekCell(st, a)}</div>`;
  };
  const squad = (key: Squad) => {
    const rows = team.filter((a) => st.squads[shown][key].includes(a.fullName));
    return rows.length > 0 && html`<div class="tr-squad"><div class="${cls("tr-row tr-row--head", kind)}"><div class="tr-name">${SQUADS[key]}</div>${["Age", "OVR", "Ski", "Shoot", "Prone", "Stand", "Speed"].map((x) => html`<div class="tr-num">${x}</div>`)}<div class="tr-energy">Energy</div>${open ? focusPick(`squad:${key}`, shared(rows), `Everyone, ${SQUADS[key]}`) : html`<div>Focus</div>`}${!open && !st.offseason && html`<div>This week</div>`}</div>${rows.map(row)}</div>`;
  };
  return html`${coachStrip(st)}${seasonPlan(st)}${rebuildPanel(st)}<div class="tabbable">${tabs(["Men", "Women"], shown === "M" ? "Men" : "Women", "training_tab")}<div class="tab-content"><div class="tab-pane active">${squadNames(st, [shown]).length ? html`${SQUAD_KEYS.map(squad)}` : html`<div class="bm-empty">No athletes in this squad.</div>`}</div></div></div>`;
}
on({
  training_tab({ tab }) { shown = tab === "Men" ? "M" : "W"; },
  // One athlete, or a whole squad ("squad:wc")
  training_focus: change((st, focus, { target }) => { if (planOpen(st)) pickFocus(st, target.startsWith("squad:") ? st.squads[shown][target.slice(6) as Squad] : [target], focus as Focus); }),
  training_rest: change((st, name) => {
    if (name in st.plans) delete st.plans[name];
    else st.plans[name] = "rest";
  }),
});
