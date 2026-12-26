// The player skis the big climb: a duel with those around. The road goes up between people and
// trees; space attacks, or goes along with whoever does. climb.ts knows what that is worth.
import { clamp, mean, ordinal, sortBy, surname } from "../core/util.ts";
import {
  ATTACKS, attacking, attackNow, canDrop, CLIMB_PART, climbOn, climbResult, type ClimbResult, type ClimbRival, climbRival, climbTime, freshNow, type Look, lookOf, newClimb, rivalAhead, steepAt, steepNow,
} from "../race/climb.ts";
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

/** Someone on the hill. */
interface Other {
  who: string;
  name: string;
  nation: string;
  rival: ClimbRival;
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
  /** Against the clock: how far those who have been here are ahead. */
  clock: { name: string; nation: string; ahead: number }[];
  home?: boolean;
}
/** What the scene needs to know from a race. `time`: when the athlete is at the bottom. */
export function hillOf(race: Race, name: string, time: number, wins: boolean, venue: string): Hill {
  const { events, engine } = race, e = events.find((e) => e.fullName === name && e.tStart <= time && e.tEnd > time)!, { seconds } = climbTime(e), left = legsAt(events, time), legs = left.get(name)!;
  const from = (time - e.tStart) / e.segmentSeconds, to = from + seconds / e.segmentSeconds, team = e.leg !== undefined, counts = (r: typeof e) => wins && r.checkpointIndex === e.checkpointIndex;
  const here = events.filter((r) => r !== e && r.checkpointType !== "SHOOT" && r.part === CLIMB_PART && !r.lapped)
    .map((r) => ({ r, bottom: time - (r.tStart + from * r.segmentSeconds), top: time + seconds - (r.tStart + to * r.segmentSeconds) })).filter(({ r, bottom }) => counts(r) || Math.abs(bottom) < 30);
  const usual = mean([legs, ...here.filter((x) => Math.abs(x.bottom) < 6).map((x) => left.get(x.r.fullName) ?? legs)]);
  return {
    name, nation: e.nation, venue, seconds, legs, aim: aimNow(race, name, time) ?? 0, snow: snowAt(engine, time), speed: 720 * FORMATS[engine.draws[0]!.raceType].skiKm[e.gender] / LAP_PARTS / e.segmentSeconds,
    others: here.map(({ r, bottom, top }) => ({ who: r.fullName, name: team ? r.nation : surname(r.fullName), nation: r.nation, counts: counts(r), rival: climbRival(bottom, top, (left.get(r.fullName) ?? legs) - usual, r.nation === e.nation, seconds) })),
    clock: wins ? [] : events.filter((r) => r !== e && r.checkpointIndex === e.checkpointIndex && r.tEnd <= e.tEnd).map((r) => ({ name: surname(r.fullName), nation: r.nation, ahead: e.raceTime - r.raceTime })),
  };
}

const READY = 1.4, SHOW_RESULT = 1.5, EYES = 1.55, STEP = 2, FAR = 84;
const COATS = ["#c0392b", "#2c5f9e", "#e0a526", "#2f7d5b", "#34404e", "#d8dde3", "#8a4b9c", "#d86a34"];
/** From flat to a wall, as a share of the way ahead. */
const grade = (steep: number) => 0.03 + 0.2 * steep;

const LOOKS: Record<Look, { text: string; color: string }> = {
  easy: { text: "Looks easy", color: "#e9c14b" }, hard: { text: "Breathing hard", color: "#a9d6f5" }, tired: { text: "Tired", color: "#7fd6a4" }, dropped: { text: "Dropped", color: "#93a3b5" }, "": { text: "", color: "#fff" },
};
const NEWS_SEC = 1.5;

/** `done`: what it changed, and the seconds it took; null if the athlete skied it alone. */
export function climbYourself(f: Hill, done: (climb: { result: ClimbResult; seconds: number; dropped: string[] } | null) => void): void {
  const c = newClimb(f.venue, f.seconds, f.legs, f.aim, settings.level, f.others.map((o) => o.rival)), wind = loop(500, 0.06), crowd = loop(950, !crowded() ? 0 : f.home ? 0.09 : 0.055), long = f.seconds * f.speed;
  const images = new Map([...f.others, ...f.clock, f].map((r) => { const i = new Image(); i.src = flagFile(r.nation); return [r.nation, i]; })), step = f.others.map((_, i) => 3 * scatter(i));
  let ready = -READY, over = 0, side: "left" | "right" = "left", stroke = 0, plant = 0, beat = 0, breath = 0, left = false, told = c.news, effort = 0.5;
  hintSeen("climb_duel");
  const ahead = (o: Other): number => rivalAhead(c, o.rival);
  /** The rival's attack can be answered now, or they are about to go. */
  const goes = (o: Other) => c.open !== null && c.rivals[c.open] === o.rival;

  function leave(): void {
    left = true;
    end();
  }
  function end(): void {
    crowd(null);
    wind(null);
    stage.close();
    const result = climbResult(c);
    done(left ? null : { result, seconds: f.seconds - result.gain, dropped: f.others.filter((o) => o.rival.dropped !== null).map((o) => o.who) });
  }
  function go(): void {
    if (ready < 0 || over || left) return;
    attackNow(c);
    if (c.news?.what === "empty") play("slip", 0.5);
    else if (attacking(c)) {
      stroke = 1;
      play("power", 1.3);
    }
  }
  const stage = openStage("climb", (stage, dt) => {
    if (left) return;
    if (ready < 0) ready += dt;
    else if (!over && climbOn(c, dt)) {
      over = 0.001;
      if (crowded()) play("cheer", f.home ? 1 : 0.5);
    }
    if (c.news !== told) {
      told = c.news;
      if (told?.what === "attack") play("call");
      if (told?.what === "dropped" && crowded()) play("cheer", f.home ? 0.7 : 0.4);
    }
    effort += ((attacking(c) && !over ? 1 : 0.4) - effort) * Math.min(1, dt * 5);
    f.others.forEach((o, i) => {
      const { attack } = o.rival, look = lookOf(c, o.rival), fast = attack !== null && c.time > attack - 0.5 && c.time < attack + 2.4;
      step[i] += dt * (fast ? 1.75 : look === "tired" || look === "dropped" ? 0.55 : 0.95);
    });
    // The harder they go, the quicker the strokes, the heart and the breath
    stroke += dt * (over ? 0.6 : 0.75 + effort);
    plant *= Math.exp(-dt * 4.5);
    if (stroke >= 1 && ready > -0.6) {
      stroke = 0;
      plant = 1;
      side = side === "left" ? "right" : "left";
      play(effort > 0.75 ? "power" : "glide", 0.35 + 0.4 * effort);
    }
    if ((beat += dt * (148 + 44 * c.heart) / 60) >= 1) {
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
    pointerdown(e) { if (!(e.target as Element).closest("button")) go(); },
    click(e) { if ((e.target as Element).closest("button") && !over) leave(); },
    keydown(e) {
      const { key, repeat } = e as KeyboardEvent;
      if (key === "Escape" && !over) leave();
      else if (key === " " || key === "ArrowUp" || key.toLowerCase() === "w") {
        e.preventDefault();
        if (!repeat) go();
      }
    },
  });

  function picture(stage: Stage): void {
    const { draw: g, width: w, height: h } = stage, gone = Math.min(long, c.done * f.speed) + (over ? over * f.speed * 0.5 : 0), snow = f.snow >= 0.3, land = groundColors(), people = crowded(), here = grade(steepAt(c.shape, gone / long));
    const bob = Math.sin(clamp(stroke, 0, 1) * Math.PI) * 0.05, lean = (side === "left" ? -1 : 1) * plant * effort, f0 = h * 0.95, cx = w / 2 - lean * w * 0.01;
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

    const seen = f.others.map((o, i) => ({ o, i, z: ahead(o) * f.speed })).filter((x) => x.z > 1.6 && x.z < FAR - 6), cheer = stage.time * 7, banner = images.get(f.nation)!;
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
      for (const { o, i, z: there } of seen) if (there >= near.z && there < far.z) {
        const look = lookOf(c, o.rival), tag = goes(o) ? { text: "Attacks!", color: "#ffd84d" } : LOOKS[look];
        skier(g, at((i % 2 ? 1.5 : -1.5) + (look === "tired" ? 0.25 * Math.sin(2.1 * stage.time + i) : 0), there), o, step[i], images.get(o.nation), goes(o) || Math.abs(ahead(o)) < 2.2 ? tag : undefined);
      }
    }
    snowfall(g, w, h, stage.time, f.snow, 0.1);
    ownSkis(g, w, h, bob, f.nation, side, stroke, plant);
    // All out, the world gets narrow
    const edge = g.createRadialGradient(w / 2, h * 0.45, h * 0.3, w / 2, h * 0.45, w * 0.62);
    edge.addColorStop(0, "rgba(8,12,18,0)");
    edge.addColorStop(1, `rgba(8,12,18,${0.75 * clamp((effort - 0.4) / 0.6, 0, 1)})`);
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
      ${f.others.map((o) => me + ahead(o) / c.all).filter((s) => s >= 0 && s <= 1).map((s) => html`<circle class="climb-hill__other" cx="${x(s).toFixed(1)}" cy="${(y(s) - 4).toFixed(1)}" r="4"/>`)}<circle class="climb-hill__me" cx="${x(me).toFixed(1)}" cy="${(y(me) - 5).toFixed(1)}" r="6.5"/></svg>`;
  }
  /** What has just happened, in a few words. */
  function headline(): Html | false {
    const n = c.news, o = n && n.rival !== null ? f.others[n.rival] : null;
    if (!n || over || n.what === "own" || c.time - n.at > (n.what === "attack" ? c.answer : NEWS_SEC)) return false;
    const text = { warning: `${o?.name} is about to go`, attack: `${o?.name} attacks!`, own: "", with: `You go with ${o?.name}`, faded: `${o?.name} fades`, dropped: `${o?.name} is dropped!`, empty: "Nothing left" }[n.what];
    return html`<div class="climb-news is-${n.what}" data-key="${n.what} ${n.at}">${text}</div>`;
  }
  function hudOf(stage: Stage): void {
    const all = [...f.others.filter((o) => o.counts).map((o) => ({ o, by: ahead(o) })), ...f.clock.map((k) => ({ o: k, by: k.ahead - (c.done - c.time) }))], place = 1 + all.filter((x) => x.by > 0).length;
    // Those to watch, from the front to the back
    const near = sortBy(sortBy(f.others.map((o) => ({ o, by: ahead(o), look: lookOf(c, o.rival) })).filter((x) => Math.abs(x.by) < 6), (x) => Math.abs(x.by)).slice(0, 4), (x) => -x.by), weak = f.others.some((o) => canDrop(c, o.rival));
    const fresh = freshNow(c), ask = c.open !== null ? "Go along" : weak ? "Drop them" : "Attack";
    stage.hud(html`<div class="stage__who">${flag(f.nation, 20)}<b>${f.name}</b><span>${Math.max(0, Math.round(long - c.done * f.speed))} m to the top</span></div>
      <div class="sprint-gaps"><div class="sprint-place">${ordinal(place)}</div>${near.map(({ o, by, look }) => html`<div class="${cls("sprint-rival climb-rival", goes(o) && "is-going", look === "dropped" && "is-gone")}" data-key="${o.who}">${flag(o.nation, 15)}<span>${o.name}</span><b>${by > 0 ? "+" : "\u2212"}${Math.abs(by).toFixed(1)}</b><i style="color:${LOOKS[look].color}">${LOOKS[look].text}</i></div>`)}</div>
      ${headline()}
      ${!over && html`<div class="climb-panel">${profile()}<div class="climb-push"><span class="${cls("climb-key", attacking(c) && "is-down", !c.left && "is-empty", c.left > 0 && (c.open !== null || weak) && "is-now")}"><i style="width:${(100 * fresh).toFixed(0)}%"></i><b>${attacking(c) ? "All out" : ask}</b></span>
        <span class="climb-left" aria-label="${c.left} attacks left">${Array.from({ length: ATTACKS }, (_, i) => html`<i class="${i < c.left && "is-left"}"></i>`)}</span></div></div>`}
      ${ready < 0 && hint("climb_duel", "Space to attack: three for the whole hill. Go along when a strong rival attacks, and drop a tired one where it is steep")}
      ${over > 0 && html`<div class="stage__result"><b>${ordinal(place)}</b><span>at the top</span></div>`}
      ${!over && html`<button type="button" class="stage__leave">Let them ski</button>`}`);
  }
}
