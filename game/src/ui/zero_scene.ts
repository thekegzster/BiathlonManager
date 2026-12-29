// Zeroing by hand: five calm shots at a sheet of paper, without a clock. Then the coach has the
// paper in front of them and pushes the shots into the middle, and the rifle is set.
import { clamp, mean } from "../core/util.ts";
import { bullet, LEVELS, type Point, swayAt, takeRifle } from "../race/aiming.ts";
import { CLICK, OWN_DRIFT, type ShotPlan } from "../race/simulate.ts";
import { cls, html } from "./html.ts";
import { flag, windFlag } from "./parts.ts";
import { aimHold, drawSight } from "./range_scene.ts";
import { drawButts } from "./range_view.ts";
import { settings } from "./settings.ts";
import { KEYS, paper, SHEET, sightPad, type Way, WAYS } from "./sight_pad.ts";
import { play } from "./sound.ts";
import { hint, hintSeen, openStage, type Stage } from "./stage.ts";
import type { StagePlace } from "./trackside/view.ts";

const SETTLE = 1.1, AGAIN = 0.9, LOOK = 0.7, EACH = 0.16; // seconds
const CALM = 0.5, PULSE = 92; // nobody has skied yet
const STEP = 0.12; // of the circle, for one push
const WORDS: [string, number][] = [["Tight group", 0.27], ["Good group", 0.42], ["Loose group", 9]];
export interface Zeroed {
  shots: Point[];
  clickX: number;
  clickY: number;
}
/** `done`: with nothing when they stop before the five shots. */
export function zeroYourself(given: ShotPlan, about: { nation: string; place: StagePlace; mat: number }, done: (zeroed: Zeroed | null) => void): void {
  const level = LEVELS[settings.level], plan = { ...given, strain: 0, offX: given.offX - given.drift * (given.wind - given.zeroed) }, holds = aimHold(true);
  const rifle = { ...takeRifle(plan, level), pulse: PULSE };
  rifle.size *= CALM;
  let shots: Point[] = [], since = -SETTLE, kick = 0, flash = 0, shown = 0, push: Point = { x: 0, y: 0 }, moved: Point = { x: 0, y: 0 }, at: Point = { x: 9, y: 9 }, drag: { x: number; y: number; from: Point; size: number } | null = null;
  hintSeen("zero");
  const looking = () => shots.length >= 5 && since > LOOK;
  const set = (x: number, y: number) => { push = { x: clamp(x, -3, 3), y: clamp(y, -3, 3) }; };
  function fire(): void {
    if (shots.length >= 5 || since < (shots.length ? AGAIN : 0)) return;
    // The luck of five other shots than those of the race
    const luck = plan.luck.map(() => Math.random()), angle = plan.angle.map(() => 2 * Math.PI * Math.random());
    shots.push(bullet({ ...rifle, plan: { ...plan, luck, angle } }, 0, at));
    play("shot");
    [kick, flash, since] = [1, 1, 0];
  }
  /** What was pushed is on the rifle now. */
  function turnRifle(): void {
    moved = { x: moved.x + push.x, y: moved.y + push.y };
    plan.offX += push.x / level.wind;
    plan.offY += push.y / level.wind;
    push = { x: 0, y: 0 };
  }
  const nudge = (way: Way) => { if (!looking()) return; const [x, y] = WAYS[way]; set(push.x + STEP * x, push.y + STEP * y); play("bolt", 0.4); };
  function close(s: Stage, whole: boolean): void {
    const landed = shots.map((p) => ({ x: p.x + push.x, y: p.y + push.y }));
    turnRifle();
    s.close();
    done(whole ? { shots: landed, clickX: moved.x / level.wind / OWN_DRIFT / CLICK, clickY: moved.y / level.wind / OWN_DRIFT / CLICK } : null);
  }
  openStage("range", (s, dt) => {
    since += dt;
    kick *= Math.exp(-dt * 6.5);
    flash *= Math.exp(-dt * 18);
    if (looking()) shown += dt;
    picture(s, dt);
  }, {
    pointermove(e, s) {
      const { clientX: x, clientY: y } = e as PointerEvent;
      if (drag) set(drag.from.x + (x - drag.x) / drag.size, drag.from.y - (y - drag.y) / drag.size);
      else if (!looking()) holds.move(x, y, s);
    },
    pointerdown(e, s) {
      const on = e.target as Element, { clientX: x, clientY: y } = e as PointerEvent, sheet = on.closest(".paper");
      if (sheet && looking()) drag = { x, y, from: push, size: sheet.getBoundingClientRect().width / (2 * SHEET) };
      if (looking() || on.closest("button")) return;
      holds.move(x, y, s);
      fire();
    },
    pointerup() { drag = null; },
    pointercancel() { drag = null; },
    click(e, s) {
      const what = (e.target as Element).closest("button")?.dataset.zero;
      if (what === "leave") close(s, false);
      else if (what === "done" && looking()) close(s, true);
      else if (what === "again" && looking()) { turnRifle(); [shots, since, shown] = [[], -SETTLE / 2, 0]; holds.reset(); }
      else if (what && what in WAYS) nudge(what as Way);
    },
    keydown(e, s) {
      const { key, repeat } = e as KeyboardEvent;
      if (key === "Escape" && !repeat) return close(s, shots.length >= 5);
      if (key in KEYS) { e.preventDefault(); nudge(KEYS[key]); }
      if (key !== " " && key !== "Enter") return;
      if (looking() && (e.target as Element).closest?.("button")) return; // the button does it
      e.preventDefault();
      if (repeat) return;
      if (looking()) { if (key === "Enter") close(s, true); } else fire();
    },
  });

  function picture(s: Stage, dt: number): void {
    const { draw: c, width: w, height: h, time } = s, size = Math.min(h, w * 0.7) * 0.052, black = size / (45 / 115), up = Math.max(0, -since / SETTLE) * (shots.length ? 0 : 1), sway = swayAt(rifle, time, Math.max(0, since)), { hold } = holds;
    const look = { x: hold.x + sway.x + 0.25 * kick, y: hold.y + sway.y + 2.4 * kick - 9 * up * up }, cx = w / 2, cy = h * 0.47, tx = cx - 0.3 * look.x * size, ty = cy + 0.3 * look.y * size, sx = cx + 0.7 * look.x * size, sy = cy - 0.7 * look.y * size;
    at = { x: (sx - tx) / size, y: (ty - sy) / size };
    c.clearRect(0, 0, w, h);
    drawButts(s, dt, { place: about.place, mat: about.mat, prone: true, paper: true, x: tx, y: ty, target: 2, black, wind: plan.zeroed, t: time, shots: { x: [], y: [] }, hits: [], mark: 0 });
    drawSight(c, w, h, sx, sy, size, true);
    if (flash > 0.02) { c.fillStyle = `rgba(255,248,230,${0.28 * flash})`; c.fillRect(0, 0, w, h); }
    const open = looking(), seen = shots.slice(0, Math.floor(shown / EACH)).map((p) => ({ x: p.x + push.x, y: p.y + push.y })), mid = { x: mean(shots.map((p) => p.x)), y: mean(shots.map((p) => p.y)) };
    const wide = mean(shots.map((p) => Math.hypot(p.x - mid.x, p.y - mid.y))), all = seen.length === 5, off = Math.hypot(mid.x + push.x, mid.y + push.y);
    s.hud(html`<div class="stage__who">${flag(about.nation, 20)}<b>${given.event.fullName}</b><span>Zeroing \u00b7 Mat ${about.mat}</span></div>${!open && html`<button type="button" class="stage__leave is-zero" data-zero="leave">Back</button>
      <div class="stage__shots">${[0, 1, 2, 3, 4].map((i) => html`<span class="${cls("zero-round", i >= shots.length && "is-left")}"></span>`)}</div><div class="stage__flag">${windFlag(plan.zeroed, true)}</div>`}
      ${!open && !shots.length && hint("zero", "Five calm shots, all at the middle")}
      ${open && html`<div class="stage__ask"><div class="stage__zero" role="dialog" aria-label="Your group"><b>${all ? WORDS.find(([, to]) => wide < to)![0] : "\u00a0"}</b>
        ${sightPad(paper(seen, { half: SHEET, style: cls("is-big", drag && "is-held") }), (way) => html`data-zero="${way}"`)}<span class="${cls("stage__zeroed", all && off < 0.13 && "is-good")}">${!all ? "\u00a0" : off < 0.13 ? "In the middle" : "Push the shots into the middle"}</span>
        <button type="button" class="is-main" data-zero="done">Done</button><button type="button" data-zero="again">Five more</button></div></div>`}`);
  }
}
