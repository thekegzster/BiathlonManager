// My Team: the four squads, to be dragged around. Training: the season plan, and what every athlete
// works on; plan_setup.ts asks for it first.
import { projectedEnergy } from "../../career/career_race.ts";
import { coachRests } from "../../career/coach_jobs.ts";
import { unknownLast } from "../../career/potential.ts";
import { GENDERS, moveTo, ownPlaces, ownTeam, SQUAD_KEYS, squadKeyOf, squadNames, SQUADS, teamsLocked, trialOf } from "../../career/squads.ts";
import { PLANS } from "../../career/blocks.ts";
import { FOCUS, focusOf } from "../../career/season_plan.ts";
import { getPlan, mustRest } from "../../career/training.ts";
import type { Career, Current, Squad } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { round, without } from "../../core/util.ts";
import { career, notify, on } from "../app.ts";
import { draggable } from "../drag.ts";
import { cls, type Html, html } from "../html.ts";
import { energyColor, faceOf, fitName, moodFace, overallBadge, setbackChip, formNumber, formColor } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { save } from "../saves.ts";
import { planOpen, seasonPlan } from "./blocks.ts";
import { planSetup } from "./plan_setup.ts";
import { rebuildOf, rebuildPanel } from "./rebuild.ts";
import { change, coachStrip, jobSwitch, numberOf, press } from "./shared.ts";

// ---- Squads ------------------------------------------------------------------

/** In full: the first names small, the surname below them. */
const cardName = (name: string) => { const at = name.lastIndexOf(" "); return html`${at > 0 && html`<span>${name.slice(0, at)}</span>`}<b>${name.slice(at + 1)}</b>`; };
/** Someone ill or injured has that across the card. */
const card = (st: Career, a: Current) => html`<div class="rank-list-item" data-key="${a.fullName}" data-name="${a.fullName}"><div class="mt-card" data-name="${a.fullName}" tabindex="0" role="button" aria-label="${a.fullName}" data-do="athlete">
  <div class="mt-card__top"><span class="mt-card__photo">${faceOf(a, "mt-card__face")}</span><div class="mt-card__name">${cardName(a.fullName)}<div class="mt-card__form">Form<b style="color:${formColor(a.form)}">${formNumber(a.form)}</b></div></div><div class="mt-card__side">${overallBadge(st, a.fullName, a.overall_rating)}<span>${peekDot(a.fullName)}${moodFace(a.mood)}</span></div></div>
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
    const st = career(), g = gender as Gender, holder = trialOf(st, g), name = item.dataset.name!, was = squadKeyOf(st, name);
    if (moveTo(st, g, name, squad as Squad, before) || was === squad) { /* there they are */ }
    else if (teamsLocked(st)) notify("Your teams are set until this week's races are over.", "warning");
    else if (holder) notify(`${holder} won this World Cup spot and has to defend it first.`, "warning");
    save();
  },
});

// ---- Training ----------------------------------------------------------------

const focusTag = (st: Career, name: string) => { const f = focusOf(st, name); return html`<div class="tr-focus__tag"><i class="tr-dot is-${f}"></i>${FOCUS[f]}</div>`; };
/** This week, and a week off for those who could train. */
function weekCell(st: Career, a: Current, byCoach: boolean): Html {
  const plan = byCoach ? "rest" : getPlan(st, a.fullName), off = byCoach || a.fullName in st.plans, must = mustRest(st, a.fullName);
  return html`<div class="tr-week">${(must || !off) && html`<span class="tr-week__now is-${plan}">${must ? a.setback ? "Not fit" : PLANS.rest.label : PLANS[plan].label}</span>`}${must || (plan === "rest" && !off) ? html`<span></span>` : press("training_rest", a.fullName, cls("tr-rest", off && "is-picked"), off ? byCoach ? "Coach: resting" : "Resting" : "Give rest", html`aria-pressed="${String(off)}" aria-label="A week of rest for ${a.fullName}"`)}</div>`;
}
export function training(st: Career): Html {
  const setup = planSetup(st);
  if (setup) return setup;
  const rests = coachRests(st), projected = projectedEnergy(st, (n) => rests.includes(n) ? "rest" : getPlan(st, n)), team = unknownLast(st, ownTeam(st)), racing = !st.offseason, open = planOpen(st), kind = !racing && "tr-row--tag";
  const row = (a: Current) => {
    const after = round(projected[a.fullName] ?? a.energy);
    return html`<div class="${cls("tr-row", kind, a.out && "is-out")}"><div class="tr-name">${moodFace(a.mood)}<span class="tr-open" role="button" tabindex="0" data-do="athlete" data-name="${a.fullName}">${fitName(a.fullName)}</span>${peekDot(a.fullName)}${setbackChip(a.setback)}${rebuildOf(st, a.fullName) && html`<span class="tr-rebuild">Rebuilding</span>`}</div><div class="tr-num">${overallBadge(st, a.fullName, a.overall_rating)}</div>
      ${racing && html`<div class="tr-num tr-form" style="color:${formColor(a.form)}">${formNumber(a.form)}</div><div class="tr-energy"><span class="tr-energy__now" style="color:${energyColor(a.energy)}">${round(a.energy)}</span><span class="tr-energy__after" style="color:${energyColor(after)}">\u2192 ${after}</span></div>`}${open ? press("setup_athlete", a.fullName, "tr-focus__again", focusTag(st, a.fullName), html`aria-label="Change what ${a.fullName} works on"`) : focusTag(st, a.fullName)}${racing && weekCell(st, a, rests.includes(a.fullName))}</div>`;
  };
  const squad = (g: Gender, key: Squad) => {
    const rows = team.filter((a) => st.squads[g][key].includes(a.fullName));
    return rows.length > 0 && html`<div class="tr-squad"><div class="${cls("tr-row tr-row--head", kind)}"><div class="tr-name">${SQUADS[key]}</div><div class="tr-num">OVR</div>${racing && html`<div class="tr-num">Form</div><div class="tr-energy">Energy</div>`}<div class="tr-focus__head">Focus</div>${racing && html`<div>This week</div>`}</div>${rows.map(row)}</div>`;
  };
  return html`${coachStrip(st)}${seasonPlan(st)}${rebuildPanel(st)}<div class="training"><div class="training__cols">${GENDERS.map((g) => html`<section><h3>${g === "M" ? "Men" : "Women"}</h3>${squadNames(st, [g]).length ? SQUAD_KEYS.map((key) => squad(g, key)) : html`<div class="bm-empty">No athletes in this squad.</div>`}</section>`)}</div></div>`;
}
on({
  training_rest: change((st, name) => {
    const trains = without(st.trains ?? [], name);
    if (name in st.plans || coachRests(st).includes(name)) {
      delete st.plans[name];
      st.trains = [...trains, name];
    } else {
      st.plans[name] = "rest";
      st.trains = trains;
    }
  }),
});
