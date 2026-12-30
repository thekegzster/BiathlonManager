// The player skis the big climb among those around them. The road goes up between people and trees;
// holding space pushes, letting go eases off, and the arrows change the lane. climb.ts knows what that
// is worth.
import { clamp, mean, ordinal, sortBy, surname } from "../core/util.ts";
import { type Climb, climbOn, climbResult, type ClimbResult, type ClimbRival, climbRival, climbTime, CREST, hasClimb, isBlown, isGoing, newClimb, rivalAhead, steepAt, steepNow, toLane, wornOut } from "../race/climb.ts";
import { FORMATS } from "../race/formats.ts";
import { legsAt } from "../race/legs.ts";
import { type Pace, PACE_NAME } from "../race/pace.ts";
import { aimNow, LAP_PARTS, type Race } from "../race/simulate.ts";
import { cls, html, type Html } from "./html.ts";
import { flag } from "./parts.ts";
import { crowded } from "./race_state.ts";
import { settings } from "./settings.ts";
import { behind, ghostGap, nameTag, plain, racer, type Racer } from "./skier.ts";
import { loop, play } from "./sound.ts";
import { terrainOf } from "../race/terrain.ts";
import { hint, hintSeen, openStage, scatter, type Stage } from "./stage.ts";
import { courseOf, hillMetres } from "./trackside/course.ts";
import { act, type StagePlace } from "./trackside/view.ts";

/** Someone on the hill. */
interface Other extends Racer {
  rival: ClimbRival;
  /** They count for the place. */
  counts: boolean;
}
export interface Hill extends Racer {
  place: StagePlace;
  seconds: number;
  legs: number;
  aim: number;
  /** Metres a second. */
  speed: number;
  others: Other[];
  /** Against the clock: the pace they chase. Nobody can sit behind it. */
  pale?: Racer & { rival: ClimbRival };
  /** Against the clock: how far those who have been here are ahead. */
  clock: { name: string; nation: string; ahead: number }[];
  home?: boolean;
}
/** What the scene needs to know from a race. `time`: when the athlete is at the bottom. */
export function hillOf(race: Race, name: string, time: number, wins: boolean, place: StagePlace, chase?: { label: string; pace: Pace }): Hill {
  const { events, engine } = race, e = events.find((e) => e.fullName === name && e.tStart <= time && e.tEnd > time)!, { seconds } = climbTime(e, engine.course), left = legsAt(events, time), legs = left.get(name)!;
  const from = (time - e.tStart) / e.segmentSeconds, to = from + seconds / e.segmentSeconds, team = e.leg !== undefined, counts = (r: typeof e) => wins && r.checkpointIndex === e.checkpointIndex;
  const here = events.filter((r) => r !== e && hasClimb(r, engine.course) && !r.lapped)
    .map((r) => ({ r, bottom: time - (r.tStart + from * r.segmentSeconds), top: time + seconds - (r.tStart + to * r.segmentSeconds) })).filter(({ r, bottom }) => counts(r) || Math.abs(bottom) < 30);
  const usual = mean([legs, ...here.filter((x) => Math.abs(x.bottom) < 6).map((x) => left.get(x.r.fullName) ?? legs)]);
  const pale = chase?.pace.events.find((r) => r.checkpointIndex === e.checkpointIndex);
  return {
    ...chase && pale && { pale: { who: PACE_NAME, name: chase.label, nation: "", woman: e.gender === "W", ghost: true, rival: climbRival(time - (pale.tStart + from * pale.segmentSeconds), time + seconds - (pale.tStart + to * pale.segmentSeconds), 0, true, seconds) } },
    who: name, name, nation: e.nation, number: engine.bibs?.[name] ?? engine.bibs?.[e.nation], woman: e.gender === "W", place, seconds, legs, aim: aimNow(race, name, time) ?? 0, speed: 720 * FORMATS[engine.draws[0]!.raceType].skiKm[e.gender] / LAP_PARTS / e.segmentSeconds,
    others: here.map(({ r, bottom, top }) => ({ who: r.fullName, number: engine.bibs?.[r.fullName] ?? engine.bibs?.[r.nation], woman: r.gender === "W", name: team ? r.nation : surname(r.fullName), nation: r.nation, counts: counts(r), rival: climbRival(bottom, top, (left.get(r.fullName) ?? legs) - usual, r.nation === e.nation, seconds) })),
    clock: wins ? [] : events.filter((r) => r !== e && r.checkpointIndex === e.checkpointIndex && r.tEnd <= e.tEnd).map((r) => ({ name: surname(r.fullName), nation: r.nation, ahead: e.raceTime - r.raceTime })),
  };
}

const READY = 1.6, SHOW_RESULT = 1.7;

const CRACK_SEC = 1.8; // how long it says so
const LANE = 2.05; // metres from one lane to the next

/** `done`: what it changed, and the seconds it took; null if the athlete skied it alone. */
export function climbYourself(f: Hill, done: (climb: { result: ClimbResult; seconds: number; dropped: string[] } | null) => void): void {
  const c: Climb = newClimb(f.place.venue, f.seconds, f.legs, f.aim, settings.level, f.others.map((o) => o.rival)), wind = loop(500, 0.06), crowd = loop(950, !crowded() ? 0 : f.home ? 0.09 : 0.055), long = f.seconds * f.speed;
  const step = f.others.map((_, i) => 3 * scatter(i));
  let ready = -READY, over = 0, strokes = 0, turn = 0, stroke = 0, beat = 0, breath = 0, left = false, blown = false, cracked: Other | null = null, crackedAt = -9;
  const known = new Set<Other>();
  hintSeen("climb_lanes");
  const ahead = (o: Other): number => rivalAhead(c, o.rival);

  function leave(): void {
    left = true;
    end();
  }
  function end(): void {
    crowd?.(null);
    wind?.(null);
    stage.close();
    const result = climbResult(c);
    done(left ? null : { result, seconds: f.seconds - result.gain, dropped: f.others.filter((o) => o.rival.dropped !== null).map((o) => o.who) });
  }
  const pushes = (e: Event) => { const { key } = e as KeyboardEvent; return key === " " || key === "ArrowUp" || key.toLowerCase() === "w"; }, effortNow = () => over ? 0.4 : c.effort;
  function push(on: boolean): void {
    if (over || left || c.push === on) return;
    c.push = on;
    if (on && !isBlown(c)) stroke = Math.max(stroke, 0.7);
  }
  const SIDEWAYS: Record<string, number> = { arrowleft: -1, a: -1, arrowright: 1, d: 1 };
  /** With the mouse, the lane is where it points. */
  const point = (e: Event) => { if (!over && !(e.target as Element).closest("button")) { const x = (e as PointerEvent).clientX / innerWidth; toLane(c, x < 0.4 ? -1 : x > 0.6 ? 1 : 0); } };
  const stage = openStage("climb", (stage, dt) => {
    if (left) return;
    if (ready < 0) ready += dt;
    else if (!over && climbOn(c, dt)) {
      over = 0.001;
      if (crowded()) play("cheer", f.home ? 1 : 0.5);
    }
    if (isBlown(c) !== blown) {
      blown = !blown;
      if (blown) play("slip", 1.2);
    }
    for (const o of f.others) if (o.rival.dropped !== null && !known.has(o)) {
      known.add(o);
      cracked = o;
      crackedAt = c.time;
      if (crowded()) play("cheer", f.home ? 0.7 : 0.4);
    }
    f.others.forEach((o, i) => {
      const worn = wornOut(o.rival);
      const by = ahead(o), before = Math.floor(step[i] * 1.65);
      step[i] += dt * (o.rival.dropped !== null ? 0.5 : isGoing(c, o.rival) ? 1.75 : worn > 0.75 ? 0.75 : 0.95 + 0.35 * worn);
      // Whoever is right behind can be heard
      if (!over && by <= 0 && by > -1.4 && Math.floor(step[i] * 1.65) > before) play("glide", 0.55 * (1 + by / 1.6));
    });
    const effort = effortNow();
    // The harder they go, the quicker the strokes, the heart and the breath
    stroke += dt * (over ? 0.6 : isBlown(c) ? 0.55 : 0.85 + 0.95 * effort);
    if (stroke >= 1) {
      stroke = 0;
      strokes++;
      play(effort > 0.75 ? "power" : "glide", 0.3 + 0.5 * effort);
    }
    turn += Math.max(0, strokes + stroke - turn) * (1 - Math.exp(-dt * 12));
    if ((beat += dt * (148 + 44 * c.heart) / 60) >= 1) {
      beat = 0;
      if (c.heart > 0.45) play("heart", 0.2 + 1.5 * (c.heart - 0.45));
    }
    if ((breath += dt * (0.4 + 0.75 * c.heart)) >= 1) {
      breath = 0;
      play("breathOut", 0.4 + 2 * c.heart);
    }
    crowd?.(0.8 + 2.4 * steepNow(c));
    picture(stage, dt);
    if (over && (over += dt) > SHOW_RESULT) end();
  }, {
    pointerdown(e) {
      if ((e.target as Element).closest("button")) return;
      point(e);
      push(true);
    },
    pointermove: point,
    pointerup() { push(false); },
    pointercancel() { push(false); },
    pointerleave() { push(false); },
    contextmenu(e) { e.preventDefault(); },
    click(e) { if ((e.target as Element).closest("button") && !over) leave(); },
    keydown(e) {
      const { key, repeat } = e as KeyboardEvent, way = SIDEWAYS[key.toLowerCase()];
      if (key === "Escape" && !over) leave();
      else if (way) {
        e.preventDefault();
        if (!repeat && !over) toLane(c, c.want + way);
      }
      else if (pushes(e)) {
        e.preventDefault();
        push(true);
      }
    },
    keyup(e) {
      if (!pushes(e)) return;
      e.preventDefault();
      push(false);
    },
  });

  /** Where the hill begins on the course, and how long it is there. */
  const course = courseOf(f.place.venue, f.place.km), metres = hillMetres(terrainOf(f.place.venue)), foot = course.climb.to - CREST * metres;
  function picture(stage: Stage, dt: number): void {
    const { draw: g, width: w, height: h } = stage, share = c.done / c.all + (over ? 0.5 * over / c.all : 0), effort = effortNow(), tired = isBlown(c) ? 1 : clamp((c.heart - 0.75) / 0.25, 0, 1), at = foot + share * metres, speed = metres / c.all;
    const steep = (x: number) => clamp((steepAt(c.shape, x) - 0.05) / 0.3, 0, 1), up = steep(share), sway = 0.1 * tired * Math.sin(1.9 * stage.time), lane = c.x * LANE, across = c.lane - c.x;
    const there = f.others.map((o, i) => { const s = share + ahead(o) / c.all, worn = wornOut(o.rival); return { o, i, s, worn, z: (s - share) * metres, spot: course.at(foot + s * metres, o.rival.x * LANE + (worn > 0.6 ? 0.4 * (worn - 0.45) * Math.sin(1.7 * stage.time + i) : 0)) }; }).filter(({ z }) => z > -2.4 && z < 85);
    const by = f.pale && rivalAhead(c, f.pale.rival), pale = by !== undefined && by * speed > -2.4 && by * speed < 85 ? { o: f.pale!, s: share + by / c.all, z: by * speed, spot: course.at(at + by * speed, 0.5 * LANE) } : null;
    g.clearRect(0, 0, w, h);
    const see = act(stage.back, f.place, dt, () => {
      const me = course.at(at, lane + sway), strokes = turn + 0.4;
      return {
        camera: behind(course, at, lane, 0.6 * effort), mid: me.p, loud: 0.5 + 0.6 * steepNow(c),
        actors: [racer(f, me, turn, speed, { up, effort, lean: 0.16 * across, spent: 0.4 * (isBlown(c) ? 1 : 0.5 * tired) }), ...there.map(({ o, i, s, worn, spot }) => racer(o, spot, 1.65 * step[i], speed, { up: steep(s), effort: isGoing(c, o.rival) ? 1 : 0.5, lean: 0.16 * (o.rival.lane - o.rival.x), spent: o.rival.dropped !== null ? 0.45 : 0.3 * clamp((worn - 0.6) / 0.4, 0, 1) })), ...pale ? [racer(pale.o, pale.spot, strokes, speed, { up: steep(pale.s) })] : []],
      };
    });
    if (!see) plain(stage);
    else for (const { o, spot } of [...there, ...pale ? [pale] : []].sort((a, b) => b.z - a.z)) nameTag(stage, see, spot, o);
    // Out of breath, the world gets narrow, in time with the heart
    const throb = 1 - beat, dark = clamp(0.22 * effort + 0.75 * clamp((c.heart - 0.5) / 0.5, 0, 1) * (0.8 + 0.2 * throb) + (isBlown(c) ? 0.15 : 0), 0, 0.92) * (over ? 0.4 : 1);
    const edge = g.createRadialGradient(w / 2, h * 0.45, h * (0.34 - 0.12 * tired), w / 2, h * 0.45, w * (0.64 - 0.1 * tired));
    edge.addColorStop(0, "rgba(8,12,18,0)");
    edge.addColorStop(1, `rgba(${isBlown(c) ? "40,12,14" : "8,12,18"},${dark})`);
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
    hudOf(stage);
  }
  /** The hill from the side, with everyone on it. */
  function profile(): Html {
    const W = 460, H = 78, points: [number, number][] = [[0, 0]], n = 60;
    for (let i = 1; i <= n; i++) { const s = steepAt(c.shape, (i - 0.5) / n); points.push([i / n, points[i - 1][1] + (s > 0 ? 0.03 + s ** 1.6 : s)]); }
    const high = Math.max(...points.map((p) => p[1])), x = (s: number) => 8 + s * (W - 16), y = (s: number) => { const i = clamp(s, 0, 1) * n, a = Math.floor(i), b = Math.min(n, a + 1); return H - 6 - (points[a][1] + (points[b][1] - points[a][1]) * (i - a)) / high * (H - 26); };
    const line = points.map(([s], i) => `${i ? "L" : "M"}${x(s).toFixed(1)} ${y(s).toFixed(1)}`).join(""), me = clamp(c.done / c.all, 0, 1);
    return html`<svg class="climb-hill" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="climb-hill__body" d="${line}L${x(1)} ${H}L${x(0)} ${H}Z"/><path class="climb-hill__line" d="${line}"/>
      ${f.others.map((o) => me + ahead(o) / c.all).filter((s) => s >= 0 && s <= 1).map((s) => html`<circle class="climb-hill__other" cx="${x(s).toFixed(1)}" cy="${(y(s) - 4).toFixed(1)}" r="4"/>`)}<circle class="climb-hill__me" cx="${x(me).toFixed(1)}" cy="${(y(me) - 5).toFixed(1)}" r="6.5"/></svg>`;
  }
  function hudOf(stage: Stage): void {
    const all = [...f.others.filter((o) => o.counts).map((o) => ({ o, by: ahead(o) })), ...f.clock.map((k) => ({ o: k, by: k.ahead - (c.done - c.time) }))], place = 1 + all.filter((x) => x.by > 0).length;
    // Those to watch, from the front to the back
    const near = sortBy(sortBy(f.others.map((o) => ({ o, by: ahead(o) })).filter((x) => Math.abs(x.by) < 6), (x) => Math.abs(x.by)).slice(0, 4), (x) => -x.by), blown = isBlown(c), breath = blown ? 0 : 1 - c.heart;
    stage.hud(html`<div class="stage__who">${flag(f.nation, 20)}<b>${f.name}</b><span>${Math.max(0, Math.round(long * CREST - c.done * f.speed))} m to the top</span></div>
      <div class="sprint-gaps"><div class="sprint-place">${ordinal(place)}</div>${f.pale && ghostGap(f.pale.name, rivalAhead(c, f.pale.rival))}${near.map(({ o, by }) => html`<div class="${cls("sprint-rival climb-rival", o.rival.dropped !== null && "is-gone")}" data-key="${o.who}">${flag(o.nation, 15)}<span>${o.name}</span><b>${by > 0 ? "+" : "\u2212"}${Math.abs(by).toFixed(1)}</b></div>`)}</div>
      ${cracked && !over && c.time - crackedAt < CRACK_SEC && html`<div class="climb-news" data-key="${cracked.who}">${cracked.name} is dropped</div>`}
      ${!over && html`<div class="climb-panel">${profile()}<div class="${cls("climb-breath", c.push && !blown && "is-down", !!c.behind && "is-towed", breath < 0.3 && "is-low", breath < 0.14 && "is-red", blown && "is-blown")}"><i style="width:${(100 * breath).toFixed(1)}%"></i><b>${blown ? "Blown" : c.blocked && c.push ? `Behind ${f.others.find((o) => o.rival === c.blocked)!.name}` : c.behind ? "In the slipstream" : c.push ? "Pushing" : "Hold to push"}</b></div></div>`}
      ${ready < 0 && hint("climb_lanes", "Hold space to push, let go to breathe. \u2190 \u2192 change lanes: rest behind somebody, go around to pass")}
      ${over > 0 && html`<div class="stage__result"><b>${ordinal(place)}</b><span>over the top</span></div>`}
      ${!over && html`<button type="button" class="stage__leave">Let them ski</button>`}`);
  }
}
