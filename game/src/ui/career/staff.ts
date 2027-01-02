// Staff & Budget: who works for the team, what it all costs, and who pays for it. In the preseason
// the player hires and picks a sponsor; during the season the coaches take on athletes in person.
import { unknownLast } from "../../career/potential.ts";
import { budgetLeft, budgetTotal, COACH_JOBS, DEPARTMENTS, levelPrice, MAX_LEVEL, setSquadLevel, staffCost, teamLevels } from "../../career/budget.ts";
import { goalStatus } from "../../career/goals.ts";
import { getMood } from "../../career/mood.ts";
import { inPreseason } from "../../career/season.ts";
import { FOCUS } from "../../career/season_plan.ts";
import { BRANDS, canChoose, chooseSponsor } from "../../career/sponsors.ts";
import { GENDERS, ownTeam, teamLimit } from "../../career/squads.ts";
import { runsJob, setJob } from "../../career/coach_jobs.ts";
import { answerCoachOffer, ATTENTION, attention, bond, buyOut, coachTrait, freeCoaches, hireCoach, JOB_SKILLS, letGo, openJobs, PUPILS, pupilsOf, setPupil, termPay, trainsWith } from "../../career/staff.ts";
import type { Career, Coach, CoachJob, Current, PupilJob, Sponsor } from "../../career/types.ts";
import { shootingRating } from "../../core/ratings.ts";
import { countryName } from "../../core/data.ts";
import { ordinal, range, sortBy, surname } from "../../core/util.ts";
import { app, career, dialog, notify, on, press as pressDo } from "../app.ts";
import { portrait } from "../face.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, moodFace, ratingBadge } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { cabin } from "./shack.ts";
import { change, coins, goalLine, openTab, panel, picture, press } from "./shared.ts";

/** Something here waits for the player. */
export const staffWaits = (st: Career): boolean => inPreseason(st) && (!!st.offseason!.coach_offer || openJobs(st).length > 0 || freeCoaches(st).length > 0);

export function staff(st: Career): Html {
  const summer = inPreseason(st);
  return html`<div class="staff">${summer && news(st)}${summer && sponsors(st)}${summer && hiring(st)}<div class="staff__cols"><div>${COACH_JOBS.map((job) => (st.staff[job] || !summer) && post(st, job, summer))}</div>
    <div>${money(st)}${summer ? html`<div class="season-panel">${squadRow(st)}</div>` : sponsorNow(st)}${waxCabin(st)}</div></div></div>`;
}

// ---- Money -------------------------------------------------------------------

const line = (label: string, n: number) => html`<div class="money__line"><span>${label}</span><span>${n < 0 ? `\u2212${-n}` : n}</span></div>`;
function money(st: Career): Html {
  const income = Object.entries(st.money.income).filter(([, n]) => n > 0), extra = Object.entries(st.money.income).filter(([, n]) => n < 0);
  return html`<div class="season-panel money"><div class="money__left"><span>Left to spend</span>${coins(budgetLeft(st))}</div>
    <div class="money__cols"><div><h3>In</h3>${income.map(([from, n]) => line(from, n))}<div class="money__sum">${line("Total", budgetTotal(st) - extra.reduce((s, [, n]) => s + n, 0))}</div></div>
      <div><h3>Out</h3>${line("Staff", staffCost(st))}${line("Team places", levelPrice(teamLevels(st).squad))}${extra.map(([what, n]) => line(what, -n))}<div class="money__sum">${line("Total", staffCost(st) + levelPrice(teamLevels(st).squad) - extra.reduce((s, [, n]) => s + n, 0))}</div></div></div></div>`;
}
/** How many athletes the team has room for. */
export function squadRow(st: Career): Html {
  const level = teamLevels(st).squad, left = budgetLeft(st);
  return html`<div class="budget__row"><div class="budget__name">${DEPARTMENTS.squad}<div class="budget__effect">Up to ${teamLimit(st, "M", level)} men and ${teamLimit(st, "W", level)} women</div></div><div class="budget__levels">${range(MAX_LEVEL, 1).map((i) => html`<button type="button"
    class="${cls("level", i <= level && "is-bought")}" ${i > level && levelPrice(i) - levelPrice(level) > left && html`disabled`} aria-label="${DEPARTMENTS.squad} level ${i} for ${i}" aria-pressed="${String(i <= level)}"
    data-do="budget_level" data-value="${i === level ? i - 1 : i}">${i}</button>`)}</div></div>`;
}

// ---- Sponsors ----------------------------------------------------------------

export function logo(brand: string): Html {
  const b = BRANDS[brand];
  return html`<span class="logo" style="background:${b.color};color:${b.ink ?? "#fff"}"><b>${brand}</b>${!brand.endsWith(b.what) && html`<i>${b.what}</i>`}</span>`;
}
function sponsors(st: Career): Html {
  const card = (s: Sponsor) => {
    const picked = s.brand === st.sponsor?.brand;
    return press("sponsor_pick", s.brand, cls("sponsor", picked && "is-picked"), [logo(s.brand), html`<span class="sponsor__now">${coins(s.pay)}<span>now</span></span>`,
      ...s.goals.map((g) => html`<span class="sponsor__bonus">${coins(g.pay, true)}<span>${g.label}</span></span>`)], html`aria-pressed="${String(picked)}" ${!picked && !canChoose(st, s) && html`disabled`}`);
  };
  return html`<section class="staff__block"><h2>Sponsor</h2><div class="sponsors">${st.offseason!.sponsors.map(card)}</div></section>`;
}
/** During the season: who it is, and how far the target is. */
function sponsorNow(st: Career): Html | false {
  const s = st.sponsor;
  return !!s && panel("Sponsor", html`<div class="sponsor-now">${logo(s.brand)}</div>`, s.goals.map((g) => goalLine(goalStatus(g, st))));
}

// ---- People ------------------------------------------------------------------

/** What a good rating is worth to the team. */
const teacher = (what: string) => ({
  teaching: `How fast athletes get better at ${what}`, juniors: `How fast athletes up to 23 get better at ${what}, together with Teaching`,
  heart: "Lifts the mood of the team every week, or drags it down", planning: "How well they do the jobs you hand over to them",
});
const SKILL_NOTES: Record<CoachJob, Record<string, string>> = {
  ski_coach: teacher("skiing"), shooting_coach: teacher("shooting"),
  medical: { prevention: "Fewer athletes get ill or injured", recovery: "Resting athletes get healthy sooner" },
  wax: { glide: "How fast your skis are", fresh: "How fast your skis are when it snows", steady: "Fewer days with bad skis" },
  juniors: { eye: "How closely you know the potential of athletes and juniors", network: "More scouting trips and tryouts", judgement: "How well they scout when you leave it to them" },
};
const skills = (c: Coach, job: CoachJob) => html`<div class="staff-skills">${Object.entries(JOB_SKILLS[job]).map(([key, label]) => html`<div class="skill has-note" tabindex="0">${ratingBadge(c.skills[key])}<div class="skill__name">${label}</div><span class="note" role="tooltip">${SKILL_NOTES[job][key]}</span></div>`)}</div>`;
function person(c: Coach, job: CoachJob, right: Html, style = ""): Html {
  return html`<div class="${cls("staff-person", style)}" data-key="${c.name}">${portrait(c, job === "wax")}<div class="staff-person__who"><div class="staff-person__name">${flag(c.nation, 13)}<b>${c.name}</b><span>${c.age}</span></div>
    <div class="staff-person__trait">${coachTrait(c, job)}</div>${c.from && html`<div class="staff-person__from">${flag(c.from, 11)}Works for ${countryName(c.from)}</div>`}</div>${skills(c, job)}<div class="staff-person__deal">${right}</div></div>`;
}
/** One job: who has it, or who could. */
function post(st: Career, job: CoachJob, summer: boolean): Html {
  const c = st.staff[job], title = html`<h2>${DEPARTMENTS[job]}</h2>`;
  if (c) {
    const deal = html`${coins(c.pay)}<span class="staff-person__until">to ${c.until}</span>${summer && html`<button type="button" class="day-btn" data-do="staff_go" data-job="${job}">Let go</button>`}`;
    return html`<section class="staff__block" data-key="${job}">${title}<div class="season-panel">${person(c, job, deal)}${(job === "ski_coach" || job === "shooting_coach") && pupils(st, job)}</div></section>`;
  }
  if (!summer) return html`<section class="staff__block" data-key="${job}">${title}<div class="season-panel staff__nobody">Nobody</div></section>`;
  return html``;
}

// ---- Hiring ------------------------------------------------------------------

/** The job they look at, for how many seasons, and what the list goes by: the pay, or a skill. */
const hire: { job: CoachJob | null; years: number; by: string } = { job: null, years: 2, by: "pay" };
/** Everybody who could take an open job, next to each other. */
function hiring(st: Career): Html | false {
  const open = openJobs(st), job = hire.job && open.includes(hire.job) ? hire.job : open[0], left = budgetLeft(st);
  if (!job) return false;
  const by = hire.by in JOB_SKILLS[job] ? hire.by : "pay", skillsOf = Object.entries(JOB_SKILLS[job]), pay = (c: Coach) => termPay(c, hire.years);
  const list = sortBy(st.offseason!.coaches[job] ?? [], (c) => by === "pay" ? pay(c) : -c.skills[by], (c) => -c.level);
  const head = (key: string, label: string, note = "") => html`<div class="hire__by has-note"><button type="button" class="${cls(by === key && "is-on")}" data-do="hire_by" data-value="${key}" aria-pressed="${String(by === key)}">${label}</button>${note && html`<span class="note" role="tooltip">${note}</span>`}</div>`;
  return html`<section class="staff__block hire"><div class="hire__top"><h2>Hire your staff</h2><div class="hire__left"><span>Left to spend</span>${coins(left)}</div></div>
    <div class="season-panel"><div class="hire__jobs" role="group" aria-label="Job">${COACH_JOBS.map((j) => { const c = st.staff[j]; return html`<button type="button" class="${cls("hire__job", j === job && "is-on", c && "is-done")}" ${c && html`disabled`} data-do="hire_job" data-value="${j}" aria-pressed="${String(j === job)}"><b>${DEPARTMENTS[j]}</b><span>${c ? c.name : "Nobody yet"}</span></button>`; })}</div>
      <div class="hire__terms"><span>Contract</span>${[1, 2, 3].map((n) => press("hire_years", n, cls("day-btn", n === hire.years && "is-on"), n === 1 ? "1 season" : `${n} seasons`, html`aria-pressed="${String(n === hire.years)}"`))}</div>
      <div class="hire__list" data-key="${job}" style="--skills:${skillsOf.length}"><div class="hire__row hire__head"><span></span><span></span>${skillsOf.map(([key, label]) => head(key, label, SKILL_NOTES[job][key]))}${head("pay", "Per season")}</div>
        ${list.map((c) => html`<div class="${cls("hire__row", c.own && "is-own", pay(c) > left && "is-dear")}" data-key="${c.name}">${portrait(c, job === "wax")}<div class="staff-person__who"><div class="staff-person__name">${flag(c.nation, 13)}<b>${c.name}</b><span>${c.age}</span></div><div class="staff-person__trait">${coachTrait(c, job)}${c.from && html`, works for ${countryName(c.from)}`}</div></div>
          ${skillsOf.map(([key, label]) => html`<div class="${cls("hire__skill", by === key && "is-on")}" aria-label="${label}">${ratingBadge(c.skills[key])}</div>`)}<button type="button" class="hire__go" ${pay(c) > left && html`disabled`} data-do="staff_hire" data-job="${job}" data-value="${c.name}" data-years="${hire.years}">Hire${coins(pay(c))}</button></div>`)}</div></div></section>`;
}
let missed = "";
/** Open jobs can stay open, but not by accident: says so once, on the page where they are. */
export function nobodyYet(st: Career): boolean {
  const open = openJobs(st), key = `${st.meta.save_name} ${st.season} ${open}`;
  if (!open.length || missed === key) return false;
  missed = key;
  openTab("Staff");
  notify(`Nobody yet: ${open.map((j) => DEPARTMENTS[j]).join(", ")}`, "warning", 6);
  return true;
}

/** How much each of them gets out of it. */
const TONES = ["full", "less", "thin"];
const toneOf = (n: number) => TONES[ATTENTION.indexOf(attention(n))];
const attentionLine = (n: number): Html => n ? html`<span class="attention is-${toneOf(n)}">${attention(n).label}</span>` : html`<span class="attention is-open">Nobody yet</span>`;
/** They start out neither happy nor unhappy with each other. */
const bondFace = (st: Career, job: PupilJob, name: string): number => bond(st, job, name) + 6;
/** Whom the coach works with in person: the more there are, the less it does for each. */
function pupils(st: Career, job: PupilJob): Html {
  const names = pupilsOf(st, job);
  return html`<div class="pupils"><div class="pupils__head"><span>Works closely with</span>${attentionLine(names.length)}</div><div class="pupils__places">${range(PUPILS, 1).map((i) => {
    const n = names[i - 1];
    return n ? html`<button type="button" class="pupil" data-key="${n}" data-do="pupil_set" data-job="${job}" data-value="${n}" title="Stop working with ${n}">${picture({ face: n })}<span class="pupil__name">${surname(n)}</span>${peekDot(n)}${moodFace(bondFace(st, job, n))}</button>`
      : html`<button type="button" class="pupil is-empty is-${toneOf(i)}" data-key="free${i}" data-do="pupil_pick" data-job="${job}" aria-label="Add an athlete">+</button>`;
  })}</div></div>`;
}
function pickPupil(job: PupilJob): void {
  app.modal = () => {
    const st = career(), names = pupilsOf(st, job), team = sortBy(unknownLast(st, ownTeam(st).filter((a) => names.includes(a.fullName) || !(a.fullName in st.unseen))), (a) => trainsWith(st, job, a.fullName) ? 0 : 1);
    const row = (a: Current) => {
      const on = names.includes(a.fullName), can = trainsWith(st, job, a.fullName), f = st.season_plan.focus[a.fullName];
      return html`<button type="button" class="${cls("pupil-choice", on && "is-picked")}" data-key="${a.fullName}" data-do="pupil_set" data-job="${job}" data-value="${a.fullName}" aria-pressed="${String(on)}" ${(!can || (!on && names.length >= PUPILS)) && html`disabled`}>${picture({ face: a.fullName })}<span class="pupil__name">${a.fullName}${f && html`<em><i class="tr-dot is-${f}"></i>${FOCUS[f]}</em>`}</span><i>${a.age}</i>${peekDot(a.fullName)}
        ${job === "ski_coach" ? ratingBadge(a.ski_rating) : ratingBadge(shootingRating(a))}${moodFace(on ? bondFace(st, job, a.fullName) : getMood(st, a.fullName))}</button>`;
    };
    return dialog(DEPARTMENTS[job], html`<div class="pupils__head"><span>Works closely with ${names.length} / ${PUPILS}</span>${attentionLine(names.length)}</div><div class="pupil-list">${GENDERS.map((g) => html`<div>${team.filter((a) => a.gender === g).map(row)}</div>`)}</div>`,
      html`<button type="button" class="btn btn-default" data-do="modal_close">Done</button>`, "menu-modal pupil-modal")();
  };
}

let later = "";
const thisYear = (st: Career) => `${st.meta.save_name} ${st.season}`;
/** Before a season starts while a coach has room; null when there is nothing to say, or it was said already. */
export function remindPupils(st: Career): (() => Html) | null {
  const free = freeCoaches(st);
  if (!free.length || later === thisYear(st)) return null;
  return dialog("Your coaches have time", html`<p>Pick the athletes they work closely with this season.</p><div class="free-coaches">${free.map(({ job, coach, has, of }) => html`<div>${portrait(coach)}<span><b>${coach.name}</b><i>${DEPARTMENTS[job]}</i></span><span>${has} of ${of}</span></div>`)}</div>`,
    html`${press("pupil_later", "", "btn bm-btn bm-btn--ghost", "Not now")}${press("pupil_first", free[0].job, "btn bm-btn bm-btn--primary", "Choose athletes")}`);
}

/** Who has left, who is wanted elsewhere, and who would like to stay on after their last race. */
function news(st: Career): Html | false {
  const off = st.offseason!, { coach_offer: offer, coach_left: left } = off, wanted = offer && st.staff[offer.job], stay = COACH_JOBS.flatMap((job) => (off.coaches[job] ?? []).filter((c) => c.own === "athlete").map((c) => ({ c, job }))), theirs = COACH_JOBS.flatMap((job) => (off.coaches[job] ?? []).filter((c) => c.from).map((c) => ({ c, job })));
  if (!wanted && !left.length && !stay.length && !theirs.length) return false;
  const says = (name: string, note: string | null, text: string) => html`<div class="hq-moment__talk"><div class="hq-moment__who"><span class="hq-moment__name">${name}</span>${note && html`<span class="leaving__age">${note}</span>`}</div><div class="hq-moment__text">\u201c${text}\u201d</div></div>`;
  return html`<div class="team-day coach-news">${offer && wanted && html`<section class="hq-moment">${flag(offer.nation, 34)}${says(wanted.name, DEPARTMENTS[offer.job], `${offer.nation} called. They want me to start in May.`)}
      <div class="hq-moment__options"><button type="button" class="hq-moment__option" ${budgetLeft(st) < offer.pay && html`disabled`} data-do="coach_offer" data-value="keep">Pay more${coins(offer.pay, true)}</button>
        <button type="button" class="hq-moment__option" data-do="coach_offer" data-value="go">Let them go</button></div></section>`}
    ${theirs.map(({ c, job }) => html`<section class="hq-moment">${portrait(c)}${says(c.name, `${DEPARTMENTS[job]}, ${countryName(c.from!)}`, st.staff[job] ? "I'd come over to you. But you have somebody already." : "I'd come over to you. They won't like it.")}${coins(c.asks)}</section>`)}
    ${stay.map(({ c, job }) => html`<section class="hq-moment">${picture({ face: c.name })}${says(c.name, "Your former athlete", job === "juniors" ? "I'm done racing, not done with the team. Let me find the next ones." : `I'm done racing, not done with the team. Do you need a ${DEPARTMENTS[job].toLowerCase()}?`)}</section>`)}
    ${left.map((x) => html`<section class="hq-moment is-answered">${flag(x.nation, 26)}${says(x.name, null, x.why)}<div class="hq-moment__answer">Left the team</div></section>`)}</div>`;
}

// ---- The wax cabin -----------------------------------------------------------

function waxCabin(st: Career): Html | false {
  const [last] = st.skis.past;
  return !!st.staff.wax && html`<button type="button" class="season-panel cabin-card" data-do="shack_enter">${cabin()}<span class="cabin-card__text"><b>Wax cabin</b>${last && html`<span>Last race: ${ordinal(last.place)} best skis</span>`}<i>Enter \u2192</i></span></button>`;
}

on({
  budget_level: change((st, level) => { if (st.offseason) setSquadLevel(st, +level); }),
  sponsor_pick: change((st, brand) => { if (inPreseason(st)) chooseSponsor(st, brand); }),
  staff_hire: change((st, name, { job, years }) => { if (!inPreseason(st)) return; hireCoach(st, job as CoachJob, name, +years); if (runsJob(st, "training")) setJob(st, "training", true); }),
  hire_job({ value }) { hire.job = value as CoachJob; },
  hire_years({ value }) { hire.years = +value; },
  hire_by({ value }) { hire.by = value; },
  staff_go({ job }) {
    const st = career(), c = st.staff[job as CoachJob];
    if (!c || !inPreseason(st)) return;
    const cost = buyOut(st, c);
    if (!cost) return letThemGo({ job });
    app.modal = dialog(`Let ${c.name} go?`, html`<p>The contract runs to ${c.until}. Ending it now costs ${coins(cost)}</p>`, html`<button type="button" class="btn bm-btn bm-btn--ghost" data-do="modal_close">Cancel</button><button type="button" class="btn bm-btn bm-btn--danger" data-do="staff_go_now" data-job="${job}">Let go</button>`);
  },
  staff_go_now({ job }) {
    app.modal = null;
    letThemGo({ job });
  },
  coach_offer: change((st, answer) => { if (inPreseason(st)) answerCoachOffer(st, answer === "keep"); }),
  pupil_pick({ job }) { pickPupil(job as PupilJob); },
  pupil_first({ value }) { openTab("Staff"); pickPupil(value as PupilJob); },
  pupil_later() {
    later = thisYear(career());
    app.modal = null;
    pressDo("advance");
  },
  pupil_set: change((st, name, { job }) => setPupil(st, job as PupilJob, name)),
});
const letThemGo = change((st, _, { job }) => { if (!letGo(st, job as CoachJob)) notify("Your scout has already been out this week.", "warning"); });
