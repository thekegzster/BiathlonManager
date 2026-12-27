// Pro Biathlete: the canvas over the whole window, and the clock that draws it.
import { addScreen, afterRender, app, go, on, press } from "../app.ts";
import { html } from "../html.ts";
import { keepPlaying, sfx, tune } from "./chip.ts";
import { begin, end, fit, hear, INK, key, onSound, rect, show, size, typing } from "./pixel.ts";
import { showHints, pro, change } from "./kit.ts";
import { opening, pause } from "./menu.ts";

addScreen("pro", () => html`<div class="pro-screen"><canvas data-own="pro" tabindex="0" role="application" aria-label="Pro Biathlete. Arrow keys move, Enter chooses."></canvas></div>`);
let canvas: HTMLCanvasElement | null = null, before = 0;
onSound(sfx);
afterRender(() => {
  if (app.screen !== "pro") {
    pro.paused = false;
    if (canvas) { canvas = null; tune(null); }
    return;
  }
  const c = document.querySelector<HTMLCanvasElement>(".pro-screen canvas");
  if (!c || c === canvas) return;
  canvas = c;
  hear(c);
  c.focus();
  before = performance.now();
  requestAnimationFrame(frame);
});
/** The curtain: rows of blocks that close and open. */
function curtain(share: number): void {
  const n = 8, h = Math.ceil(size.h / n);
  for (let i = 0; i < n; i++) { const w = Math.round(size.w * share); rect(i % 2 ? size.w - w : 0, i * h, w, h, INK); }
}
function frame(now: number): void {
  if (!canvas?.isConnected || app.screen !== "pro") return;
  requestAnimationFrame(frame); // first of all: whatever goes wrong below, the next picture comes
  const still = pro.paused || !!app.modal, dt = still ? 0 : Math.min(0.1, (now - before) / 1000);
  if (still) pro.since += now - before;
  before = now;
  fit(canvas);
  keepPlaying();
  if (pro.scene) {
    begin();
    pro.scene.draw(Math.max(0, now - pro.since) / 1000, dt);
    showHints();
    if (pro.paused) pause();
    if (pro.next) {
      pro.wipe -= dt * 4.5;
      if (pro.wipe <= 0) { typing.into = null; pro.scene.leave?.(); pro.scene = pro.next; pro.next = null; pro.since = now; pro.wipe = 0; }
      curtain(1 - Math.max(0, pro.wipe));
      begin();
    } else if (pro.wipe > -1) {
      pro.wipe = Math.max(-1, pro.wipe - dt * 4);
      curtain(1 + pro.wipe);
    }
    end();
  }
  show();
}
document.addEventListener("keydown", (e) => {
  if (app.screen !== "pro" || app.modal || !pro.scene || pro.next || e.ctrlKey || e.metaKey) return;
  if (e.key === "Escape" && pro.paused) { pro.paused = false; e.preventDefault(); return; }
  if (!pro.paused && pro.scene.key?.(e) || key(e)) e.preventDefault();
});
on({
  home_pro() {
    app.modal = null;
    pro.scene = pro.next = null;
    go("pro");
    void opening().then(change);
  },
  pro_settings() { press("settings"); },
  pro_leave() { pro.scene = pro.next = null; tune(null); press("home"); },
});
