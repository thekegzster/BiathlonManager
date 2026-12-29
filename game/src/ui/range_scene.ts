// The player shoots: the view through the sight. aiming.ts knows how the rifle moves and where the
// bullets land; here it gets a picture, a sound and a trigger.
import { formatHMS, sum, surname } from "../core/util.ts";
import { aloneShot, bullet, isHit, LEVELS, offAt, type Point, setForWind, swayAt, takeRifle } from "../race/aiming.ts";
import { aimedAt, type Shoot, targetStates } from "../race/live.ts";
import { MIN_SHOT_SEC, type OwnShots, PUSH_UP, RELOAD_SEC, type ShotPlan, WIND_CLICK } from "../race/simulate.ts";
import { cls, html } from "./html.ts";
import { DOTS, flag, nervesStyle, nervesWord, PRONE_RING, spareRounds, sparesLeft, windFlag } from "./parts.ts";
import { drawButts, gapOf, matBeside } from "./range_view.ts";
import { drawReload, lowered, RELOAD_SOUNDS, ROUND_TAKEN } from "./reload.ts";
import { crowded } from "./race_state.ts";
import { keepSettings, settings, SIGHTS } from "./settings.ts";
import { groupAt, KEYS, paper, sightPad, type Way, WAYS, windPush } from "./sight_pad.ts";
import { loop, play } from "./sound.ts";
import { onTheSights } from "./range_air.ts";
import { hint, hintSeen, openStage, type Stage } from "./stage.ts";
import type { StagePlace } from "./trackside/view.ts";

const LATELY = 40; // seconds of wind to look at before they start
const LIE_DOWN = 2.2; // seconds on the screen; on the race clock it takes as long as it takes the athlete
const SOONEST = 10; // nobody has the first shot away sooner, however quick the player is
export const CLICK_TAKES = 0.6; // seconds for a click of the sights
const NEXT_AFTER = 0.38, SHOW_RESULT = 1.7;

export interface About {
  nation: string;
  place: StagePlace;
  home?: boolean;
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
/** `done`: also gets how far the sights were turned against the wind, and the clicks up. */
export function shootYourself(given: ShotPlan, about: About, done: (shots: OwnShots, byHand: boolean[], turn: number, up: number) => void): void {
  // The wind of the last minute; for those who aim into it the athlete has set the sights for the middle of that
  const lately = Array.from({ length: 24 }, (_, i) => given.blows(given.event.tStart - LATELY * i / 23)), usual = sum(lately) / lately.length;
  const setUp = () => settings.sights === "aim" ? setForWind(given, usual) : { ...given };
  const plan = setUp(); // the sights can be turned
  let mine = 0; // shots by the player; the athlete may take over
  const { event, prone } = plan, rifle = takeRifle(plan, LEVELS[settings.level]), shots: OwnShots = { times: [], x: [], y: [] }, hits: boolean[] = [], holds = aimHold(prone), rules = LEVELS[settings.level];
  const arrive = Math.max(SOONEST - MIN_SHOT_SEC, plan.times[0] - rifle.rhythm); // on the race clock, until the sight is up
  let live = -LIE_DOWN, since = -LIE_DOWN, kick = 0, flash = 0, finished = 0, wait = 0, beats = 0, target = 0, slide = 0, at: Point = { x: 9, y: 9 }, heard = event.tStart;
  const beside = about.beside ?? [], next = about.next ?? [], heardToo = new Set([...beside, ...next].filter((e) => e !== undefined));
  let race = event.tStart; // the race clock
  let asking = false, waited = 0; // whether the player really wants to stop; the race stands still meanwhile
  const wind = loop(430, 0.03 + 0.16 * Math.abs(plan.wind)), murmur = loop(620, !crowded() ? 0 : about.home ? 0.07 : 0.035);
  hintSeen("shoot");

  /** The wind now, and the sound of it. */
  let blowing = plan.blows(event.tStart);

  let ready = false; // the race waits until the player is, and the sights can be set in peace
  /** What the clicks before the first shot take, on the race clock. */
  const fuss = () => CLICK_TAKES * early;
  let early = 0, clicked: Point = { x: 0, y: 0 };
  function begin(): void {
    if (ready) return;
    ready = true;
    early = Math.abs(clicked.x) + Math.abs(clicked.y);
    holds.reset(false);
    hintSeen(settings.sights);
    play("bolt");
  }
  const { snow } = about.place, luck = Math.random() * 90; // the same range never looks the same twice
  let settled = 0; // snow on the sights, 0-1; a shot shakes most of it off
  let busy = 0; // seconds until the hand is back from the sights
  /** One click: the shots land further that way. */
  function pushShots(way: Way): void {
    const [x, y] = WAYS[way], step = plan.drift * WIND_CLICK, to = { x: clicked.x + x, y: clicked.y + y };
    if (settings.sights === "aim" || finished || asking || Math.max(Math.abs(to.x), Math.abs(to.y)) > 10) return;
    clicked = to;
    plan.offX += step * x;
    plan.offY += step * y;
    if (ready) busy = CLICK_TAKES;
    else early = Math.abs(to.x) + Math.abs(to.y);
    play("bolt", 0.4);
  }
  /** The other way of dealing with the wind, before they start. */
  function change(way: typeof settings.sights): void {
    settings.sights = way;
    keepSettings();
    clicked = { x: 0, y: 0 };
    early = 0;
    Object.assign(plan, setUp());
  }

  const over = () => hits.length >= 5 + plan.spares || (hits.length >= 5 && hits.filter(Boolean).length === 5);
  /** The target the next shot is for. */
  const nextTarget = () => aimedAt([...hits, false])[hits.length];
  /** How far the reload is, 0-1; it takes as long as on the race clock. */
  const reload = () => wait > 0 ? 1 - wait / RELOAD_SEC : 1;
  /** Seconds since the last shot, with the reload. */
  const passed = () => since + (hits.length === 0 ? arrive + fuss() : hits.length >= 5 ? RELOAD_SEC - wait : 0);
  function land(p: Point, seconds: number): void {
    const hit = isHit(p);
    shots.times.push(seconds);
    shots.x.push(p.x);
    shots.y.push(p.y);
    hits.push(hit);
    if (over()) finished = 0.001;
  }
  function fire(): void {
    if (finished || live < 0 || since < MIN_SHOT_SEC || wait > 0 || busy > 0) return;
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
    const gone = hits.length ? passed() + wait + MIN_SHOT_SEC : plan.times[0] + fuss();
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
    busy = Math.max(0, busy - dt);
    if (snow >= 0.3 && live > 0) settled = Math.min(1, settled + 0.055 * snow * dt);
    kick *= Math.exp(-dt * 6.5);
    flash *= Math.exp(-dt * 18);
    if (wait > 0) {
      const was = reload();
      wait = Math.max(0, wait - dt);
      for (const [when, sound] of RELOAD_SOUNDS) if (was < when && reload() >= when) play(sound);
      since = 0;
    }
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
      done(shots, hits.slice(0, mine), settings.sights === "aim" ? usual - given.zeroed : -WIND_CLICK * clicked.x, PUSH_UP * clicked.y);
    }
  }, {
    pointermove(e, s) { if (!asking && ready) move(e, s); },
    pointerdown(e, s) {
      if (asking || (e.target as Element).closest("button")) return;
      if (!ready) { if (settings.sights === "aim") { begin(); move(e, s); } return; }
      if (!holds.ready) move(e, s);
      fire();
    },
    click(e) {
      const what = (e.target as Element).closest("button")?.dataset.range;
      if (what && what in WAYS) pushShots(what as Way);
      else if (what === "move" || what === "aim") change(what);
      else if (what === "begin") begin();
      else if (what === "ask") asking = !finished;
      else if (what === "stay") goOn();
      else if (what === "leave") { ready = true; hand(); }
    },
    keydown(e) {
      const { key, repeat } = e as KeyboardEvent;
      if (key === "Escape" && !repeat && ready) { if (asking) goOn(); else asking = !finished; }
      if (key in KEYS) {
        e.preventDefault();
        pushShots(KEYS[key]);
      }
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
    const total = sum(shots.times), clock = event.tStart + total + (finished ? 0 : live < 0 ? (arrive + fuss()) * (1 + live / LIE_DOWN) : passed());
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
    const aims = settings.sights === "aim", lands = lately.map((v) => offAt(plan, rules, v).x), land = offAt(plan, rules, blowing);
    const pad = (band?: [number, number]) => sightPad(paper(groupAt(land), { band, y: land.y }), (way) => html`data-range="${way}"`);
    s.hud(html`<div class="stage__who">${flag(about.nation, 20)}<b>${event.fullName}</b><span>${prone ? "Prone" : "Standing"} · Mat ${about.mat}</span></div><div class="stage__clock">${formatHMS(clock)}</div>
      <div class="stage__pulse" style="--beat:${(60 / rifle.pulse).toFixed(2)}s"><svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C5 15 1 11 1 6.6 1 3.4 3.4 1 6.4 1 8.700 1 10.800 2.300 12 4.300 13.200 2.300 15.300 1 17.600 1 20.600 1 23 3.400 23 6.600 23 11 19 15 12 21Z"/></svg><b>${pulse}</b>${nervesWord(event.nerves ?? 0) && html`<span class="nerves ${nervesStyle(event.nerves!)}">${nervesWord(event.nerves!)}</span>`}</div>
      <div class="stage__shots">${[0, 1, 2, 3, 4].map((i) => {
        const mine = aimedAt(hits).flatMap((t, k) => t === i ? [hits[k]] : []);
        return html`<span class="${mine.includes(true) ? DOTS.hit : mine.length ? DOTS.miss : DOTS.pending}"></span>`;
      })}${plan.spares > 0 && spareRounds(sparesLeft(hits.length) - (!finished && hits.length >= 5 && reload() >= ROUND_TAKEN ? 1 : 0))}</div>${ready && !finished && (aims ? html`<div class="stage__push">${windPush(offAt(plan, rules, blowing).x - offAt(plan, rules, plan.zeroed).x)}</div>` : html`<div class="stage__wind">${windFlag(blowing, true)}${pad()}</div>`)}
      ${beside.map((e) => e && race >= e.tStart && html`<div class="${cls("stage__rival", matBeside(about.place, about.mat, 1) > about.mat === e.mat > about.mat ? "is-right" : "is-left", race > e.shootEnd + 1 && "is-gone")}">${flag(e.nation, 20)}<b>${surname(e.fullName)}</b><div>${targetStates(e, race).map((t) => html`<span class="${DOTS[t]}"></span>`)}</div></div>`)}
      ${ready && live < 0.6 && !hits.length && hint(aims ? "aim" : "shoot", aims ? "The arrows show where a gust pushes your shots. Aim to the other side" : "Move the mouse to aim, click to shoot")}${finished > 0 && html`<div class="stage__result"><b>${missed === 0 ? "Clean" : `${5 - missed} / 5`}</b><span>${total.toFixed(1)} s</span></div>`}
      ${ready && !finished && !asking && html`<button type="button" class="stage__leave" data-range="ask">Let them ${hits.length ? "finish" : "shoot"}</button>`}
      ${!ready && !aims && html`<div class="stage__ask"><div class="stage__ready" role="dialog" aria-label="Get ready to shoot"><b>${prone ? "Prone" : "Standing"} shooting</b><div class="stage__flag">${windFlag(blowing, true)}</div>
        ${pad([Math.min(...lands), Math.max(...lands)])}<em>${fuss() > 0 ? `+${fuss().toFixed(1)} s` : hint("move", "Push your shots into the middle")}</em>
        <button type="button" class="is-main" data-range="begin">Start shooting</button><button type="button" data-range="leave">Let them shoot</button></div></div>`}
      ${!ready && aims && html`<div class="stage__go"><b>${prone ? "Prone" : "Standing"} shooting</b>${windPush(offAt(plan, rules, blowing).x - offAt(plan, rules, plan.zeroed).x)}<span>Click to start</span><button type="button" data-range="leave">Let them shoot</button></div>`}
      ${!ready && html`<div class="stage__ways" role="group" aria-label="Wind">${SIGHTS.map(([way, label]) => html`<button type="button" class="${cls(settings.sights === way && "is-on")}" aria-pressed="${String(settings.sights === way)}" data-range="${way}">${label}</button>`)}</div>`}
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
