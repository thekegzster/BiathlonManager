// At a local race: before every lap the player picks a place on the track and a junior to follow, and
// sees only that. After the race one of them comes along to the empty range for a test.
import { TRAITS } from "../../career/traits.ts";
import { type Choice, choices, follow, type Glimpse, LAPS, MARKS, mateFor, type Reel, spotsOf, type Standing, type Test, type TestKind, testThem, type Visit } from "../../career/visit.ts";
import { canPromise, PROMISE, promise, worryOf } from "../../career/wooing.ts";
import type { Career } from "../../career/types.ts";
import type { Spot } from "../../career/traits.ts";
import { clamp, formatMS, ordinal, surname, toggle, unique } from "../../core/util.ts";
import { MATS, shootings } from "../../race/live.ts";
import { windAt } from "../../race/wind.ts";
import { snowAt } from "../../race/weather.ts";
import { render } from "../app.ts";
import { portrait } from "../face.ts";
import { cls, type Html, html, morph } from "../html.ts";
import { play } from "../sound.ts";
import { filmClock, filmGlimpse, type Scene, stopFilm, tracksideWorks } from "../trackside/view.ts";
import { save } from "../saves.ts";
import { person, traitChips } from "../parts.ts";
import { markRow } from "./scouting.ts";

const MOMENTS: Record<Spot, string> = { climb: "The big climb", range: "The range", finish: "The finish" };
const VIEWS = { range: ["face", "plate"], climb: ["front", "beside"], finish: ["beside", "line"], duel: ["mat", "mat"] } as const;
const PICTURES: Record<Spot, Html> = {
  climb: html`<path class="is-hill" d="M0 58 C26 56 44 46 62 28 S92 8 120 8 V64 H0Z"/><path d="M0 58 C26 56 44 46 62 28 S92 8 120 8"/>`,
  range: html`<path class="is-hill" d="M0 50 H120 V64 H0Z"/>${[20, 40, 60, 80, 100].map((x) => html`<circle cx="${x}" cy="28" r="7"/>`)}<path d="M0 50 H120"/>`,
  finish: html`<path class="is-hill" d="M0 50 H120 V64 H0Z"/><path d="M0 50 H120 M34 50 V14 H86 V50 M34 24 H86"/>`,
};
const TESTS: Record<TestKind, [title: string, what: string]> = { tired: ["Shoot tired", "Five shots right after a hard lap"], duel: ["Shoot against", "Next to one of your own"], lap: ["One more lap", "As fast as the legs still go"] };

/** Where we are: picking, watching, or done with it. */
type Now =
  | { at: "choose"; lap: number; spot: Spot | null; who: Choice[] }
  | { at: "watch"; lap: number; g: Glimpse; over: boolean }
  | { at: "aside"; name: string | null }
  | { at: "test"; test: Test; over: boolean };
let close: (() => void) | null = null;

export function watchVisit(st: Career, visit: Visit): void {
  close?.();
  if (!tracksideWorks()) return;
  const el = document.createElement("div"), box = document.createElement("div"), over = document.createElement("div"), stop = new AbortController();
  el.className = "replay visit";
  box.className = "replay__view";
  over.className = "visit__over";
  el.append(box, over);
  document.body.append(el);
  let now: Now = { at: "choose", lap: 1, spot: null, who: choices(st, visit, 1) }, heard = 0;
  const draw = () => {
    const g = now.at === "watch" ? now.g : now.at === "test" ? now.test.glimpse : null, mate = now.at === "test" ? now.test.mate : undefined;
    if (g && "over" in now) {
      const t = now.over ? g.to : clamp(filmClock(), g.from, g.to), shots = [...g.shots, ...mate?.shots ?? []].sort((a, b) => a.at - b.at);
      for (; heard < shots.length && shots[heard].at <= t; heard++) if (shots[heard].at > g.from && !now.over) { play("shot", 0.18); play(shots[heard].hit ? "hit" : "miss", 0.35); }
      morph(over, now.at === "watch" ? watching(st, visit, now.lap, g, t, now.over) : now.over ? tested(st, now.test) : testing(now.test, t));
    } else morph(over, now.at === "choose" ? choosing(st, visit, now) : aside(st, visit, now.at === "aside" ? now.name : null));
  };
  const film = (reel: Reel, g: { name: string; from: number; to: number; turn: number }, views: readonly [string, string], done: () => void) => {
    const shoots = shootings(reel.events, false), beside = now.at === "test" && now.test.mate?.name;
    if (beside) for (const s of shoots) s.mat = s.fullName === beside ? MATS - 3 : MATS - 2;
    const scene = (time: number): Scene => ({
      events: reel.events, shoots, type: reel.type, venue: visit.venue, km: visit.km, day: `${st.season} ${st.week}`, time, pace: 1, running: true, nation: st.nation, follow: "", together: false, team: false, places: new Map(), bibs: new Map(), numbers: reel.engine.bibs, known: new Set(),
      snow: snowAt(reel.engine, time), wind: windAt(reel.engine.wind, time), summer: false, crowded: false, home: st.nation, own: false,
    });
    const [first, second] = views as (typeof VIEWS)[keyof typeof VIEWS];
    filmGlimpse(box, scene, { name: g.name, from: g.from, to: g.to, turn: g.turn, first, second }, done);
  };
  /** What was filmed is over; the last picture stays until the player goes on. */
  const seen = () => {
    if (!("over" in now) || now.over) return;
    now.over = true;
    stopFilm();
    draw();
  };
  const next = () => {
    if (now.at !== "watch") return;
    now = now.lap < LAPS ? { at: "choose", lap: now.lap + 1, spot: null, who: choices(st, visit, now.lap + 1) } : { at: "aside", name: null };
    draw();
  };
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
  over.addEventListener("click", (e) => {
    const { act, name = "", value = "" } = (e.target as Element).closest<HTMLElement>("[data-act]")?.dataset ?? {};
    if (act === "star") st.scouting.starred = toggle(st.scouting.starred, name);
    else if (act === "spot" && now.at === "choose") now.spot = value as Spot;
    else if (act === "follow" && now.at === "choose" && now.spot) {
      const { lap, spot } = now, g = follow(st, visit, lap, spot, name);
      [now, heard] = [{ at: "watch", lap, g, over: false }, 0];
      film(visit, g, VIEWS[spot], seen);
    } else if (act === "aside" && now.at === "aside") now.name = name;
    else if (act === "test" && now.at === "aside" && now.name) {
      const test = testThem(st, visit, now.name, value as TestKind);
      [now, heard] = [{ at: "test", test, over: false }, 0];
      film(test, test.glimpse, VIEWS[test.mate ? "duel" : test.glimpse.kind], seen);
    } else if (act === "promise") promise(st, name);
    else if (act === "seen") return seen();
    else if (act === "next") return next();
    else if (act === "leave") return close?.();
    else return;
    draw();
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") { if ("over" in now && !now.over) seen(); else close?.(); }
    else if (now.at !== "watch" || (e.target as Element).closest?.("button")) return;
    else if (e.key === " " || e.key === "ArrowRight") { if (!e.repeat) { if (now.over) next(); else seen(); } }
    else return;
    e.preventDefault();
    e.stopPropagation();
  }, { signal: stop.signal, capture: true });
  const timer = setInterval(() => { if ("over" in now && !now.over) draw(); }, 80);
  // The first of them on their way, behind the question
  const first = visit.events.find((e) => e.tStart > 8 && e.checkpointType !== "SHOOT") ?? visit.events[0];
  film(visit, { name: first.fullName, from: first.tStart, to: first.tEnd, turn: first.tStart + 9 }, ["front", "beside"], () => {});
  draw();
}

// ---- The screens ---------------------------------------------------------------

const starFor = (st: Career, name: string): Html => {
  const on = st.scouting.starred.includes(name);
  return html`<button type="button" class="${cls("visit__star", on && "is-on")}" data-act="star" data-name="${name}" aria-pressed="${String(on)}" aria-label="Shortlist ${name}">${on ? "\u2605" : "\u2606"}</button>`;
};
const missed = (n: number) => n === 0 ? "no misses" : n === 1 ? "1 miss" : `${n} misses`;
/** Somebody to pick, with what is known about them. */
const card = (st: Career, a: Pick<Choice, "name" | "age" | "gender">, act: string, fact: string, open = true, picked = false): Html => {
  const note = st.scouting.notes[a.name], known = (["climb", "range", "finish"] as const).filter((s) => note?.marks?.[s] !== undefined);
  return html`<div class="${cls("visit__one", picked && "is-picked")}" data-key="${a.name}">${starFor(st, a.name)}<button type="button" data-act="${act}" data-name="${a.name}" ${!open && html`disabled`}>${person({ fullName: a.name, nation: st.nation, gender: a.gender }, "visit__face")}
    <span class="visit__facts"><b>${a.name}</b><span>${a.age}, ${fact}</span>${known.map((s) => html`<span class="visit__mark">${MARKS[s].label}: <b>${MARKS[s].words[note!.marks![s]!]}</b></span>`)}${!!note?.traits.length && traitChips(note.traits)}</span></button></div>`;
};
function choosing(st: Career, visit: Visit, { lap, spot, who }: Now & { at: "choose" }): Html {
  return html`<div class="visit__after" data-key="${`choose ${lap}`}"><section role="dialog" aria-label="Lap ${lap}"><header class="visit__head"><div><span>${visit.region}</span><h2>${lap === LAPS ? "The last lap" : `Lap ${lap} of ${LAPS}`}</h2></div><button type="button" class="visit__leave" data-act="leave">Leave</button></header>
    <h3>Where do you stand?</h3><div class="visit__spots">${spotsOf(lap).map((s) => html`<button type="button" class="${cls("visit__spot", s === spot && "is-picked")}" data-act="spot" data-value="${s}" aria-pressed="${String(s === spot)}"><svg viewBox="0 0 120 64" aria-hidden="true">${PICTURES[s]}</svg><span><b>${MOMENTS[s]}</b><i>${MARKS[s].label}</i></span></button>`)}</div>
    <div class="${cls("visit__whom", !spot && "is-shut")}"><h3>Whom do you follow?</h3><div class="visit__people">${who.map((c) => card(st, c, "follow", c.place ? `${ordinal(c.place)}, ${missed(c.misses)}` : `bib ${c.bib}`, !!spot))}</div></div></section></div>`;
}
const board = (rows: Standing[]): Html | false => rows.length > 1 && html`<div class="visit__board">${rows.map((r, i) => html`<div class="${cls("visit__line", r.me && "is-me", i > 0 && r.place > rows[i - 1].place + 1 && "is-after")}" data-key="${r.name}"><b>${r.place}</b><span>${surname(r.name)}</span><i>${r.place > 1 && `+${r.behind < 60 ? r.behind.toFixed(1) : formatMS(r.behind)}`}</i></div>`)}</div>`;
const rings = (shots: Glimpse["shots"], t: number): Html => html`<div class="visit__shots" role="img" aria-label="Shots">${shots.map((s) => html`<i class="${cls(s.at <= t && (s.hit ? "is-hit" : "is-miss"))}"></i>`)}</div>`;
function watching(st: Career, visit: Visit, lap: number, g: Glimpse, t: number, over: boolean): Html {
  const scout = st.staff.juniors, known = g.kind === "range" ? t >= g.shots[4].at + 0.4 : g.kind === "climb" ? t >= g.turn : t >= g.turn + 1.7, note = st.scouting.notes[g.name];
  return html`<div class="visit__top"><b>${visit.region}</b><button type="button" class="${cls("visit__btn", over && "is-main")}" data-act="${over ? "next" : "seen"}">${!over ? "Skip" : lap < LAPS ? "Next lap" : "After the race"}</button></div>
    <div class="visit__moment" data-key="${`moment ${lap}`}"><span>${lap === LAPS ? "Last lap" : `Lap ${lap}`}</span><b>${MOMENTS[g.kind]}</b>${g.stake && html`<p>${g.stake}</p>`}${board(known ? g.after : g.before)}</div>
    ${known && html`<div class="visit__says" data-key="${`says ${lap}`}">${scout && portrait(scout)}<div><div class="visit__who">${scout?.name ?? "Your scout"}</div>${g.says && html`<p>\u201c${g.says}\u201d</p>`}${markRow(note, g.kind)}${g.trait && traitChips([g.trait])}</div></div>`}
    <div class="visit__card" data-key="${`card ${lap}`}">${starFor(st, g.name)}
      <div class="visit__name"><b>${g.name}</b><span>${g.age}</span><div>${known ? g.fact : "\u00a0"}</div></div>${g.shots.length > 0 && rings(g.shots, t)}</div>`;
}
/** The race is over: whom to take aside, and for what. */
function aside(st: Career, visit: Visit, name: string | null): Html {
  const here = new Map(visit.starters.map((p) => [p.fullName, p])), first = [...visit.results.values()].filter((r) => r.rank === 1).map((r) => r.fullName);
  const all = unique([...visit.seen, ...st.scouting.starred.filter((n) => here.has(n)), ...first]).slice(0, 6), mate = name && mateFor(st, visit, name);
  return html`<div class="visit__after" data-key="aside"><section role="dialog" aria-label="After the race"><header class="visit__head"><div><span>${visit.region}</span><h2>After the race</h2></div><button type="button" class="visit__leave" data-act="leave">See the results</button></header>
    <h3>Who comes along to the range?</h3><div class="visit__people">${all.map((n) => { const p = here.get(n)!, r = visit.results.get(n)!; return card(st, { name: n, age: p.age!, gender: p.gender }, "aside", `${ordinal(r.rank)}, ${missed(r.misses_p + r.misses_s)}`, true, n === name); })}</div>
    <div class="${cls("visit__whom", !name && "is-shut")}"><h3>What do you want to see?</h3><div class="visit__tests">${(Object.keys(TESTS) as TestKind[]).filter((k) => k !== "duel" || !name || mate).map((k) => html`<button type="button" class="visit__test" data-act="test" data-value="${k}" ${!name && html`disabled`}><b>${TESTS[k][0]}${k === "duel" && mate ? ` ${surname(mate)}` : ""}</b><span>${TESTS[k][1]}</span></button>`)}</div></div></section></div>`;
}
const titleOf = ({ kind, mate }: Test) => `${TESTS[kind][0]}${mate ? ` ${surname(mate.name)}` : ""}`;
const testing = (test: Test, t: number): Html => { const { glimpse: g, mate } = test; return html`<div class="visit__top"><b>${titleOf(test)}</b><button type="button" class="visit__btn" data-act="seen">Skip</button></div>
  <div class="visit__card is-duel" data-key="test">${[{ name: g.name, shots: g.shots }, ...mate ? [mate] : []].map((x) => html`<div class="visit__shooter"><div class="visit__name"><b>${x.name}</b></div>${x.shots.length > 0 && rings(x.shots, t)}</div>`)}</div>`; };
function tested(st: Career, test: Test): Html {
  const { glimpse: g, verdict, story, learned } = test;
  const k = st.scouting.keen[g.name];
  return html`<div class="visit__after" data-key="tested"><section role="dialog" aria-label="${g.name}"><header class="visit__head"><div><span>${titleOf(test)}</span><h2>${g.name}</h2></div>${starFor(st, g.name)}</header>
    <div class="visit__talk">${person({ fullName: g.name, nation: st.nation, gender: g.gender }, "visit__face")}<div><p class="visit__verdict">${verdict}</p><p class="visit__judge">\u201c${g.says}\u201d</p>${markRow(st.scouting.notes[g.name], g.kind)}
      ${learned.map((t) => html`<div class="visit__learned">${traitChips([t])}<span class="visit__does">${TRAITS[t].does}</span></div>`)}</div></div>
    <div class="visit__word"><p>\u201c${worryOf(st, g.name)}\u201d</p><span>${story}</span></div>
    <footer>${canPromise(st, g.name) ? html`<button type="button" class="bm-btn bm-btn--ghost" data-act="promise" data-name="${g.name}">Promise a ${PROMISE}</button>` : k?.promised && html`<span class="visit__promised">${PROMISE} promised</span>`}<button type="button" class="bm-btn bm-btn--primary" data-act="leave">See the results</button></footer></section></div>`;
}
