// The coach at the scope: an athlete shoots on their own, and the player sees where the bullets go
// and calls clicks. aiming.ts knows what a call does; here are the picture and the buttons.
import { drawButts } from "./range_view.ts";
import { formatHMS, round, sum } from "../core/util.ts";
import { callClick, doneShooting, isHit, watchOn, watchThem } from "../race/aiming.ts";
import { aimedAt } from "../race/live.ts";
import type { OwnShots, ShotPlan } from "../race/simulate.ts";
import { cls, html } from "./html.ts";
import { DOTS, flag, spareRounds, sparesLeft, windFlag } from "./parts.ts";
import { crowded } from "./race_state.ts";
import type { About } from "./range_scene.ts";
import { lastShotNext } from "../race/deciding.ts";
import { loop, play } from "./sound.ts";
import { hint, hintSeen, openStage, type Stage } from "./stage.ts";

const BEFORE = 3.5; // seconds before the first shot
const SHOW_RESULT = 1.9, SAID = 1.1;

/** `alone`: the athlete goes their own way, like all the others. */
export function atTheScope(plan: ShotPlan, about: About, alone: boolean, done: (shots: OwnShots) => void): void {
  const { event, prone } = plan, w = watchThem(plan, alone), murmur = loop(620, !crowded() ? 0 : about.home ? 0.07 : 0.035);
  let finished = 0, target = 0, slide = 0, since = 9, said = { text: "", left: 0 }, clock = event.tStart + Math.max(0, w.next - BEFORE), heard = clock;
  w.next = Math.min(w.next, BEFORE);
  hintSeen("scope");
  const hits = () => w.shots.x.map((x, i) => isHit({ x, y: w.shots.y[i] })), nextTarget = () => aimedAt([...hits(), false])[w.shots.x.length];
  function call(by: number): void {
    if (finished) return;
    const inTime = callClick(w, by);
    play("bolt", 0.4);
    if (!inTime) said = { text: "Too late", left: SAID };
  }
  /** Away from the scope: they go on without another word. */
  function leave(s: Stage): void {
    while (!doneShooting(w)) watchOn(w, Math.max(0.01, w.next));
    end(s);
  }
  function end(s: Stage): void {
    murmur?.(null);
    s.close();
    done(w.shots);
  }

  let hushed = false;
  openStage("scope", (s, dt) => {
    since += dt;
    // The crowd goes quiet before the shot that decides
    const quiet = !!about.decides && !doneShooting(w) && lastShotNext(hits(), plan.spares > 0);
    if (quiet !== hushed) {
      hushed = quiet;
      murmur?.(quiet ? 0.05 : 1.5);
      if (!quiet && crowded() && !about.watched?.(clock)) play(hits().at(-1) ? "cheer" : "groan", 0.5);
    }
    said.left -= dt;
    if (!finished) {
      clock += dt;
      if (watchOn(w, dt)) {
        const hit = hits().at(-1)!;
        play("shot", 0.55);
        play(hit ? "hit" : "miss", 0.7);
        if (about.watched?.(clock)) play(hit ? "roar" : "groan", 0.8);
        since = 0;
        if (doneShooting(w)) finished = 0.001;
      }
      for (const hit of about.others?.(heard, clock) ?? []) play(hit ? "roar" : "groan", 0.5);
      heard = clock;
    } else if ((finished += dt) > SHOW_RESULT) return end(s);
    // On to the next target, once this one has been seen
    if (!finished && since > 0.95 && target !== nextTarget()) { slide += nextTarget() - target; target = nextTarget(); }
    slide *= Math.exp(-dt * 7);
    picture(s, dt);
  }, {
    click(e, s) {
      const what = (e.target as Element).closest("button")?.dataset.scope;
      if (what === "left" || what === "right") call(what === "left" ? -1 : 1);
      else if (what === "leave" && !finished) leave(s);
    },
    keydown(e, s) {
      const { key, repeat } = e as KeyboardEvent;
      if (repeat || finished) return;
      if (key === "Escape") leave(s);
      if (key !== "ArrowLeft" && key !== "ArrowRight") return;
      e.preventDefault();
      call(key === "ArrowLeft" ? -1 : 1);
    },
  });

  function mark(c: CanvasRenderingContext2D, x: number, y: number, r: number, hit: boolean, light: boolean): void {
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fillStyle = hit ? "#2f9e6e" : "#d4483f";
    c.fill();
    c.lineWidth = Math.max(1, r * 0.22);
    c.strokeStyle = light ? "#fff" : "rgba(20,26,34,0.55)";
    c.stroke();
  }
  function picture(s: Stage, dt: number): void {
    const { draw: c, width, height, time } = s, small = width < 900, R = Math.min(height * 0.4, width * (small ? 0.42 : 0.3)), cx = small ? width * 0.45 : width * 0.4, cy = height * 0.46, black = R * 0.235;
    c.clearRect(0, 0, width, height);
    // What can be seen in the scope; it stands on its legs, but not perfectly still
    const all = hits(), at = aimedAt(all);
    drawButts(s, dt, { place: about.place, mat: about.mat, prone, x: cx + 1.6 * Math.sin(time * 1.3), y: cy + 1.3 * Math.sin(time * 1.7 + 1), target: target - slide, black, wind: plan.wind, t: time, shots: w.shots, hits: all, mark: black * 0.085 });
    // Dark around it
    c.fillStyle = "#05070b";
    c.beginPath();
    c.rect(0, 0, width, height);
    c.arc(cx, cy, R, 0, 7);
    c.fill("evenodd");
    const rim = c.createRadialGradient(cx, cy, R * 0.8, cx, cy, R * 1.02);
    rim.addColorStop(0, "rgba(5,7,11,0)");
    rim.addColorStop(0.75, "rgba(5,7,11,0.28)");
    rim.addColorStop(1, "rgba(5,7,11,1)");
    c.fillStyle = rim;
    c.beginPath();
    c.arc(cx, cy, R * 1.03, 0, 7);
    c.fill();
    // The coach's card: all the shots on one target
    const r = small ? Math.min(width * 0.13, 70) : Math.min(R * 0.4, 118), px = small ? width - r - 26 : (cx + R + width) / 2, py = small ? height * 0.2 : cy;
    c.fillStyle = "#f3efe4";
    c.beginPath();
    c.roundRect(px - r * 1.5, py - r * 1.5, r * 3, r * 3, 6);
    c.fill();
    c.strokeStyle = "rgba(60,70,85,0.28)";
    c.lineWidth = 1;
    c.beginPath();
    for (const [a, b] of [[-1.35, -0.12], [0.12, 1.35]]) { c.moveTo(px + a * r, py); c.lineTo(px + b * r, py); c.moveTo(px, py + a * r); c.lineTo(px, py + b * r); }
    c.stroke();
    c.lineWidth = 2;
    c.strokeStyle = "#39434f";
    c.beginPath();
    c.arc(px, py, r, 0, 7);
    c.stroke();
    all.forEach((hit, k) => {
      const x = w.shots.x[k], y = w.shots.y[k], far = Math.max(1, Math.abs(x) / 1.38, Math.abs(y) / 1.38), sx = px + x / far * r, sy = py - y / far * r;
      mark(c, sx, sy, r * 0.115, hit, false);
      c.fillStyle = "#fff";
      c.font = `700 ${Math.round(r * 0.14)}px Inter, "Segoe UI", sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(String(k + 1), sx, sy + 0.5);
    });
    const { clicks, late } = w, called = clicks + late, fired = all.length, missed = 5 - all.filter(Boolean).length, off = finished > 0;
    s.hud(html`<div class="stage__who">${flag(about.nation, 20)}<b>${event.fullName}</b><span>${prone ? "Prone" : "Standing"} \u00b7 Mat ${about.mat}</span></div><div class="stage__clock">${formatHMS(clock)}</div>
      <div class="stage__shots">${[0, 1, 2, 3, 4].map((i) => { const own = at.flatMap((t, k) => t === i ? [all[k]] : []); return html`<span class="${own.includes(true) ? DOTS.hit : own.length ? DOTS.miss : DOTS.pending}"></span>`; })}${plan.spares > 0 && spareRounds(sparesLeft(fired))}</div>
      <div class="scope__call" style="left:${round(px)}px;top:${round(py + r * 1.5 + 18)}px"><button type="button" data-scope="left" aria-label="One click left" ${off && html`disabled`}>\u25c0</button><b class="${cls(said.left > 0 && "is-late")}">${said.left > 0 ? said.text : called ? `${Math.abs(called)} ${called < 0 ? "left" : "right"}` : "No clicks"}</b><button type="button" data-scope="right" aria-label="One click right" ${off && html`disabled`}>\u25b6</button></div>
      <div class="stage__flag">${windFlag(plan.wind, true)}</div>
      ${!fired && hint("scope", "When the shots land on one side, push them to the other")}${off ? html`<div class="stage__result" style="left:${round(cx)}px;top:${round(cy + R * 0.52)}px"><b>${missed === 0 ? "Clean" : `${5 - missed} / 5`}</b><span>${sum(w.shots.times).toFixed(1)} s</span></div>` : html`<button type="button" class="stage__leave" data-scope="leave">Step away</button>`}`);
  }
}
