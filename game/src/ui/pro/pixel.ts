// The small screen of Pro Biathlete: a canvas of big pixels, its own lettering, and buttons that are
// drawn anew in every frame. Whatever can be clicked says so while it is drawn.
import { sortBy } from "../../core/util.ts";

const LEAST = [480, 270];
export const small = document.createElement("canvas");
export const g = small.getContext("2d", { willReadFrequently: false })!;
export const size = { w: LEAST[0], h: LEAST[1] };
let big: HTMLCanvasElement | null = null;

export function fit(canvas: HTMLCanvasElement): void {
  big = canvas;
  const w = Math.max(320, innerWidth), h = Math.max(240, innerHeight), scale = Math.min(w / LEAST[0], h / LEAST[1]), up = Math.ceil(scale * (devicePixelRatio || 1));
  size.w = Math.round(w / scale);
  size.h = Math.round(h / scale);
  if (small.width !== size.w || small.height !== size.h) { small.width = size.w; small.height = size.h; }
  g.imageSmoothingEnabled = false;
  if (canvas.width !== size.w * up || canvas.height !== size.h * up) { canvas.width = size.w * up; canvas.height = size.h * up; }
}
export function show(): void {
  if (!big) return;
  const c = big.getContext("2d")!;
  c.imageSmoothingEnabled = false;
  c.drawImage(small, 0, 0, big.width, big.height);
}

// ---- Shapes ------------------------------------------------------------------

export const INK = "#1b1530", PAPER = "#fff6dc", GOLD = "#ffcf3f", RED = "#e8434f", GREEN = "#5ec95b", BLUE = "#3d7be0", DIM = "#a49ab8";
export function rect(x: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
/** Every other pixel, like shade on old consoles. */
const patterns = new Map<string, CanvasPattern>();
export function dither(x: number, y: number, w: number, h: number, color: string): void {
  let p = patterns.get(color);
  if (!p) {
    const c = document.createElement("canvas"), d = c.getContext("2d")!;
    c.width = c.height = 2;
    d.fillStyle = color;
    d.fillRect(0, 0, 1, 1);
    d.fillRect(1, 1, 1, 1);
    patterns.set(color, p = g.createPattern(c, "repeat")!);
  }
  g.fillStyle = p;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
/** A window as in the old games: dark frame, light edge, two tones. */
export function panel(x: number, y: number, w: number, h: number, fill = "#2f2a5c", edge = "#8f86d8"): void {
  [x, y, w, h] = [x, y, w, h].map(Math.round);
  rect(x + 1, y, w - 2, h, INK);
  rect(x, y + 1, w, h - 2, INK);
  rect(x + 1, y + 1, w - 2, h - 2, edge);
  rect(x + 2, y + 2, w - 4, h - 4, fill);
  rect(x + 2, y + h - 3, w - 4, 1, "rgba(0,0,0,.25)");
}

// ---- Letters -----------------------------------------------------------------

const FONT = "0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0008070300 001C224100 0041221C00 2A1C7F1C2A 08083E0808 0080703000 0808080808 0000606000 2010080402 3E5149453E 00427F4000 7249494946 2141494D33 1814127F10 2745454539 3C4A494931 4121110907 3649494936 464949291E 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3E415D594E 7C1211127C 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E41415173 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F021C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 2649494932 03017F0103 3F4040403F 1F2040201F 3F4038403F 6314081463 0304780403 6159494D43 007F414141 0204081020 004141417F 0402010204 4040404040 0003070800 2054547840 7F28444438 3844444428 384444287F 3854545418 00087E0902 18A4A49C78 7F08040478 00447D4000 2040403D00 7F10284400 00417F4000 7C04780478 7C08040478 3844444438 FC18242418 18242418FC 7C08040408 4854545424 04043F4424 3C4040207C 1C2040201C 3C4030403C 4428102844 4C9090907C 4464544C44"
  .split(" ").map((x) => x.match(/../g)!.map((b) => parseInt(b, 16))).map((columns, i) => {
    if (i === 0) return [0, 0, 0];
    let from = 0, to = 5;
    while (from < 4 && !columns[from]) from++;
    while (to > from + 1 && !columns[to - 1]) to--;
    return columns.slice(from, to);
  });
const plain = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[øØæÆłŁßđð–—’…]/g, (c) => ({ ø: "o", Ø: "O", æ: "ae", Æ: "Ae", ł: "l", Ł: "L", ß: "ss", đ: "d", ð: "d", "–": "-", "—": "-", "’": "'", "…": "..." })[c]!);
const glyph = (c: string): number[] => FONT[c.charCodeAt(0) - 32] ?? FONT[31];
export const widthOf = (s: string, scale = 1): number => (plain(s).split("").reduce((sum, c) => sum + glyph(c).length + 1, 0) - 1) * scale;

const written = new Map<string, HTMLCanvasElement>();
function write(s: string, color: string, scale: number, edge: string | null, second: string | null): HTMLCanvasElement {
  const key = `${s}|${color}|${scale}|${edge}|${second}`, old = written.get(key);
  if (old) return old;
  if (written.size > 900) written.clear();
  const c = document.createElement("canvas"), d = c.getContext("2d")!, t = plain(s), pad = edge ? 1 : 0;
  c.width = Math.max(1, widthOf(s, scale) + 2 * pad);
  c.height = 8 * scale + 2 * pad;
  const dots: [number, number][] = [];
  let x = 0;
  for (const ch of t) {
    for (const column of glyph(ch)) { for (let y = 0; y < 8; y++) if (column >> y & 1) dots.push([x, y]); x++; }
    x++;
  }
  if (edge) {
    d.fillStyle = edge;
    for (const [a, b] of dots) d.fillRect(a * scale, b * scale, scale + 2, scale + 2);
  }
  for (const [a, b] of dots) {
    d.fillStyle = second && b > 3 ? second : color;
    d.fillRect(a * scale + pad, b * scale + pad, scale, scale);
  }
  written.set(key, c);
  return c;
}
export interface TextStyle { scale?: number; align?: "left" | "center" | "right"; edge?: string | null; second?: string; max?: number }
export function text(s: string, x: number, y: number, color = PAPER, { scale = 1, align = "left", edge = null, second, max }: TextStyle = {}): number {
  if (max && widthOf(s, scale) > max) {
    let n = s.length - 1;
    while (n > 1 && widthOf(`${s.slice(0, n)}.`, scale) > max) n--;
    s = `${s.slice(0, n).trimEnd()}.`;
  }
  const c = write(s, color, scale, edge, second ?? null), w = c.width;
  g.drawImage(c, Math.round(align === "center" ? x - w / 2 : align === "right" ? x - w : x), Math.round(y - (edge ? 1 : 0)));
  return w;
}
export function wrap(s: string, width: number, scale = 1): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of s.split(" ")) {
    const more = line ? `${line} ${word}` : word;
    if (line && widthOf(more, scale) > width) { out.push(line); line = word; } else line = more;
  }
  if (line) out.push(line);
  return out;
}
/** Several lines; says where the next would go. */
export function para(s: string, x: number, y: number, width: number, color = PAPER, style: TextStyle = {}): number {
  for (const line of wrap(s, width, style.scale)) { text(line, x, y, color, style); y += 10 * (style.scale ?? 1); }
  return y;
}

// ---- What can be clicked -----------------------------------------------------

interface Spot { id: string; x: number; y: number; w: number; h: number; go?: () => void; key?: string }
let spots: Spot[] = [], ready: Spot[] = [], hot: string | null = null, byKeys = false, scrollBy = 0;
/** Somebody is writing: letters go there. */
export const typing = { into: null as ((key: string) => void) | null };
export const mouse = { x: -1, y: -1 };
export function begin(): void { spots = []; }
export function end(): void {
  ready = spots;
  scrollBy = 0;
  if (hot && !ready.some((s) => s.id === hot)) { hot = null; if (byKeys) hot = ready.find((s) => s.go)?.id ?? null; }
}
/** Nothing that was drawn before this can be clicked: something is on top of it. */
export const cover = (): void => { spots = []; };
/** A place that can be clicked, or at least looked at. True while the mouse or the arrows are on it. */
export function spot(id: string, x: number, y: number, w: number, h: number, go?: () => void, key?: string): boolean {
  spots.push({ id, x, y, w, h, go, key });
  return hot === id;
}
export const scrolled = (): number => scrollBy;
let sound: (what: "move" | "press") => void = () => {};
export const onSound = (f: typeof sound): void => { sound = f; };
const find = (x: number, y: number) => ready.findLast((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
function heat(id: string | null): void {
  if (id !== hot && id && ready.find((s) => s.id === id)?.go) sound("move");
  hot = id;
}
export function hear(canvas: HTMLCanvasElement): void {
  const at = (e: MouseEvent) => { const r = canvas.getBoundingClientRect(); mouse.x = (e.clientX - r.left) / r.width * size.w; mouse.y = (e.clientY - r.top) / r.height * size.h; };
  canvas.addEventListener("pointermove", (e) => { at(e); byKeys = false; heat(find(mouse.x, mouse.y)?.id ?? null); canvas.style.cursor = find(mouse.x, mouse.y)?.go ? "pointer" : "default"; });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    at(e);
    const s = find(mouse.x, mouse.y);
    typing.into = null;
    if (s?.go) { heat(s.id); sound("press"); s.go(); }
  });
  canvas.addEventListener("wheel", (e) => { scrollBy += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
}
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
/** True when the key meant something. */
export function key(e: KeyboardEvent): boolean {
  if (typing.into && (e.key.length === 1 || e.key === "Backspace")) { typing.into(e.key); return true; }
  if (typing.into && e.key === "Enter") { typing.into = null; return true; }
  const short = ready.findLast((s) => s.key && s.go && s.key === (e.key === " " ? "Space" : e.key));
  if (short) { if (!e.repeat) { sound("press"); short.go!(); } return true; }
  const way = ARROWS[e.key], here = ready.find((s) => s.id === hot);
  if (way) {
    byKeys = true;
    const all = ready.filter((s) => s.go && s !== here);
    if (!here) heat(all[0]?.id ?? null);
    else {
      const from = [here.x + here.w / 2, here.y + here.h / 2], next = sortBy(all.map((s) => { const d = [s.x + s.w / 2 - from[0], s.y + s.h / 2 - from[1]], along = d[0] * way[0] + d[1] * way[1], aside = Math.abs(d[0] * way[1]) + Math.abs(d[1] * way[0]); return { s, along, far: along + 2.2 * aside }; }).filter((x) => x.along > 3), (x) => x.far)[0];
      if (next) heat(next.s.id);
    }
    return true;
  }
  if ((e.key === "Enter" || e.key === " ") && here?.go) { if (!e.repeat) { sound("press"); here.go(); } return true; }
  return false;
}
export interface ButtonStyle { key?: string; color?: string; off?: boolean; scale?: number; small?: boolean }
/** A chunky button that sinks in. */
export function button(id: string, label: string, x: number, y: number, w: number, go: () => void, { key, color = "#e2573d", off = false, small = false }: ButtonStyle = {}): boolean {
  const h = small ? 15 : 20, on = spot(id, x, y, w, h + 2, off ? undefined : go, off ? undefined : key), fill = off ? "#6b6580" : on ? GOLD : color;
  rect(x + 1, y + 2, w - 2, h + 1, INK);
  rect(x, y + 3, w, h - 1, INK);
  const d = on ? 1 : 0;
  rect(x + 1, y + d, w - 2, h, INK);
  rect(x, y + 1 + d, w, h - 2, INK);
  rect(x + 1, y + 1 + d, w - 2, h - 2, fill);
  rect(x + 1, y + 1 + d, w - 2, 1, "rgba(255,255,255,.45)");
  rect(x + 1, y + h - 3 + d, w - 2, 2, "rgba(0,0,0,.22)");
  text(label, x + w / 2, y + Math.floor((h - 7) / 2) + d, on && !off ? INK : off ? "#b8b2c8" : "#fff", { align: "center", max: w - 6 });
  return on;
}
