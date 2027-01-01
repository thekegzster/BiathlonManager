// The player skis the last metres: the finish straight from right behind the athlete, with rivals,
// crowd and the beat to keep. Tuck in behind somebody, choose when to
// go all in, and throw a foot over the line. aiming.ts knows what a stroke is worth.
import { clamp, formatTenths, ordinal } from "../core/util.ts";
import { canLunge, gained, glide, goAll, LEVELS, newSprint, type Sprint, stroke, strokeAt, strokeZones } from "../race/aiming.ts";
import { html, type Html, cls } from "./html.ts";
import { flag } from "./parts.ts";
import { crowded } from "./race_state.ts";
import { settings } from "./settings.ts";
import { behind, ghostGap, nameTag, plain, racer, type Racer, strokesOf } from "./skier.ts";
import { loop, play } from "./sound.ts";
import { hint, hintSeen, openStage, scatter, type Stage } from "./stage.ts";
import { courseOf } from "./trackside/course.ts";
import { act, type StagePlace } from "./trackside/view.ts";

/** Someone to beat: when they are at the line, on the race clock and in the time that counts. */
export interface Rival extends Racer {
  tEnd: number;
  raceTime: number;
}
export interface Finish extends Racer {
  /** Without the player, as for the rivals. */
  tEnd: number;
  raceTime: number;
  seconds: number;
  legs: number;
  /** Metres a second. */
  speed: number;
  place: StagePlace;
  rivals: Rival[];
  /** Against the clock: the pace they chase. */
  pale?: Rival;
  /** They ski next to each other; otherwise it is against the clock. */
  together: boolean;
  /** In their own country. */
  home?: boolean;
}
const SHOW_RESULT = 1.6, READY = 1.3, SPAN = 1.35;

export function sprintYourself(f: Finish, done: (gain: number) => void): void {
  const s: Sprint = newSprint(f.seconds, f.legs, LEVELS[settings.level]), crowd = loop(950, !crowded() ? 0 : f.home ? 0.08 : 0.05), wind = loop(500, 0.08);
  let ready = -READY, over = 0, push = 0, lunge = 0;
  /** Their strokes so far, and what the picture has got to; it never jumps. The right ski comes down on the even ones. */
  let strokes = 0, turn = 0;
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
    if (kind !== "slip") strokes += (strokes % 2 === 0) === (side === "left") ? 1 : 2;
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
    // A stroke takes as long as it takes the player; on the beat it flows into the next one
    const to = over ? turn + 0.4 * dt : ready < 0 ? turn + dt * strokesOf(f.speed, 0) * 0.6 : strokes + Math.min(0.92, strokeAt(s));
    turn += Math.max(0, to - turn) * (1 - Math.exp(-dt * 13));
    if (ready < 0) strokes = Math.ceil(turn);
    lunge += ((s.lunge !== null || (over && lunge > 0.05 && over < 0.5) ? 1 : 0) - lunge) * (1 - Math.exp(-dt * 9));
    crowd?.(1 + 3.5 * (1 - s.left / s.all));
    picture(stage, dt);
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

  function picture(stage: Stage, dt: number): void {
    const { draw: c, width: w, height: h } = stage, left = Math.max(0, s.left) * f.speed - (over ? f.speed * 1.6 * (1 - Math.exp(-over / 1.6)) : 0), speed = f.speed * (over ? Math.exp(-over / 1.6) : 1);
    const there = f.together || f.pale ? (f.together ? f.rivals : [f.pale!]).map((r, i) => ({ r, side: i % 2 ? 1.55 : -1.55, z: left - (r.tEnd - (f.tEnd - f.seconds) - s.time) * f.speed + (leads(r, 0) + r.raceTime) * f.speed })).filter(({ z }) => z > -2.4 && z < 110) : [];
    c.clearRect(0, 0, w, h);
    const see = act(stage.back, f.place, dt, (course) => {
      const at = course.long - left, me = course.at(at, 0);
      return {
        camera: behind(course, at, 0, push, over ? clamp(over / 1.5, 0.001, 1) : 0), mid: me.p, loud: 0.5 + 0.7 * (1 - s.left / s.all),
        actors: [racer(f, me, turn, speed, { effort: 0.4 + 0.6 * push, lunge, spent: clamp(over - 1, 0, 1) }), ...there.map(({ r, side, z }) => racer(r, course.at(at + z, side), stage.time * strokesOf(f.speed, 0) + 2 * scatter(r.name.length + r.raceTime), f.speed, { effort: 0.8 }))],
      };
    });
    if (!see) plain(stage);
    else if (!over) for (const { r, side, z } of there.sort((a, b) => b.z - a.z)) nameTag(stage, see, courseOf(f.place.venue, f.place.km).at(courseOf(f.place.venue, f.place.km).long - left + z, side), r);
    hudOf(stage, Math.max(0, left));
  }
  function hudOf(stage: Stage, left: number): void {
    const gain = over ? gained(s) : ahead(), me = mine(gain), place = placeWith(gain), z = strokeZones(s), next = s.side === "left" ? "right" : "left", share = (x: number) => `${(100 * clamp(x / SPAN, 0, 1)).toFixed(1)}%`;
    const gaps = f.rivals.map((r) => ({ r, by: leads(r, me) })).sort((a, b) => Math.abs(a.by) - Math.abs(b.by)), front = gaps.find((x) => x.by > 0), back = gaps.find((x) => x.by <= 0), tucked = shelter(), last = canLunge(s), tight = over > 0 && f.together && gaps.length > 0 && Math.abs(gaps[0].by) < 0.1;
    const rival = (x: typeof gaps[number] | undefined, sign: string): Html | false => !!x && Math.abs(x.by) < 60 && html`<div class="sprint-rival">${flag(x.r.nation, 15)}<span>${x.r.name}</span><b>${sign}${Math.abs(x.by).toFixed(1)}</b></div>`;
    const key = (side: "left" | "right", sign: string) => html`<span class="${cls("sprint-key", next === side && ready >= 0 && "is-next")}">${sign}</span>`;
    stage.hud(html`<div class="stage__who">${flag(f.nation, 20)}<b>${f.name}</b><span>${Math.round(left)} m</span></div><div class="stage__clock">${formatTenths(Math.max(0, over ? me : f.raceTime - f.seconds + s.time))}</div>
      <div class="sprint-gaps">${f.pale && ghostGap(f.pale.name, leads(f.pale, me))}${rival(front, "+")}${!tight && html`<div class="sprint-place">${ordinal(place)}</div>`}${rival(back, "\u2212")}</div>
      ${!over && html`<div class="sprint-beat">${key("left", "\u2190")}<div class="${cls("sprint-bar", s.last && s.since < 0.22 && `was-${s.last}`)}"><i class="is-fast" style="left:${share(z.fast)};right:calc(100% - ${share(z.steady)})"></i><i class="is-steady" style="left:${share(z.steady)};right:calc(100% - ${share(z.late)})"></i>
        <u style="left:${share(ready < 0 ? 0 : strokeAt(s))}"></u></div>${key("right", "\u2192")}<div class="${cls("sprint-power", s.power < 0.2 && "is-low")}"><span>Legs</span><div><i style="width:${(100 * s.power).toFixed(0)}%"></i></div></div>
        <div class="sprint-more"><button type="button" class="${cls("sprint-kick", (last || !s.kicked) && ready >= 0 && "is-ready", last && "is-lunge")}" tabindex="-1">${last ? "Lunge" : s.blown ? "Empty" : s.kicked ? "All in" : "Kick"}</button><span>${tucked && !s.kicked && `Behind ${tucked.name}`}</span></div></div>`}
      ${ready < 0 && hint("sprint_kick", "Left and right on the beat. Space to kick when your legs can make it to the line, and again at the line to lunge")}
      ${over > 0 && html`<div class="stage__result"><b>${tight ? "Photo finish" : ordinal(place)}</b></div>`}
      ${!over && !s.kicked && html`<button type="button" class="stage__leave">Let them ski</button>`}`);
  }
}
