// The player skis the big climb: hold to push, let go to breathe. The road goes up between people
// and trees, with the skiers who are there in the race. climb.ts knows what it does to the heart.
import { clamp, ordinal, sortBy, surname } from "../core/util.ts";
import { climbOn, climbResult, type ClimbResult, newClimb, steepAt, steepNow, CLIMB_PART, climbTime } from "../race/climb.ts";
import { FORMATS } from "../race/formats.ts";
import { aimNow, LAP_PARTS, legsAt, type Race } from "../race/simulate.ts";
import { snowAt } from "../race/weather.ts";
import { cls, html, type Html } from "./html.ts";
import { flag } from "./parts.ts";
import { crowded } from "./race_state.ts";
import { settings } from "./settings.ts";
import { ownSkis, skier } from "./skier.ts";
import { loop, play } from "./sound.ts";
import { forest, groundColors, hint, hintSeen, openStage, scatter, sky, snowfall, type Stage } from "./stage.ts";
import { flagColors, flagFile } from "./theme.ts";

/** Someone to compare with: how many seconds they are ahead at the bottom and at the top, if the player's athlete just skis. */
interface Other {
  name: string;
  nation: string;
  bottom: number;
  top: number;
  /** They are there to be seen. */
  near: boolean;
  /** They count for the place. */
  counts: boolean;
}
export interface Hill {
  name: string;
  nation: string;
  venue: string;
  seconds: number;
  legs: number;
  aim: number;
  /** Metres a second. */
  speed: number;
  snow: number;
  others: Other[];
  /** Nobody races against the clock here: the order on the course is the place. */
  together: boolean;
  home?: boolean;
}
/** What the scene needs to know from a race. `time`: when the athlete is at the bottom. */
export function hillOf(race: Race, name: string, time: number, wins: boolean, venue: string): Hill {
  const { events, engine } = race, e = events.find((e) => e.fullName === name && e.tStart <= time && e.tEnd > time)!, { seconds } = climbTime(e);
  const from = (time - e.tStart) / e.segmentSeconds, to = from + seconds / e.segmentSeconds, team = e.leg !== undefined;
  const others = events.filter((r) => r !== e && r.checkpointType !== "SHOOT" && r.part === CLIMB_PART && !r.lapped).map((r): Other => ({
    name: team ? r.nation : surname(r.fullName), nation: r.nation, bottom: time - (r.tStart + from * r.segmentSeconds), top: time + seconds - (r.tStart + to * r.segmentSeconds),
    near: true, counts: wins && r.checkpointIndex === e.checkpointIndex,
  }));
  // Against the clock those who have been here before count
  const clock = wins ? [] : events.filter((r) => r !== e && r.checkpointIndex === e.checkpointIndex && r.tEnd <= e.tEnd).map((r): Other => ({ name: surname(r.fullName), nation: r.nation, bottom: e.raceTime - r.raceTime, top: e.raceTime - r.raceTime, near: false, counts: true }));
  return {
    name, nation: e.nation, venue, seconds, legs: legsAt(events, time).get(name)!, aim: aimNow(race, name, time) ?? 0, snow: snowAt(engine, time), together: wins,
    speed: 720 * FORMATS[engine.draws[0]!.raceType].skiKm[e.gender] / LAP_PARTS / e.segmentSeconds, others: [...others.filter((o) => o.counts || Math.abs(o.bottom) < 30), ...clock],
  };
}

const READY = 1.4, SHOW_RESULT = 1.5, EYES = 1.55, STEP = 2, FAR = 84;
const COATS = ["#c0392b", "#2c5f9e", "#e0a526", "#2f7d5b", "#34404e", "#d8dde3", "#8a4b9c", "#d86a34"];
/** From flat to a wall, as a share of the way ahead. */
const grade = (steep: number) => 0.03 + 0.2 * steep;

/** `done`: what it changed, and the seconds it took; null if the athlete skied it alone. */
export function climbYourself(f: Hill, done: (climb: { result: ClimbResult; seconds: number; cracked: boolean } | null) => void): void {
  const c = newClimb(f.venue, f.seconds, f.legs, f.aim, settings.level), wind = loop(500, 0.06), crowd = loop(950, !crowded() ? 0 : f.home ? 0.09 : 0.055), long = f.seconds * f.speed;
  const images = new Map([...f.others.filter((o) => o.near), f].map((r) => { const i = new Image(); i.src = flagFile(r.nation); return [r.nation, i]; }));
  let ready = -READY, over = 0, push = false, side: "left" | "right" = "left", stroke = 0, plant = 0, beat = 0, breath = 0, left = false;
  hintSeen("climb");

  /** Seconds they are ahead now. Some attack where it is steep and pay for it, but nobody gets further than in the race. */
  const ahead = (o: Other): number => {
    const at = clamp(c.done / c.all, 0, 1), id = o.name.length + o.name.charCodeAt(1), surge = o.near ? 0.9 * Math.sin(Math.PI * at) * Math.sin(2 * Math.PI * (at * 1.5 + scatter(id))) * scatter(id + 40) : 0;
    return o.bottom + (o.top - o.bottom) * at + surge - (c.done - c.time);
  };
  const behind = (): Other | undefined => sortBy(f.others.filter((o) => o.near && ahead(o) > 0.15 && ahead(o) < 1.7), ahead)[0];

  function leave(): void {
    left = true;
    end();
  }
  function end(): void {
    crowd(null);
    wind(null);
    stage.close();
    done(left ? null : { result: climbResult(c), seconds: f.seconds - climbResult(c).gain, cracked: c.cracks > 0 });
  }
  const stage = openStage("climb", (stage, dt) => {
    if (left) return;
    if (ready < 0) ready += dt;
    else if (!over) {
      const before = c.cracks, top = climbOn(c, dt, push, !!behind());
      if (c.cracks > before) play("slip");
      if (top) {
        over = 0.001;
        if (crowded()) play("cheer", f.home ? 1 : 0.5);
      }
    }
    // The harder they go, the quicker the strokes, the heart and the breath
    const rate = over ? 0.6 : 0.75 + 0.9 * c.effort;
    stroke += dt * rate;
    plant *= Math.exp(-dt * 4.5);
    if (stroke >= 1 && ready > -0.6) {
      stroke = 0;
      plant = 1;
      side = side === "left" ? "right" : "left";
      play(c.effort > 0.75 ? "power" : "glide", 0.35 + 0.4 * c.effort);
    }
    if ((beat += dt * bpm() / 60) >= 1) {
      beat = 0;
      if (c.heart > 0.6) play("heart", 0.35 + 0.8 * (c.heart - 0.6));
    }
    if ((breath += dt * (0.45 + 0.5 * c.heart)) >= 1) {
      breath = 0;
      play("breathOut", 0.6 + c.heart);
    }
    crowd(0.8 + 2.4 * steepNow(c));
    picture(stage);
    if (over && (over += dt) > SHOW_RESULT) end();
  }, {
    pointerdown(e) { if (!(e.target as Element).closest("button")) push = true; },
    pointerup() { push = false; },
    pointercancel() { push = false; },
    pointerleave() { push = false; },
    click(e) { if ((e.target as Element).closest("button") && !over) leave(); },
    keydown(e) {
      const { key } = e as KeyboardEvent;
      if (key === "Escape" && !over) leave();
      else if (key === " " || key === "ArrowUp" || key.toLowerCase() === "w") { e.preventDefault(); push = true; }
    },
    keyup(e) { const { key } = e as KeyboardEvent; if (key === " " || key === "ArrowUp" || key.toLowerCase() === "w") push = false; },
  });
  const bpm = () => 148 + 44 * c.heart;

  function picture(stage: Stage): void {
    const { draw: g, width: w, height: h } = stage, gone = Math.min(long, c.done * f.speed) + (over ? over * f.speed * 0.5 : 0), snow = f.snow >= 0.3, land = groundColors(), people = crowded(), here = grade(steepAt(c.shape, gone / long));
    const bob = Math.sin(clamp(stroke, 0, 1) * Math.PI) * 0.05, lean = (side === "left" ? -1 : 1) * plant * c.effort, f0 = h * 0.95, cx = w / 2 - lean * w * 0.01;
    // Looking up the hill: the steeper it is here, the higher the eyes go
    const horizon = h * 0.43 + bob * 50, tilt = here * 0.22;
    const slope = (at: number) => at > long ? 0.01 : grade(steepAt(c.shape, at / long)), bend = (at: number) => 7 * Math.sin(at / 46) + 3 * Math.sin(at / 19);
    // How the road goes on, a step at a time: up against the eyes, and to the sides
    const start = Math.floor(gone / STEP) * STEP - gone, road: { z: number; up: number; x: number }[] = [];
    let up = start * (here - tilt);
    const turn = (bend(gone + 1) - bend(gone)), side0 = bend(gone);
    for (let z = start; z < FAR; z += STEP) {
      road.push({ z, up, x: bend(gone + z) - side0 - turn * z });
      up += STEP * (slope(gone + z) - tilt);
    }
    const see = (x: number, y: number, z: number) => ({ x: cx + (x - lean * 0.15) * f0 / z, y: horizon + (EYES + bob - y) * f0 / z, k: f0 / z });
    /** On the road, `x` metres beside its middle. */
    const at = (x: number, z: number, y = 0) => { const i = clamp((z - start) / STEP, 0, road.length - 1.001), n = Math.floor(i), k = i - n, a = road[n], b = road[n + 1]; return see(a.x + (b.x - a.x) * k + x, a.up + (b.up - a.up) * k + y, z); };

    sky(g, w, h * 0.75, snow);
    const ridge = at(0, FAR - 3).y + 8;
    forest(g, w, ridge - h * 0.2, ridge + 24, cx * 0.4 - turn * 900, snow ? "#7f8d99" : "#45637a", 5, 40);
    forest(g, w, ridge - h * 0.11, ridge + 24, cx * 0.7 - turn * 1300, snow ? "#64737e" : "#27434f", 60, 52);

    const seen = f.others.filter((o) => o.near).map((o, i) => ({ o, i, z: ahead(o) * f.speed })).filter((x) => x.z > 1.6 && x.z < FAR - 6), cheer = stage.time * 7, banner = images.get(f.nation)!;
    for (let n = road.length - 2; n >= 0; n--) {
      const near = road[n], far = road[n + 1], z = Math.max(near.z, 0.9), mark = Math.round((gone + near.z) / STEP), steep = steepAt(c.shape, (gone + near.z) / long);
      if (far.z <= 0.9) continue;
      const a = at(-4, z), b = at(4, z), d = at(4, far.z), e = at(-4, far.z);
      // The hill itself; steep stretches lie in the shade
      const light = 1 - 0.13 * steep;
      const shade = ([r, gr, b]: number[]) => `rgb(${r * light},${gr * light},${b * light})`;
      g.fillStyle = shade(land.verge);
      g.fillRect(0, e.y, w, h - e.y);
      g.fillStyle = shade(land.track[mark % 2]);
      g.beginPath();
      for (const p of [a, b, d, e]) g.lineTo(p.x, p.y);
      g.fill();
      for (const x of [-4.1, 4.1]) {
        const p = at(x, z), q = at(x, far.z);
        g.strokeStyle = land.line;
        g.lineWidth = Math.max(1, p.k * 0.05);
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(q.x, q.y);
        g.stroke();
      }
      for (const way of [-1, 1]) {
        const id = mark * 2 + (way > 0 ? 1 : 0);
        // Trees where it is quiet, people where it hurts
        if (scatter(id + 70) < 0.55) tree(g, at(way * (9.5 + 9 * scatter(id)), Math.max(z, 2)), 5 + 4 * scatter(id + 9), snow);
        if (people && (steep > 0.5 || gone + near.z > long - 12)) {
          for (let row = 1; row >= 0; row--) if (scatter(id * 3 + row) < 0.85) fan(g, at(way * (4.9 + row * 0.95 + 0.3 * scatter(id + row)), Math.max(z, 1.4), Math.max(0, Math.sin(cheer + 9 * scatter(id + row))) * 0.16), id + row * 501, banner);
        }
      }
      for (const { o, i, z: there } of seen) if (there >= near.z && there < far.z) skier(g, at(i % 2 ? 1.5 : -1.5, there), o, stage.time * (0.8 + 0.1 * (i % 3)), images.get(o.nation));
    }
    snowfall(g, w, h, stage.time, f.snow, 0.1);
    ownSkis(g, w, h, bob, f.nation, side, stroke, plant);
    // Out of breath, the world gets narrow
    const dark = c.cracked ? 0.62 : 0.5 * clamp((c.heart - 0.72) / 0.28, 0, 1), edge = g.createRadialGradient(w / 2, h * 0.45, h * 0.3, w / 2, h * 0.45, w * 0.62);
    edge.addColorStop(0, "rgba(90,8,8,0)");
    edge.addColorStop(1, `rgba(90,8,8,${dark * (0.8 + 0.2 * Math.exp(-beat * 5))})`);
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
    hudOf(stage);
  }
  function tree(g: CanvasRenderingContext2D, p: { x: number; y: number; k: number }, high: number, snow: boolean): void {
    const tall = high * p.k, wide = tall * 0.24;
    if (p.x < -wide || p.x > stage.width + wide) return;
    g.fillStyle = "#3a2f29";
    g.fillRect(p.x - tall * 0.018, p.y - tall * 0.14, tall * 0.036, tall * 0.14);
    for (let i = 0; i < 3; i++) {
      const low = p.y - tall * (0.1 + 0.27 * i), half = wide * (1 - 0.27 * i);
      g.fillStyle = snow ? "#5b6d74" : i % 2 ? "#264a44" : "#1f3f3b";
      g.beginPath();
      g.moveTo(p.x - half, low);
      g.lineTo(p.x, low - tall * 0.42);
      g.lineTo(p.x + half, low);
      g.fill();
    }
  }
  function fan(g: CanvasRenderingContext2D, p: { x: number; y: number; k: number }, id: number, banner: HTMLImageElement): void {
    const r = p.k * 0.2, coats = f.home ? [...COATS, ...flagColors(f.nation), ...flagColors(f.nation)] : COATS, y = p.y - p.k * 1.55;
    if (r < 0.7 || p.x < -60 || p.x > stage.width + 60) return;
    g.fillStyle = "#2a323d";
    g.fillRect(p.x - r * 0.8, p.y - p.k * 0.75, r * 1.6, p.k * 0.75);
    g.fillStyle = coats[Math.floor(scatter(id + 3) * coats.length)];
    g.beginPath();
    g.roundRect(p.x - r * 1.15, y, r * 2.3, p.k * 0.85, r * 0.7);
    g.fill();
    g.fillStyle = "#e8c3a2";
    g.beginPath();
    g.arc(p.x, y - r * 0.6, r * 0.78, 0, 7);
    g.fill();
    if (r > 1.6 && scatter(id + 11) < (f.home ? 0.3 : 0.08) && banner.complete && banner.naturalWidth) g.drawImage(banner, p.x + Math.sin(stage.time * 4 + id) * r * 0.5, y - r * 5, r * 4.2, r * 2.8);
  }

  /** The hill from the side, with everyone on it. */
  function profile(): Html {
    const W = 460, H = 92, points: [number, number][] = [[0, 0]], n = 60;
    for (let i = 1; i <= n; i++) points.push([i / n, points[i - 1][1] + 0.03 + steepAt(c.shape, (i - 0.5) / n) ** 1.6]);
    const high = points[n][1], x = (s: number) => 8 + s * (W - 16), y = (s: number) => { const i = clamp(s, 0, 1) * n, a = Math.floor(i), b = Math.min(n, a + 1); return H - 8 - (points[a][1] + (points[b][1] - points[a][1]) * (i - a)) / high * (H - 24); };
    const line = points.map(([s], i) => `${i ? "L" : "M"}${x(s).toFixed(1)} ${y(s).toFixed(1)}`).join(""), me = clamp(c.done / c.all, 0, 1);
    return html`<svg class="climb-hill" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="climb-hill__body" d="${line}L${x(1)} ${H}L${x(0)} ${H}Z"/><path class="climb-hill__line" d="${line}"/>
      ${f.others.filter((o) => o.near).map((o) => me + ahead(o) / c.all).filter((s) => s >= 0 && s <= 1).map((s) => html`<circle class="climb-hill__other" cx="${x(s).toFixed(1)}" cy="${(y(s) - 4).toFixed(1)}" r="4"/>`)}<circle class="climb-hill__me" cx="${x(me).toFixed(1)}" cy="${(y(me) - 5).toFixed(1)}" r="6.5"/></svg>`;
  }
  function hudOf(stage: Stage): void {
    const all = f.others.filter((o) => o.counts).map((o) => ({ o, by: ahead(o) })), place = 1 + all.filter((x) => x.by > 0).length;
    const front = sortBy(all.filter((x) => x.by > 0), (x) => x.by)[0], back = sortBy(all.filter((x) => x.by <= 0), (x) => -x.by)[0], shelter = behind();
    const rival = (x: { o: Other; by: number } | undefined, sign: string): Html | false => !!x && Math.abs(x.by) < 60 && html`<div class="sprint-rival">${flag(x.o.nation, 15)}<span>${x.o.name}</span><b>${sign}${Math.abs(x.by).toFixed(1)}</b></div>`;
    stage.hud(html`<div class="stage__who">${flag(f.nation, 20)}<b>${f.name}</b><span>${Math.max(0, Math.round(long - c.done * f.speed))} m to the top</span></div>
      <div class="sprint-gaps">${rival(front, "+")}<div class="sprint-place">${ordinal(place)}</div>${rival(back, "\u2212")}</div>
      ${!over && html`<div class="climb-panel">${profile()}<div class="${cls("climb-heart", c.cracked > 0 && "is-cracked")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C5 15.5 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7.5-10 13Z"/></svg><b>${Math.round(bpm())}</b>
        <div class="climb-heart__bar"><i style="width:${(100 * c.heart).toFixed(1)}%"></i></div></div>
        <div class="climb-push"><span class="${cls("climb-key", push && "is-down")}">${push ? "Pushing" : "Hold to push"}</span>${shelter && html`<span class="climb-shelter">Behind ${shelter.name}</span>`}</div></div>`}
      ${ready < 0 && hint("climb", "Hold the space bar to push, let go to breathe. Stay out of the red")}
      ${c.cracked > 0 && !over && html`<div class="stage__result climb-cracked"><b>Cracked!</b></div>`}
      ${over > 0 && html`<div class="stage__result"><b>${ordinal(place)}</b><span>at the top</span></div>`}
      ${!over && html`<button type="button" class="stage__leave">Let them ski</button>`}`);
  }
}
