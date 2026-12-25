// My Team: the four squads, to be dragged around. Training: one choice per athlete per week.
import { projectedEnergy } from "../../career/career_race.ts";
import { seasonSoFar } from "../../career/goals.ts";
import { objectivesStatus } from "../../career/objectives.ts";
import { isUnseen, knownRating } from "../../career/potential.ts";
import { GENDERS, moveTo, ownPlaces, ownTeam, SQUAD_KEYS, squadNames, SQUADS } from "../../career/squads.ts";
import { juniorStandings } from "../../career/standings.ts";
import { getPlan, PLAN_KEYS, SKILLS, TRAINING_PLANS } from "../../career/training.ts";
import type { Career, Current, Plan, Squad } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { ordinal, round, sortBy } from "../../core/util.ts";
import { percentText, seasonStats } from "../athlete.ts";
import { app, career, on } from "../app.ts";
import { draggable } from "../drag.ts";
import { cls, type Html, html, morph } from "../html.ts";
import { energyColor, flag, formArrow, headshot, moodFace, overallBadge, potentialBadge, ratingBadge, setbackChip, skillRatings, tabs, unknownBadge } from "../parts.ts";
import { save } from "../saves.ts";
import { change, coachStrip, jobSwitch, numberOf, objectiveLine } from "./shared.ts";

// ---- Squads ------------------------------------------------------------------

/** "J. Dale-Skjevdal", or "I. L. Tandrevold" when that is still long */
function withInitials(name: string): string {
  const parts = name.split(" "), start = (x: string) => `${x[0]}.`, short = [start(parts[0]), ...parts.slice(1)].join(" ");
  return short.length > 14 ? [...parts.slice(0, -1).map(start), parts.at(-1)].join(" ") : short;
}
/** A long name comes with a short one for narrow cards; the CSS shows one of them. */
const cardName = (name: string) => name.length <= 14 || !name.includes(" ") ? name : html`<span class="name-full">${name}</span><span class="name-short">${withInitials(name)}</span>`;
/** Someone ill or injured has that across the card. */
const card = (st: Career, a: Current) => html`<div class="rank-list-item" data-key="${a.fullName}" data-name="${a.fullName}"><div class="mt-card" data-name="${a.fullName}" tabindex="0" role="button" aria-label="${a.fullName}" data-do="athlete">
  <div class="mt-card__top">${overallBadge(st, a.fullName, a.overall_rating)}<div class="mt-card__name">${cardName(a.fullName)}</div><span class="peek-btn" data-name="${a.fullName}" tabindex="0" role="button" aria-label="Quick look at ${a.fullName}" data-do="peek">i</span>${moodFace(a.mood)}</div>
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
  })}</div></div><div class="peek" id="mt_peek" data-own></div></div>`;
}
on({ peek() {} });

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

// ---- A quick look: opens beside the "i" while the mouse is on it ----------------

function peekCard(st: Career, a: Current): Html {
  const photo = headshot(a.fullName), stats = seasonStats(st, a), g = a.gender.toLowerCase(), fact = (label: string, value: string | number) => html`<div><span>${label}</span><b>${value}</b></div>`;
  const ranks = Object.entries({ "World Cup": st.standings[`world_cup_${g}`], "IBU Cup": st.standings[`ibu_cup_${g}`], "Junior Cup": juniorStandings(st, a.gender) }).flatMap(([series, table]) => {
    const mine = table?.find((s) => s.fullName === a.fullName);
    return mine ? [html`<div class="peek__rank"><span>${series}</span><span class="peek__pts">${mine.points} pts</span><b>${ordinal(mine.rank)}</b></div>`] : [];
  });
  return html`<div class="peek__card"><div class="peek__head">${photo ? html`<img class="peek__photo" src="${photo}" alt="">` : html`<div class="peek__photo">${a.fullName[0]}</div>`}
      <div><div class="peek__name">${a.fullName}</div><div class="peek__from">${flag(a.nation, 14)}${a.nation}${a.age !== null && html`<span>Age ${a.age}</span>`}</div>${setbackChip(a.setback)}</div>${overallBadge(st, a.fullName, a.overall_rating)}</div>
    <div class="peek__ranks">${ranks.length ? ranks : html`<div class="peek__rank"><span>Ranking</span><b>\u2013</b></div>`}</div>${skillRatings(a, false, !isUnseen(st, a.fullName))}<div class="peek__rank peek__potential"><span>Potential</span>${potentialBadge(st, a)}</div>
    <div class="peek__facts">${fact("Prone hits", percentText(stats.prone))}${fact("Standing hits", percentText(stats.stand))}${fact("Energy", round(a.energy))}</div>
    <div class="peek__goal">${objectivesStatus(st, a.fullName, seasonSoFar(st, true)).filter((o) => o.level === "challenge").map((o) => objectiveLine(o))}</div></div>`;
}
let peeked: HTMLElement | null = null;
function openPeek(e: Event): void {
  const at = (e.target as Element).closest?.<HTMLElement>(".peek-btn"), box = document.getElementById("mt_peek");
  if (!at || at === peeked || !box || !app.career) return;
  const a = ownTeam(app.career).find((a) => a.fullName === at.dataset.name);
  if (!a) return;
  peeked = at;
  morph(box, peekCard(app.career, a));
  const { left, right, top } = at.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = `${right + 10 + w > innerWidth - 8 ? Math.max(8, left - 10 - w) : right + 10}px`;
  box.style.top = `${Math.max(8, Math.min(top - 24, innerHeight - h - 8))}px`;
  box.classList.add("is-on");
}
function closePeek(): void {
  if (!peeked) return;
  peeked = null;
  document.getElementById("mt_peek")?.classList.remove("is-on");
}
document.addEventListener("mouseover", openPeek);
document.addEventListener("focusin", openPeek);
document.addEventListener("mouseout", (e) => { if (peeked && !peeked.contains(e.relatedTarget as Node | null)) closePeek(); });
for (const what of ["focusout", "pointerdown", "scroll"]) document.addEventListener(what, closePeek, true);

// ---- Training ----------------------------------------------------------------

let shown: Gender = "M";
const planButtons = (target: string, chosen: Plan | null, before = "", off = false) => html`<div class="tr-plans">${PLAN_KEYS.map((key) => html`<button type="button" class="${cls("tr-plan", key === chosen && "is-selected")}" data-do="training_pick" data-target="${target}" data-value="${key}" ${off && html`disabled`}>${before}${TRAINING_PLANS[key].label}</button>`)}</div>`;
export function training(st: Career): Html {
  const projected = projectedEnergy(st), team = sortBy(ownTeam(st).filter((a) => a.gender === shown), (a) => -knownRating(st, a));
  const row = (a: Current) => {
    const after = round(projected[a.fullName] ?? a.energy), known = !isUnseen(st, a.fullName);
    return html`<div class="${cls("tr-row", a.out && "is-out")}"><div class="tr-name">${moodFace(a.mood)}<span>${a.fullName}</span>${setbackChip(a.setback)}</div><div class="tr-num tr-num--dim">${a.age ?? "\u2013"}</div><div class="tr-num">${overallBadge(st, a.fullName, a.overall_rating)}</div>
      ${SKILLS.map((s) => html`<div class="tr-num tr-skill">${known ? ratingBadge(a[`${s}_rating`]) : unknownBadge()}${formArrow(a[`${s}_form`])}</div>`)}
      <div class="tr-energy"><span class="tr-energy__now" style="color:${energyColor(a.energy)}">${round(a.energy)}</span><span class="tr-energy__after" style="color:${energyColor(after)}">\u2192 ${after}</span></div>${planButtons(a.fullName, getPlan(st, a.fullName), "", a.out)}</div>`;
  };
  const squad = (key: Squad) => {
    const rows = team.filter((a) => st.squads[shown][key].includes(a.fullName));
    return rows.length > 0 && html`<div class="tr-squad"><div class="tr-row tr-row--head"><div class="tr-name">${SQUADS[key]}</div>${["Age", "OVR", "Ski", "Prone", "Stand"].map((x) => html`<div class="tr-num">${x}</div>`)}<div class="tr-energy">Energy</div>${planButtons(`squad:${key}`, null, "All ")}</div>${rows.map(row)}</div>`;
  };
  return html`<div class="tabbable">${tabs(["Men", "Women"], shown === "M" ? "Men" : "Women", "training_tab")}<div class="tab-content"><div class="tab-pane active">${squadNames(st, [shown]).length ? html`${coachStrip(st)}${SQUAD_KEYS.map(squad)}` : html`<div class="bm-empty">No athletes in this squad.</div>`}</div></div></div>`;
}
on({
  training_tab({ tab }) { shown = tab === "Men" ? "M" : "W"; },
  // A choice applies to one athlete, or to a whole squad ("squad:wc")
  training_pick: change((st, plan, { target }) => {
    for (const name of target.startsWith("squad:") ? st.squads[shown][target.slice(6) as Squad] : [target]) st.plans[name] = plan as Plan;
  }),
});
