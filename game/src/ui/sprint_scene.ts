// The player skis the last metres: the finish straight through the athlete's eyes, with rivals,
// crowd and the beat to keep. Tuck in behind somebody, choose when to
// go all in, and throw a foot over the line. aiming.ts knows what a stroke is worth.
import { clamp, formatTenths, ordinal } from "../core/util.ts";
import { canLunge, gained, glide, goAll, LEVELS, newSprint, type Sprint, stroke, strokeAt, strokeZones } from "../race/aiming.ts";
import { html, type Html, cls } from "./html.ts";
import { flag } from "./parts.ts";
import { crowded } from "./race_state.ts";
import { settings } from "./settings.ts";
import { ownSkis, skier } from "./skier.ts";
import { loop, play } from "./sound.ts";
import { forest, groundColors, hint, hintSeen, openStage, scatter, sky, snowfall, type Stage } from "./stage.ts";
import { flagColors, flagFile } from "./theme.ts";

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
const SHOW_RESULT = 1.6, READY = 1.3, EYES = 1.55, SPAN = 1.35;

export function sprintYourself(f: Finish, done: (gain: number) => void): void {
  const s: Sprint = newSprint(f.seconds, f.legs, LEVELS[settings.level]), crowd = loop(950, !crowded() ? 0 : f.home ? 0.08 : 0.05), wind = loop(500, 0.08), images = new Map([...f.rivals, f].map((r) => { const i = new Image(); i.src = flagFile(r.nation); return [r.nation, i]; }));
  let ready = -READY, over = 0, push = 0, plant = 0;
  hintSeen("sprint_kick");
  const ahead = () => f.seconds - s.left - s.time; // seconds won so far
  /** Seconds a rival is ahead. They make their moves, too, but are at the line when they are in the race. */
  const leads = (r: Rival, me: number): number => {
    const at = clamp(1 - s.left / s.all, 0, 1), id = r.name.length + r.name.charCodeAt(1), move = f.together && !over ? 0.45 * Math.sin(Math.PI * at) * Math.sin(2 * Math.PI * (1.5 * at + scatter(id))) : 0;
    return me - r.raceTime + move;
  };
  /** Right behind somebody the air is still. */
  const shelter = (): Rival | undefined => f.together && !over ? f.rivals.map((r) => ({ r, by: leads(r, mine(ahead())) })).filter((x) => x.by > 0.12 && x.by < 1.4).sort((a, b) => a.by - b.by)[0]?.r : undefined;
  function kick(): void {
    if (over || ready < 0) return;
    const what = goAll(s);
    if (!what) return;
    push = 1;
    plant = 1;
    play("power", what === "kick" ? 1.4 : 1);
    if (what === "kick" && crowded()) play("cheer", 0.35);
  }
  /** Leaving it to them doesn't give back what is lost already. */
  function leave(): void {
    if (!over && !s.kicked) finish(Math.min(0, ahead()), SHOW_RESULT - 0.6);
  }
  function go(side: "left" | "right"): void {
    if (over || ready < 0 || s.lunge !== null) return;
    const kind = stroke(s, side, !s.kicked && !!shelter()); // who goes all in is out in the wind
    push = kind === "fast" ? 1 : kind === "steady" ? 0.7 : 0.3;
    plant = 1;
    play(kind === "fast" ? "power" : kind === "slip" ? "slip" : "glide");
  }
  function finish(gain: number, wait = 0): void {
    over = 0.001 + wait;
    const place = placeWith(gain);
    s.time = f.seconds - gain;
    s.left = 0;
    s.lunge = null; // counted now
    play(crowded() && (place <= 10 || f.together) ? "cheer" : "glide");
  }
  const mine = (gain: number) => f.raceTime - gain, placeWith = (gain: number) => 1 + f.rivals.filter((r) => leads(r, mine(gain)) > 0).length;

  openStage("sprint", (stage, dt) => {
    if (ready < 0) ready += dt;
    else if (!over && glide(s, dt)) finish(clamp(gained(s), -3, 3));
    push *= Math.exp(-dt * 3);
    plant *= Math.exp(-dt * 4.5);
    crowd?.(1 + 3.5 * (1 - s.left / s.all));
    picture(stage);
    if (over && (over += dt) > SHOW_RESULT) {
      crowd?.(null);
      wind?.(null);
      stage.close();
      done(clamp(gained(s), -3, 3));
    }
  }, {
    pointerdown(e, stage) {
      if ((e.target as Element).closest(".sprint-kick")) return kick();
      if ((e.target as Element).closest("button")) return;
      go((e as PointerEvent).clientX < stage.width / 2 ? "left" : "right");
    },
    click(e) { if ((e.target as Element).closest(".stage__leave")) leave(); },
    keydown(e) {
      const { key, repeat } = e as KeyboardEvent;
      if (repeat) return;
      if (key === "Escape") leave();
      if (key === " " || key === "ArrowUp" || key.toLowerCase() === "w") {
        e.preventDefault();
        kick();
      }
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
    const snow = f.snow >= 0.3, land = groundColors(), color = (c: number[]) => `rgb(${c})`, NEAR = 1.1, FAR = 130;
    sky(c, w, horizon + 2, snow);
    forest(c, w, horizon - h * 0.2, horizon + 2, cx * 0.4, snow ? "#7f8d99" : "#45637a", 5, 36);
    forest(c, w, horizon - h * 0.12, horizon + 2, cx * 0.7, snow ? "#64737e" : "#27434f", 60, 48);
    c.fillStyle = color(land.verge);
    c.fillRect(0, horizon, w, h - horizon);
    quad(color(land.track[0]), [-5, 0, NEAR], [5, 0, NEAR], [5, 0, FAR], [-5, 0, FAR]);
    // Grooves across the track show the speed, blue lines the lanes
    for (let i = Math.floor(gone / 3); i < (gone + 60) / 3; i++) {
      const z = i * 3 - gone;
      if (z > NEAR) quad(land.groove, [-5, 0, z], [5, 0, z], [5, 0, z + 0.5], [-5, 0, z + 0.5]);
    }
    for (const x of [-1.7, 1.7]) quad(land.line, [x - 0.05, 0, NEAR], [x + 0.05, 0, NEAR], [x + 0.05, 0, FAR], [x - 0.05, 0, FAR]);

    // The stands from far to near, with the boards in front of them
    const COATS = ["#c0392b", "#2c5f9e", "#e0a526", "#2f7d5b", "#34404e", "#d8dde3", "#8a4b9c", "#d86a34", ...f.home ? [...flagColors(f.nation), ...flagColors(f.nation)] : []], banner = images.get(f.nation)!, cheer = stage.time * 7;
    for (let i = Math.floor((gone + 74) / 0.95); i > gone / 0.95 + 2; i--) {
      const z = i * 0.95 - gone;
      if (crowded()) for (const side of [-1, 1]) {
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
      f.rivals.map((r, i) => ({ r, i, z: left - (r.tEnd - (f.tEnd - f.seconds) - s.time) * f.speed + (leads(r, 0) + r.raceTime) * f.speed })).filter((x) => x.z > 1.6 && x.z < 70).sort((a, b) => b.z - a.z)
        .forEach(({ r, i, z }) => skier(c, see(i % 2 ? 1.5 : -1.5, 0, z), r, stage.time, images.get(r.nation)));
    }
    snowfall(c, w, h, stage.time, f.snow, 0.1);
    ownSkis(c, w, h, bob, f.nation, s.side, clamp(strokeAt(s), 0, 1.3), plant);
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
  function hudOf(stage: Stage, left: number): void {
    const gain = over ? gained(s) : ahead(), me = mine(gain), place = placeWith(gain), z = strokeZones(s), next = s.side === "left" ? "right" : "left", share = (x: number) => `${(100 * clamp(x / SPAN, 0, 1)).toFixed(1)}%`;
    const gaps = f.rivals.map((r) => ({ r, by: leads(r, me) })).sort((a, b) => Math.abs(a.by) - Math.abs(b.by)), front = gaps.find((x) => x.by > 0), back = gaps.find((x) => x.by <= 0), tucked = shelter(), last = canLunge(s);
    const rival = (x: typeof gaps[number] | undefined, sign: string): Html | false => !!x && Math.abs(x.by) < 60 && html`<div class="sprint-rival">${flag(x.r.nation, 15)}<span>${x.r.name}</span><b>${sign}${Math.abs(x.by).toFixed(1)}</b></div>`;
    const key = (side: "left" | "right", sign: string) => html`<span class="${cls("sprint-key", next === side && ready >= 0 && "is-next")}">${sign}</span>`;
    stage.hud(html`<div class="stage__who">${flag(f.nation, 20)}<b>${f.name}</b><span>${Math.round(left)} m</span></div><div class="stage__clock">${formatTenths(Math.max(0, over ? me : f.raceTime - f.seconds + s.time))}</div>
      <div class="sprint-gaps">${rival(front, "+")}<div class="sprint-place">${ordinal(place)}</div>${rival(back, "\u2212")}</div>
      ${!over && html`<div class="sprint-beat">${key("left", "\u2190")}<div class="${cls("sprint-bar", s.last && s.since < 0.22 && `was-${s.last}`)}"><i class="is-fast" style="left:${share(z.fast)};right:calc(100% - ${share(z.steady)})"></i><i class="is-steady" style="left:${share(z.steady)};right:calc(100% - ${share(z.late)})"></i>
        <u style="left:${share(ready < 0 ? 0 : strokeAt(s))}"></u></div>${key("right", "\u2192")}<div class="${cls("sprint-power", s.power < 0.2 && "is-low")}"><span>Legs</span><div><i style="width:${(100 * s.power).toFixed(0)}%"></i></div></div>
        <div class="sprint-more"><button type="button" class="${cls("sprint-kick", (last || !s.kicked) && ready >= 0 && "is-ready", last && "is-lunge")}" tabindex="-1">${last ? "Lunge" : s.blown ? "Empty" : s.kicked ? "All in" : "Kick"}</button><span>${tucked && !s.kicked && `Behind ${tucked.name}`}</span></div></div>`}
      ${ready < 0 && hint("sprint_kick", "Left and right on the beat. Space to kick when your legs can make it to the line, and again at the line to lunge")}
      ${over > 0 && html`<div class="stage__result"><b>${ordinal(place)}</b>${f.together && gaps.length > 0 && Math.abs(gaps[0].by) < 0.1 && html`<span>Photo finish</span>`}</div>`}
      ${!over && !s.kicked && html`<button type="button" class="stage__leave">Let them ski</button>`}`);
  }
}
