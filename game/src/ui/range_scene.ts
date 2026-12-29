// The player shoots: the view through the sight. aiming.ts knows how the rifle moves and where the
// bullets land; here it gets a picture, a sound and a trigger.
import { formatHMS, sum, surname } from "../core/util.ts";
import { aloneShot, bullet, isHit, LEVELS, type Point, swayAt, takeRifle } from "../race/aiming.ts";
import { aimedAt, MATS, type Shoot, targetStates } from "../race/live.ts";
import { MIN_SHOT_SEC, type OwnShots, RELOAD_SEC, type ShotPlan, WIND_CLICK } from "../race/simulate.ts";
import { cls, html } from "./html.ts";
import { DOTS, flag, nervesStyle, nervesWord, PRONE_RING, spareRounds, sparesLeft, target as holes, windScale } from "./parts.ts";
import { drawReload, lowered, RELOAD_SOUNDS, ROUND_TAKEN } from "./reload.ts";
import { crowded, inSummer } from "./race_state.ts";
import { settings } from "./settings.ts";
import { loop, play } from "./sound.ts";
import { moodHere } from "./places.ts";
import { drifted, onTheSights, overTheRange } from "./range_air.ts";
import { forest, groundColors, hint, hintSeen, openStage, sky, snowfall, type Stage } from "./stage.ts";

const LIE_DOWN = 2.2; // seconds on the screen; on the race clock it takes as long as it takes the athlete
const SOONEST = 10; // nobody has the first shot away sooner, however quick the player is
const CLICK_TAKES = 0.6; // seconds for a click of the sights
const NEXT_AFTER = 0.38, SHOW_RESULT = 1.7;

export interface About {
  nation: string;
  snow: number;
  board: string;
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
/** `done`: also gets how far the sights were turned against the wind. */
export function shootYourself(given: ShotPlan, about: About, done: (shots: OwnShots, byHand: boolean[], turn: number) => void): void {
  const plan = { ...given }; // the sights can be turned
  let mine = 0; // shots by the player; the athlete may take over
  const { event, prone, before: was } = plan, rifle = takeRifle(plan, LEVELS[settings.level]), shots: OwnShots = { times: [], x: [], y: [] }, hits: boolean[] = [];
  const arrive = Math.max(SOONEST - MIN_SHOT_SEC, plan.times[0] - rifle.rhythm); // on the race clock, until the sight is up
  let live = -LIE_DOWN, since = -LIE_DOWN, kick = 0, flash = 0, finished = 0, wait = 0, beats = 0, target = 0, slide = 0, hold: Point = { x: 0.5, y: -1.6 }, origin: Point | null = null, at: Point = { x: 9, y: 9 }, heard = event.tStart;
  const beside = about.beside ?? [], next = about.next ?? [], heardToo = new Set([...beside, ...next].filter((e) => e !== undefined));
  let race = event.tStart; // the race clock
  let asking = false, waited = 0; // whether the player really wants to stop; the race stands still meanwhile
  const wind = loop(430, 0.03 + 0.16 * Math.abs(plan.wind)), murmur = loop(620, !crowded() ? 0 : about.home ? 0.07 : 0.035);
  hintSeen("shoot");

  /** The wind now, and the sound of it. What it was in the last minute before that is there to see until they start. */
  let blowing = plan.blows(event.tStart);
  const lately = Array.from({ length: 24 }, (_, i) => plan.blows(event.tStart - 2.5 * i)), usual = { low: Math.min(...lately), high: Math.max(...lately) };

  let ready = false; // the race waits until the player is, and the sights can be set in peace
  /** What the clicks before the first shot take, on the race clock. */
  const fuss = () => CLICK_TAKES * Math.round(Math.abs(early - given.zeroed) / WIND_CLICK);
  let early = given.zeroed;
  function begin(): void {
    if (ready) return;
    ready = true;
    early = plan.zeroed;
    origin = null;
    play("bolt");
  }
  const mood = moodHere(about.snow), luck = Math.random() * 90; // the same range never looks the same twice
  let settled = 0; // snow on the sights, 0-1; a shot shakes most of it off
  let busy = 0; // seconds until the hand is back from the sights
  function turnSights(by: number): void {
    const to = Math.max(-1.25, Math.min(1.25, plan.zeroed + by * WIND_CLICK));
    if (finished || asking || to === plan.zeroed) return;
    plan.offX -= plan.drift * (to - plan.zeroed);
    plan.zeroed = to;
    if (ready) busy = CLICK_TAKES;
    else early = to;
    play("bolt", 0.4);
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
    origin = null;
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
  const move = (e: Event, s: Stage) => {
    const { clientX: x, clientY: y } = e as PointerEvent, size = Math.min(s.height, s.width * 0.7) * (prone ? 0.074 : 0.1), room = 2.6 * size;
    origin ??= { x: Math.min(s.width - room, Math.max(room, x)) - hold.x * size, y: Math.min(s.height - room, Math.max(room, y)) + hold.y * size };
    hold = { x: Math.max(-7, Math.min(7, (x - origin.x) / size)), y: Math.max(-5, Math.min(5, (origin.y - y) / size)) };
  };
  // `radius` is that of the part that counts: the small ring lying down, the whole black standing up.
  // `around` scales what stands around it
  const radius = (s: Stage) => Math.min(s.height, s.width * 0.7) * (prone ? 0.052 : 0.1), black = prone ? 1 / PRONE_RING : 1, around = prone ? 2.05 : 1;

  const stage = openStage("range", (s, passing) => {
    const still = asking || !ready;
    if (still) waited += passing;
    const dt = still ? 0 : passing;
    live += dt;
    since += dt;
    busy = Math.max(0, busy - dt);
    if (about.snow >= 0.3 && live > 0) settled = Math.min(1, settled + 0.055 * about.snow * dt);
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
    picture(s);
    if (finished && (finished += dt) > SHOW_RESULT) {
      wind?.(null);
      murmur?.(null);
      s.close();
      done(shots, hits.slice(0, mine), plan.zeroed - given.zeroed);
    }
  }, {
    pointermove(e, s) { if (!asking && ready) move(e, s); },
    pointerdown(e, s) {
      if (asking || !ready || (e.target as Element).closest("button")) return;
      if (!origin) move(e, s);
      fire();
    },
    click(e) {
      const what = (e.target as Element).closest("button")?.dataset.range;
      if (what === "left" || what === "right") turnSights(what === "left" ? -1 : 1);
      else if (what === "begin") begin();
      else if (what === "ask") asking = !finished;
      else if (what === "stay") goOn();
      else if (what === "leave") { ready = true; hand(); }
    },
    keydown(e) {
      const { key, repeat } = e as KeyboardEvent;
      if (key === "Escape" && !repeat && ready) { if (asking) goOn(); else asking = !finished; }
      if (key === "ArrowLeft" || key === "ArrowRight") {
        e.preventDefault();
        turnSights(key === "ArrowLeft" ? -1 : 1);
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

  function picture(s: Stage): void {
    const time = s.time - waited, { draw: c, width: w, height: h } = s, size = radius(s), gap = size * (prone ? 6.3 : 3.3), up = Math.max(0, -live / LIE_DOWN), sway = swayAt(rifle, time, Math.max(0, since));
    const look = { x: hold.x + sway.x + 0.25 * kick, y: hold.y + sway.y + 2.4 * kick - 9 * up * up }, cx = w / 2, cy = h * 0.47;
    // The head moves a little with the rifle, so the range moves against the sight
    const tx = cx - 0.3 * look.x * size, ty = cy + 0.3 * look.y * size, sx = cx + 0.7 * look.x * size, sy = cy - 0.7 * look.y * size, lag = slide * gap;
    at = { x: (sx - tx - lag) / size, y: (ty - sy) / size };
    range(c, w, h, tx + lag, ty, size, gap, time);
    overTheRange(c, w, h, { mood, snow: about.snow, wind: blowing, t: time + luck, x: tx + lag - target * gap, y: ty, gap, size: size * around });
    snowfall(c, w, h, time, about.snow, blowing);
    const low = sy + (wait > 0 ? lowered(reload()) * h * 1.3 : 0);
    sight(c, w, h, sx, low, size);
    onTheSights(c, sx, low, { ring: size * (black + 0.42 * Math.sqrt(around)), size: size * around, snow: settled, near: about.snow, wind: blowing, t: time + luck, w, h, kick });
    if (wait > 0) drawReload(c, w, h, reload(), sparesLeft(hits.length), plan.spares, about.nation);
    if (flash > 0.02) {
      c.fillStyle = `rgba(255,248,230,${0.28 * flash})`;
      c.fillRect(0, 0, w, h);
    }
    const total = sum(shots.times), clock = event.tStart + total + (finished ? 0 : live < 0 ? (arrive + fuss()) * (1 + live / LIE_DOWN) : passed());
    race = Math.max(race, clock);
    blowing += (plan.blows(race) - blowing) * 0.2;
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
    s.hud(html`<div class="stage__who">${flag(about.nation, 20)}<b>${event.fullName}</b><span>${prone ? "Prone" : "Standing"} · Mat ${about.mat}</span></div><div class="stage__clock">${formatHMS(clock)}</div>
      <div class="stage__pulse" style="--beat:${(60 / rifle.pulse).toFixed(2)}s"><svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C5 15 1 11 1 6.6 1 3.4 3.4 1 6.4 1 8.700 1 10.800 2.300 12 4.300 13.200 2.300 15.300 1 17.600 1 20.600 1 23 3.400 23 6.600 23 11 19 15 12 21Z"/></svg><b>${pulse}</b>${nervesWord(event.nerves ?? 0) && html`<span class="nerves ${nervesStyle(event.nerves!)}">${nervesWord(event.nerves!)}</span>`}</div>
      <div class="stage__shots">${[0, 1, 2, 3, 4].map((i) => {
        const mine = aimedAt(hits).flatMap((t, k) => t === i ? [hits[k]] : []);
        return html`<span class="${mine.includes(true) ? DOTS.hit : mine.length ? DOTS.miss : DOTS.pending}"></span>`;
      })}${plan.spares > 0 && spareRounds(sparesLeft(hits.length) - (!finished && hits.length >= 5 && reload() >= ROUND_TAKEN ? 1 : 0))}</div>${ready && html`<div class="stage__wind">${windScale(blowing, plan.zeroed)}
        ${!finished && html`<div class="stage__turn"><button type="button" data-range="left" aria-label="Set for more wind to the left">\u25c0</button><button type="button" data-range="right" aria-label="Set for more wind to the right">\u25b6</button></div>`}</div>`}
      ${beside.map((e, i) => e && race >= e.tStart && html`<div class="${cls("stage__rival", i ? "is-right" : "is-left", race > e.shootEnd + 1 && "is-gone")}">${flag(e.nation, 20)}<b>${surname(e.fullName)}</b><div>${targetStates(e, race).map((t) => html`<span class="${DOTS[t]}"></span>`)}</div></div>`)}
      ${ready && live < 0.6 && !hits.length && hint("shoot", "Move the mouse to aim, click to shoot")}${finished > 0 && html`<div class="stage__result"><b>${missed === 0 ? "Clean" : `${5 - missed} / 5`}</b><span>${total.toFixed(1)} s</span></div>`}
      ${ready && !finished && !asking && html`<button type="button" class="stage__leave" data-range="ask">Let them ${hits.length ? "finish" : "shoot"}</button>`}
      ${!ready && html`<div class="stage__ask"><div class="stage__ready" role="dialog" aria-label="Get ready to shoot"><b>${prone ? "Prone" : "Standing"} shooting</b>
        <div class="stage__sights"><div class="stage__before"><h4>${was.zeroing ? "Zeroing" : "Last shooting"}</h4>${holes(null, was.x, was.y, was.hits, was.prone, was.prone ? "target--near" : "", false, "", true)}${windScale(was.wind, was.zeroed)}</div>
          <div class="stage__today"><h4>Now</h4>${windScale(blowing, plan.zeroed, usual)}<div class="stage__turn"><button type="button" data-range="left" aria-label="Set for more wind to the left">\u25c0</button><button type="button" data-range="right" aria-label="Set for more wind to the right">\u25b6</button></div><em>${fuss() > 0 && `+${fuss().toFixed(1)} s`}</em></div></div>
        <button type="button" class="is-main" data-range="begin">Start shooting</button><button type="button" data-range="leave">Let them shoot</button></div></div>`}
      ${asking && html`<div class="stage__ask"><div role="alertdialog" aria-label="Are you sure?"><b>Are you sure?</b><span>${surname(event.fullName)} takes ${hits.length ? "the shots that are left" : "all the shots"}.</span>
        <button type="button" class="is-main" data-range="stay">Keep shooting</button><button type="button" data-range="leave">Let them ${hits.length ? "finish" : "shoot"}</button></div></div>`}`);
  }

  /** The butts: snow, the white box with its five targets, and a board above. */
  function range(c: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, radius: number, gap: number, t: number): void {
    const size = radius * around, ground = y + size * 3.1, snow = about.snow >= 0.3, land = groundColors();
    sky(c, w, ground, snow);
    forest(c, w, y - size * 6.4, ground, x * 0.35, snow ? "#7f8d99" : "#54758a", 3, size * 1.5);
    forest(c, w, y - size * 5.2, ground, x * 0.6, snow ? "#66757f" : "#2b4a57", 90, size * 2.2);
    // The bank behind the targets
    c.fillStyle = land.bank;
    c.beginPath();
    c.moveTo(0, y - size * 1.9);
    c.quadraticCurveTo(w / 2, y - size * 2.7, w, y - size * 1.9);
    c.lineTo(w, h);
    c.lineTo(0, h);
    c.fill();
    const g = c.createLinearGradient(0, ground - size, 0, h);
    g.addColorStop(0, land.range[0]);
    g.addColorStop(0.35, land.range[1]);
    g.addColorStop(1, land.range[2]);
    c.fillStyle = g;
    c.fillRect(0, ground, w, h - ground);
    // This box and the ones to the left and right
    const first = x - target * gap, wide = 4 * gap + size * 3.4;
    for (const box of [-1, 0, 1]) {
      const number = about.mat + box;
      if (number < 1 || number > MATS) continue;
      const left = first - size * 1.7 + box * (wide + size * 5);
      if (left > w || left + wide < 0) continue;
      c.fillStyle = "rgba(40,60,80,0.2)";
      c.fillRect(left + size * 0.2, y - size * 1.5, wide, size * 3.5);
      c.fillStyle = "#45505c";
      c.fillRect(left + size * 0.8, y + size * 1.5, size * 0.24, size * 1.9);
      c.fillRect(left + wide - size, y + size * 1.5, size * 0.24, size * 1.9);
      c.fillStyle = "#fbfcfd";
      c.fillRect(left, y - size * 1.62, wide, size * 3.24);
      c.strokeStyle = "#a9b6c2";
      c.lineWidth = Math.max(1, size * 0.04);
      c.strokeRect(left, y - size * 1.62, wide, size * 3.24);
      if (about.snow >= 0.3 && !inSummer()) drifted(c, left, y - size * 2.55, wide, size * (0.16 + 0.12 * about.snow), box);
      const board = about.board && box === 0, rival = box ? next[box < 0 ? 0 : 1] : undefined, there = rival && race >= rival.tStart && race < rival.shootEnd + 1 ? rival : undefined, theirs = rival && race >= rival.tStart ? targetStates(rival, race) : null;
      c.fillStyle = board ? "#17325c" : "#2f3a46";
      c.fillRect(left, y - size * 2.55, wide, size * 0.8);
      c.fillStyle = "#fff";
      c.font = `700 ${size * 0.5}px Inter, "Segoe UI", sans-serif`;
      // The name of a rival is at the end of the board that can be seen from here
      const aside = there ? box * (wide / 2 - size * 0.6) : 0;
      c.textAlign = there ? box < 0 ? "right" : "left" : "center";
      c.textBaseline = "middle";
      c.fillText(board ? about.board.toUpperCase() : there ? box < 0 ? `${there.nation} ${surname(there.fullName).toUpperCase()}   ${number}` : `${number}   ${there.nation} ${surname(there.fullName).toUpperCase()}` : "", left + wide / 2 - aside, y - size * 2.13);
      // The number of the mat
      c.textAlign = "center";
      if (!there) c.fillText(String(number), board ? left + size * 0.6 : left + wide / 2, y - size * 2.13);
      for (let i = 0; i < 5; i++) {
        const px = left + size * 1.7 + i * gap, own = box === 0 ? aimedAt(hits).flatMap((at, k) => at === i ? [k] : []) : [], down = own.some((k) => hits[k]) || theirs?.[i] === "hit";
        c.beginPath();
        c.arc(px, y, radius * black, 0, 7);
        c.fillStyle = down ? "#f1f4f7" : "#0c0f13";
        c.fill();
        c.lineWidth = Math.max(1, size * 0.045);
        c.strokeStyle = down ? "#b4c0cb" : "#0c0f13";
        c.stroke();
        c.beginPath();
        c.arc(px, y, radius * black * PRONE_RING, 0, 7);
        c.strokeStyle = down ? "#c3cdd6" : prone ? "#77818d" : "#3b434d";
        c.stroke();
        for (const k of own) {
          c.beginPath();
          c.arc(px + shots.x[k] * radius, y - shots.y[k] * radius, size * 0.11, 0, 7);
          c.fillStyle = hits[k] ? "#2f9e6e" : "#d4483f";
          c.fill();
          c.lineWidth = 1.2;
          c.strokeStyle = "#fff";
          c.stroke();
        }
      }
    }
    // A small flag shows the wind
    const fx = first - size * 3.4, pole = y + size * 3.2, wave = Math.sin(t * 7) * 0.12, push = blowing || 0.02, long = size * (0.35 + 1.7 * Math.abs(push)) * Math.sign(push), drop = size * (1.2 - 1.05 * Math.min(1, Math.abs(push) * 1.5));
    c.strokeStyle = "#59636e";
    c.lineWidth = size * 0.07;
    c.beginPath();
    c.moveTo(fx, pole);
    c.lineTo(fx, y - size * 1.6);
    c.stroke();
    c.fillStyle = "#e2462f";
    c.beginPath();
    c.moveTo(fx, y - size * 1.6);
    c.quadraticCurveTo(fx + long * 0.5, y - size * (1.6 - wave) + drop * 0.35, fx + long, y - size * 1.45 + drop + wave * size);
    c.lineTo(fx, y - size * 0.9);
    c.fill();
  }

  /** The dark tube of the rear sight, and the ring in front that goes round the target. */
  function sight(c: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, radius: number): void {
    const size = radius * around, eye = Math.min(w, h) * 0.4, ring = radius * (black + 0.42 * Math.sqrt(around));
    const g = c.createRadialGradient(x, y, eye * 0.82, x, y, eye * 1.12);
    g.addColorStop(0, "rgba(6,8,12,0)");
    g.addColorStop(0.45, "rgba(6,8,12,0.3)");
    g.addColorStop(1, "rgba(6,8,12,0.52)");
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
  void stage;
}
