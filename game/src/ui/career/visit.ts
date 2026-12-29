// Beside the track at a local race: the juniors come by one after the other, and the player can put
// them on the shortlist while the scout says what there is to see.
import { TRAITS } from "../../career/traits.ts";
import type { Glimpse, Visit } from "../../career/visit.ts";
import type { Career } from "../../career/types.ts";
import { clamp, toggle } from "../../core/util.ts";
import { shootings } from "../../race/live.ts";
import { windAt } from "../../race/wind.ts";
import { snowAt } from "../../race/weather.ts";
import { render } from "../app.ts";
import { portrait } from "../face.ts";
import { cls, type Html, html, morph } from "../html.ts";
import { play } from "../sound.ts";
import { filmClock, filmGlimpse, type Scene, stopFilm, tracksideWorks } from "../trackside/view.ts";
import { save } from "../saves.ts";

const SAYS_AFTER = { range: 0.2, climb: 0.3, finish: 0.66 }; // share of a glimpse until somebody says something
let close: (() => void) | null = null;

export function watchVisit(st: Career, visit: Visit, spot: "range" | "climb" | "finish"): void {
  close?.();
  const { glimpses, events, engine } = visit;
  if (!tracksideWorks() || !glimpses.length) return;
  const el = document.createElement("div"), box = document.createElement("div"), over = document.createElement("div"), stop = new AbortController(), shoots = shootings(events, false);
  el.className = "replay visit";
  box.className = "replay__view";
  over.className = "visit__over";
  el.append(box, over);
  document.body.append(el);
  let at = -1, timer = 0, heard = 0;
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
    if (!g) return close?.();
    heard = 0;
    const [first, second] = ({ range: ["face", "plate"], climb: ["front", "beside"], finish: ["beside", "line"] } as const)[spot];
    filmGlimpse(box, scene, { name: g.name, from: g.from, to: g.to, turn: g.turn, first, second }, next);
    draw();
  };
  const draw = () => {
    const g = glimpses[at];
    if (!g) return;
    const t = clamp(filmClock(), g.from, g.to), part = (t - g.from) / (g.to - g.from);
    for (; heard < g.shots.length && g.shots[heard].at <= t; heard++) if (g.shots[heard].at > g.from) { play("shot", 0.18); play(g.shots[heard].hit ? "hit" : "miss", 0.35); }
    morph(over, picture(st, visit, g, at, t, part >= SAYS_AFTER[spot]));
  };
  over.addEventListener("click", (e) => {
    const { act } = (e.target as Element).closest<HTMLElement>("[data-act]")?.dataset ?? {}, g = glimpses[at];
    if (act === "star" && g) { st.scouting.starred = toggle(st.scouting.starred, g.name); draw(); }
    if (act === "next") next();
    if (act === "leave") close?.();
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") close?.();
    else if (e.key === " " || e.key === "ArrowRight") { if (!e.repeat) next(); }
    else if (e.key.toLowerCase() === "s") over.querySelector<HTMLElement>('[data-act="star"]')?.click();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }, { signal: stop.signal, capture: true });
  timer = setInterval(draw, 80);
  next();
}
function picture(st: Career, { region, glimpses }: Visit, g: Glimpse, at: number, t: number, talks: boolean): Html {
  const starred = st.scouting.starred.includes(g.name), scout = st.staff.juniors, fact = g.shots.length ? g.fact : t >= g.turn ? g.fact : "";
  return html`<div class="visit__top"><b>${region}</b><span class="visit__dots" role="img" aria-label="${at + 1} of ${glimpses.length}">${glimpses.map((_, i) => html`<i class="${cls(i === at && "is-on", i < at && "is-done")}"></i>`)}</span>
      <button type="button" class="visit__btn" data-act="next">Next</button><button type="button" class="visit__btn" data-act="leave">Go home</button></div>
    ${talks && g.says && html`<div class="visit__says" data-key="${`says ${at}`}">${!g.says.own && scout && portrait(scout)}<div><div class="visit__who">${g.says.own ? g.name : scout?.name ?? "Your scout"}</div><p>${g.says.own ? g.says.text : `\u201c${g.says.text}\u201d`}</p>${g.trait && html`<span class="${cls("trait", TRAITS[g.trait].good ? "is-good" : "is-bad")}">${TRAITS[g.trait].label}</span>`}</div></div>`}
    <div class="visit__card" data-key="${`card ${at}`}"><button type="button" class="${cls("visit__star", starred && "is-on")}" data-act="star" aria-pressed="${String(starred)}" aria-label="Shortlist ${g.name}">${starred ? "\u2605" : "\u2606"}</button>
      <div class="visit__name"><b>${g.name}</b><span>${g.age}</span><div>${fact || "\u00a0"}</div></div>
      ${g.shots.length > 0 && html`<div class="visit__shots" role="img" aria-label="Shots">${g.shots.map((s) => html`<i class="${cls(s.at <= t && (s.hit ? "is-hit" : "is-miss"))}"></i>`)}</div>`}</div>`;
}
