// The parts of the race screen that move by themselves: the map, the whole range and the finish
// line. The game says about twice a second where everyone is; in between they ski on.
import { flagColors, flagFile } from "./theme.ts";
import { clamp } from "../core/util.ts";
import { windLevel } from "../race/wind.ts";
import { MATS, type FinishRun } from "../race/live.ts";
import { cls, type Html, html } from "./html.ts";
import { range } from "../core/util.ts";

export const TICK_MS = 500;
const byId = (id: string) => document.getElementById(id);

// ---- The map -----------------------------------------------------------------

/** A flag on the map. Positions run from 0 (start) to 1 (a full lap). */
export interface MapFlag {
  id: string;
  who: string;
  nation: string;
  x: number;
  own: boolean;
  /** Which line it skis on in a big field. */
  side: number;
  small: boolean;
  /** Its label can be left out when there is no room. */
  /** The rival of one of the player's athletes. */
  foe: boolean;
  minor: boolean;
  label: string;
}
interface Marker extends MapFlag {
  el: HTMLElement;
  tag: HTMLElement;
  goal: number;
  speed: number;
  spot: number;
  px: number;
  py: number;
}
export const courseMap = (lap: string, snow: { level: number; wind: number }, rangeAt: number, [climbFrom, climbTo]: number[], key: string): Html => html`<div class="course" id="course_map" data-range="${rangeAt}" data-from="${climbFrom}" data-to="${climbTo}" data-key="${key}"><div class="course__lap">${lap}</div>
  <svg viewBox="0 0 700 230" preserveAspectRatio="none"><path class="course-line" data-own></path><polyline class="course-climb" data-own></polyline><line class="course-range" data-own></line><line class="course-finish" data-own></line></svg>
  <div class="course__range" data-own>Range</div><div class="course__climb" data-own>\u25b2</div><div class="${snow.level >= 0.3 && cls("course__snow", snow.level >= 1.5 && "is-heavy", windLevel(snow.wind) !== "Calm" && (snow.wind > 0 ? "is-right" : "is-left"))}"></div><div class="course__flags" data-own></div></div>`;

// Where a name tag may sit around its flag, nearest first
const SPOTS = [0, 1, -1, 2, -2].flatMap((col) => [1, 2, 3, 4, 5].flatMap((row): [number, number][] => [[col * 58, -21 * row], [col * 58, 21 * row]])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
let markers = new Map<string, Marker>(), mapFrame = 0, mapLast = 0;

function drawMap(): void {
  const box = byId("course_map"), path = box?.querySelector<SVGPathElement>("path.course-line");
  if (!box || !box.offsetWidth || !path?.getAttribute("d")) return;
  const apart = box.offsetHeight < 100 ? 0.8 : 3.5; // pixels from one line to the next: every flag stays on the track
  const length = path.getTotalLength(), sx = box.offsetWidth / 700, sy = box.offsetHeight / 230;
  // The range is the last stretch of the lap, a straight one
  const line = path.getPointAtLength(length), from = path.getPointAtLength(+box.dataset.range! * length).x, to = line.x;
  const set = (el: Element, values: Record<string, number>) => { for (const [k, v] of Object.entries(values)) el.setAttribute(k, String(v)); };
  set(box.querySelector(".course-range")!, { x1: from, x2: to, y1: line.y, y2: line.y });
  set(box.querySelector(".course-finish")!, { x1: to, x2: to, y1: line.y - 8, y2: line.y + 8 });
  const sign = box.querySelector<HTMLElement>(".course__range")!, middle = (from + to) / 2 * sx;
  sign.style.left = `${middle}px`;
  sign.style.top = `${line.y * sy + 9}px`;
  // The big climb
  const hill = Array.from({ length: 9 }, (_, i) => path.getPointAtLength((+box.dataset.from! + (+box.dataset.to! - +box.dataset.from!) * i / 8) * length)), peak = box.querySelector<HTMLElement>(".course__climb")!;
  box.querySelector(".course-climb")!.setAttribute("points", hill.map((p) => `${p.x},${p.y}`).join(" "));
  peak.style.left = `${hill[4].x * sx}px`;
  peak.style.top = `${hill[4].y * sy + 7}px`;
  const taken = [{ x: middle, y: sign.offsetTop + 8, w: 20, h: 8 }];
  for (const el of box.querySelectorAll<HTMLElement>(".course__lap")) taken.push({ x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2, w: el.offsetWidth / 2, h: el.offsetHeight / 2 });
  const list = [...markers.values()].sort((a, b) => Number(b.own) - Number(a.own) || Number(a.minor) - Number(b.minor) || (a.id < b.id ? -1 : 1));
  for (const m of list) {
    const p = path.getPointAtLength(m.x % 1 * length);
    m.px = p.x * sx;
    m.py = p.y * sy;
    if (m.side) { // a big field skis side by side
      const q = path.getPointAtLength((m.x + 0.002) % 1 * length), dx = (q.x - p.x) * sx, dy = (q.y - p.y) * sy, d = Math.hypot(dx, dy) || 1;
      m.px -= dy / d * apart * m.side;
      m.py += dx / d * apart * m.side;
    }
    m.el.style.transform = `translate(${m.px}px,${m.py}px)`;
    taken.push({ x: m.px, y: m.py, w: 12, h: 8 });
  }
  // Read all sizes first: that is quick, while changing and reading by turns is not
  const widths = new Map(list.map((m) => [m, m.label ? m.tag.offsetWidth / 2 + 2 : 0])), W = box.offsetWidth, H = box.offsetHeight, h = 10;
  for (const m of list) {
    if (!m.label) { m.tag.style.visibility = "hidden"; continue; }
    const w = widths.get(m)!, at = (i: number) => ({ x: clamp(m.px + SPOTS[i][0], w, W - w), y: clamp(m.py + SPOTS[i][1], h, H - h), w, h });
    const free = (r: typeof taken[number]) => taken.every((o) => Math.abs(o.x - r.x) >= o.w + r.w || Math.abs(o.y - r.y) >= o.h + r.h);
    // Stay put while there is room, otherwise take the nearest free spot
    let room = free(at(m.spot));
    if (!room) {
      const spot = SPOTS.findIndex((_, i) => free(at(i)));
      room = spot >= 0;
      if (room) m.spot = spot;
    }
    // In a crowd, plain numbers that would end up far from their flag are left out
    const crowded = !m.own && !room || m.minor && !m.own && Math.abs(SPOTS[m.spot][0]) + Math.abs(SPOTS[m.spot][1]) > 45;
    m.tag.style.visibility = crowded ? "hidden" : "visible";
    if (crowded) continue;
    const r = at(m.spot);
    taken.push(r);
    m.tag.style.transform = `translate(-50%, -50%) translate(${r.x - m.px}px,${r.y - m.py}px)`;
  }
}
function mapStep(time: number): void {
  const dt = Math.min(100, time - mapLast);
  let moving = false;
  mapLast = time;
  for (const m of markers.values()) {
    if (m.x >= m.goal) continue;
    m.x = Math.min(m.goal, m.x + m.speed * dt);
    moving = true;
  }
  drawMap();
  mapFrame = moving ? requestAnimationFrame(mapStep) : 0;
}
export function updateMap(path: string, flags: MapFlag[]): void {
  const box = byId("course_map");
  if (!box) return;
  const line = box.querySelector("path.course-line")!, holder = box.querySelector(".course__flags")!;
  if (line.getAttribute("d") !== path) line.setAttribute("d", path);
  if (!holder.childElementCount) markers = new Map(); // the screen was built anew
  const seen = new Set<string>();
  for (const f of flags) {
    if (!Number.isFinite(f.x)) continue; // one bad position would stop the whole map
    seen.add(f.id);
    let m = markers.get(f.id);
    if (!m) {
      const el = document.createElement("div");
      el.className = "map-marker";
      el.innerHTML = '<img alt=""><span></span>';
      el.querySelector("img")!.src = flagFile(f.nation);
      holder.append(el);
      m = { ...f, el, tag: el.querySelector("span")!, goal: f.x, speed: 0, spot: 0, px: 0, py: 0 };
      markers.set(f.id, m);
    }
    const { x } = m;
    Object.assign(m, f, { x });
    m.el.className = cls("map-marker", f.own && "is-own", f.small && "is-small", f.foe && "is-foe");
    m.el.dataset.do = "view_athlete";
    m.el.dataset.name = f.who;
    m.tag.textContent = f.label;
    let goal = Math.floor(x) + f.x;
    if (goal < x - 0.3) goal++; // on to the next lap
    if (goal < x || goal - x > 0.4) m.x = goal; // jumped in time
    m.goal = goal;
    m.speed = (goal - m.x) / (TICK_MS + 50);
  }
  for (const [id, m] of markers) if (!seen.has(id)) { m.el.remove(); markers.delete(id); }
  if (!mapFrame) {
    mapLast = performance.now();
    mapFrame = requestAnimationFrame(mapStep);
  }
}
addEventListener("resize", drawMap);

// ---- The whole range ---------------------------------------------------------

export interface MatNow {
  mat: number;
  key: string;
  who: string;
  name: string;
  nation: string;
  own: boolean;
  stance: "prone" | "stand";
  bib: string;
  dots: string[];
  /** Spare rounds left; null outside of relays. */
  spares: number | null;
  place: string;
}
const shooter = (stance: string, rifle: string, [x, y]: [number, number], arms: string, body: string, legs: string) => html`<svg class="shooter shooter--${stance}" viewBox="0 0 40 64" aria-hidden="true"><path class="shooter__limb" d="${legs}"/>
  ${stance === "prone" && html`<path class="shooter__limb" d="${arms}"/>`}<path class="shooter__body" d="${body}"/>${stance === "stand" && html`<path class="shooter__limb" d="${arms}"/>`}<path class="shooter__rifle" d="${rifle}"/><circle cx="${x}" cy="${y}" r="4.5"/></svg>`;
// Seen from behind: standing with the left side to the target, and lying with the legs apart
const STANDING = shooter("stand", "M23 1 L22 20", [18.5, 12.5], "M19 24 L25 32 L23 16", "M14 21 Q19 17 22 22 Q24 30 23 40 L16 40 Q17 30 14 21 Z", "M18 39 L17 60 L22 60 M21 39 L23 54 L28 54");
const PRONE = shooter("prone", "M23 3 V17", [20, 18], "M13 28 L9 22 L16 17 M27 28 L31 23 L25 18", "M12 27 Q20 22 28 27 L25 44 L15 44 Z", "M17 44 L13 61 M23 44 L28 61");
const NO_DOTS = ["dot", "dot", "dot", "dot", "dot"];

export function rangeScreen(title: string, wind: Html, mats: MatNow[]): Html {
  const on = new Map(mats.map((m) => [m.mat, m]));
  const mat = (i: number) => {
    const m = on.get(i);
    return html`<div class="${m ? cls("mat is-taken", `is-${m.stance}`, m.own && "is-own", m.bib) : "mat"}" ${m && html`data-do="view_athlete" data-name="${m.who}"`}><div class="mat__number">${i}</div><div class="mat__name">${m?.name}</div>
      <div class="mat__board">${(m?.dots ?? NO_DOTS).map((d) => html`<span class="${d}"></span>`)}</div><div class="mat__spares">${m && m.spares !== null && range(3).map((k) => html`<i class="${cls("spare", k < m.spares! && "is-left")}"></i>`)}</div>
      <div class="mat__lane"></div><div class="mat__place">${STANDING}${PRONE}</div><div class="mat__mat"><img alt="" src="${m ? flagFile(m.nation) : ""}"><span class="mat__rank">${m?.place}</span></div></div>`;
  };
  const half = MATS / 2;
  return html`<div class="range-screen" id="range_screen"><svg class="svg-defs" width="0" height="0" aria-hidden="true"><linearGradient id="bib_both"><stop offset="50%" stop-color="#facc15"/><stop offset="50%" stop-color="#dc2626"/></linearGradient></svg>
    <div class="range-screen__top"><span class="range-screen__title">${title}</span>${wind}<button type="button" class="bm-btn bm-btn--sm range-screen__close" data-do="race_over" data-screen="range">Close</button></div>
    <div class="range-screen__bank">${range(half, 1).map(mat)}</div><div class="range-screen__bank">${range(half, half + 1).map(mat)}</div></div>`;
}

// ---- The finish line ---------------------------------------------------------

const LINE = 0.8, VIEW = 120, SPEED = 7.5; // where the line is, metres in view, metres a second
const AHEAD = 40, AFTER = 10; // seconds around the line in which an athlete is drawn
type Runner = FinishRun & { bib: string };
let runs = new Map<string, Runner & { el: HTMLElement }>(), clock: number | null = null, goal = 0, rate = 0, lineLast = 0, lineFrame = 0;

const SKIER = `<svg class="skier" viewBox="0 0 100 84" aria-hidden="true"><path class="skier__ski" d="M14 80 H80 Q88 80 91 74"/><g class="skier__leg skier__leg--back"><path d="M42 48 L48 62 L36 78"/></g>
  <g class="skier__leg skier__leg--front"><path d="M42 48 L56 60 L52 78"/></g><g class="skier__upper"><path class="skier__rifle" d="M31 48 L43 12"/><path class="skier__bib" d="M35 45 L47 20 Q56 17 61 25 L49 51 Q40 53 35 45 Z"/>
  <circle class="skier__head" cx="64" cy="15" r="7"/><path class="skier__hat" d="M56.5 14 Q58 6 65 7 Q71 8 71 13 Z"/><g class="skier__arm"><path class="skier__pole" d="M72 38 L50 80"/><path d="M55 26 L62 38 L72 37"/></g></g></svg>`;
const any = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

/** Rows of people, and flags of the country the race is in. `home`: the player's; more flags, and coats in its colours. */
export function crowd(country: string, home: boolean): Html {
  if (!country) return html``;
  const coats = ["#33415a", "#4a3b4d", "#2f4a4c", "#5a4a3c", "#3d4663", "#59404a", "#6a7384", "#27344a", ...home ? [...flagColors(country), ...flagColors(country)].map((c) => `color-mix(in srgb, ${c} 72%, #1c2636)`) : []], skin = ["#e3c1a4", "#cfa685", "#a97c5b", "#ecd0b8", "#7d5a42"], hats = ["#c9d2dd", "#7e8ca3", "#a34b4b", "#3f5f86", "#d8c27a", "#39465c"];
  const rows = range(4).map((row) => {
    const groups: Html[][] = [[], [], [], []];
    for (let i = 0; i < 46; i++) {
      const x = i * 22 + row % 2 * 11 + Math.random() * 6 - 3, y = 24 + row * 27 + Math.random() * 5;
      any(groups).push(html`<path fill="${any(coats)}" d="M${x - 9} ${y + 44} V${y + 17} Q${x} ${y + 5} ${x + 9} ${y + 17} V${y + 44} Z"/><circle fill="${any(skin)}" cx="${x}" cy="${y}" r="6"/><path fill="${any(hats)}" d="M${x - 6.5} ${y - 0.5} Q${x} ${y - 13} ${x + 6.5} ${y - 0.5} Z"/>`);
    }
    return groups.map((g, k) => html`<g class="fans fans--${k}">${g}</g>`);
  });
  const many = home ? 34 : 15, flags = range(many).map((f) => html`<div class="crowd-flag" style="left:${2 + f * 97 / many + Math.random() * 3}%;bottom:${18 + Math.random() * 50}%;--beat:${-Math.random() * 2}s;--size:${26 + Math.random() * 14}px"><img alt="" src="${flagFile(country)}"></div>`);
  return html`<svg viewBox="0 0 1000 150" preserveAspectRatio="xMidYMax slice">${rows}</svg>${flags}`;
}
export const finishScreen = (title: string, people: Html, board: Html): Html => html`<div class="finish-screen" id="finish_screen">
  <div class="range-screen__top"><span class="range-screen__title">${title}</span><button type="button" class="bm-btn bm-btn--sm range-screen__close" data-do="race_over" data-screen="finish">Close</button></div>
  <div class="finish-screen__body"><div class="finish-scene" id="finish_scene" data-own><div class="finish-crowd" aria-hidden="true">${people}</div><div class="finish-fence" aria-hidden="true"></div>
    <div class="finish-track">${range(3).map(() => html`<div class="finish-lane"></div>`)}<div class="finish-line"></div><div class="finish-gate"><span>FINISH</span></div></div></div><div class="finish-board">${board}</div></div></div>`;

function drawLine(): void {
  const box = byId("finish_scene");
  if (!box || clock === null) return;
  const width = box.offsetWidth, taken: { lane: number; x: number }[] = [];
  let near = false;
  for (const r of [...runs.values()].sort((a, b) => a.fin - b.fin)) {
    const left = r.fin - clock;
    // Over the line they stand up and glide out
    const metres = left > 0 ? -left * SPEED * r.speed : SPEED * r.speed * (-0.5 * left + 1 - Math.exp(left / 2));
    const x = (LINE + metres / VIEW) * width, shown = x > -60 && left > -8;
    r.el.style.display = shown ? "" : "none";
    if (!shown) continue;
    if (left < 9 && left > -2) near = true;
    r.el.style.transform = `translateX(${x}px)`;
    r.el.style.opacity = String(left < -6 ? (8 + left) / 2 : 1);
    r.el.classList.toggle("is-home", left <= 0);
    r.el.querySelector("b")!.textContent = left <= 0 ? String(r.place) : "";
    // Names of those in the same lane do not lie over each other
    const hides = taken.some((o) => o.lane === r.lane && Math.abs(o.x - x) < 90);
    r.el.querySelector<HTMLElement>(".finisher__tag")!.style.visibility = hides ? "hidden" : "";
    if (!hides) taken.push({ lane: r.lane, x });
  }
  box.classList.toggle("is-cheering", near);
}
function lineStep(time: number): void {
  const dt = Math.min(100, time - lineLast);
  lineLast = time;
  clock = Math.min(goal, clock! + rate * dt);
  drawLine();
  const moving = clock < goal;
  byId("finish_scene")?.classList.toggle("is-still", !moving);
  lineFrame = moving ? requestAnimationFrame(lineStep) : 0;
}
export function updateLine(all: Runner[], t: number): void {
  const track = document.querySelector("#finish_scene .finish-track");
  if (!track) { runs = new Map(); clock = null; return; }
  if (!track.querySelector(".finisher")) runs = new Map();
  const near = all.filter((r) => r.fin > t - AFTER && r.fin < t + AHEAD);
  for (const r of near) {
    const old = runs.get(r.id);
    if (old) { Object.assign(old, r); continue; }
    const el = document.createElement("div");
    el.className = cls("finisher", `lane-${r.lane}`, r.own && "is-own", r.bib);
    el.dataset.do = "view_athlete";
    el.dataset.name = r.who;
    el.innerHTML = `<div class="finisher__tag"><b></b><img alt=""><span></span></div>${SKIER}`;
    el.querySelector("img")!.src = flagFile(r.nation);
    el.querySelector("span")!.textContent = r.name;
    el.querySelector("svg")!.style.setProperty("--beat", `${-Math.random()}s`);
    track.append(el);
    runs.set(r.id, { ...r, el });
  }
  for (const [id, r] of runs) if (!near.some((x) => x.id === id)) { r.el.remove(); runs.delete(id); }
  if (clock === null || t < clock || t - clock > 40) clock = t;
  goal = t;
  rate = (goal - clock) / (TICK_MS + 50);
  if (!lineFrame) {
    lineLast = performance.now();
    lineFrame = requestAnimationFrame(lineStep);
  }
}
