// A full-screen scene that is drawn many times a second: the canvas, the frame around it and
// everything the shooting and the sprint have in common. The game waits while one is open.
import { type Html, html, morph } from "./html.ts";

export interface Stage {
  /** Behind the canvas: for the place itself. */
  back: HTMLElement;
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
  const el = document.createElement("div"), canvas = document.createElement("canvas"), over = document.createElement("div"), back = document.createElement("div"), stop = new AbortController();
  el.className = `stage stage--${kind}`;
  over.className = "stage__hud";
  back.className = "stage__back";
  el.append(back, canvas, over);
  document.body.append(el);
  const stage: Stage = {
    back, draw: canvas.getContext("2d")!, width: 0, height: 0, time: 0,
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

/** Numbers that look random but are the same every time. */
export const scatter = (i: number): number => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
