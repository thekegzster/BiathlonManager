// A full-screen scene that is drawn many times a second: the canvas, the frame around it and
// everything the shooting and the sprint have in common. The game waits while one is open.
import { type Html, html, morph } from "./html.ts";
import { type Mood, moodHere } from "./places.ts";
import { inSummer } from "./race_state.ts";

export interface Stage {
  draw: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Shows text and numbers over the picture. */
  hud(content: Html): void;
  /** Seconds since the scene opened, without pauses. */
  time: number;
  close(): void;
}
let open: Stage | null = null;
export const stageOpen = (): boolean => open !== null;

/** `frame`: called for every picture, with the seconds since the last one. */
export function openStage(kind: string, frame: (stage: Stage, dt: number) => void, events: Record<string, (e: Event, stage: Stage) => void>): Stage {
  const el = document.createElement("div"), canvas = document.createElement("canvas"), over = document.createElement("div"), stop = new AbortController();
  el.className = `stage stage--${kind}`;
  over.className = "stage__hud";
  el.append(canvas, over);
  document.body.append(el);
  const stage: Stage = {
    draw: canvas.getContext("2d")!, width: 0, height: 0, time: 0,
    hud: (content) => morph(over, content),
    close() {
      stop.abort();
      cancelAnimationFrame(next);
      el.classList.add("is-leaving");
      setTimeout(() => el.remove(), 260);
      open = null;
    },
  };
  const fit = () => {
    const sharp = Math.min(2, devicePixelRatio || 1);
    stage.width = innerWidth;
    stage.height = innerHeight;
    canvas.width = innerWidth * sharp;
    canvas.height = innerHeight * sharp;
    stage.draw.setTransform(sharp, 0, 0, sharp, 0, 0);
  };
  fit();
  addEventListener("resize", fit, { signal: stop.signal });
  for (const [name, f] of Object.entries(events)) (name.startsWith("key") ? globalThis : el).addEventListener(name, (e) => f(e, stage), { signal: stop.signal });
  let last = 0, next = 0;
  const run = (now: number) => {
    next = requestAnimationFrame(run);
    // Out of sight, or after a hiccup, the scene goes on where it was
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    stage.time += dt;
    frame(stage, dt);
  };
  next = requestAnimationFrame(run);
  open = stage;
  return stage;
}
/** How it is played, the first few times. */
export function hint(kind: string, text: string): Html | false {
  const key = `biathlon-hint-${kind}`, seen = +(localStorage.getItem(key) ?? 0);
  return seen <= 4 && html`<div class="stage__hint">${text}</div>`;
}
export const hintSeen = (kind: string): void => localStorage.setItem(`biathlon-hint-${kind}`, String(+(localStorage.getItem(`biathlon-hint-${kind}`) ?? 0) + 1));

const WINTER = { verge: [226, 234, 242], track: [[246, 249, 252], [239, 244, 249]], line: "rgba(60,110,165,0.45)", groove: "rgba(150,172,192,0.25)", bank: "#dfe7ee", range: ["#cfdae4", "#eef3f7", "#ffffff"] };
const SUMMER: typeof WINTER = { verge: [104, 139, 84], track: [[112, 119, 127], [106, 113, 121]], line: "rgba(240,243,246,0.6)", groove: "rgba(60,66,74,0.3)", bank: "#7d9a5e", range: ["#587746", "#6b8c54", "#7c9d62"] };
const FLOODLIT: typeof WINTER = { verge: [112, 130, 162], track: [[226, 234, 245], [216, 226, 240]], line: "rgba(60,110,165,0.45)", groove: "rgba(110,135,165,0.25)", bank: "#7389a8", range: ["#7d93b2", "#c6d4e4", "#e9f0f8"] };
const LATE: typeof WINTER = { ...WINTER, verge: [240, 224, 208], bank: "#ead9c8", range: ["#d9c7bd", "#f6e9da", "#fff7ea"] };
const DUSK: typeof WINTER = { verge: [158, 150, 186], track: [[226, 226, 242], [214, 214, 234]], line: "rgba(70,100,165,0.45)", groove: "rgba(125,130,170,0.25)", bank: "#8d86a8", range: ["#8f8bb0", "#c9c8de", "#e8e8f4"] };
const DULL: typeof WINTER = { ...WINTER, verge: [214, 220, 227], bank: "#cfd6dd", range: ["#c6ced7", "#dde3e9", "#edf0f4"] };
const GROUND: Partial<Record<Mood, typeof WINTER>> = { night: FLOODLIT, dusk: DUSK, late: LATE, flat: DULL, fog: DULL, snow: DULL };
/** The colours of the ground: snow, by day or under lamps, or grass and asphalt where they are on roller skis. */
export const groundColors = (): typeof WINTER => inSummer() ? SUMMER : GROUND[moodHere()] ?? WINTER;

/** Numbers that look random but are the same every time. */
export const scatter = (i: number): number => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
/** How much of their own colour the woods keep, and what lies in the air. */
const AIR: Partial<Record<Mood, [number, string]>> = { night: [24, "#0c1628"], fog: [38, "#c6ced6"], dusk: [44, "#2d2c4c"], late: [70, "#b98a63"], flat: [72, "#aab4bf"] };
/** A forest against the sky, from `from` down to `to`. */
export function forest(c: CanvasRenderingContext2D, width: number, from: number, to: number, move: number, color: string, seed: number, wide = 34): void {
  const far = AIR[moodHere()];
  c.fillStyle = far ? `color-mix(in srgb, ${color} ${far[0]}%, ${far[1]})` : color;
  c.beginPath();
  c.moveTo(-60, to);
  const first = Math.floor(-move / wide) - 2;
  for (let i = first; i < first + width / wide + 6; i++) {
    const x = i * wide + move, tall = (to - from) * (0.55 + 0.45 * scatter(i + seed));
    c.lineTo(x - wide * 0.55, to - tall * 0.12);
    c.lineTo(x - wide * 0.18, to - tall * 0.62);
    c.lineTo(x, to - tall);
    c.lineTo(x + wide * 0.18, to - tall * 0.62);
    c.lineTo(x + wide * 0.55, to - tall * 0.12);
  }
  c.lineTo(width + 80, to);
  c.fill();
}
const SKIES: Record<Mood, [number, string][]> = {
  night: [[0, "#060b18"], [1, "#1b2b46"]], fog: [[0, "#b4bec8"], [1, "#d3d9df"]], snow: [[0, "#7d8b9c"], [1, "#c3ccd6"]], flat: [[0, "#98a5b2"], [1, "#ccd3da"]],
  clear: [[0, "#2f6296"], [0.65, "#8db6d6"], [1, "#e7e4dc"]], bright: [[0, "#1e5fa6"], [0.6, "#6caee2"], [1, "#f3f1e6"]], late: [[0, "#4f7cb2"], [0.6, "#dcb798"], [1, "#fbdca8"]], dusk: [[0, "#232c55"], [0.55, "#8d5f8a"], [1, "#ee9f7c"]],
};
export function sky(c: CanvasRenderingContext2D, width: number, to: number, snow: boolean): void {
  const g = c.createLinearGradient(0, 0, 0, to);
  for (const [at, color] of SKIES[moodHere(snow ? 1 : 0)]) g.addColorStop(at, color);
  c.fillStyle = g;
  c.fillRect(0, 0, width, to);
}
export function snowfall(c: CanvasRenderingContext2D, width: number, height: number, t: number, level: number, wind: number): void {
  if (level < 0.3) return;
  c.fillStyle = "rgba(255,255,255,0.85)";
  c.strokeStyle = "rgba(255,255,255,0.7)";
  c.lineCap = "round";
  const wrap = (x: number, most: number) => (x % most + most) % most;
  for (let i = 0; i < 170 * level; i++) {
    const near = 0.4 + scatter(i), side = (wind * 260 + 12) * near, x = wrap(scatter(i + 500) * width + t * side + 14 * near * Math.sin(1.1 * t + i), width), y = wrap(scatter(i + 900) * height + t * 95 * near, height);
    // Driven by the wind they are lines
    c.lineWidth = 3.2 * near;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x - side * 0.022, y - 2 * near);
    c.stroke();
  }
}
