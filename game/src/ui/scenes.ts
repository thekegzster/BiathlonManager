// The parts of the race screen that move by themselves: the map, the whole range and the finish
// line. The game says about twice a second where everyone is; in between they ski on.
import { flagFile } from "./theme.ts";
import { clamp, ordinal, range } from "../core/util.ts";
import { windLevel } from "../race/wind.ts";
import { MATS, type FinishRun } from "../race/live.ts";
import { cls, type Html, html } from "./html.ts";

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
let markers = new Map<string, Marker>(), mapFrame = 0, mapLast = 0, drawnAt = 0;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Points along the lap: asking the browser for each flag in each picture would take longer than all the rest. */
const STEPS = 600;
let lapLine: { d: string; points: Float32Array } | null = null, drawnFor: Element | null = null, drawnAs = "";
function alongLap(path: SVGPathElement): (part: number) => { x: number; y: number } {
  const d = path.getAttribute("d")!;
  if (lapLine?.d !== d) {
    const points = new Float32Array(2 * STEPS + 4), length = path.getTotalLength();
    for (let i = 0; i <= STEPS; i++) { const { x, y } = path.getPointAtLength(i / STEPS * length); points.set([x, y, x, y], 2 * i); }
    lapLine = { d, points };
  }
  const { points } = lapLine;
  return (part) => { const at = clamp(part, 0, 1) * STEPS, i = Math.floor(at), k = at - i; return { x: mix(points[2 * i], points[2 * i + 2], k), y: mix(points[2 * i + 1], points[2 * i + 3], k) }; };
}

function drawMap(): void {
  const box = byId("course_map"), path = box?.querySelector<SVGPathElement>("path.course-line");
  const W = box?.offsetWidth ?? 0, H = box?.offsetHeight ?? 0;
  if (!box || !W || !path?.getAttribute("d")) return;
  const small = H < 100, apart = small ? 0.8 : 3.5; // pixels from one line to the next: every flag stays on the track
  const lap = alongLap(path), sx = W / 700, sy = H / 230;
  // The range is the last stretch of the lap, a straight one
  const line = lap(1), from = lap(+box.dataset.range!).x, to = line.x;
  const signOf = () => box.querySelector<HTMLElement>(".course__range")!, middle = (from + to) / 2 * sx, as = [W, H, lapLine!.d, box.dataset.range, box.dataset.from, box.dataset.to].join();
  if (drawnFor !== box || drawnAs !== as) {
    [drawnFor, drawnAs] = [box, as];
    const set = (el: Element, values: Record<string, number>) => { for (const [k, v] of Object.entries(values)) el.setAttribute(k, String(v)); };
    set(box.querySelector(".course-range")!, { x1: from, x2: to, y1: line.y, y2: line.y });
    set(box.querySelector(".course-finish")!, { x1: to, x2: to, y1: line.y - 8, y2: line.y + 8 });
    const sign = signOf();
    sign.style.left = `${middle}px`;
    sign.style.top = `${line.y * sy + 9}px`;
    // The big climb
    const hill = Array.from({ length: 9 }, (_, i) => lap(+box.dataset.from! + (+box.dataset.to! - +box.dataset.from!) * i / 8)), peak = box.querySelector<HTMLElement>(".course__climb")!;
    box.querySelector(".course-climb")!.setAttribute("points", hill.map((p) => `${p.x},${p.y}`).join(" "));
    peak.style.left = `${hill[4].x * sx}px`;
    peak.style.top = `${hill[4].y * sy + 7}px`;
  }
  const taken = small ? [] : [{ x: middle, y: signOf().offsetTop + 8, w: 20, h: 8 }];
  if (!small) for (const el of box.querySelectorAll<HTMLElement>(".course__lap")) taken.push({ x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2, w: el.offsetWidth / 2, h: el.offsetHeight / 2 });
  const list = [...markers.values()].sort((a, b) => Number(b.own) - Number(a.own) || Number(a.minor) - Number(b.minor) || (a.id < b.id ? -1 : 1));
  for (const m of list) {
    const p = lap(m.x % 1);
    m.px = p.x * sx;
    m.py = p.y * sy;
    if (m.side) { // a big field skis side by side
      const q = lap((m.x + 0.002) % 1), dx = (q.x - p.x) * sx, dy = (q.y - p.y) * sy, d = Math.hypot(dx, dy) || 1;
      m.px -= dy / d * apart * m.side;
      m.py += dx / d * apart * m.side;
    }
    m.el.style.transform = `translate(${m.px}px,${m.py}px)`;
    taken.push({ x: m.px, y: m.py, w: 12, h: 8 });
  }
  if (small) return; // the names are not shown there
  // Read all sizes first: that is quick, while changing and reading by turns is not
  const widths = new Map(list.map((m) => [m, m.label ? m.tag.offsetWidth / 2 + 2 : 0])), h = 10;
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
  // On the small one nothing moves by more than a pixel in that time
  if (!moving || time - drawnAt > 60 || (byId("course_map")?.offsetHeight ?? 0) >= 100) { drawMap(); drawnAt = time; }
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
    const looks = cls("map-marker", f.own && "is-own", f.small && "is-small", f.foe && "is-foe");
    if (m.el.className !== looks) m.el.className = looks;
    if (m.el.dataset.name !== f.who) Object.assign(m.el.dataset, { do: "view_athlete", name: f.who });
    if (m.tag.textContent !== f.label) m.tag.textContent = f.label;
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

// ---- The whole range and the finish line --------------------------------------

/** Both are filmed from beside them; without a picture the boards are still there. */
const post = (screen: "range" | "finish", title: string, top: Html | false, more: Html): Html => html`<div class="post-screen is-${screen}" id="${screen}_screen"><div class="post-screen__view" id="post_view" data-own></div>
  <div class="post-screen__top post-cover"><b>${title}</b>${top}</div><button type="button" class="bm-btn bm-btn--sm post-screen__close" data-do="race_over" data-screen="${screen}">Close</button>${more}</div>`;

export interface MatNow {
  mat: number;
  who: string;
  name: string;
  nation: string;
  own: boolean;
  prone: boolean;
  dots: string[];
  /** Spare rounds left; null outside of relays. */
  spares: number | null;
  place: string;
}
export function rangeScreen(title: string, wind: Html, mats: MatNow[], standings: Html | false): Html {
  const on = new Map(mats.map((m) => [m.mat, m]));
  return post("range", title, wind, html`<div class="lanes post-cover">${range(MATS, 1).map((i) => {
    const m = on.get(i);
    return m ? html`<div class="${cls("lane is-taken", m.own && "is-own")}" role="button" tabindex="0" data-do="view_athlete" data-name="${m.who}" title="${m.who}"><div class="lane__top"><i>${i}</i><img alt="" src="${flagFile(m.nation)}"><em>${m.place || (m.prone ? "P" : "S")}</em></div><div class="lane__name">${m.name}</div>
      <div class="lane__dots">${m.dots.map((d) => html`<span class="${d}"></span>`)}</div>${m.spares !== null && html`<div class="lane__spares">${range(3).map((k) => html`<i class="${cls("spare", k < m.spares! && "is-left")}"></i>`)}</div>`}</div>`
      : html`<div class="lane"><div class="lane__top"><i>${i}</i></div></div>`;
  })}</div>${standings}`);
}

export const finishScreen = (title: string, board: Html): Html => post("finish", title, false, html`<div class="line-next post-cover" id="line_next" data-own></div><div class="finish-board post-cover">${board}</div>`);

/** Whoever comes to the line, with the clock running, and for a moment how it went. */
let runs: FinishRun[] = [], lineFrame = 0, seen = 0, clockOf = (): number => 0, onHome = (): void => {};
const clockText = (t: number) => { const x = Math.max(0, Math.round(10 * t)) / 10, m = Math.floor(x / 60); return `${m}:${(x - 60 * m).toFixed(1).padStart(4, "0")}`; };
function lineStep(): void {
  const box = byId("line_next");
  lineFrame = box ? requestAnimationFrame(lineStep) : 0;
  if (!box) return;
  const t = clockOf(), home = runs.findLast((r) => r.fin <= t && r.fin > t - 4), coming = runs.find((r) => r.fin > t && r.fin < t + 22), r = home && !(coming && coming.fin < t + 1.5) ? home : coming, done = !!r && r.fin <= t;
  // Everybody who is over the line also goes on the board
  const over = runs.filter((o) => o.fin <= t).length;
  if (over !== seen) { seen = over; onHome(); }
  box.classList.toggle("is-on", !!r);
  if (!r) return;
  if (box.dataset.id !== r.id) {
    box.dataset.id = r.id;
    box.innerHTML = '<img alt=""><div><b></b><span></span></div><strong></strong>';
    box.querySelector("img")!.src = flagFile(r.nation);
    box.querySelector("b")!.textContent = r.name;
  }
  // The best before them, at the same line
  const best = Math.min(...runs.filter((o) => o.stop === r.stop && o.fin < r.fin).map((o) => o.time)), gap = r.time - best, by = Math.abs(gap) < 60 ? Math.abs(gap).toFixed(1) : clockText(Math.abs(gap));
  box.classList.toggle("is-first", done && r.place === 1);
  box.querySelector("span")!.textContent = done ? r.place === 1 ? "In the lead" : `${ordinal(r.place)}, +${by}` : Number.isFinite(best) ? `Best time ${clockText(best)}` : "";
  box.querySelector("strong")!.textContent = clockText(done ? r.time : r.time - (r.fin - t));
}
export function updateLine(all: FinishRun[], clock: () => number, home: () => void): void {
  [runs, clockOf, onHome] = [all, clock, home];
  if (!lineFrame) lineFrame = requestAnimationFrame(lineStep);
}
