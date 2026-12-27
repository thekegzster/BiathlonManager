// The race: cards at the bottom, the course at the top, and the athletes in the snow between them.
import { ordinal, sortBy, surname } from "../../core/util.ts";
import { ahead, behind, bondOf, canTow, cantPlay, costOf, endStretch, FORMATS, gainOf, ground, type Intent, lapNow, placeOf, playCard, PLAYS, POWERS, type Racer, type RaceState, REST, sight, SKY_TEXT, startRace, tow, TOW, type Wild } from "../../pro/race.ts";
import { defOf } from "../../pro/cards.ts";
import { say } from "../../pro/people.ts";
import type { Card, Ground, Pose, RaceInfo, Run } from "../../pro/types.ts";
import { FINAL_NAME, goalNow, isFinal, mateOf } from "../../pro/winter.ts";
import { venue } from "../../race/venues.ts";
import { terrainOf } from "../../race/terrain.ts";
import { savePro } from "../saves.ts";
import { backdrop, crowd, foreground, portrait, putFlag, putIcon, putSkier, SLOPE, track, weather, seeded } from "./art.ts";
import { sfx, tune } from "./chip.ts";
import { bubble, CARD_H, CARD_W, cardTip, change, drawCard, face, hint, me, other, type Pop, pops, pro, type Scene, second, tip } from "./kit.ts";
import { button, dither, g, GOLD, INK, panel, PAPER, rect, size, spot, text, widthOf } from "./pixel.ts";
import { rangeScene } from "./range.ts";
import { resultScene } from "./result.ts";
import { corner } from "./menu.ts";

const GROUND_NAME: Record<Ground, string> = { climb: "Climb", flat: "Flat", down: "Downhill", turns: "Corners" };
const GLIDE: Record<Ground, Pose> = { climb: "climb", flat: "skate", down: "tuck", turns: "skate" };
const INTENTS: Record<Intent, [string, string] | null> = { steady: null, push: ["bolt", "Pushing hard"], easy: ["leaf", "Taking it easy"], sprint: ["flame", "Flat out"], tired: ["stone", "Out of breath"] };
const SKI_SEC = 1.5, PER_SEC = 32;

/** Before the start: where, what, and what the coach hopes for. */
export function introScene(run: Run, info: RaceInfo): Scene {
  const final = isFinal(run), r = startRace(run, info, final), place = venue(info.venue)!, terrain = terrainOf(info.venue), boss = r.racers.find((x) => x.boss), goal = goalNow(run, info);
  tune(final ? "boss" : "map");
  const signs = [terrain.hills > 0.25 ? "Hilly" : terrain.hills < -0.25 ? "Flat course" : "", terrain.high ? "Thin air: the pulse climbs" : "", terrain.wind === 1 ? "Windy range" : "", terrain.soft ? "Soft snow on the flats" : "", info.sky === "fog" ? "Fog: you see no further than your skis" : ""].filter(Boolean);
  const start = () => { sfx("start"); savePro("run", run); change(raceScene(r)); };
  return {
    draw(t) {
      const horizon = size.h - 74, x = size.w / 2;
      backdrop(info.sky, t * 12, size.w, horizon, t);
      const at = track(info.sky, t * 12, size.w, size.h, horizon + 22, 0, 0, true);
      crowd(at, t * 12, size.w, t, 0.2);
      weather(info.sky, size.w, size.h, t);
      putSkier(me(run), "rest", t * 0.5, boss ? size.w * 0.2 : 60, size.h - 14, 2);
      if (boss) putSkier({ ...other(boss), gold: false, bib: GOLD }, "rest", t * 0.5 + 0.3, size.w * 0.84, size.h - 14, 2);
      panel(x - 118, 14, 236, final ? 132 : 104, "#2a2452");
      text(final ? FINAL_NAME[run.winter - 1] : `${FORMATS[info.format].name}`, x, 23, GOLD, { align: "center", edge: INK, scale: final && widthOf(FINAL_NAME[run.winter - 1], 2) > 220 ? 1 : 2, second: "#ff9a3c" });
      putFlag(place.country, x - widthOf(place.name) / 2 - 24, 45);
      text(place.name, x, 47, PAPER, { align: "center" });
      text(`${r.shape.laps} laps, ${r.shape.ranges.length} times at the range`, x, 63, "#cfc8f2", { align: "center" });
      text([SKY_TEXT[info.sky], ...signs].slice(0, 2).join(". "), x, 74, "#cfc8f2", { align: "center", max: 226 });
      text(`${final ? "Needed" : "The coach hopes for"}: ${goal === 1 ? "a win" : `top ${goal}`}`, x, 90, "#8cff7a", { align: "center" });
      if (info.format === "RL") text(`You ski leg ${r.leg} of 4`, x, 101, PAPER, { align: "center" });
      if (boss) {
        text(`${boss.name} is here.`, x, 104, PAPER, { align: "center" });
        text(POWERS[boss.boss!].name, x, 117, GOLD, { align: "center" });
        text(POWERS[boss.boss!].text, x, 128, "#ffd9a8", { align: "center", max: 226 });
      }
      button("go", "To the start", x - 50, size.h - 32, 100, start, { key: "Enter" });
      corner();
    },
  };
}

const LESSONS: [when: (r: RaceState, seen: Set<number>) => boolean, text: string][] = [
  [(r) => r.at === 0 && r.plays === 0, "Pick a card, or two. Then ski!"],
  [(r) => r.at <= 1 && r.plays > 0, "Cards you don't play give your legs a rest."],
  [(r) => r.legs < 45, "Easy! Empty legs win nothing. Leave a card out now and then."],
  [(r) => r.pulse > 158, "Hear that heart? A fast pulse shakes the rifle."],
  [(r) => !!ahead(r) && r.hand.some((c) => defOf(c).draft), "Somebody in front of you! Hide in their slipstream."],
  [(r) => r.at === r.shape.each - 1, "The range comes next. Calm down a little."],
  [(r) => r.hand.some((c) => c.id === "heavy"), "Heavy legs, from the penalty loop. Play the card to shake it off."],
];

export function raceScene(r: RaceState): Scene {
  const { run, info } = r, final = isFinal(run);
  let mode: "idle" | "ski" | "over" = "idle", clock = 0, way = seeded(info.venue) % 500, slope = SLOPE[ground(r)], pose: { what: Pose; until: number } | null = null, all: Pop[] = [], flying: { card: Card; x: number; y: number; born: number }[] = [], talk: { text: string; who: string; until: number } | null = null;
  let now: Ground = ground(r), shownPlace = placeOf(r), legs = r.legs, pulse = r.pulse, beat = 0, lesson = -1, begun = r.shot ? 0 : 1.6, excited = 0;
  const gaps = new Map(r.racers.map((x) => [x.name, r.t - x.t])), learnt = new Set<number>(), teach = !pro.wall!.taught;
  tune(final ? "boss" : "race");
  const mid = () => Math.round(size.w * 0.42), pop = (s: string, x: number, y: number, color: string, wait = 0, big = false) => { all.push({ text: s, x, y, color, born: clock + wait, big }); };
  const says = (name: string, mood: "tow" | "drop") => { talk = { text: say(mateOf(run, name).nature, mood), who: name, until: clock + 3.2 }; };

  function play(i: number): void {
    if (mode !== "idle") return;
    const card = r.hand[i], why = cantPlay(r, card), d = defOf(card);
    if (why) { sfx("no"); pop(why, size.w / 2, size.h - CARD_H - 34, "#ff9a9a"); return; }
    const done = playCard(r, i)!, w = handX(r.hand.length + 1);
    flying.push({ card, x: w.x + i * w.step, y: size.h - CARD_H, born: clock });
    sfx(d.kind === "calm" ? "calm" : d.kind === "junk" ? "junk" : done.gain >= 6 ? "best" : "card");
    pose = { what: d.pose === "prone" ? "stand" : d.pose, until: clock + 0.8 };
    if (Math.abs(done.gain) >= 0.05) pop(second(done.gain), mid(), 96, done.gain > 0 ? done.gain >= 6 ? GOLD : "#8cff7a" : "#ff9a9a", 0.15, done.gain >= 6);
    for (const x of done.shoved) pop(second(-(d.shove ?? d.many ?? 3)), xOf(gaps.get(x.name)!), 92, "#ff9a9a", 0.3);
    if (done.mate) says(done.mate.name, "drop");
    if (done.gain >= 6) excited = 1;
    if (r.plays >= PLAYS && !canTow(r)) setTimeout(() => { if (pro.scene === scene && mode === "idle" && r.plays >= PLAYS) ski(); }, 750);
  }
  function ski(): void {
    if (mode !== "idle") return;
    now = ground(r);
    const moved = endStretch(r);
    mode = "ski";
    until = clock + SKI_SEC;
    sfx("ski");
    if (moved.rested) pop("Rest", mid() - 26, 118, "#9fe3ff");
    if (moved.junk) pop(second(-moved.junk), mid() - 24, 106, "#ff9a9a", 0.3);
    if (moved.red) pop("Too much! Sour legs", mid(), 74, "#ff7a6a", 0.4);
    if (moved.after !== moved.before) after = moved.after;
  }
  let until = 0, after: number | null = null;
  function pull(): void {
    const b = tow(r);
    if (!b) return;
    sfx("gain");
    says(b.name, "tow");
    pop("Come on!", mid() - 10, 92, "#8cff7a");
    pose = { what: "cheer", until: clock + 0.7 };
  }
  const xOf = (gap: number) => mid() + Math.sign(gap) * PER_SEC * Math.min(Math.abs(gap), 6 + Math.log1p(Math.max(0, Math.abs(gap) - 6)) * 2.2);
  const handX = (n: number) => { const room = size.w - 134, step = Math.min(CARD_W + 5, (room - CARD_W) / Math.max(1, n - 1)); return { x: Math.round(65 + (room - step * (n - 1) - CARD_W) / 2), step }; };

  const scene: Scene = {
    draw(t, dt) {
      clock += dt;
      // Everything slides to where it belongs
      const ease = (a: number, b: number, fast: number) => a + (b - a) * Math.min(1, dt * fast);
      if (mode === "ski" && clock > until) {
        mode = "idle";
        shownPlace = placeOf(r);
        if (r.phase === "range") { mode = "over"; change(rangeScene(r)); } else if (r.phase === "done") { mode = "over"; change(finishScene(r)); } else now = ground(r);
      }
      const moving = mode === "ski" || begun > 0 ? 1 : 0.35, speed = (now === "climb" ? 95 : now === "down" ? 250 : 165) * (mode === "ski" ? 1.35 : moving);
      way += dt * speed;
      slope = ease(slope, SLOPE[now], 3.5);
      legs = ease(legs, r.legs, 7);
      pulse = ease(pulse, r.pulse, 5);
      begun = Math.max(0, begun - dt);
      excited = Math.max(0, excited - dt * 0.7);
      const horizon = size.h - CARD_H - 70, base = size.h - CARD_H - 34;
      if (after !== null && clock > until - SKI_SEC * 0.55) { sfx(after < shownPlace ? "pass" : "junk"); pop(`${ordinal(shownPlace)} > ${ordinal(after)}`, mid(), 66, after < shownPlace ? "#8cff7a" : "#ffb0a8", 0, after < shownPlace); shownPlace = after; after = null; }

      backdrop(info.sky, way, size.w, horizon, t);
      const at = track(info.sky, way, size.w, size.h, base, slope, now === "turns" ? 1 : 0, true);
      const cheering = final || r.at % r.shape.each === 0 || r.at >= r.course.length - 2;
      if (cheering) crowd(at, way, size.w, t, excited);
      // The others, those behind first
      const tag = [ahead(r), behind(r)].flatMap((x) => x ? [x.name] : []);
      for (const x of r.racers) gaps.set(x.name, ease(gaps.get(x.name)!, r.t - x.t, mode === "ski" ? 3 : 5));
      const lane = (x: Racer) => seeded(x.name) % 5 * 4 - 14, seen = r.racers.filter((x) => { const px = xOf(gaps.get(x.name)!); return Math.abs(gaps.get(x.name)!) < 16 && px > -16 && px < size.w + 16; });
      const draw = [...seen.map((x) => ({ y: lane(x), x })), { y: 9, x: null }].sort((a, b) => a.y - b.y), labels: (() => void)[] = [];
      for (const { x, y } of draw) {
        if (!x) {
          const what = pose && pose.until > clock ? pose.what : mode === "ski" ? GLIDE[now] : now === "down" ? "tuck" : GLIDE[now], quick = mode === "ski" ? 1.5 : 0.85, px = mid(), py = at(px) + y;
          dither(px - 15, py - 1, 34, 3, "rgba(40,40,90,.5)");
          putSkier({ ...me(run), bib: "#fffaf0" }, what, clock * quick, px, py, 1, slope * 0.8);
          const hop = py - 56 + Math.round(1.4 * Math.sin(clock * 6));
          labels.push(() => { rect(px - 4, hop - 1, 11, 4, INK); rect(px - 2, hop + 3, 7, 2, INK); rect(px, hop + 5, 3, 2, INK); rect(px - 3, hop, 9, 2, GOLD); rect(px - 1, hop + 2, 5, 2, GOLD); rect(px + 1, hop + 4, 1, 2, GOLD); });
          continue;
        }
        const px = xOf(gaps.get(x.name)!), py = at(px) + y, id = `r${x.name}`, on = mode === "idle" && spot(id, px - 11, py - 44, 24, 44);
        dither(px - 15, py - 1, 34, 3, "rgba(40,40,90,.5)");
        putSkier({ ...other(x), bib: x.boss ? GOLD : x.mate ? "#cfe4ff" : "#e6e2f0" }, GLIDE[now], clock * (mode === "ski" ? 1.45 : 0.8) + seeded(x.name) % 10 / 10, px, py, 1, slope * 0.8);
        const mood = INTENTS[x.intent];
        if (tag.includes(x.name) || on || x.boss) labels.push(() => {
          const name = surname(x.name), up = 56 + (tag[0] === x.name ? 13 : x.boss && !tag.includes(x.name) ? 28 : 0);
          text(name, px + 1, py - up, x.boss ? GOLD : x.mate ? "#9fd0ff" : "#fff", { align: "center", edge: INK });
          if (mood && mode === "idle") putIcon(mood[0], px + widthOf(name) / 2 + 9, py - up + 3);
          if (x.boss) putIcon("star", px - widthOf(name) / 2 - 9, py - up + 3);
          if (x.mate && bondOf(r, x.name)) putIcon(bondOf(r, x.name) > 0 ? "heart" : "cross", px - widthOf(name) / 2 - 8, py - up + 3, 0.8);
        });
        if (on) hint(() => tip(x.name, [mood?.[1] ?? "Steady", ...(x.mate ? ["Your teammate"] : []), ...(x.boss ? [`${POWERS[x.boss].name}: ${POWERS[x.boss].text}`] : [])], px, py - 60, 126));
      }
      for (const l of labels) l();
      if (r.at >= r.course.length - 1 && mode === "ski") rect(size.w - (SKI_SEC - (until - clock)) * 160, base - 60, 3, 70, "#e8434f");
      foreground(info.sky, way, size.w, size.h - CARD_H + 18);
      weather(info.sky, size.w, size.h - CARD_H, t);

      hud(t);
      hand(t);
      all = pops(all, clock);
      flying = flying.filter((f) => clock - f.born < 0.32);
      for (const f of flying) { const k = (clock - f.born) / 0.32; g.save(); g.globalAlpha = 1 - k * 0.7; g.translate(f.x + (mid() - CARD_W / 2 - f.x) * k, f.y + (90 - f.y) * k); drawCard(f.card, 0, 0, { hot: true }); g.restore(); }
      if (talk && talk.until > clock) { const m = talk.who; panel(4, 36, 56, 60, "#2a2452"); face(portrait(other({ name: m, nation: run.nation }).look, run.nation, "calm"), 8, 40); bubble(talk.text, 118, 44, 110); }
      else if (teach) coach();
      if (begun > 0) text(begun > 1.1 ? "Ready" : begun > 0.6 ? "Set" : "Go!", size.w / 2, 62, begun > 0.6 ? PAPER : GOLD, { align: "center", edge: INK, scale: 4, second: begun > 0.6 ? "#bdb4ea" : "#ff9a3c" });
    },
  };
  function coach(): void {
    if (mode !== "idle" || begun > 0) return;
    if (lesson < 0 || !LESSONS[lesson][0](r, learnt)) { lesson = LESSONS.findIndex(([when], i) => !learnt.has(i) && when(r, learnt)); if (lesson >= 0) learnt.add(lesson); }
    if (lesson >= 0) { putIcon("whistle", 12, 47, 1); bubble(LESSONS[lesson][1], 76, 38, 128); }
  }
  /** Place and gaps, and the way to the finish. */
  function hud(t: number): void {
    const front = sortBy(r.racers.filter((x) => x.t < r.t), (x) => -x.t)[0], lead = Math.min(...r.racers.map((x) => x.t)), leader = lead > r.t;
    panel(3, 3, 86, 30, "#2a2452");
    text(ordinal(shownPlace), 9, 8, leader ? GOLD : "#fff", { scale: 2, edge: INK });
    if (mode === "idle") text(leader ? "Lead" : `+${(r.t - lead).toFixed(0)}s`, 84, 8, "#cfc8f2", { align: "right" });
    if (front && mode === "idle") text(`+${(r.t - front.t).toFixed(1)}`, 84, 19, "#ff9a9a", { align: "right" });
    // The course as tiles
    const n = r.course.length + r.shape.ranges.length + 1, tile = Math.min(17, Math.floor((size.w - 186) / n)), x0 = Math.round((size.w - 8 - n * tile) / 2) + 10, far = r.at + sight(r);
    panel(x0 - 4, 3, n * tile + 8, 22, "#2a2452");
    let x = x0;
    r.course.forEach((s, i) => {
      const here = i === r.at, known = i <= far || (r.run.arch !== "gambler" && s.lap > 1 && r.at >= r.shape.each), done = i < r.at;
      if (here && Math.sin(t * 7) > -0.3) rect(x, 5, tile, 18, "#5a4fb0");
      const c = done ? "#5c5590" : here ? GOLD : "#d9d2ff";
      if (known || done) { for (let k = 0; k < tile - 4; k++) { const f = k / (tile - 5), y = s.ground === "climb" ? 18 - 9 * f : s.ground === "down" ? 9 + 9 * f : s.ground === "flat" ? 14 : 14 + 4 * Math.sin(f * 7); rect(x + 2 + k, y, 1, s.ground === "turns" ? 2 : 21 - y, c); } } else text("?", x + tile / 2, 10, "#8f86d8", { align: "center" });
      if (spot(`way${i}`, x, 4, tile, 20)) hint(() => tip(known || done ? GROUND_NAME[s.ground] : "Who knows?", [`Lap ${s.lap} of ${r.shape.laps}`], x + 8, 62, 90));
      x += tile;
      if ((i + 1) % r.shape.each === 0) { const k = (i + 1) / r.shape.each - 1; putIcon(k < r.shape.ranges.length ? "target" : "flag", x + tile / 2, 14, 1, k < r.shot); x += tile; }
    });
    text(`Lap ${lapNow(r)}/${r.shape.laps}`, size.w - 26, 12, PAPER, { align: "right" });
    corner();
  }
  function hand(t: number): void {
    const top = size.h - CARD_H - 14;
    rect(0, top, size.w, size.h - top, "rgba(27,21,48,.9)");
    rect(0, top, size.w, 1, "#8f86d8");
    // Legs and heart
    const low = r.legs < 25;
    if (spot("legs", 2, top + 4, 62, 40)) hint(() => tip("Legs", [`Cards cost legs. Each card you leave out brings ${REST.legs} back.`], 60, top - 2, 130));
    putIcon("legs", 14, top + 22, 2);
    text(`${Math.round(legs)}`, 28, top + 14, low && Math.sin(t * 9) > 0 ? "#ff7a6a" : "#fff", { scale: 2, edge: INK });
    const p = pulse, red = p >= 188 ? "#ff5a5a" : p >= 165 ? "#ffb36a" : p >= 140 ? "#ffe08a" : "#8cff7a";
    if (spot("pulse", 2, top + 48, 62, 40)) hint(() => tip("Pulse", [`The higher it is at the range, the faster the sight swings. Over 188 your legs turn sour.`], 60, top + 40, 140));
    const old = beat;
    beat += p / 60 / 60;
    putIcon("heart", 14, top + 62, 1.5 + (beat % 1 < 0.2 ? 0.5 : 0));
    if (p > 172 && Math.floor(beat) > Math.floor(old)) sfx("heart");
    text(`${Math.round(p)}`, 28, top + 55, red, { scale: 2, edge: INK });
    // Cards
    const { x, step } = handX(r.hand.length), ready = mode === "idle" && begun <= 0;
    let over: { card: Card; x: number } | null = null;
    r.hand.forEach((card, i) => {
      const cx = x + i * step, can = ready && !cantPlay(r, card), on = spot(`card${i}`, cx, top + 6, Math.min(step, CARD_W), CARD_H + 8, ready ? () => play(i) : undefined, ready ? `${i + 1}` : undefined);
      if (on) { over = { card, x: cx }; return; }
      drawCard(card, cx, top + 10, { gain: gainOf(r, card), legs: costOf(r, card), off: ready && !can, time: t });
      if ((card as Wild).wild) putIcon("coin", cx + 8, top + 12);
    });
    const hovered = over as { card: Card; x: number } | null;
    if (hovered) { drawCard(hovered.card, hovered.x, top + 3, { gain: gainOf(r, hovered.card), legs: costOf(r, hovered.card), hot: true, time: t }); if (ready) hint(() => cardTip(hovered.card, hovered.x + CARD_W / 2, top - 1)); }
    // Off they go
    const left = size.w - 68, spare = PLAYS - r.plays, name = GROUND_NAME[now];
    text(name, left + 32, top + 8, GOLD, { align: "center" });
    for (let i = 0; i < PLAYS; i++) { rect(left + 21 + i * 12, top + 21, 9, 11, INK); rect(left + 22 + i * 12, top + 22, 7, 9, i < spare ? "#f0846a" : "#4a4470"); }
    button("ski", "Ski", left, top + 38, 64, ski, { key: "Space", off: !ready });
    const mate = ready ? canTow(r) : null;
    if (mate) { if (button("tow", "Pull along", left, top + 67, 64, pull, { color: "#3d7be0", small: true, key: "t" })) hint(() => tip(`Pull ${surname(mate.name)} along`, [`Legs -${TOW.legs}. They won't forget it.`], left, top - 2, 130)); } else if (spare && ready) text(`Legs +${spare * REST.legs}`, left + 32, top + 68, "#9fe3ff", { align: "center" });
  }
  return scene;
}

/** Over the line, with the arms up or not. */
function finishScene(r: RaceState): Scene {
  const place = placeOf(r), happy = place <= goalNow(r.run, r.info), who = sortBy(r.racers.filter((x) => Math.abs(x.t - r.t) < 6), (x) => x.t);
  tune(null);
  sfx(happy ? "win" : "lose");
  const on = () => change(resultScene(r));
  return {
    draw(t) {
      const horizon = size.h - 80, base = size.h - 44, line = size.w * 0.55;
      backdrop(r.info.sky, 0, size.w, horizon, t);
      const at = track(r.info.sky, 0, size.w, size.h, base, 0, 0, false);
      crowd(at, 126, size.w, t, happy ? 1 : 0.2);
      rect(line, base - 86, 4, 92, INK); rect(line + 58, base - 78, 4, 80, INK);
      panel(line - 6, base - 98, 74, 18, "#c8433c", "#ffcf3f");
      text("FINISH", line + 31, base - 93, "#fff", { align: "center" });
      for (const x of who) { const px = line + 40 + (1.6 - (x.t - r.t) * 0.7) * 34 * Math.min(1.4, t); if (t * 90 - (x.t - r.t) * 25 > -200) putSkier(other(x), t > 1.6 ? "rest" : "pole", t, Math.min(px, size.w + 60), base + (seeded(x.name) % 3) * 6 - 8); }
      const px = Math.min(line + 66, -20 + t * 230);
      putSkier({ ...me(r.run), bib: "#fffaf0" }, px < line + 60 ? "pole" : happy ? "cheer" : "rest", t * 1.4, px, base + 6, 2);
      weather(r.info.sky, size.w, size.h, t);
      if (happy) for (let i = 0; i < 50; i++) rect(seeded(`q${i}`) % size.w, (seeded(`w${i}`) % 200 + t * (40 + i % 5 * 14)) % (size.h + 20) - 10, 2, 3, ["#e8434f", "#ffcf3f", "#4b8df0", "#5ec95b", "#f59bc0"][i % 5]);
      if (t > 0.9) text(r.info.format === "RL" ? r.leg < 4 ? "Handed over!" : "Finished!" : ordinal(place), size.w / 2, 26, place <= 3 ? GOLD : PAPER, { align: "center", edge: INK, scale: 4, second: place <= 3 ? "#ff9a3c" : "#bdb4ea" });
      spot("on", 0, 0, size.w, size.h, t > 0.8 ? on : undefined, t > 0.8 ? "Enter" : undefined);
      if (t > 1.4) button("next", "Results", size.w / 2 - 38, size.h - 26, 76, on, { key: "Space" });
    },
  };
}
