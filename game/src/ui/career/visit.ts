// A local race in its big moments: the climb, the last shooting and the finish, with the times so far
// and what the scout has to say. The player can put everybody on the shortlist, and has a word with one
// of them at the end.
import { TRAITS } from "../../career/traits.ts";
import { type Glimpse, type Standing, talkAfter, type Visit } from "../../career/visit.ts";
import type { Career, TraitId } from "../../career/types.ts";
import { clamp, formatMS, ordinal, surname, toggle } from "../../core/util.ts";
import { shootings } from "../../race/live.ts";
import { windAt } from "../../race/wind.ts";
import { snowAt } from "../../race/weather.ts";
import { render } from "../app.ts";
import { portrait } from "../face.ts";
import { cls, type Html, html, morph } from "../html.ts";
import { play } from "../sound.ts";
import { filmClock, filmGlimpse, type Scene, stopFilm, tracksideWorks } from "../trackside/view.ts";
import { save } from "../saves.ts";
import { person, traitChips } from "../parts.ts";

const SAYS_AFTER = { range: 0.78, climb: 0.35, finish: 0.62 }; // share of a glimpse until somebody says something
const MOMENTS = { climb: "The big climb", range: "The last shooting", finish: "The finish" }, VIEWS = { range: ["face", "plate"], climb: ["front", "beside"], finish: ["beside", "line"] } as const;
/** Whom the player has talked to, and what came of it. */
type Talk = { name: string; story: string; trait: TraitId | null } | null;
let close: (() => void) | null = null;

export function watchVisit(st: Career, visit: Visit): void {
  close?.();
  const { glimpses, events, engine } = visit;
  if (!tracksideWorks() || !glimpses.length) return;
  const el = document.createElement("div"), box = document.createElement("div"), over = document.createElement("div"), stop = new AbortController(), shoots = shootings(events, false);
  el.className = "replay visit";
  box.className = "replay__view";
  over.className = "visit__over";
  el.append(box, over);
  document.body.append(el);
  let at = -1, timer = 0, heard = 0, talk: Talk = null;
  const scene = (time: number): Scene => ({
    events, shoots, type: visit.type, venue: visit.venue, km: visit.km, day: `${st.season} ${st.week}`, time, pace: 1, running: true, nation: st.nation, follow: "", together: false, team: false, places: new Map(), bibs: new Map(), numbers: engine.bibs, known: new Set(),
    snow: snowAt(engine, time), wind: windAt(engine.wind, time), summer: false, crowded: false, home: st.nation, own: false,
  });
  close = () => {
    close = null;
    stop.abort();
    clearInterval(timer);
    stopFilm();
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), 450);
    save();
    render();
  };
  const next = () => {
    const g = glimpses[++at];
    if (!g) return ending();
    heard = 0;
    const [first, second] = VIEWS[g.kind];
    filmGlimpse(box, scene, { name: g.name, from: g.from, to: g.to, turn: g.turn, first, second }, next);
    draw();
  };
  /** The race is over; the last picture stays. */
  const ending = () => {
    at = glimpses.length;
    stopFilm();
    morph(over, afterwards(st, visit, talk));
  };
  const draw = () => {
    const g = glimpses[at];
    if (!g) return;
    const t = clamp(filmClock(), g.from, g.to), part = (t - g.from) / (g.to - g.from);
    for (; heard < g.shots.length && g.shots[heard].at <= t; heard++) if (g.shots[heard].at > g.from) { play("shot", 0.18); play(g.shots[heard].hit ? "hit" : "miss", 0.35); }
    morph(over, picture(st, visit, g, at, t, part >= SAYS_AFTER[g.kind]));
  };
  over.addEventListener("click", (e) => {
    const { act, name = "" } = (e.target as Element).closest<HTMLElement>("[data-act]")?.dataset ?? {};
    if (act === "star") { st.scouting.starred = toggle(st.scouting.starred, name); if (glimpses[at]) draw(); else ending(); }
    if (act === "talk" && !talk) { talk = { name, ...talkAfter(st, name) }; ending(); }
    if (act === "next") next();
    if (act === "skip") ending();
    if (act === "leave") close?.();
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if (glimpses[at]) ending(); else close?.(); }
    else if (!glimpses[at]) return;
    else if (e.key === " " || e.key === "ArrowRight") { if (!e.repeat) next(); }
    else if (e.key.toLowerCase() === "s") over.querySelector<HTMLElement>('[data-act="star"]')?.click();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }, { signal: stop.signal, capture: true });
  timer = setInterval(draw, 80);
  next();
}
const starFor = (st: Career, name: string): Html => {
  const on = st.scouting.starred.includes(name);
  return html`<button type="button" class="${cls("visit__star", on && "is-on")}" data-act="star" data-name="${name}" aria-pressed="${String(on)}" aria-label="Shortlist ${name}">${on ? "\u2605" : "\u2606"}</button>`;
};
const board = (rows: Standing[]): Html | false => rows.length > 1 && html`<div class="visit__board">${rows.map((r, i) => html`<div class="${cls("visit__line", r.me && "is-me", i > 0 && r.place > rows[i - 1].place + 1 && "is-after")}" data-key="${r.name}"><b>${r.place}</b><span>${surname(r.name)}</span><i>${r.place > 1 && `+${r.behind < 60 ? r.behind.toFixed(1) : formatMS(r.behind)}`}</i></div>`)}</div>`;
function picture(st: Career, { region, glimpses }: Visit, g: Glimpse, at: number, t: number, talks: boolean): Html {
  const scout = st.staff.juniors, known = g.kind === "range" ? t >= g.shots[4].at + 0.4 : g.kind === "climb" ? t >= g.turn : t >= g.turn + 1.7;
  return html`<div class="visit__top"><b>${region}</b><span class="visit__dots" role="img" aria-label="${at + 1} of ${glimpses.length}">${glimpses.map((_, i) => html`<i class="${cls(i === at && "is-on", i < at && "is-done")}"></i>`)}</span>
      <button type="button" class="visit__btn" data-act="next">Next</button><button type="button" class="visit__btn" data-act="skip">Skip</button></div>
    <div class="visit__moment" data-key="${`moment ${at}`}"><span>${g.gender === "W" ? "Women" : "Men"}</span><b>${MOMENTS[g.kind]}</b>${g.stake && html`<p>${g.stake}</p>`}${board(known ? g.after : g.before)}</div>
    ${talks && g.says && html`<div class="visit__says" data-key="${`says ${at}`}">${scout && portrait(scout)}<div><div class="visit__who">${scout?.name ?? "Your scout"}</div><p>\u201c${g.says}\u201d</p>${g.trait && traitChips([g.trait])}</div></div>`}
    <div class="visit__card" data-key="${`card ${at}`}">${starFor(st, g.name)}
      <div class="visit__name"><b>${g.name}</b><span>${g.age}</span><div>${g.kind === "range" || known ? g.fact : "\u00a0"}</div></div>
      ${g.shots.length > 0 && html`<div class="visit__shots" role="img" aria-label="Shots">${g.shots.map((s) => html`<i class="${cls(s.at <= t && (s.hit ? "is-hit" : "is-miss"))}"></i>`)}</div>`}</div>`;
}
/** Time for a word with one of those they have seen. */
function afterwards(st: Career, { region, glimpses }: Visit, talk: Talk): Html {
  return html`<div class="visit__after"><section role="dialog" aria-label="After the race"><header><span>${region}</span><h2>${talk ? talk.name : "Who do you want to talk to?"}</h2></header>
    ${talk ? html`<div class="visit__talk">${person({ fullName: talk.name, nation: st.nation, gender: glimpses.find((g) => g.name === talk.name)!.gender }, "visit__face")}<div><p>${talk.story}</p>${talk.trait && html`${traitChips([talk.trait])}<span class="visit__does">${TRAITS[talk.trait].does}</span>`}</div>${starFor(st, talk.name)}</div>`
      : html`<div class="visit__people">${glimpses.map((g) => html`<div class="visit__one">${starFor(st, g.name)}<button type="button" data-act="talk" data-name="${g.name}">${person({ fullName: g.name, nation: st.nation, gender: g.gender }, "visit__face")}<b>${g.name}</b><span>${ordinal(g.rank)}, ${g.misses === 0 ? "no misses" : g.misses === 1 ? "1 miss" : `${g.misses} misses`}</span>${g.trait && traitChips([g.trait])}</button></div>`)}</div>`}
    <footer><button type="button" class="bm-btn bm-btn--primary" data-act="leave">See the results</button></footer></section></div>`;
}
