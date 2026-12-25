// The player skis the last metres: the finish straight through the athlete's eyes, with rivals,
// crowd and the beat to keep. aiming.ts knows what a stroke is worth.
import { clamp, formatTenths, ordinal, sortBy } from "../core/util.ts";
import { gained, glide, LEVELS, newSprint, type Sprint, stroke, strokeAt, strokeZones } from "../race/aiming.ts";
import { html, type Html, cls } from "./html.ts";
import { flag } from "./parts.ts";
import { settings } from "./settings.ts";
import { loop, play } from "./sound.ts";
import { forest, hint, hintSeen, openStage, scatter, sky, snowfall, type Stage } from "./stage.ts";
import { flagColors } from "./theme.ts";

/** Someone to beat: when they are at the line, on the race clock and in the time that counts. */
export interface Rival {
  name: string;
  nation: string;
  tEnd: number;
  raceTime: number;
}
export interface Finish {
  name: string;
  nation: string;
  /** Without the player, as for the rivals. */
  tEnd: number;
  raceTime: number;
  seconds: number;
  legs: number;
  /** Metres a second. */
  speed: number;
  venue: string;
  board: string;
  snow: number;
  rivals: Rival[];
  /** They ski next to each other; otherwise it is against the clock. */
  together: boolean;
  /** In their own country. */
  home?: boolean;
}
/** Nobody races in white. */
const suitOf = (nation: string): string[] => sortBy(flagColors(nation), (c) => c === "#ffffff" ? 1 : 0);
const SHOW_RESULT = 1.6, READY = 1.3, EYES = 1.55, SPAN = 1.35;

export function sprintYourself(f: Finish, done: (gain: number) => void): void {
  const s: Sprint = newSprint(f.seconds, f.legs, LEVELS[settings.level]), crowd = loop(950, f.home ? 0.08 : 0.05), wind = loop(500, 0.08), images = new Map([...f.rivals, f].map((r) => { const i = new Image(); i.src = `CountryFlags/${r.nation}.png`; return [r.nation, i]; }));
  let ready = -READY, over = 0, push = 0, plant = 0;
  hintSeen("sprint");
  const ahead = () => f.seconds - s.left - s.time; // seconds won so far
  function go(side: "left" | "right"): void {
    if (over || ready < 0) return;
    const kind = stroke(s, side);
    push = kind === "fast" ? 1 : kind === "steady" ? 0.7 : 0.3;
    plant = 1;
    play(kind === "fast" ? "power" : kind === "slip" ? "slip" : "glide");
  }
  function finish(gain: number, wait = 0): void {
    over = 0.001 + wait;
    const place = placeWith(gain);
    s.time = f.seconds - gain;
    s.left = 0;
    play(place <= 10 || f.together ? "cheer" : "glide");
  }
  const mine = (gain: number) => f.raceTime - gain, placeWith = (gain: number) => 1 + f.rivals.filter((r) => r.raceTime < mine(gain)).length;

  openStage("sprint", (stage, dt) => {
    if (ready < 0) ready += dt;
    else if (!over && glide(s, dt)) finish(clamp(gained(s), -3, 3));
    push *= Math.exp(-dt * 3);
    plant *= Math.exp(-dt * 4.5);
    crowd(1 + 3.5 * (1 - s.left / s.all));
    picture(stage);
    if (over && (over += dt) > SHOW_RESULT) {
      crowd(null);
      wind(null);
      stage.close();
      done(clamp(gained(s), -3, 3));
    }
  }, {
    pointerdown(e, stage) {
      if ((e.target as Element).closest("button")) return;
      go((e as PointerEvent).clientX < stage.width / 2 ? "left" : "right");
    },
    click(e) { if ((e.target as Element).closest("button") && !over) finish(0, SHOW_RESULT - 0.6); },
    keydown(e) {
      const { key, repeat } = e as KeyboardEvent;
      if (repeat) return;
      if (key === "Escape" && !over) finish(0, SHOW_RESULT - 0.6);
      if (key === "ArrowLeft" || key.toLowerCase() === "a") go("left");
      if (key === "ArrowRight" || key.toLowerCase() === "d") go("right");
    },
  });

  function picture(stage: Stage): void {
    const { draw: c, width: w, height: h } = stage, left = Math.max(0, s.left) * f.speed + (over ? -over * f.speed * 0.6 : 0), gone = s.all * f.speed - left, bob = Math.sin(clamp(strokeAt(s), 0, 1.3) * Math.PI) * 0.05;
    const lean = (s.side === "left" ? -1 : s.side === "right" ? 1 : 0) * push, horizon = h * 0.4 + bob * 60, f0 = h * 0.95, cx = w / 2 - lean * w * 0.012;
    /** From metres (sideways, up, ahead) to the screen. */
    const see = (x: number, up: number, z: number) => ({ x: cx + (x - lean * 0.18) * f0 / z, y: horizon + (EYES + bob - up) * f0 / z, k: f0 / z });
    const quad = (color: string, ...at: [number, number, number][]) => {
      c.fillStyle = color;
      c.beginPath();
      for (const [x, up, z] of at) { const p = see(x, up, z); c.lineTo(p.x, p.y); }
      c.fill();
    };
    const snow = f.snow >= 0.3, NEAR = 1.1, FAR = 130;
    sky(c, w, horizon + 2, snow);
    forest(c, w, horizon - h * 0.2, horizon + 2, cx * 0.4, snow ? "#7f8d99" : "#45637a", 5, 36);
    forest(c, w, horizon - h * 0.12, horizon + 2, cx * 0.7, snow ? "#64737e" : "#27434f", 60, 48);
    c.fillStyle = "#e9eff4";
    c.fillRect(0, horizon, w, h - horizon);
    quad("#f8fafc", [-5, 0, NEAR], [5, 0, NEAR], [5, 0, FAR], [-5, 0, FAR]);
    // Grooves across the snow show the speed, blue lines the lanes
    for (let i = Math.floor(gone / 3); i < (gone + 60) / 3; i++) {
      const z = i * 3 - gone;
      if (z > NEAR) quad("rgba(150,172,192,0.25)", [-5, 0, z], [5, 0, z], [5, 0, z + 0.5], [-5, 0, z + 0.5]);
    }
    for (const x of [-1.7, 1.7]) quad("rgba(70,125,185,0.5)", [x - 0.05, 0, NEAR], [x + 0.05, 0, NEAR], [x + 0.05, 0, FAR], [x - 0.05, 0, FAR]);

    // The stands from far to near, with the boards in front of them
    const COATS = ["#c0392b", "#2c5f9e", "#e0a526", "#2f7d5b", "#34404e", "#d8dde3", "#8a4b9c", "#d86a34", ...f.home ? [...flagColors(f.nation), ...flagColors(f.nation)] : []], banner = images.get(f.nation)!, cheer = stage.time * 7;
    for (let i = Math.floor((gone + 74) / 0.95); i > gone / 0.95 + 2; i--) {
      const z = i * 0.95 - gone;
      for (const side of [-1, 1]) {
        for (let row = 2; row >= 0; row--) {
          const id = i * 6 + row * 2 + (side > 0 ? 1 : 0), jump = Math.max(0, Math.sin(cheer + 9 * scatter(id))) * 0.16, p = see(side * (6 + row * 0.9 + 0.3 * scatter(id + 7)), 1.05 + row * 0.5 + jump, z), r = p.k * 0.2;
          if (r < 0.7 || p.x < -40 || p.x > w + 40) continue;
          c.fillStyle = COATS[Math.floor(scatter(id + 3) * COATS.length)];
          c.fillRect(p.x - r * 1.15, p.y, r * 2.3, r * 4.4);
          c.fillStyle = "#e8c3a2";
          c.beginPath();
          c.arc(p.x, p.y - r * 0.5, r * 0.78, 0, 7);
          c.fill();
          // At home every few people wave a flag
          if (f.home && r > 1.6 && scatter(id + 11) < 0.16 && banner.complete && banner.naturalWidth) c.drawImage(banner, p.x + Math.sin(cheer * 0.6 + id) * r * 0.5, p.y - r * 5, r * 4.2, r * 2.8);
        }
      }
      if (i % 9 === 0) {
        for (const side of [-1, 1]) {
          quad(i % 2 ? "#17325c" : "#c9d3dd", [side * 5.3, 0, z], [side * 5.3, 0, z + 8], [side * 5.3, 0.95, z + 8], [side * 5.3, 0.95, z]);
        }
      }
    }
    // The finish
    if (left > NEAR) arch(c, see, left);
    if (left > NEAR) quad("#d4483f", [-5, 0, left], [5, 0, left], [5, 0, left + 0.6], [-5, 0, left + 0.6]);

    // Those in front, the farthest first
    if (f.together) {
      f.rivals.map((r, i) => ({ r, i, z: left - (r.tEnd - (f.tEnd - f.seconds) - s.time) * f.speed })).filter((x) => x.z > 1.6 && x.z < 70).sort((a, b) => b.z - a.z)
        .forEach(({ r, i, z }) => skier(c, see(i % 2 ? 1.5 : -1.5, 0, z), r, stage.time, images.get(r.nation)));
    }
    snowfall(c, w, h, stage.time, f.snow, 0.1);
    own(c, w, h, bob);
    hudOf(stage, Math.max(0, left));
  }

  type See = (x: number, up: number, z: number) => { x: number; y: number; k: number };
  function arch(c: CanvasRenderingContext2D, see: See, z: number): void {
    const l = see(-5, 0, z), r = see(5, 0, z), top = see(0, 5, z), low = see(0, 3.7, z), pole = l.k * 0.32;
    c.fillStyle = "#17325c";
    c.fillRect(l.x - pole, top.y, pole, l.y - top.y);
    c.fillRect(r.x, top.y, pole, r.y - top.y);
    c.fillRect(l.x - pole, top.y, r.x - l.x + 2 * pole, low.y - top.y);
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.font = `800 ${l.k * 0.72}px Inter, "Segoe UI", sans-serif`;
    if (l.k > 9) c.fillText((f.board || f.venue).toUpperCase(), (l.x + r.x) / 2, (top.y + low.y) / 2, (r.x - l.x) * 0.92);
  }
  function skier(c: CanvasRenderingContext2D, p: { x: number; y: number; k: number }, r: Rival, t: number, image?: HTMLImageElement): void {
    const k = p.k, [suit, trim] = suitOf(r.nation), swing = Math.sin(t * 5.2 + r.name.length), x = p.x + swing * k * 0.12, y = p.y;
    c.lineCap = "round";
    const line = (color: string, wide: number, ...at: [number, number][]) => {
      c.strokeStyle = color;
      c.lineWidth = Math.max(1, k * wide);
      c.beginPath();
      for (const [a, b] of at) c.lineTo(x + a * k, y - b * k);
      c.stroke();
    };
    c.fillStyle = "rgba(40,60,80,0.18)";
    c.beginPath();
    c.ellipse(x, y, k * 0.6, k * 0.09, 0, 0, 7);
    c.fill();
    line("#1c222a", 0.05, [-0.12, 0.02], [-0.5 - 0.2 * swing, 0.12]);
    line("#1c222a", 0.05, [0.12, 0.02], [0.5 - 0.2 * swing, 0.12]);
    line(suit, 0.17, [-0.12, 0.06], [-0.15 - 0.05 * swing, 0.45], [-0.07, 0.86]);
    line(suit, 0.17, [0.12, 0.06], [0.15 - 0.05 * swing, 0.45], [0.07, 0.86]);
    line(suit, 0.36, [0, 0.92], [0, 1.32]);
    line(trim ?? "#fff", 0.09, [-0.12, 1.04], [0.12, 1.04]);
    // The rifle on the back
    line("#20262d", 0.07, [-0.13, 0.95], [0.14, 1.55]);
    for (const side of [-1, 1]) {
      line(suit, 0.1, [side * 0.18, 1.35], [side * (0.36 + 0.08 * swing), 1.08 + 0.12 * swing]);
      line("#39424d", 0.025, [side * (0.36 + 0.08 * swing), 1.12 + 0.12 * swing], [side * 0.52, 0.02]);
    }
    c.fillStyle = suit;
    c.beginPath();
    c.arc(x, y - k * 1.62, k * 0.135, 0, 7);
    c.fill();
    if (k < 15) return;
    const high = Math.min(22, Math.max(11, k * 0.2)), top = y - k * 1.9 - high;
    if (image?.complete && image.naturalWidth) c.drawImage(image, x - high * 0.75, top - high * 0.4, high * 1.5, high);
    c.fillStyle = "#fff";
    c.strokeStyle = "rgba(8,12,18,0.85)";
    c.lineWidth = high * 0.24;
    c.lineJoin = "round";
    c.font = `700 ${high * 0.82}px Inter, "Segoe UI", sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    c.strokeText(r.name, x, top - high * 0.6);
    c.fillText(r.name, x, top - high * 0.6);
  }
  /** The athlete's own skis and poles. */
  function own(c: CanvasRenderingContext2D, w: number, h: number, bob: number): void {
    const at = clamp(strokeAt(s), 0, 1.3), cx = w / 2;
    for (const side of [-1, 1]) {
      const working = (s.side === "left") === (side < 0) && s.side !== null, out = working ? 0.05 + 0.1 * at : 0.15 - 0.06 * at, x = cx + side * w * 0.055;
      c.save();
      c.translate(x, h * 1.03 + bob * 90);
      c.rotate(side * (0.1 + out));
      const g = c.createLinearGradient(0, -h * 0.3, 0, 0);
      g.addColorStop(0, "#1d2733");
      g.addColorStop(1, "#0f1720");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(-w * 0.0085, 0);
      c.lineTo(-w * 0.0055, -h * 0.27);
      c.quadraticCurveTo(0, -h * 0.315, w * 0.0055, -h * 0.27);
      c.lineTo(w * 0.0085, 0);
      c.fill();
      c.fillStyle = suitOf(f.nation)[0];
      c.fillRect(-w * 0.0045, -h * 0.2, w * 0.009, h * 0.08);
      c.restore();
      // Poles swing forward and are planted with every stroke
      const reach = plant, hx = cx + side * w * (0.2 - 0.02 * reach), hy = h * (0.86 - 0.13 * reach), px = cx + side * w * 0.17, py = h * (0.98 - 0.26 * (1 - reach) * (at < 1 ? 1 - at : 0) - 0.06);
      c.strokeStyle = "#2a333e";
      c.lineWidth = 5;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(hx, hy);
      c.lineTo(px - side * w * 0.012, Math.min(py, h * 0.97) + h * 0.03);
      c.stroke();
      c.strokeStyle = suitOf(f.nation)[0];
      c.lineWidth = h * 0.075;
      c.beginPath();
      c.moveTo(cx + side * w * 0.33, h * 1.1);
      c.lineTo(hx, hy);
      c.stroke();
      c.fillStyle = "#161c24";
      c.beginPath();
      c.arc(hx, hy, h * 0.043, 0, 7);
      c.fill();
    }
  }
  function hudOf(stage: Stage, left: number): void {
    const gain = over ? gained(s) : ahead(), me = mine(gain), place = placeWith(gain), z = strokeZones(s), next = s.side === "left" ? "right" : "left", share = (x: number) => `${(100 * clamp(x / SPAN, 0, 1)).toFixed(1)}%`;
    const front = f.rivals.filter((r) => r.raceTime < me).sort((a, b) => b.raceTime - a.raceTime)[0], back = f.rivals.filter((r) => r.raceTime >= me).sort((a, b) => a.raceTime - b.raceTime)[0];
    const rival = (r: Rival | undefined, sign: string): Html | false => !!r && Math.abs(r.raceTime - me) < 60 && html`<div class="sprint-rival">${flag(r.nation, 15)}<span>${r.name}</span><b>${sign}${Math.abs(r.raceTime - me).toFixed(1)}</b></div>`;
    const key = (side: "left" | "right", sign: string) => html`<span class="${cls("sprint-key", next === side && ready >= 0 && "is-next")}">${sign}</span>`;
    stage.hud(html`<div class="stage__who">${flag(f.nation, 20)}<b>${f.name}</b><span>${Math.round(left)} m</span></div><div class="stage__clock">${formatTenths(Math.max(0, over ? me : f.raceTime - f.seconds + s.time))}</div>
      <div class="sprint-gaps">${rival(front, "+")}<div class="sprint-place">${ordinal(place)}</div>${rival(back, "\u2212")}</div>
      ${!over && html`<div class="sprint-beat">${key("left", "\u2190")}<div class="${cls("sprint-bar", s.last && s.since < 0.22 && `was-${s.last}`)}"><i class="is-fast" style="left:${share(z.fast)};right:calc(100% - ${share(z.steady)})"></i><i class="is-steady" style="left:${share(z.steady)};right:calc(100% - ${share(z.late)})"></i>
        <u style="left:${share(ready < 0 ? 0 : strokeAt(s))}"></u></div>${key("right", "\u2192")}<div class="sprint-power"><span>Legs</span><div><i style="width:${(100 * s.power).toFixed(0)}%"></i></div></div></div>`}
      ${ready < 0 && hint("sprint", "Left and right in turn. Green keeps the pace, gold is faster but costs legs")}
      ${over > 0 && html`<div class="stage__result"><b>${ordinal(place)}</b></div>`}
      ${!over && html`<button type="button" class="stage__leave">Let them ski</button>`}`);
  }
}
