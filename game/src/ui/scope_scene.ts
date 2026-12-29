// The coach at the scope: an athlete shoots on their own, and the player sees where the bullets go
// and calls clicks. aiming.ts knows what a call does; here are the picture and the buttons.
import { moodHere } from "./places.ts";
import { overTheRange } from "./range_air.ts";
import { formatHMS, round, sum } from "../core/util.ts";
import { callClick, doneShooting, isHit, watchOn, watchThem } from "../race/aiming.ts";
import { aimedAt } from "../race/live.ts";
import type { OwnShots, ShotPlan } from "../race/simulate.ts";
import { cls, html } from "./html.ts";
import { DOTS, flag, PRONE_RING, spareRounds, sparesLeft, windFlag } from "./parts.ts";
import { crowded } from "./race_state.ts";
import type { About } from "./range_scene.ts";
import { loop, play } from "./sound.ts";
import { forest, groundColors, hint, hintSeen, openStage, sky, snowfall, type Stage } from "./stage.ts";

const BEFORE = 3.5; // seconds before the first shot
const SHOW_RESULT = 1.9, SAID = 1.1;

/** `alone`: the athlete goes their own way, like all the others. */
export function atTheScope(plan: ShotPlan, about: About, alone: boolean, done: (shots: OwnShots) => void): void {
  const { event, prone } = plan, w = watchThem(plan, alone), size = prone ? PRONE_RING : 1, murmur = loop(620, !crowded() ? 0 : about.home ? 0.07 : 0.035);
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

  openStage("scope", (s, dt) => {
    since += dt;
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
    picture(s);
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
  function picture(s: Stage): void {
    const { draw: c, width, height, time } = s, small = width < 900, R = Math.min(height * 0.4, width * (small ? 0.42 : 0.3)), cx = small ? width * 0.45 : width * 0.4, cy = height * 0.46, black = R * 0.235, gap = black * 2.75;
    c.fillStyle = "#05070b";
    c.fillRect(0, 0, width, height);
    // What can be seen in the scope; it stands on its legs, but not perfectly still
    c.save();
    c.beginPath();
    c.arc(cx, cy, R, 0, 7);
    c.clip();
    const x0 = cx + (slide - target) * gap + 1.6 * Math.sin(time * 1.3), y0 = cy + 1.3 * Math.sin(time * 1.7 + 1), land = groundColors(), snow = about.snow >= 0.3;
    sky(c, width, y0, snow);
    forest(c, width, y0 - black * 5, y0, x0 * 0.4, snow ? "#7f8d99" : "#54758a", 3, black * 1.4);
    c.fillStyle = land.bank;
    c.fillRect(0, y0 - black * 2.6, width, height);
    const ground = c.createLinearGradient(0, y0 + black * 2, 0, cy + R);
    ground.addColorStop(0, land.range[0]);
    ground.addColorStop(1, land.range[2]);
    c.fillStyle = ground;
    c.fillRect(0, y0 + black * 2.5, width, height);
    const left = x0 - black * 1.7, wide = 4 * gap + black * 3.4;
    c.fillStyle = "#45505c";
    for (const x of [left + black * 0.7, left + wide - black]) c.fillRect(x, y0 + black, black * 0.22, black * 3);
    c.fillStyle = "#fbfcfd";
    c.fillRect(left, y0 - black * 1.5, wide, black * 3);
    c.strokeStyle = "#a9b6c2";
    c.lineWidth = 2;
    c.strokeRect(left, y0 - black * 1.5, wide, black * 3);
    const at = aimedAt(hits()), all = hits();
    for (let i = 0; i < 5; i++) {
      const own = at.flatMap((t, k) => t === i ? [k] : []), down = own.some((k) => all[k]), x = x0 + i * gap;
      c.beginPath();
      c.arc(x, y0, black, 0, 7);
      c.fillStyle = down ? "#eef2f5" : "#0c0f13";
      c.fill();
      c.lineWidth = 1.5;
      c.strokeStyle = down ? "#b4c0cb" : "#0c0f13";
      c.stroke();
      c.beginPath();
      c.arc(x, y0, black * PRONE_RING, 0, 7);
      c.strokeStyle = down ? "#c3cdd6" : prone ? "#77818d" : "#3b434d";
      c.stroke();
      for (const k of own) mark(c, x + w.shots.x[k] * black * size, y0 - w.shots.y[k] * black * size, black * 0.085, all[k], true);
    }
    overTheRange(c, width, height, { mood: moodHere(about.snow), snow: about.snow, wind: plan.wind, t: time, x: x0, y: y0, gap, size: black });
    snowfall(c, width, height, time, about.snow, plan.wind);
    c.restore();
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
      <div class="stage__wind"><span>Wind</span>${windFlag(plan.wind, true)}<span>Sights set for</span>${windFlag(plan.zeroed, true)}</div>
      ${!fired && hint("scope", "When the shots drift to one side, call clicks the other way")}${off ? html`<div class="stage__result" style="left:${round(cx)}px;top:${round(cy + R * 0.52)}px"><b>${missed === 0 ? "Clean" : `${5 - missed} / 5`}</b><span>${sum(w.shots.times).toFixed(1)} s</span></div>` : html`<button type="button" class="stage__leave" data-scope="leave">Step away</button>`}`);
  }
}
