// The way through a winter: the map in the snow, and everything there is to do between races.
import { ordinal, surname } from "../../core/util.ts";
import { canImprove, nameOf } from "../../pro/cards.ts";
import { GEAR, MOST_SPONSORS, SPONSORS } from "../../pro/gear.ts";
import { LEAGUE_NAME, LEAGUE_OF, NATURE_NAME, say } from "../../pro/people.ts";
import { FORMATS, SKY_TEXT } from "../../pro/race.ts";
import type { Card, Format, Node, Pending, Run, Stop } from "../../pro/types.ts";
import { buyCard, buyGear, cancel, choices, doneHere, enter, FINAL_NAME, FINALS, leagueOf, lesson, mateOf, nextWinter, nodeNow, NOT_PICKED, picked, rankOf, REMOVE, rest, REST_ENERGY, shopForget, sign, summer, type Summer, SUMMERS, takeCard, takeGear, trainForget, trainImprove, trainWith } from "../../pro/winter.ts";
import { venue } from "../../race/venues.ts";
import { terrainOf } from "../../race/terrain.ts";
import { savePro } from "../saves.ts";
import { backdrop, LIGHTS, portrait, putIcon, putSkier, track, weather, seeded } from "./art.ts";
import { sfx, tune } from "./chip.ts";
import { bag, bondIcons, bubble, CARD_H, CARD_W, cardTip, change, deckView, drawCard, hint, lookFor, me, pro, type Scene, statusRow, tip } from "./kit.ts";
import { button, cover, DIM, dither, g, GOLD, INK, panel, PAPER, para, rect, size, spot, text } from "./pixel.ts";
import { introScene } from "./race.ts";
import { corner } from "./menu.ts";

const STOP_ICON: Record<Stop, string> = { race: "flag", train: "train", rest: "bed", shop: "shop", sponsor: "coin", final: "trophy" }, STOP_NAME: Record<Stop, string> = { race: "Race", train: "Training", rest: "Sauna and sleep", shop: "Ski shop", sponsor: "Sponsors", final: "The final" };
const RACE_ICON: Record<Format, string> = { SP: "bolt", PU: "wind", MS: "flag", IN: "clock", RL: "baton" };
const keep = (run: Run) => savePro("run", run);

/** Where the career goes on: whatever waits first, then the map. */
export function onward(run: Run): Scene {
  if (run.racing) return introScene(run, nodeNow(run)!.race!);
  const p = run.pending[0];
  if (p) return stopScene(run, p);
  if (nextWinter(run)) { keep(run); return winterScene(run); }
  return mapScene(run);
}
/** The first page of a winter. */
export function winterScene(run: Run): Scene {
  tune("title");
  const go = () => { keep(run); change(mapScene(run)); };
  return {
    draw(t) {
      const horizon = size.h - 70;
      backdrop("dawn", t * 25, size.w, horizon, t);
      const at = track("dawn", t * 25, size.w, size.h, horizon + 18, 0, 0, false), x = size.w / 2;
      run.mates.forEach((m, i) => putSkier({ nation: run.nation, look: lookFor(m.name) }, "skate", t * 0.8 + i * 0.3, x - 150 + i * 38, at(x - 150 + i * 38) + 8, 1));
      putSkier(me(run), "skate", t * 0.8, x + 60, size.h - 16, 2);
      text(`Winter ${run.winter}`, x, 26, PAPER, { align: "center", edge: INK, scale: 2 });
      text(LEAGUE_NAME[LEAGUE_OF[run.winter - 1]], x, 46, GOLD, { align: "center", edge: INK, scale: 4, second: "#ff9a3c" });
      text(`It ends at the ${FINAL_NAME[run.winter - 1].replace(/^The /, "")}: top ${FINALS[run.winter - 1]} or nothing.`, x, 90, "#fff", { align: "center", edge: INK });
      button("go", "Let's go", x - 40, size.h - 28, 80, go, { key: "Space" });
      corner();
    },
  };
}

export function mapScene(run: Run): Scene {
  if (run.pending.length || run.racing) return onward(run);
  if (nextWinter(run)) { keep(run); return winterScene(run); }
  tune("map");
  let deck = false, bench = false, walked = 0, from: [number, number] | null = null, to: number | null = null;
  const last = run.map.length - 1;
  const place = (c: number, i: number) => { const n = run.map[c]?.length ?? 1, x = 58 + (size.w - 96) * c / last, wide = (size.h - 134) / 3; return [c < 0 ? 17 : x + (seeded(`${run.winter}${c}${i}`) % 9 - 4) * (c === last ? 0 : 1), 40 + (size.h - 118) / 2 + (c < 0 ? 0 : (i - (n - 1) / 2) * wide + (seeded(`y${run.winter}${c}${i}`) % 9 - 4))]; };
  function pick(i: number): void {
    if (to !== null) return;
    from = [...run.at] as [number, number];
    to = i;
    walked = 0;
  }
  function arrive(): void {
    const i = to!, node = run.map[run.at[0] + 1][i], ok = picked(run, node);
    enter(run, i);
    keep(run);
    if (node.race && !ok) { bench = true; to = null; sfx("no"); return; }
    to = null;
    change(onward(run));
  }
  return {
    draw(t, dt) {
      const l = LIGHTS.day;
      rect(0, 0, size.w, size.h, "#e6f1fb");
      // A map drawn on snow: woods, a lake, hills
      for (let i = 0; i < 90; i++) { const x = seeded(`m${run.winter}${i}`) % size.w, y = 26 + seeded(`n${run.winter}${i}`) % (size.h - 90); if (i % 6 === 0) { rect(x - 9, y, 18, 1, l.shade); rect(x - 6, y - 2, 12, 2, l.shade); rect(x - 3, y - 4, 6, 2, l.shade); } else { rect(x - 2, y - 3, 5, 3, "#8fb8b4"); rect(x - 1, y - 6, 3, 3, "#8fb8b4"); rect(x, y, 1, 2, "#b0987e"); } }
      dither(0, size.h - 100, size.w, 40, "rgba(120,160,210,.18)");
      const can = to === null && !deck ? choices(run) : [];
      // Paths
      run.map.forEach((column, c) => column.forEach((n, i) => { const [x, y] = place(c, i); for (const k of n.to) dots(x, y, ...place(c + 1, k) as [number, number], c < run.at[0] ? "#c3cfe0" : c === run.at[0] && i === run.at[1] ? "#e2573d" : "#9fb4d0"); }));
      if (run.at[0] < 0) run.map[0].forEach((_, i) => dots(...place(-1, 0) as [number, number], ...place(0, i) as [number, number], "#e2573d"));
      run.map.forEach((column, c) => column.forEach((n, i) => {
        const [x, y] = place(c, i), open = c === run.at[0] + 1 && can.includes(i), gone = c < run.at[0] || c === run.at[0] && i !== run.at[1], on = spot(`n${c}-${i}`, x - 12, y - 12, 24, 24, open ? () => pick(i) : undefined), r = n.stop === "final" ? 15 : 11, up = open ? Math.round(1.5 * Math.sin(t * 5 + i)) : 0;
        blob(x, y + 2, r + 1, "rgba(40,50,90,.35)");
        blob(x, y - up, r + 1, INK);
        blob(x, y - up, r, on && open ? GOLD : gone ? "#b9c3d6" : n.stop === "final" ? "#ffcf3f" : n.stop === "race" ? "#f0846a" : "#8f86d8");
        blob(x, y - up, r - 2, on && open ? "#fff3c0" : gone ? "#d7deea" : n.stop === "final" ? "#fff0b0" : n.stop === "race" ? "#ffe0d0" : "#e4defa");
        putIcon(n.race && n.stop !== "final" ? RACE_ICON[n.race.format] : STOP_ICON[n.stop], x, y - up, n.stop === "final" ? 1.5 : 1, gone);
        const done = c <= run.at[0] && n.race && run.at[0] >= c && !gone;
        if (done) putIcon("star", x + 9, y - 9, 0.8);
        if (on) hint(() => nodeTip(run, n, x, y - 16));
      }));
      // Who is on the way
      let [px, py] = place(run.at[0], run.at[1]);
      if (to !== null && from) { walked += dt * 1.8; const [ax, ay] = place(from[0], from[1]), [bx, by] = place(from[0] + 1, to), k = Math.min(1, walked); px = ax + (bx - ax) * k; py = ay + (by - ay) * k; if (walked >= 1.1) { arrive(); if (pro.next) from = null; } }
      putSkier(me(run), to !== null ? "skate" : "rest", t * (to !== null ? 1.6 : 0.5), px, py - 4, 1);
      statusRow(run);
      text(leagueOf(run) + (run.points ? `, ${ordinal(rankOf(run))}` : ""), size.w - 26, 8, GOLD, { align: "right" });
      foot(run, t, () => { deck = true; });
      corner();
      if (bench) { cover(); panel(size.w / 2 - 110, 90, 220, 66, "#2a2452"); para("The coach has picked four others for the relay. You carry the water bottles, and rest a little.", size.w / 2 - 100, 98, 200); button("ok", "Fine", size.w / 2 - 26, 132, 52, () => { bench = false; }, { key: "Space" }); }
      if (deck) deckView(`Your ${run.deck.length} cards`, run, t, null, () => { deck = false; });
    },
  };
}
function dots(x0: number, y0: number, x1: number, y1: number, c: string): void { const n = Math.floor(Math.hypot(x1 - x0, y1 - y0) / 5); for (let i = 2; i < n - 1; i++) rect(x0 + (x1 - x0) * i / n - 1, y0 + (y1 - y0) * i / n - 1, 2, 2, c); }
function blob(x: number, y: number, r: number, c: string): void { for (let j = -r; j <= r; j++) { const s = Math.round(Math.sqrt(r * r - j * j + r * 0.5)); rect(x - s, y + j, 2 * s + 1, 1, c); } }
function nodeTip(run: Run, n: Node, x: number, y: number): void {
  if (!n.race) return tip(STOP_NAME[n.stop], [{ train: "Better cards, fewer cards, or a teammate's trick", rest: `Energy +${REST_ENERGY}`, shop: "Cards and odd things", sponsor: "Money for a strange wish" }[n.stop as "train"]], x, y < 90 ? y + 90 : y, 130);
  const v = venue(n.race.venue)!, land = terrainOf(n.race.venue);
  tip(n.stop === "final" ? FINAL_NAME[run.winter - 1] : FORMATS[n.race.format].name, [v.name, `${SKY_TEXT[n.race.sky]}${land.hills > 0.25 ? ", hilly" : land.hills < -0.25 ? ", flat" : ""}`, ...(n.stop === "final" ? [`Top ${FINALS[run.winter - 1]} or it's over`, `${run.boss} will be there`] : picked(run, n) ? [] : [`Needs more trust (${NOT_PICKED})`])], x, y < 90 ? y + 98 : y, 140);
}
/** Deck, things and teammates along the bottom. */
function foot(run: Run, _t: number, open: () => void): void {
  const y = size.h - 60;
  rect(0, y, size.w, 60, "rgba(27,21,48,.92)");
  rect(0, y, size.w, 1, "#8f86d8");
  button("deck", `Deck ${run.deck.length}`, 6, y + 8, 58, open, { color: "#5a4fb0", key: "d" });
  bag(run, 6, y + 35, size.w - 214);
  if (!run.gear.length && !run.sponsors.length) text("No gear yet", 8, y + 40, DIM);
  run.mates.forEach((m, i) => {
    const x = size.w - 200 + i * 49, on = spot(`mate${i}`, x, y + 3, 46, 54);
    rect(x, y + 3, 46, 54, on ? "#4a438a" : "#2f2a5c");
    head(portrait(lookFor(m.name), run.nation, m.bond > 1 ? "happy" : m.bond < 0 ? "sad" : "calm"), x + 6, y + 4);
    if (m.bond) bondIcons(m, x + 23 - Math.abs(m.bond) * 4.5, y + 46);
    if (on) hint(() => tip(m.name, [`${NATURE_NAME[m.nature]}. ${m.bond >= 2 ? "A good friend." : m.bond > 0 ? "Likes you." : m.bond === 0 ? "Hardly knows you." : m.bond > -2 ? "Annoyed." : "Can't stand you."}`, `Can teach: ${nameOf(lesson(m))}`], x + 20, y - 2, 140));
  });
}
function head(c: HTMLCanvasElement, x: number, y: number): void { g.drawImage(c, 6, 2, 36, 42, Math.round(x), Math.round(y), 36, 42); }

// ---- Stops -------------------------------------------------------------------

/** Behind every stop: a cabin in the evening, a shop, the training track. */
function setting(what: string, t: number): void {
  const sky = what === "rest" ? "night" : what === "train" ? "day" : what === "summer" ? "summer" : what === "shop" ? "dawn" : "sunset", horizon = size.h - 66;
  backdrop(sky, 200, size.w, horizon, t);
  track(sky, 200, size.w, size.h, horizon + 22, 0, 0, false);
  if (what === "rest" || what === "shop") {
    const x = size.w - 140, y = horizon + 14;
    rect(x - 2, y - 66, 104, 68, INK); rect(x, y - 64, 100, 64, "#8a4a34");
    for (let i = 0; i < 8; i++) rect(x, y - 64 + i * 8, 100, 1, "#6d3626");
    for (let i = 0; i < 30; i++) rect(x + 50 - (i * 2 + 6), y - 96 + i, i * 4 + 12, 1, i < 24 ? "#ffffff" : "#b9cbe6");
    rect(x + 14, y - 46, 26, 22, INK); rect(x + 16, y - 44, 22, 18, "#ffd36a"); rect(x + 26, y - 44, 2, 18, INK); rect(x + 16, y - 36, 22, 2, INK);
    rect(x + 60, y - 42, 24, 42, INK); rect(x + 62, y - 40, 20, 40, "#5c3020"); rect(x + 78, y - 22, 2, 3, GOLD);
    rect(x + 76, y - 104, 12, 24, "#6b5f6b");
    for (let i = 0; i < 5; i++) { const k = (t * 0.4 + i / 5) % 1; blob(x + 84 + k * 14 + 3 * Math.sin(t + i), y - 108 - k * 40, 3 + Math.round(4 * k), `rgba(255,255,255,${0.7 * (1 - k)})`); }
  }
  weather(sky, size.w, size.h, t);
}
function heading(run: Run, title: string): void {
  statusRow(run);
  text(title, size.w / 2, 30, GOLD, { align: "center", edge: INK, scale: 2, second: "#ff9a3c" });
  corner();
}
function stopScene(run: Run, p: Pending): Scene {
  const go = (sound = "gain") => { sfx(sound); keep(run); change(onward(run)); };
  tune("map");
  let view: null | "improve" | "forget" | "look" = null, done = false;
  const once = (f: () => void) => () => { if (done) return; done = true; f(); };
  const look = () => button("look", `Deck ${run.deck.length}`, 6, size.h - 26, 58, () => { view = "look"; }, { color: "#5a4fb0" });
  const row = (n: number, w: number, gap: number) => (i: number) => Math.round((size.w - n * w - (n - 1) * gap) / 2 + i * (w + gap));
  const lines = p.kind === "train" ? p.mates.map((m) => say(mateOf(run, m).nature, "train")) : [];
  const cards = (all: { card: Card; price?: number; sold?: boolean }[], y: number, t: number, take: (i: number) => void, x = row(all.length, CARD_W, 14)) => all.forEach((c, i) => {
    const poor = c.price !== undefined && c.price > run.money, on = !c.sold && spot(`c${i}`, x(i), y, CARD_W, CARD_H + (c.price ? 14 : 0), poor || done ? undefined : () => take(i), `${i + 1}`);
    if (c.sold) return;
    drawCard(c.card, x(i), y - (on ? 3 : 0), { hot: on, off: poor, time: t });
    if (c.price) { putIcon("coin", x(i) + 20, y + CARD_H + 8); text(`${c.price}`, x(i) + 29, y + CARD_H + 5, poor ? "#ff9a9a" : "#fff", { edge: INK }); }
    if (on) hint(() => cardTip(c.card, x(i) + (x(i) < size.w / 2 ? CARD_W + 70 : -70), y + 76));
  });
  return {
    draw(t) {
      setting(p.kind, t);
      if (p.kind === "cards") {
        heading(run, "Learn something?");
        cards(p.cards.map((card) => ({ card })), 70, t, (i) => once(() => { takeCard(run, p.cards[i]); go(); })());
        button("skip", "No, thanks", size.w / 2 - 38, size.h - 27, 76, once(() => { takeCard(run, null); go("press"); }), { color: "#5a4fb0" });
        look();
      } else if (p.kind === "gear") {
        heading(run, "Something for you");
        const x = row(p.gear.length, 120, 12);
        p.gear.forEach((id, i) => {
          const on = spot(`g${i}`, x(i), 66, 120, 96, once(() => { takeGear(run, id); go("coin"); }), `${i + 1}`);
          panel(x(i), 66, 120, 96, on ? "#4a438a" : "#2a2452", on ? GOLD : undefined);
          putIcon(GEAR[id].icon, x(i) + 60, 88, 2.5);
          text(GEAR[id].name, x(i) + 60, 108, GOLD, { align: "center", max: 112 });
          para(GEAR[id].text, x(i) + 60, 121, 108, PAPER, { align: "center" });
        });
        if (!p.gear.length) button("skip", "Go on", size.w / 2 - 38, size.h - 27, 76, once(() => { takeGear(run, null); go(); }));
      } else if (p.kind === "summer") {
        heading(run, "Summer");
        const x = row(3, 120, 12);
        (Object.keys(SUMMERS) as Summer[]).forEach((id, i) => {
          const on = spot(`s${i}`, x(i), 66, 120, 96, once(() => { summer(run, id); go("calm"); }), `${i + 1}`), s = SUMMERS[id];
          panel(x(i), 66, 120, 96, on ? "#3f7a5a" : "#28503e", on ? GOLD : "#86d6a4");
          putIcon(s.icon, x(i) + 60, 88, 2.5);
          text(s.name, x(i) + 60, 108, GOLD, { align: "center", max: 114 });
          para(s.text, x(i) + 60, 121, 108, PAPER, { align: "center" });
        });
      } else if (p.kind === "rest") {
        heading(run, "Sauna and sleep");
        putSkier(me(run), "rest", t * 0.4, size.w * 0.28, size.h - 22, 3);
        const more = REST_ENERGY + (run.gear.includes("candle") ? 20 : 0);
        panel(size.w / 2 - 108, 64, 216, 42, "#2a2452");
        putIcon("bolt", size.w / 2 - 40, 78, 1.5);
        text(`${Math.round(run.energy)} > ${Math.min(100, Math.round(run.energy + more))}`, size.w / 2 - 26, 72, "#8cff7a", { scale: 2, edge: INK });
        text(run.deck.some((c) => c.id === "knee") ? "And the knee gets better" : "Soup, steam, and ten hours of nothing", size.w / 2, 93, "#cfc8f2", { align: "center", max: 200 });
        button("sleep", "Good night", size.w / 2 - 40, size.h - 27, 80, once(() => { rest(run); go("calm"); }), { key: "Space" });
      } else if (p.kind === "train") {
        heading(run, "Training");
        const x = row(4, 108, 8), wide = 108, y = 56, h = 156;
        ([["improve", "Work on a card", "train", "It gets better for good"], ["forget", "Drop a habit", "again", "Take a card out of the deck"]] as const).forEach(([id, name, pic, words], i) => {
          const on = spot(id, x(i), y, wide, h, () => { view = id; }, `${i + 1}`);
          panel(x(i), y, wide, h, on ? "#4a438a" : "#2a2452", on ? GOLD : undefined);
          putIcon(pic, x(i) + wide / 2, y + 42, 3);
          text(name, x(i) + wide / 2, y + 80, GOLD, { align: "center" });
          para(words, x(i) + wide / 2, y + 96, wide - 14, PAPER, { align: "center" });
        });
        p.mates.forEach((name, i) => {
          const m = mateOf(run, name), px = x(i + 2), on = spot(`t${i}`, px, y, wide, h, once(() => { trainWith(run, name); go("gain"); }), `${i + 3}`), c = lesson(m);
          panel(px, y, wide, h, on ? "#4a438a" : "#2a2452", on ? GOLD : undefined);
          drawCard(c, px + 40, y + 8, { time: on ? t : 0, hot: on });
          head(portrait(lookFor(name), run.nation, on ? "happy" : "calm"), px + 3, y + 40);
          text(surname(name), px + wide / 2, y + 104, GOLD, { align: "center", max: wide - 8 });
          para(lines[i], px + wide / 2, y + 116, wide - 10, "#cfc8f2", { align: "center" });
          if (on) hint(() => cardTip(c, px - 70, y + 90));
        });
        putIcon("bolt", size.w - 40, size.h - 14); text("-10", size.w - 31, size.h - 17, PAPER, { edge: INK });
        look();
      } else if (p.kind === "sponsor") {
        heading(run, "Sponsors");
        const full = run.sponsors.length >= MOST_SPONSORS, x = row(p.offers.length, 124, 10);
        p.offers.forEach((id, i) => {
          const s = SPONSORS[id], on = spot(`o${i}`, x(i), 60, 124, 112, full ? undefined : once(() => { sign(run, id); go("coin"); }), full ? undefined : `${i + 1}`);
          panel(x(i), 60, 124, 112, on && !full ? "#4a438a" : "#2a2452", on && !full ? GOLD : undefined);
          putIcon(s.icon, x(i) + 62, 80, 2);
          text(s.name, x(i) + 62, 98, GOLD, { align: "center", max: 116 });
          para(s.wish, x(i) + 62, 111, 112, PAPER, { align: "center" });
          putIcon("coin", x(i) + 26, 162); text(s.now ? `${s.now} now` : `${s.pay} a race`, x(i) + 36, 159, "#8cff7a");
        });
        if (run.sponsors.length) {
          text(full ? "Two is the most. End one first?" : "You have", 8, size.h - 72, PAPER, { edge: INK });
          run.sponsors.forEach((id, i) => button(`end${id}`, `End ${SPONSORS[id].name}`, 8 + i * 160, size.h - 60, 154, () => { cancel(run, id); sfx("junk"); keep(run); }, { small: true, color: "#8a3a5a" }));
        }
        button("skip", "No, thanks", size.w / 2 - 38, size.h - 26, 76, once(() => { sign(run, null); go("press"); }), { color: "#5a4fb0" });
      } else {
        heading(run, "Ski shop");
        const s = p.shop, x = (i: number) => 12 + i * (CARD_W + 7);
        cards(s.cards, 52, t, (i) => { if (buyCard(run, i)) { sfx("coin"); keep(run); } }, x);
        s.gear.forEach((it, i) => {
          if (it.sold) return;
          const px = 12 + i * 96, py = 162, poor = it.price > run.money, on = spot(`g${i}`, px, py, 90, 34, poor ? undefined : () => { if (buyGear(run, i)) { sfx("coin"); keep(run); } });
          panel(px, py, 90, 34, on ? "#4a438a" : "#2a2452", on ? GOLD : undefined);
          putIcon(GEAR[it.id].icon, px + 15, py + 17, 1.5);
          text(GEAR[it.id].name, px + 29, py + 7, PAPER, { max: 58 });
          putIcon("coin", px + 34, py + 23, 0.9); text(`${it.price}`, px + 42, py + 20, poor ? "#ff9a9a" : "#fff");
          if (on) hint(() => tip(GEAR[it.id].name, [GEAR[it.id].text], px + 45, py - 3, 150));
        });
        if (!s.removed) { button("forget", `Drop a card: ${REMOVE}`, 210, 170, 96, () => { view = "forget"; }, { off: run.money < REMOVE, color: "#3d7be0" }); }
        bubble(run.money < 60 ? "Looking is free." : "Everything is new. Almost.", size.w - 74, 62, 110);
        button("out", "Leave", size.w - 74, size.h - 26, 64, once(() => { doneHere(run); go("press"); }), { key: "Space" });
        look();
      }
      if (view === "look") deckView(`Your ${run.deck.length} cards`, run, t, null, () => { view = null; });
      if (view === "improve") deckView("Which card gets better?", run, t, (i) => once(() => { trainImprove(run, i); go("best"); })(), () => { view = null; }, canImprove, true);
      if (view === "forget") deckView("Which card goes?", run, t, (i) => { if (p.kind === "shop") { shopForget(run, i); keep(run); sfx("junk"); view = null; } else once(() => { trainForget(run, i); go("junk"); })(); }, () => { view = null; });
    },
  };
}
