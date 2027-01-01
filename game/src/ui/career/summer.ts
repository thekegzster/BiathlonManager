// The summer: two camps a month, who goes where, the Loop One Festival and the team scrimmage.
import { unknownLast } from "../../career/potential.ts";
import { CAMPS, canGo, chosen, endStop, eventNow, fillCamps, leaveLoop, leaveSummer, MONTHS, pickRacer, PICKS, sendTo, simulateSummerRace, skipSummer, stillToRace, summerRace, summerTeam, type SummerEvent } from "../../career/summer.ts";
import { GENDERS } from "../../career/squads.ts";
import { TIRED_BELOW } from "../../career/training.ts";
import type { Gender } from "../../core/types.ts";
import type { Career, Current, Summer, SummerNote, SummerRace } from "../../career/types.ts";
import { range, round } from "../../core/util.ts";
import { career, go, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { peekDot } from "../peek.ts";
import { fitName, flag, moodFace, overallBadge, setbackChip } from "../parts.ts";
import { playMoments } from "../race.ts";
import { newRace } from "../race_state.ts";
import { change, press, shortName } from "./shared.ts";
import { nobodyYet } from "./staff.ts";
import { save } from "../saves.ts";

const SCENES: Record<string, Html> = {
  peaks: html`<path fill="#33507d" d="M0 90 L60 30 L95 62 L150 12 L215 70 L250 42 L320 90Z"/><path fill="#dfe8f5" d="M150 12 L172 32 L160 30 L151 38 L142 29 L130 30Z M60 30 L74 43 L62 41 L50 40Z M250 42 L262 51 L240 50Z"/><path fill="#223a5e" d="M0 90 L0 72 L80 58 L170 78 L250 64 L320 76 L320 90Z"/>`,
  hill: html`<circle cx="250" cy="26" r="13" fill="#f2c266"/><path fill="#2d6a58" d="M0 90 L0 74 Q90 62 160 40 T320 18 L320 90Z"/><path fill="none" stroke="#d9c9a3" stroke-width="4" stroke-dasharray="9 7" d="M10 84 Q110 72 175 48 T312 26"/><path fill="#1f4c40" d="M40 66 l9 -22 l9 22Z M62 62 l7 -17 l7 17Z M214 36 l8 -20 l8 20Z"/>`,
  road: html`<circle cx="70" cy="24" r="12" fill="#f2c266"/><path fill="#3a5a45" d="M0 90 L0 56 Q80 40 160 52 T320 44 L320 90Z"/><path fill="#5b6679" d="M120 90 Q150 70 170 62 T182 51 L190 51 Q200 60 196 68 T230 90Z"/><path fill="none" stroke="#e7dfc8" stroke-width="2.4" stroke-dasharray="8 7" d="M175 90 Q178 74 184 65 T186 52"/>`,
  range: html`<path fill="#2b4a3f" d="M0 46 L34 26 L66 44 L104 22 L150 42 L198 24 L240 44 L284 26 L320 42 L320 90 L0 90Z"/><rect x="70" y="40" width="180" height="30" rx="3" fill="#e8edf5"/>${range(5).map((i) => html`<circle cx="${92 + i * 34}" cy="55" r="9.5" fill="${i === 3 ? "#f8fafc" : "#111827"}" stroke="#111827" stroke-width="1.5"/>`)}`,
  sea: html`<circle cx="160" cy="46" r="20" fill="#f6b95f"/><path fill="#2f7ea8" d="M0 48 H320 V90 H0Z"/><path fill="none" stroke="#8fd0e8" stroke-width="2.5" d="M20 60 q10 -6 20 0 t20 0 t20 0 M130 58 q10 -6 20 0 t20 0 t20 0 M220 66 q10 -6 20 0 t20 0 t20 0"/><path fill="#e6cf9b" d="M0 90 Q90 70 190 82 T320 78 L320 90Z"/>`,
  team: html`<path fill="#26425f" d="M0 90 L0 60 L70 34 L130 58 L210 28 L320 62 L320 90Z"/><path fill="#d98b4a" d="M60 80 L88 46 L116 80Z"/><path fill="#8f5527" d="M80 80 L88 60 L96 80Z"/><path fill="#f6b95f" d="M176 80 Q168 66 180 54 Q184 64 192 62 Q200 72 192 80Z"/>${[150, 216, 236].map((x) => html`<circle cx="${x}" cy="62" r="5" fill="#e3b592"/><rect x="${x - 6}" y="68" width="12" height="13" rx="4" fill="#b7c6dc"/>`)}`,
};
const arrows = (x: number, big: number) => (x > 0 ? "\u25b2" : "\u25bc").repeat(Math.abs(x) >= big ? 2 : 1);
/** What a camp is good for, and what it takes. */
function effects(kind: string): Html[] {
  const { gain, energy, mood, young } = CAMPS[kind], chip = (label: string, x: number, big: number) => html`<span class="camp-chip is-${x > 0 ? "up" : "down"}">${label} ${arrows(x, big)}</span>`;
  return [
    ...([["Skiing", gain.ski], ["Prone", gain.prone], ["Standing", gain.stand]] as const).filter(([, x]) => x).map(([l, x]) => chip(l, x!, 1)),
    ...mood ? [chip("Mood", mood, 8)] : [], chip("Energy", energy, 28), ...young ? [html`<span class="camp-chip">Up to ${young}</span>`] : [],
  ];
}

/** One mark for every month so far. */
const mark = (n: SummerNote, i: number) => {
  const camp = n.camp && CAMPS[n.camp], rest = camp && camp.energy > 0;
  return html`<span class="${cls("camp-mark", n.hurt ? "is-hurt" : rest ? "is-rest" : camp && `is-up${n.up}`)}" title="${MONTHS[i]}: ${camp ? camp.label : "At home"}">${n.hurt ? "+" : rest ? "\u263a" : camp ? n.up ? "\u25b2".repeat(n.up) : "\u2013" : "\u00b7"}</span>`;
};
const energyOf = (a: Current) => html`<span class="camp-energy ${a.energy >= TIRED_BELOW ? "" : a.energy >= TIRED_BELOW / 2 ? "is-tired" : "is-spent"}" title="Energy">${round(a.energy)}</span>`;

function camp(st: Career, s: Summer, i: number, team: Map<string, Current>): Html {
  const { kind, venue, places } = s.stops[s.stop][i], c = CAMPS[kind], sent = s.sent[i];
  return html`<section class="camp"><svg class="camp__scene" viewBox="0 0 320 90" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${SCENES[c.scene]}</svg>
    <div class="camp__body"><h2>${c.label}</h2><div class="camp__venue">${venue}</div><div class="camp__chips">${effects(kind)}</div>
      <div class="camp__places">${range(places).map((k) => {
        const a = team.get(sent[k]);
        return a ? press("camp_send", i, "camp-place is-taken", [overallBadge(st, a.fullName, a.overall_rating), html`<span class="camp-place__name">${shortName(a.fullName)}</span>`, peekDot(a.fullName), energyOf(a), html`<span class="camp-place__x" aria-hidden="true">\u00d7</span>`], html`data-name="${a.fullName}" data-key="${a.fullName}" aria-label="${a.fullName} stays home"`)
          : html`<div class="camp-place"></div>`;
      })}</div></div></section>`;
}
function home(st: Career, s: Summer, g: typeof GENDERS[number]): Html {
  const sent = s.sent.flat(), stop = s.stops[s.stop];
  return html`<div><h3>${g === "M" ? "Men" : "Women"}</h3>${unknownLast(st, summerTeam(st, g)).filter((a) => !sent.includes(a.fullName)).map((a) => {
    const name = a.fullName, wish = s.wish?.name === name && s.wish;
    const go = (i: number, sign: string) => html`<button type="button" class="${cls("camp-go", wish && wish.camp === i && "is-wish")}" data-do="camp_send" data-value="${i}" data-name="${name}" ${(!canGo(a, stop[i].kind) || s.sent[i].length >= stop[i].places) && html`disabled`} aria-label="${name}: ${CAMPS[stop[i].kind].label}">${sign}</button>`;
    const notes = s.notes[name] ?? [], been = notes.some((n) => n.camp);
    return html`<div class="${cls("camp-row", wish && "is-wish")}" data-key="${name}">${go(0, "\u2190")}${overallBadge(st, name, a.overall_rating)}<div class="camp-row__who"><div class="camp-row__name" title="${name}">${fitName(name, 20)}<span>${a.age}</span></div>${wish && html`<div class="camp-row__wish">\u201c${wish.text}\u201d</div>`}
        ${(been || a.setback) && html`<div class="camp-marks">${been && notes.map(mark)}${setbackChip(a.setback)}</div>`}</div>
      <div class="camp-row__state">${peekDot(name)}${moodFace(a.mood)}${energyOf(a)}</div>${go(1, "\u2192")}</div>`;
  })}</div>`;
}

const EVENTS: Record<SummerEvent, string> = { loop: "Loop One Festival", scrimmage: "Team scrimmage" };
export function summer(st: Career): Html {
  const s = st.offseason!.summer!, event = eventNow(s), months = MONTHS.slice(0, s.stops.length), team = new Map(GENDERS.flatMap((g) => summerTeam(st, g)).map((a) => [a.fullName, a]));
  const steps = [months[0], ...s.stops.length > 1 && (s.loop || (s.stop < 1 && !st.offseason!.first)) ? [EVENTS.loop] : [], ...months.slice(1), EVENTS.scrimmage], at = steps.indexOf(event ? EVENTS[event] : MONTHS[s.stop]);
  const go = (action: string, to: string | undefined) => press(action, "", "bm-btn bm-btn--primary", `${to === EVENTS.scrimmage ? "To the scrimmage" : `On to ${to === EVENTS.loop ? `the ${to}` : to}`} \u2192`);
  const buttons = !event ? [press("camp_fill", "", "bm-btn", "Let the coaches choose"), go("camp_end", steps[at + 1])]
    : stillToRace(st, s).length ? [press("camp_fill", "", "bm-btn", "Let the coaches choose")]
    : [event === "loop" ? go("loop_done", steps[at + 1]) : press("summer_done", "", "bm-btn bm-btn--primary", "To the preseason \u2192")];
  const top = html`<div class="summer__top"><ol class="summer__steps">${steps.map((m, i) => html`<li class="${i < at ? "is-done" : i === at ? "is-now" : ""}">${m}</li>`)}</ol><div class="summer__go">${buttons}</div></div>`;
  if (event) return html`<div class="summer" data-key="${event}">${top}<div class="roller">${GENDERS.map((g) => eventSide(st, s, event, g))}</div></div>`;
  return html`<div class="summer" data-key="${s.stop}">${top}<div class="summer__cols">${camp(st, s, 0, team)}<section class="camp-home"><h2>At home</h2><div class="camp-home__cols">${GENDERS.map((g) => home(st, s, g))}</div></section>${camp(st, s, 1, team)}</div></div>`;
}
/** The men or the women at the festival or in the scrimmage: first who starts or gets coached, then the results. */
function eventSide(st: Career, s: Summer, event: SummerEvent, g: Gender): Html {
  const raced = (event === "loop" ? s.loop!.race : s.race ?? []).find((r) => r.gender === g), title = g === "M" ? "Men" : "Women";
  if (raced) return race(st, raced, title);
  const picks = chosen(st, s), team = unknownLast(st, summerTeam(st, g)), n = team.filter((a) => picks.includes(a.fullName)).length, max = PICKS[event];
  return html`<section class="season-panel"><div class="season-panel__title roller__head">${title}<span>${event === "scrimmage" && "You coach "}${n} / ${max}</span></div>
    ${team.length > 0 && html`<div class="roller__go">${press("summer_sim", g, "bm-btn", "Simulate")}${press("summer_moments", g, "bm-btn", "Big Moments", !n ? html`disabled` : html``)}${press("summer_race", g, "bm-btn bm-btn--primary", "Full Race \u2192", !n ? html`disabled` : html``)}</div>`}${team.map((a) => {
      const name = a.fullName, on = picks.includes(name), off = !on && (!!a.setback || n >= max), notes = s.notes[name] ?? [];
      return html`<button type="button" class="${cls("roller-pick", on && "is-picked", off && "is-off")}" data-key="${name}" data-do="roller_pick" data-value="${name}" aria-pressed="${String(on)}" aria-disabled="${String(off)}"><span class="roller-pick__box" aria-hidden="true">${on && "\u2713"}</span>${overallBadge(st, name, a.overall_rating)}
        <span class="roller__name">${name}<span>${a.age}</span></span>${setbackChip(a.setback)}${notes.some((x) => x.camp) && html`<span class="camp-marks">${notes.map(mark)}</span>`}${peekDot(name)}${moodFace(a.mood)}${energyOf(a)}</button>`;
    })}</section>`;
}
function race(st: Career, { results }: SummerRace, title: string): Html {
  const ages = new Map(st.world.athletes.map((a) => [a.fullName, a.age])), alone = results.every((r) => r.nation === st.nation);
  return html`<section class="season-panel"><div class="season-panel__title roller__labels">${title}<span class="roller__misses">Misses</span><span class="roller__gap">Gap</span></div>${results.map((r) => {
    const own = r.nation === st.nation;
    return html`<button type="button" class="${cls("roller__row", own && !alone && "is-mine", r.rank <= 3 && "is-podium")}" data-do="athlete" data-name="${r.fullName}"><span class="roller__place">${r.rank}</span>${flag(r.nation, 13)}<span class="roller__name">${r.fullName}${own && html`<span>${ages.get(r.fullName)}</span>`}</span>${peekDot(r.fullName)}
      <span class="roller__form">${own && Math.abs(r.better) >= (alone ? 3 : 5) && html`<span class="form-arrow form-arrow--${r.better > 0 ? "up" : "down"}">${arrows(r.better, alone ? 6 : 10)}</span>`}</span><span class="roller__misses">${r.shooting}</span><span class="roller__gap">${r.gap}</span></button>`;
  })}</section>`;
}
function toTheRace(g: Gender): boolean {
  const st = career(), race = summerRace(st, g);
  if (!race) return false;
  const { info, roster } = race;
  (st.offseason!.summer!.lists ??= {})[g] = roster.map((r) => r.fullName);
  save();
  newRace({ career: info, race_type: info.race_type, gender: info.gender, venue_id: info.venue_id, nation: st.nation, roster });
  go("career_race");
  return true;
}
on({
  camp_send: change((st, i, { name }) => sendTo(st, name, +i)),
  camp_fill: change((st) => fillCamps(st)),
  camp_end: change((st) => { if (!nobodyYet(st)) endStop(st); }),
  roller_pick: change((st, name) => pickRacer(st, name)),
  summer_sim: change((st, g) => simulateSummerRace(st, g as Gender)),
  /** Over to the race screens. */
  summer_race({ value }) { toTheRace(value as Gender); },
  summer_moments({ value }) { if (toTheRace(value as Gender)) playMoments(); },
  loop_done: change((st) => leaveLoop(st)),
  summer_done: change((st) => leaveSummer(st)),
  summer_skip: change((st) => { if (!nobodyYet(st)) skipSummer(st); }),
});
