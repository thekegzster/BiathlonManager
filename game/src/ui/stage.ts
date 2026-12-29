// A full-screen scene that is drawn many times a second: the canvas, the frame around it and
// everything the shooting and the sprint have in common. The game waits while one is open.
import { type Html, html, morph } from "./html.ts";
import { placeHere } from "./places.ts";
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
/** The colours of the ground: snow, by day or under lamps, or grass and asphalt where they are on roller skis. */
export const groundColors = (): typeof WINTER => inSummer() ? SUMMER : placeHere().night ? FLOODLIT : WINTER;

/** Numbers that look random but are the same every time. */
export const scatter = (i: number): number => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
/** A forest against the sky, from `from` down to `to`. */
export function forest(c: CanvasRenderingContext2D, width: number, from: number, to: number, move: number, color: string, seed: number, wide = 34): void {
  const { night, fog } = placeHere();
  c.fillStyle = night || fog ? `color-mix(in srgb, ${color} ${night ? 24 : 38}%, ${night ? "#0c1628" : "#c6ced6"})` : color;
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
export function sky(c: CanvasRenderingContext2D, width: number, to: number, snow: boolean): void {
  const g = c.createLinearGradient(0, 0, 0, to);
  const { night, fog } = placeHere();
  for (const [at, color] of night ? [[0, "#060b18"], [1, "#1b2b46"]] as const : fog ? [[0, "#b4bec8"], [1, "#d3d9df"]] as const : snow ? [[0, "#7d8b9c"], [1, "#c3ccd6"]] as const : [[0, "#2f6296"], [0.65, "#8db6d6"], [1, "#e7e4dc"]] as const) g.addColorStop(at, color);
  c.fillStyle = g;
  c.fillRect(0, 0, width, to);
}
export function snowfall(c: CanvasRenderingContext2D, width: number, height: number, t: number, level: number, wind: number): void {
  if (level < 0.3) return;
  c.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 130 * level; i++) {
    const near = 0.4 + scatter(i), x = (scatter(i + 500) * width + t * (wind * 260 + 12) * near) % width, y = (scatter(i + 900) * height + t * 95 * near) % height;
    c.beginPath();
    c.arc((x + width) % width, y, 1.7 * near, 0, 7);
    c.fill();
  }
}
