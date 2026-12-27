// The range: the sight swings across the target, the faster the higher the pulse. Press while the
// dot is inside the ring.
import { ordinal } from "../../core/util.ts";
import { FINE_SEC, finishRange, hitChance, LOOP_SEC, placeOf, type RaceState, ringSize, stanceNow } from "../../pro/race.ts";
import type { Level } from "../../race/aiming.ts";
import { settings } from "../settings.ts";
import { backdrop, putIcon, putSkier, track, weather } from "./art.ts";
import { sfx, tune } from "./chip.ts";
import { bubble, change, me, other, type Pop, pops, pro, type Scene } from "./kit.ts";
import { corner } from "./menu.ts";
import { button, GOLD, INK, panel, PAPER, rect, size, spot, text } from "./pixel.ts";
import { raceScene } from "./race.ts";

/** How far the sight swings, and how near it has to be. */
const SWING = { prone: { wide: 25, high: 5, near: 7.4 }, stand: { wide: 31, high: 9, near: 9 } }, EASY: Record<Level, number> = { beginner: 1.2, amateur: 1, advanced: 0.9, professional: 0.8 };
const RELOAD = 0.55, FAST = 1.25, COOLS = 2.2; // seconds; the pulse falls by this much in each
const periodAt = (pulse: number) => Math.max(0.68, 2 - (pulse - 115) * 0.0165);

export function rangeScene(r: RaceState): Scene {
  const stance = stanceNow(r), { wide, high, near } = SWING[stance], ring = near * ringSize(r) * EASY[settings.level], relay = r.spares > 0, before = placeOf(r), alone = !settings.shoot, windy = r.special.windy;
  let pulse = r.pulse, clock = 0, phase = Math.random() * 6, wind = 0, since = -9, beat = 0, fast = 0, all: Pop[] = [], over: { at: number; missed: number; place: number } | null = null, shake = 0;
  const shots: boolean[] = [], holes: (null | { x: number; y: number })[] = [null, null, null, null, null];
  const down = [false, false, false, false, false];
  tune("range");
  const aimAt = () => { const i = down.indexOf(false); // relays come back to what is still up
    return relay ? shots.length < 5 ? shots.length : i : shots.length; };
  const sight = () => ({ x: wide * Math.sin(phase) * (0.84 + 0.16 * Math.sin(0.37 * phase + 1)) + (windy ? 7 * Math.sin(wind) : 0), y: high * Math.sin(1.63 * phase + 2) });
  const ready = () => !over && clock > 0.9 && clock - since > RELOAD;
  function shoot(): void {
    if (!ready()) return;
    const s = sight(), i = aimAt(), hit = alone ? Math.random() < hitChance(pulse, ringSize(r), stance) : Math.hypot(s.x, s.y) <= ring;
    if (hit && shots.length && clock - since < FAST) fast++;
    since = clock;
    shake = 1;
    shots.push(hit);
    sfx("shot");
    sfx(hit ? "hit" : "miss");
    if (hit) down[i] = true; else holes[i] = { x: Math.max(-22, Math.min(22, s.x)), y: s.y };
    all.push({ text: hit ? "Hit!" : "Miss", x: targetX(i), y: 52, color: hit ? "#8cff7a" : "#ff8a7a", born: clock });
    if (shots.length >= 5 && (!relay || down.every(Boolean) || shots.length >= 5 + r.spares)) finish();
  }
  function finish(): void {
    const { missed, saved } = finishRange(r, shots, fast, clock - 0.9);
    pro.wall!.taught ||= r.shot >= 2;
    over = { at: clock, missed, place: placeOf(r) };
    if (saved) all.push({ text: "Lucky hat!", x: size.w / 2, y: 110, color: GOLD, born: clock + 0.4, big: true });
    if (missed === 0) setTimeout(() => sfx("best"), 350);
  }
  const boardX = () => size.w / 2, targetX = (i: number) => boardX() + (i - 2) * 66;
  const on = () => { if (over && clock > over.at + 0.7) change(raceScene(r)); };
  const next = Math.min(...r.racers.map((x) => Math.abs(x.t - r.t)));
  const neighbour = r.racers.find((x) => Math.abs(x.t - r.t) === next)!;
  return {
    key(e) { if (e.key !== " " && e.key !== "Enter") return false; if (!e.repeat) over ? on() : shoot(); return true; },
    draw(t, dt) {
      clock += dt;
      if (!over) pulse = Math.max(105, pulse - COOLS * dt);
      phase += dt * 2 * Math.PI / periodAt(pulse);
      wind += dt * 0.8;
      shake = Math.max(0, shake - dt * 5);
      if (alone && ready() && Math.random() < dt * 1.4) shoot();
      const old = beat;
      beat += dt * pulse / 60;
      if (Math.floor(beat) > Math.floor(old) && !over) sfx("heart");
      const horizon = 100, floor = size.h - 34;
      backdrop(r.info.sky, 300, size.w, horizon, t);
      track(r.info.sky, 300, size.w, size.h, horizon + 24, 0, 0, false);
      // The board with its five targets
      const x0 = boardX() - 170, h = 78;
      rect(x0 + 6, 34, 4, 92, "#4a3040"); rect(x0 + 330, 34, 4, 92, "#4a3040");
      panel(x0, 26, 340, h, "#f3efe2", "#c9c2ae");
      const cur = over ? -1 : aimAt();
      for (let i = 0; i < 5; i++) {
        const x = targetX(i), y = 26 + h / 2, big = 19;
        disc(x, y, big + 3, i === cur ? "#e2573d" : "#b9b2a0");
        disc(x, y, big, down[i] ? "#ffffff" : INK);
        if (!down[i]) disc(x, y, 3, "#f3efe2");
        const o = holes[i];
        if (o && !down[i]) { rect(x + o.x - 1, y + o.y - 1, 4, 4, "#e8434f"); rect(x + o.x, y + o.y, 2, 2, "#ffd34d"); }
      }
      if (!over && clock > 0.5) {
        const s = sight(), x = targetX(cur) + s.x, y = 26 + h / 2 + s.y - 4 * shake, inside = Math.hypot(s.x, s.y) <= ring;
        circle(x, y, ring + 3, INK); circle(x, y, ring + 2, ready() ? inside ? "#5cff8a" : GOLD : "#a49ab8"); circle(x, y, ring + 1, ready() ? inside ? "#5cff8a" : GOLD : "#a49ab8"); circle(x, y, ring, INK);
        for (const [dx, dy, w, hh] of [[-ring - 9, 0, 6, 1], [ring + 4, 0, 6, 1], [0, -ring - 9, 1, 6], [0, ring + 4, 1, 6]]) { rect(x + dx - (w > 1 ? 0 : 1), y + dy - (hh > 1 ? 0 : 1), w + (w > 1 ? 0 : 2), hh + (hh > 1 ? 0 : 2), INK); rect(x + dx, y + dy, w, hh, GOLD); }
      }
      // Athletes on the mats
      const mat = (x: number, y: number) => { rect(x - 40, y - 2, 92, 9, "#2f6a4a"); rect(x - 40, y - 2, 92, 1, "#5ec98a"); rect(x - 40, y + 6, 92, 1, INK); };
      mat(size.w * 0.76, floor - 22);
      putSkier(other(neighbour), stance, 0, size.w * 0.76, floor - 20, 1);
      const mx = size.w * 0.34, kick = shake * 2;
      rect(mx - 100, floor - 3, 250, 18, "#2f6a4a"); rect(mx - 100, floor - 3, 250, 2, "#5ec98a"); rect(mx - 100, floor + 14, 250, 1, INK);
      putSkier({ ...me(r.run), bib: "#fffaf0" }, stance, 0, mx - kick, floor + 8 + (beat % 1 < 0.15 && stance === "stand" ? 1 : 0), 3);
      if (shake > 0.5) { putIcon("star", mx + (stance === "prone" ? 76 : 66), floor - (stance === "prone" ? 22 : 80), 2); }
      weather(r.info.sky, size.w, size.h, t);
      if (windy) { const s = Math.sin(wind); for (let i = 0; i < 5; i++) rect(size.w - 60 + (s > 0 ? i * 7 : -i * 7 + 30), 126, Math.abs(s) * 5 + 1, 2, "#4b8df0"); }
      // What there is to know
      panel(4, 4, 58, 19, "#2a2452");
      putIcon("heart", 14, 13, 1 + (beat % 1 < 0.2 ? 0.4 : 0));
      text(`${Math.round(pulse)}`, 26, 10, pulse > 165 ? "#ffb36a" : pulse > 140 ? "#ffe08a" : "#8cff7a", { edge: INK });
      text(stance === "prone" ? "Prone" : "Standing", size.w / 2, 10, PAPER, { align: "center", edge: INK });
      if (relay) for (let i = 0; i < r.spares; i++) rect(size.w - 62 + i * 9, 7, 5, 11, i < Math.max(0, shots.length - 5) ? "#5c5668" : GOLD);
      corner();
      all = pops(all, clock);
      if (over) {
        const y = 118, late = r.info.format === "IN" ? FINE_SEC : LOOP_SEC * (r.run.arch === "gun" ? 1.5 : 1), m = over.missed;
        panel(size.w / 2 - 84, y, 168, 48, "#2a2452", m ? "#e8434f" : GOLD);
        text(m === 0 ? "Clean!" : m === 1 ? "One miss" : `${m} misses`, size.w / 2, y + 7, m ? "#ff9a9a" : GOLD, { align: "center", scale: 2, edge: INK });
        text([m ? `+${Math.round(late * m)}s` : "", over.place !== before ? `${ordinal(before)} > ${ordinal(over.place)}` : ordinal(over.place)].filter(Boolean).join("    "), size.w / 2, y + 32, PAPER, { align: "center" });
        button("on", "Ski on", size.w - 78, size.h - 28, 70, on);
      } else {
        spot("shoot", 0, 24, size.w, size.h - 24, shoot);
        if (!alone) { if (!pro.wall!.taught && shots.length < 2) bubble("Wait for the white dot to be inside the ring. Then click, or press Space!", size.w * 0.55, 138, 170); else if (shots.length === 0) text("Click or Space", size.w / 2, size.h - 12, PAPER, { align: "center", edge: INK }); }
      }
    },
  };
}
function disc(x: number, y: number, r: number, c: string): void { for (let j = -r; j <= r; j++) { const s = Math.round(Math.sqrt(r * r - j * j + r * 0.6)); rect(x - Math.min(s, r), y + j, 2 * Math.min(s, r) + 1, 1, c); } }
function circle(x: number, y: number, r: number, c: string): void { const n = Math.ceil(r * 7); for (let i = 0; i < n; i++) rect(x + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n), 1, 1, c); }
