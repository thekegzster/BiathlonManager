// After a race: the list, what the coach thinks of it, and what it brought. And the end of a career.
import { formatMS } from "../../core/util.ts";
import { FORMATS, type RaceState } from "../../pro/race.ts";
import { SPONSORS } from "../../pro/gear.ts";
import { say } from "../../pro/people.ts";
import type { Run } from "../../pro/types.ts";
import { afterRace, FINAL_NAME, hang, isFinal, unlock, UNLOCK_NAME } from "../../pro/winter.ts";
import { venue } from "../../race/venues.ts";
import { deletePro, savePro } from "../saves.ts";
import { backdrop, portrait, putFlag, putIcon, putSkier, track, weather } from "./art.ts";
import { sfx, tune } from "./chip.ts";
import { bubble, change, face, faceOf, me, NAMES, pro, type Scene } from "./kit.ts";
import { button, DIM, GOLD, INK, panel, PAPER, para, rect, size, text } from "./pixel.ts";
import { mapScene } from "./stops.ts";
import { corner, wallScene } from "./menu.ts";

const BEST = ["Now THAT is skiing!", "I knew it. I always knew it.", "Soup's on me tonight!"], GOOD = ["Good. More of that.", "I can work with this.", "Solid. Now eat something."], BAD = ["Hm. We need to talk.", "My grandmother... never mind.", "Tomorrow we get up early."], WORST = ["I'm looking at the list. I don't see you.", "Were you sightseeing?", "I'll be in the wax cabin. Alone."];
const any = (xs: string[]) => xs[Math.floor(Math.random() * xs.length)];

export function resultScene(r: RaceState): Scene {
  const { run } = r, final = isFinal(run), trust = run.trust, money = run.money, a = afterRace(run, r), fresh = unlock(pro.wall!, a.unlocks), lead = a.lines[0].t, at = a.place - 1;
  savePro("wall", pro.wall);
  savePro("run", run);
  tune(run.over && !["gold", "silver", "bronze"].includes(run.over) ? "end" : "title");
  const words = any(a.place <= 3 ? BEST : a.trust >= 0 ? GOOD : a.trust > -9 ? BAD : WORST), beaten = a.lines.filter((l) => l.mate && a.lines.indexOf(l) === at + 1)[0], rows = a.lines.length > 11 ? [...new Set([0, 1, 2, ...Array.from({ length: 7 }, (_, i) => Math.max(3, Math.min(a.lines.length - 7, at - 3)) + i)])] : a.lines.map((_, i) => i);
  const mate = run.mates.find((m) => m.name === beaten?.name);
  const line = mate ? say(mate.nature, "beaten") : "";
  const go = () => change(run.over ? endScene(run) : mapScene(run));
  if (fresh.length) setTimeout(() => sfx("coin"), 1500);
  return {
    draw(t) {
      backdrop(r.info.sky, 90, size.w, size.h - 30, t);
      track(r.info.sky, 90, size.w, size.h, size.h - 20, 0, 0, false);
      weather(r.info.sky, size.w, size.h, t);
      const x = 10, w = 234, y = 10;
      panel(x, y, w, 28 + rows.length * 16, "#2a2452");
      text(final ? FINAL_NAME[run.winter - 1] : `${FORMATS[r.info.format].name}, ${venue(r.info.venue)!.name}`, x + 8, y + 7, GOLD, { max: w - 16 });
      rows.forEach((i, k) => {
        const l = a.lines[i], ly = y + 21 + k * 16;
        if (t < 0.25 + k * 0.05) return;
        if (l.me) rect(x + 3, ly - 2, w - 6, 15, "#e2573d");
        text(`${i + 1}`, x + 22, ly + 2, i < 3 ? GOLD : PAPER, { align: "right" });
        putFlag(l.nation, x + 28, ly);
        text(r.info.format === "RL" ? NAMES[l.nation] ?? l.nation : l.name, x + 52, ly + 2, l.me ? "#fff" : l.mate ? "#9fd0ff" : l.boss ? GOLD : PAPER, { max: 118 });
        text(i === 0 ? "" : `+${formatMS(l.t - lead)}`, x + w - 8, ly + 2, l.me ? "#fff" : "#cfc8f2", { align: "right" });
      });
      // The coach, and what it brought
      const px = 252, pw = size.w - px - 10;
      panel(px, 24, pw, 84, "#2a2452");
      face(portrait({ skin: 1, hair: 5, style: 0, eyes: 0, extra: 1 }, run.nation, a.trust > 4 ? "happy" : a.trust < -5 ? "sad" : "calm"), px + 6, 32);
      bubble(words, px + 62 + (pw - 68) / 2, 30, pw - 70);
      const shown = trust + (run.trust - trust) * Math.min(1, Math.max(0, t - 0.6)), change2 = run.trust - trust;
      for (let i = 0; i < 5; i++) { const part = Math.max(0, Math.min(1, shown / 20 - i)); putIcon("heart", px + 68 + i * 13, 84, 1, true); if (part > 0.5) putIcon("heart", px + 68 + i * 13, 84); }
      text(`${change2 >= 0 ? "+" : ""}${Math.round(change2)}`, px + 134, 80, change2 >= 0 ? "#8cff7a" : "#ff9a9a", { edge: INK });
      text(`Goal: ${a.goal === 1 ? "win" : `top ${a.goal}`}`, px + 62, 95, DIM);
      panel(px, 113, pw, 20 + a.pay.length * 12, "#2a2452");
      putIcon("coin", px + 12, 123); text(`+${a.money}`, px + 22, 120, PAPER);
      a.pay.forEach((p, i) => { putIcon(SPONSORS[p.id].icon, px + 12, 135 + i * 12, 0.8); text(p.money ? `${p.money > 0 ? "+" : ""}${p.money}` : "Nothing", px + 22, 132 + i * 12, p.money > 0 ? PAPER : "#ff9a9a"); });
      text(`${money} > ${run.money}`, px + pw - 8, 120, DIM, { align: "right" });
      let ny = 139 + a.pay.length * 12;
      if (a.sore) { panel(px, ny, pw, 18, "#5c2a44", "#e8434f"); putIcon("cross", px + 12, ny + 9); text("Too tired: a sore knee", px + 22, ny + 6, PAPER, { max: pw - 28 }); ny += 22; }
      if (fresh.length && t > 1.2) { panel(px, ny, pw, 18, "#5a4320", GOLD); putIcon("lock", px + 12, ny + 9); text(`New: ${fresh.map(UNLOCK_NAME).join(", ")}`, px + 22, ny + 6, GOLD, { max: pw - 28 }); ny += 22; }
      if (mate && ny < size.h - 84) { face(faceOf(mate, run), px + 6, size.h - 86 < ny ? ny : size.h - 86); bubble(line, px + 62 + (pw - 68) / 2, Math.max(ny + 4, size.h - 82), pw - 70); }
      if (final && a.passed && !run.over) text(run.winter < 5 ? "You're through!" : "", size.w / 2, size.h - 46, GOLD, { align: "center", edge: INK, scale: 2, second: "#ff9a3c" });
      button("on", "Go on", size.w - 84, size.h - 27, 74, go, { key: "Space" });
      corner();
    },
  };
}

const TITLES: Record<string, string> = { gold: "Olympic champion!", silver: "Olympic silver!", bronze: "Olympic bronze!", missed: "The end of the track", dropped: "Off the team", quit: "Skis on the wall" };
/** The last page: a picture in a frame, and what became of them. */
export function endScene(run: Run): Scene {
  const won = ["gold", "silver", "bronze"].includes(run.over!), p = hang(pro.wall!, run);
  savePro("wall", pro.wall);
  void deletePro("run").catch(() => {});
  pro.run = null;
  tune("end");
  sfx(won ? "win" : "calm");
  return {
    draw(t) {
      const horizon = size.h - 60;
      backdrop(won ? "sunset" : "night", t * 5, size.w, horizon, t);
      track(won ? "sunset" : "night", t * 5, size.w, size.h, horizon + 14, 0, 0, false);
      weather(won ? "sunset" : "night", size.w, size.h, t);
      const x = Math.round(size.w * 0.24);
      if (won) { panel(x - 40, size.h - 62, 80, 50, "#d9d2ec", "#fff"); text(run.over === "gold" ? "1" : run.over === "silver" ? "2" : "3", x, size.h - 52, INK, { align: "center", scale: 3 }); putSkier(me(run), "cheer", t * 1.3, x, size.h - 62, 3); } else putSkier(me(run), "rest", t * 0.4, x, size.h - 18, 3);
      text(TITLES[run.over!], size.w / 2, 14, won ? GOLD : PAPER, { align: "center", edge: INK, scale: 3, second: won ? "#ff9a3c" : "#bdb4ea" });
      const px = Math.round(size.w * 0.44), w = size.w - px - 14;
      panel(px, 52, w, 152, "#2a2452", won ? GOLD : undefined);
      face(portrait(run.look, run.nation, won ? "happy" : "calm"), px + 10, 62, GOLD);
      text(p.name, px + 68, 62, GOLD, { max: w - 76 });
      putFlag(p.nation, px + 69, 75); text(NAMES[p.nation] ?? p.nation, px + 92, 77, PAPER);
      text(`${p.races} ${p.races === 1 ? "race" : "races"}, ${p.wins} won`, px + 68, 93, "#cfc8f2");
      text(`${p.score} points`, px + 68, 105, "#cfc8f2");
      para(p.text, px + 10, 124, w - 20, PAPER);
      button("wall", "Hang it on the wall", size.w - 136, size.h - 28, 122, () => change(wallScene()), { key: "Space" });
      corner();
    },
  };
}
