// The player shoots: the view through the sight. aiming.ts knows how the rifle moves and where the
// bullets land; here it gets a picture, a sound and a trigger.
import { formatHMS, sum, surname } from "../core/util.ts";
import { aloneShot, bullet, isHit, LEVELS, offAt, inGusts, type Point, swayAt, takeRifle } from "../race/aiming.ts";
import { aimedAt, type Shoot, targetStates } from "../race/live.ts";
import { MIN_SHOT_SEC, type OwnShots, RELOAD_SEC, type ShotPlan } from "../race/simulate.ts";
import { cls, html } from "./html.ts";
import { DOTS, flag, nervesStyle, nervesWord, PRONE_RING, spareRounds, sparesLeft, windFlag } from "./parts.ts";
import { shownWind } from "../race/wind.ts";
import { drawButts, gapOf, matBeside } from "./range_view.ts";
import { drawReload, lowered, RELOAD_SOUNDS, ROUND_TAKEN } from "./reload.ts";
import { crowded } from "./race_state.ts";
import { settings } from "./settings.ts";
import { windPush } from "./sight_pad.ts";
import { lastShotNext } from "../race/deciding.ts";
import { loop, play } from "./sound.ts";
import { onTheSights } from "./range_air.ts";
import { hint, hintSeen, openStage, type Stage } from "./stage.ts";
import type { StagePlace } from "./trackside/view.ts";

const LATELY = 40; // seconds of wind to look at before they start
const LIE_DOWN = 1.6; // seconds on the screen; on the race clock it takes as long as it takes the athlete
const SOONEST = 10; // nobody has the first shot away sooner, however quick the player is
export const CLICK_TAKES = 0.6; // seconds for a click of the sights
const NEXT_AFTER = 0.38, SHOW_RESULT = 1.7;

export interface About {
  nation: string;
  place: StagePlace;
  home?: boolean;
  /** Seconds since they came to the range, which were seen from outside. */
  passed?: number;
  /** The last shot here can decide something: the crowd waits for it. */
  decides?: boolean;
  /** Whether the home crowd is with this athlete at that time of the race, and what else it sees happen from one time to another. */
  watched?: (t: number) => boolean;
  others?: (from: number, to: number) => boolean[];
  mat: number;
  /** Who shoots on the mats to the left and right, as they really do. */
  next?: (Shoot | undefined)[];
  /** The rival to watch on either side; not always on the very next mat. */
  beside?: (Shoot | undefined)[];
}
/** Where the player holds the rifle, in target radii from the middle: it follows the mouse from wherever that is. */
export function aimHold(prone: boolean) {
  const start = { x: 0.5, y: -1.6 };
  let origin: Point | null = null;
  const self = {
    hold: start as Point,
    /** From here on the mouse can be somewhere else; `anew`: the rifle, too. */
    reset(anew = true) { origin = null; if (anew) self.hold = start; },
    get ready() { return origin !== null; },
    move(x: number, y: number, s: Stage) {
      const size = Math.min(s.height, s.width * 0.7) * (prone ? 0.074 : 0.1), room = 2.6 * size;
      origin ??= { x: Math.min(s.width - room, Math.max(room, x)) - self.hold.x * size, y: Math.min(s.height - room, Math.max(room, y)) + self.hold.y * size };
      self.hold = { x: Math.max(-7, Math.min(7, (x - origin.x) / size)), y: Math.max(-5, Math.min(5, (origin.y - y) / size)) };
    },
  };
  return self;
}
/** `done`: gets all the shots, and which of the player's own hit. */
export function shootYourself(given: ShotPlan, about: About, done: (shots: OwnShots, byHand: boolean[]) => void): void {
  // The wind of the last while
  const lately = Array.from({ length: 24 }, (_, i) => given.blows(given.event.tStart - LATELY * i / 23)), plan = inGusts(given, sum(lately) / lately.length);
  let mine = 0; // shots by the player; the athlete may take over
  const { event, prone } = plan, rifle = takeRifle(plan, LEVELS[settings.level]), shots: OwnShots = { times: [], x: [], y: [] }, hits: boolean[] = [], holds = aimHold(prone), rules = LEVELS[settings.level];
  const arrive = Math.max(SOONEST - MIN_SHOT_SEC, plan.times[0] - rifle.rhythm) + plan.fuss, passedBy = Math.min(arrive, about.passed ?? 0), from = plan.event.tStart + passedBy; // on the race clock, until the sight is up
  let live = -LIE_DOWN, since = -LIE_DOWN, kick = 0, flash = 0, finished = 0, wait = 0, beats = 0, target = 0, slide = 0, at: Point = { x: 9, y: 9 }, heard = from;
  const beside = about.beside ?? [], next = about.next ?? [], heardToo = new Set([...beside, ...next].filter((e) => e !== undefined));
  let race = from; // the race clock
  let asking = false, waited = 0; // whether the player really wants to stop; the race stands still meanwhile
  const wind = loop(430, 0.03 + 0.16 * Math.abs(plan.wind)), murmur = loop(620, !crowded() ? 0 : about.home ? 0.07 : 0.035);

  /** The wind now, and the sound of it. */
  let blowing = plan.blows(from);

  let ready = false; // the race waits until the player is, and can look at the wind in peace
  function begin(): void {
    if (ready) return;
    ready = true;
    holds.reset(false);
    hintSeen("aim");
    play("bolt");
  }
  const { snow } = about.place, luck = Math.random() * 90; // the same range never looks the same twice
  let settled = 0; // snow on the sights, 0-1; a shot shakes most of it off

  const over = () => hits.length >= 5 + plan.spares || (hits.length >= 5 && hits.filter(Boolean).length === 5);
  /** The target the next shot is for. */
  const nextTarget = () => aimedAt([...hits, false])[hits.length];
  /** How far the reload is, 0-1; it takes as long as on the race clock. */
  const reload = () => wait > 0 ? 1 - wait / RELOAD_SEC : 1;
  /** Seconds since the last shot, with the reload. */
  const passed = () => since + (hits.length === 0 ? arrive : hits.length >= 5 ? RELOAD_SEC - wait : 0);
  /** The crowd goes quiet before the shot that decides, and says what it thinks of it. */
  let hushed = false;
  function hush(): void {
    const now = !!about.decides && ready && !over() && lastShotNext(hits, plan.spares > 0);
    if (now === hushed) return;
    hushed = now;
    murmur?.(now ? 0.05 : 1.5);
    const clean = hits.length === 5 && hits.every(Boolean); // has its own cheer
    if (!now && !clean && crowded() && !about.watched?.(heard)) play(hits.at(-1) ? "cheer" : "groan", 0.6);
  }
  function land(p: Point, seconds: number): void {
    const hit = isHit(p);
    shots.times.push(seconds);
    shots.x.push(p.x);
    shots.y.push(p.y);
    hits.push(hit);
    if (over()) finished = 0.001;
  }
  function fire(): void {
    if (finished || live < 0 || since < MIN_SHOT_SEC || wait > 0) return;
    const p = bullet(rifle, hits.length, at, blowing);
    land(p, passed());
    mine++;
    play("shot");
    play(isHit(p) ? "hit" : "miss");
    if (about.watched?.(heard)) play(isHit(p) ? "roar" : "groan");
    kick = 1;
    flash = 1;
    settled *= 0.25;
    since = 0;
    if (finished) {
      if (hits.length === 5 && hits.every(Boolean) && crowded()) play("cheer");
    } else if (hits.length >= 5) wait = RELOAD_SEC;
  }
  /** Back to the rifle, held where it was. */
  function goOn(): void {
    asking = false;
    holds.reset(false);
  }
  /** The athlete takes the shots that are left. */
  function hand(): void {
    asking = false;
    if (finished) return;
    // What has passed since the last shot stays on the clock
    const gone = hits.length ? passed() + wait + MIN_SHOT_SEC : plan.times[0] + plan.fuss;
    for (let first = true; !over(); first = false) land(aloneShot({ ...plan, ...plan.alone }, hits.length), Math.max(plan.times[hits.length], first ? gone : 0));
    wait = 0;
    finished = SHOW_RESULT - 0.7;
  }
  const move = (e: Event, s: Stage) => { const { clientX: x, clientY: y } = e as PointerEvent; holds.move(x, y, s); };
  // `radius` is that of the part that counts: the small ring lying down, the whole black standing up.
  const radius = (s: Stage) => Math.min(s.height, s.width * 0.7) * (prone ? 0.052 : 0.1), { black, around } = LOOKS[prone ? "prone" : "stand"];

  openStage("range", (s, passing) => {
    const still = asking || !ready;
    if (still) waited += passing;
    const dt = still ? 0 : passing;
    live += dt;
    since += dt;
    if (snow >= 0.3 && live > 0) settled = Math.min(1, settled + 0.055 * snow * dt);
    kick *= Math.exp(-dt * 6.5);
    flash *= Math.exp(-dt * 18);
    if (wait > 0) {
      const was = reload();
      wait = Math.max(0, wait - dt);
      for (const [when, sound] of RELOAD_SOUNDS) if (was < when && reload() >= when) play(sound);
      since = 0;
    }
    hush();
    const beat = Math.floor((s.time - waited) * rifle.pulse / 60);
    if (beat > beats && !finished) {
      beats = beat;
      play("heart");
    }
    // On to the next target
    if (!finished && hits.length && (since > NEXT_AFTER || (wait > 0 && reload() > 0.2)) && target !== nextTarget()) {
      slide += nextTarget() - target;
      target = nextTarget();
    }
    slide *= Math.exp(-dt * 11);
    picture(s, passing);
    if (finished && (finished += dt) > SHOW_RESULT) {
      wind?.(null);
      murmur?.(null);
      s.close();
      done(shots, hits.slice(0, mine));
    }
  }, {
    pointermove(e, s) { if (!asking && ready) move(e, s); },
    pointerdown(e, s) {
      if (asking || (e.target as Element).closest("button")) return;
      if (!ready) { begin(); move(e, s); return; }
      if (!holds.ready) move(e, s);
      fire();
    },
    click(e) {
      const what = (e.target as Element).closest("button")?.dataset.range;
      if (what === "ask") asking = !finished;
      else if (what === "stay") goOn();
      else if (what === "leave") { ready = true; hand(); }
    },
    keydown(e) {
      const { key, repeat } = e as KeyboardEvent;
      if (key === "Escape" && !repeat && ready) { if (asking) goOn(); else asking = !finished; }
      if (!ready && (key === "Enter" || key === " ")) {
        e.preventDefault();
        if (!repeat) begin();
        return;
      }
      if (key !== " " || asking) return;
      e.preventDefault();
      if (!repeat) fire();
    },
  });

  function picture(s: Stage, dt: number): void {
    const time = s.time - waited, { draw: c, width: w, height: h } = s, size = radius(s), gap = gapOf(about.place, size * black), up = Math.max(0, -live / LIE_DOWN), sway = swayAt(rifle, time, Math.max(0, since)), { hold } = holds;
    const look = { x: hold.x + sway.x + 0.25 * kick, y: hold.y + sway.y + 2.4 * kick - 9 * up * up }, cx = w / 2, cy = h * 0.47;
    // The head moves a little with the rifle, so the range moves against the sight
    const tx = cx - 0.3 * look.x * size, ty = cy + 0.3 * look.y * size, sx = cx + 0.7 * look.x * size, sy = cy - 0.7 * look.y * size, lag = slide * gap;
    at = { x: (sx - tx - lag) / size, y: (ty - sy) / size };
    c.clearRect(0, 0, w, h);
    drawButts(s, dt, {
      place: about.place, mat: about.mat, prone, x: tx, y: ty, target: target - slide, black: size * black, wind: blowing, t: time + luck, shots, hits, mark: size * around * 0.11,
      states: (mat) => { const e = next.find((e) => e?.mat === mat); return e && race >= e.tStart ? targetStates(e, race) : null; },
    });
    const low = sy + (wait > 0 ? lowered(reload()) * h * 1.3 : 0);
    drawSight(c, w, h, sx, low, size, prone);
    onTheSights(c, sx, low, { ring: size * (black + 0.42 * Math.sqrt(around)), size: size * around, snow: settled, near: snow, wind: blowing, t: time + luck, w, h, kick });
    if (wait > 0) drawReload(c, w, h, reload(), sparesLeft(hits.length), plan.spares, about.nation);
    if (flash > 0.02) {
      c.fillStyle = `rgba(255,248,230,${0.28 * flash})`;
      c.fillRect(0, 0, w, h);
    }
    const total = sum(shots.times), clock = event.tStart + total + (finished ? 0 : live < 0 ? passedBy + (arrive - passedBy) * (1 + live / LIE_DOWN) : passed());
    race = Math.max(race, clock);
    // Until they start, the wind of the last while goes by again
    blowing += (plan.blows(ready ? race : event.tStart - LATELY * Math.abs((waited / LATELY + 1) % 2 - 1)) - blowing) * 0.2;
    // The others go on shooting; while the athlete lies down the clock runs too fast to listen
    if (clock > heard) {
      if (live >= 0 && !finished) for (const e of heardToo) {
        let shot = e.tStart;
        e.shotTimes!.forEach((s, i) => {
          shot += s;
          if (shot <= heard || shot > clock) return;
          play("shot", 0.16);
          play(e.shotHits![i] ? "hit" : "miss", 0.3);
        });
      }
      if (live >= 0 && !finished) for (const hit of about.others?.(heard, clock) ?? []) play(hit ? "roar" : "groan", 0.7);
      heard = clock;
    }
    const pulse = Math.round(rifle.pulse - Math.min(14, Math.max(0, live) * 0.7)), missed = 5 - hits.filter(Boolean).length;
    const push = () => windPush(offAt(plan, rules, blowing).x);
    s.hud(html`<div class="stage__who">${flag(about.nation, 20)}<b>${event.fullName}</b><span>${prone ? "Prone" : "Standing"} · Mat ${about.mat}</span></div><div class="stage__clock">${formatHMS(clock)}</div>
      <div class="stage__pulse" style="--beat:${(60 / rifle.pulse).toFixed(2)}s"><svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C5 15 1 11 1 6.6 1 3.4 3.4 1 6.4 1 8.700 1 10.800 2.300 12 4.300 13.200 2.300 15.300 1 17.600 1 20.600 1 23 3.400 23 6.600 23 11 19 15 12 21Z"/></svg><b>${pulse}</b>${nervesWord(event.nerves ?? 0) && html`<span class="nerves ${nervesStyle(event.nerves!)}">${nervesWord(event.nerves!)}</span>`}</div>
      <div class="stage__shots">${[0, 1, 2, 3, 4].map((i) => {
        const mine = aimedAt(hits).flatMap((t, k) => t === i ? [hits[k]] : []);
        return html`<span class="${mine.includes(true) ? DOTS.hit : mine.length ? DOTS.miss : DOTS.pending}"></span>`;
      })}${plan.spares > 0 && spareRounds(sparesLeft(hits.length) - (!finished && hits.length >= 5 && reload() >= ROUND_TAKEN ? 1 : 0))}</div>${ready && !finished && html`<div class="stage__push">${push()}${windFlag(shownWind(given.wind))}</div>`}
      ${beside.map((e) => e && race >= e.tStart && html`<div class="${cls("stage__rival", matBeside(about.place, about.mat, 1) > about.mat === e.mat > about.mat ? "is-right" : "is-left", race > e.shootEnd + 1 && "is-gone")}">${flag(e.nation, 20)}<b>${surname(e.fullName)}</b><div>${targetStates(e, race).map((t) => html`<span class="${DOTS[t]}"></span>`)}</div></div>`)}
      ${ready && live < 0.6 && !hits.length && hint("aim", "The arrows show where your shots are pushed. Aim to the other side")}${finished > 0 && html`<div class="stage__result"><b>${missed === 0 ? "Clean" : `${5 - missed} / 5`}</b><span>${total.toFixed(1)} s</span></div>`}
      ${ready && !finished && !asking && html`<button type="button" class="stage__leave" data-range="ask">Let them ${hits.length ? "finish" : "shoot"}</button>`}
      ${!ready && html`<div class="stage__go"><b>${prone ? "Prone" : "Standing"} shooting</b>${push()}${windFlag(shownWind(given.wind))}<span>Click to start</span><button type="button" data-range="leave">Let them shoot</button></div>`}
      ${asking && html`<div class="stage__ask"><div role="alertdialog" aria-label="Are you sure?"><b>Are you sure?</b><span>${surname(event.fullName)} takes ${hits.length ? "the shots that are left" : "all the shots"}.</span>
        <button type="button" class="is-main" data-range="stay">Keep shooting</button><button type="button" data-range="leave">Let them ${hits.length ? "finish" : "shoot"}</button></div></div>`}`);
  }
}

// How far the black goes beyond what counts, and what stands around it
const LOOKS = { prone: { black: 1 / PRONE_RING, around: 2.05 }, stand: { black: 1, around: 1 } };
/** The dark tube of the rear sight, and the ring in front that goes round the target. */
export function drawSight(c: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, radius: number, prone: boolean): void {
  const { black, around } = LOOKS[prone ? "prone" : "stand"], size = radius * around, eye = Math.min(w, h) * 0.4, ring = radius * (black + 0.42 * Math.sqrt(around));
  const g = c.createRadialGradient(x, y, eye * 0.82, x, y, eye * 1.12);
  g.addColorStop(0, "rgba(6,8,12,0)");
  g.addColorStop(0.45, "rgba(6,8,12,0.16)");
  g.addColorStop(1, "rgba(6,8,12,0.3)");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = "#0b0e12";
  c.lineWidth = size * 0.3;
  c.beginPath();
  c.arc(x, y, ring + size * 0.15, 0, 7);
  c.stroke();
  c.lineWidth = size * 0.2;
  c.beginPath();
  c.arc(x, y, size * 3.1, 0, 7);
  for (const side of [-1, 1]) {
    c.moveTo(x + side * (ring + size * 0.3), y);
    c.lineTo(x + side * size * 3.1, y);
  }
  c.moveTo(x, y + ring + size * 0.3);
  c.lineTo(x, y + size * 3.1);
  c.stroke();
}
