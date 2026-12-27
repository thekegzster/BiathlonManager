// The first page, a new athlete, and the wall with everybody who came before.
import { ordinal } from "../../core/util.ts";
import { FIRST_DECK } from "../../pro/cards.ts";
import { GEAR } from "../../pro/gear.ts";
import { ARCH_KEYS, ARCHS, HOMES, LEAGUE_NAME, LEAGUE_OF, randomLook, strengthOf } from "../../pro/people.ts";
import type { Arch, Card, Portrait, Run, Wall } from "../../pro/types.ts";
import { newRun, newWall, VERSION } from "../../pro/winter.ts";
import { juniorName } from "../../career/names.ts";
import type { Gender } from "../../core/types.ts";
import { venue } from "../../race/venues.ts";
import { notify, press } from "../app.ts";
import { proWritten, readPro, savePro } from "../saves.ts";
import { backdrop, crowd, lookOf, portrait, putFlag, putIcon, putSkier, track, weather, seeded } from "./art.ts";
import { sfx, tune } from "./chip.ts";
import { change, drawCard, face, hint, me, NAMES, pro, type Scene, tip } from "./kit.ts";
import { button, cover, DIM, dither, g, GOLD, INK, panel, PAPER, para, rect, scrolled, size, spot, text, typing, widthOf } from "./pixel.ts";
import { endScene } from "./result.ts";
import { onward, winterScene } from "./stops.ts";

/** The button in the corner that stops everything. */
export function corner(): void {
  const x = size.w - 20, on = spot("pause", x, 3, 17, 17, () => { pro.paused = true; }, "Escape");
  panel(x, 3, 17, 17, on ? "#5a4fb0" : "#2f2a5c", on ? GOLD : undefined);
  rect(x + 5, 7, 2, 9, PAPER); rect(x + 10, 7, 2, 9, PAPER);
}
export function pause(): void {
  cover();
  rect(0, 0, size.w, size.h, "rgba(20,14,44,.8)");
  const x = size.w / 2, y = size.h / 2 - 60;
  panel(x - 74, y, 148, 112, "#2a2452");
  text("Break", x, y + 9, GOLD, { align: "center", scale: 2, edge: INK });
  button("p1", "Go on", x - 58, y + 32, 116, () => { pro.paused = false; });
  button("p2", "Sound and settings", x - 58, y + 57, 116, () => press("pro_settings"), { color: "#5a4fb0" });
  button("p3", "Leave", x - 58, y + 82, 116, () => { pro.paused = false; change(titleScene()); }, { color: "#5a4fb0" });
}
/** Reads what there is and shows the first page. */
export async function opening(): Promise<Scene> {
  try {
    await proWritten();
    const [run, wall] = await Promise.all([readPro<Run>("run"), readPro<Wall>("wall")]);
    pro.run = run?.version === VERSION && !run.over ? run : null;
    pro.wall = wall ?? newWall();
    if (run?.version === VERSION && run.over) return endScene(run); // closed before the last page
  } catch (e) {
    notify(`Your Pro Biathlete could not be read: ${(e as Error).message}`, "error", 8);
    pro.wall ??= newWall();
  }
  return titleScene();
}
const FOLK = ["NOR", "FRA", "SWE", "GER", "ITA"];
export function titleScene(): Scene {
  tune("title");
  let sure = false;
  return {
    draw(t) {
      const way = t * 70, horizon = size.h - 66, run = pro.run;
      backdrop("sunset", way, size.w, horizon, t);
      const at = track("sunset", way, size.w, size.h, horizon + 26, -0.03, 0, true);
      crowd(at, way, size.w, t, 0.1);
      FOLK.forEach((n, i) => { const x = size.w * 0.08 + i * 44 + 5 * Math.sin(t * 0.7 + i); putSkier({ nation: n, look: lookOf(`title${i}`) }, "skate", t * 1.1 + i * 0.27, x, at(x) + 6 + (i % 2) * 6, 1); });
      putSkier(run ? me(run) : { nation: "FIN", look: { skin: 0, hair: 4, style: 1, eyes: 1, extra: 2 } }, "skate", t * 1.1, size.w * 0.62, at(size.w * 0.62) + 26, 2);
      weather("sunset", size.w, size.h, t);
      text("PRO", size.w / 2, 16, "#ffffff", { align: "center", edge: INK, scale: 4, second: "#9fd0ff" });
      text("BIATHLETE", size.w / 2, 48, GOLD, { align: "center", edge: INK, scale: 5, second: "#ff8a3c" });
      const x = size.w / 2 - 62;
      let y = 104;
      if (run) { button("on", `Go on with ${run.name.split(" ")[0]}`, x, y, 124, () => change(onward(run)), { key: "Space" }); y += 25; }
      button("new", "New biathlete", x, y, 124, () => { if (run) sure = true; else change(createScene()); }, { color: run ? "#5a4fb0" : undefined, key: run ? undefined : "Space" }); y += 25;
      button("wall", `Trophy room${pro.wall!.portraits.length ? ` (${pro.wall!.portraits.length})` : ""}`, x, y, 124, () => change(wallScene()), { color: "#5a4fb0" }); y += 25;
      button("back", "Main menu", x, y, 124, () => press("pro_leave"), { color: "#5a4fb0" });
      corner();
      if (sure && run) {
        cover();
        rect(0, 0, size.w, size.h, "rgba(20,14,44,.75)");
        panel(size.w / 2 - 105, 90, 210, 82, "#2a2452");
        para(`${run.name}'s career ends here and goes to the trophy room. Sure?`, size.w / 2, 102, 190, PAPER, { align: "center" });
        button("yes", "Yes", size.w / 2 - 84, 142, 78, () => { sure = false; run.over = "quit"; change(endScene(run)); });
        button("no", "No", size.w / 2 + 6, 142, 78, () => { sure = false; }, { color: "#5a4fb0", key: "Escape" });
      }
    },
  };
}

// ---- A new athlete -----------------------------------------------------------

const TEAM = [["A small team", "Easy to get in. The relay will be rough."], ["A decent team", "Room to grow, and some good friends to make."], ["A strong team", "The coach wants results."], ["A great team", "Brilliant teammates, and a coach with little patience."]];
export function createScene(): Scene {
  let nation = HOMES[Math.floor(Math.random() * HOMES.length)], gender: Gender = Math.random() < 0.5 ? "M" : "W", arch: Arch = "diesel", look = randomLook(gender), name = juniorName(nation, gender, new Set()), own = false;
  tune("map");
  const fresh = () => { if (!own) name = juniorName(nation, gender, new Set()); }, open = (a: Arch) => !ARCHS[a].lock || pro.wall!.unlocked.includes(a);
  const start = () => {
    if (!name.trim()) return void sfx("no");
    pro.run = newRun(name.trim(), nation, gender, arch, look, [...pro.wall!.unlocked]);
    savePro("run", pro.run);
    sfx("win");
    change(winterScene(pro.run));
  };
  return {
    draw(t) {
      const horizon = size.h - 60;
      backdrop("day", t * 6, size.w, horizon, t);
      track("day", t * 6, size.w, size.h, horizon + 16, 0, 0, false);
      weather("day", size.w, size.h, t);
      // Who it is
      const cx = 66;
      panel(6, 24, 120, size.h - 60, "#8cc4ee", "#fff");
      dither(8, 110, 116, size.h - 148, "#c9e6f8");
      rect(8, size.h - 56, 116, 18, "#fff");
      putSkier({ nation, look }, arch === "goat" ? "climb" : arch === "leech" ? "tuck" : arch === "gun" ? "stand" : arch === "monk" ? "rest" : arch === "gambler" ? "cheer" : "skate", t * 0.8, cx - 2, size.h - 46, 2);
      face(portrait(look, nation, "happy"), cx - 24, 34);
      button("look", "New face", cx - 34, 94, 68, () => { look = randomLook(gender); }, { small: true, color: "#5a4fb0" });
      const x = 134, w = size.w - x - 8;
      text("Who are you?", 8, 8, GOLD, { edge: INK, scale: 1 });
      // Name
      panel(x, 24, w - 116, 18, typing.into ? "#4a438a" : "#2a2452", typing.into ? GOLD : undefined);
      const write = () => { typing.into = (k) => { own = true; name = k === "Backspace" ? name.slice(0, -1) : widthOf(name) < w - 140 && /[\p{L} '\-.]/u.test(k) ? name + k : name; }; };
      spot("name", x, 24, w - 116, 18, write);
      text(name + (typing.into && t % 1 < 0.5 ? "_" : ""), x + 7, 30, PAPER, { max: w - 130 });
      button("dice", "Other", x + w - 112, 24, 36, () => { own = false; fresh(); }, { small: true, color: "#5a4fb0" });
      for (const [i, [v, label]] of ([["M", "Man"], ["W", "Woman"]] as const).entries()) button(`g${v}`, label, x + w - 74 + i * 33, 24, i ? 41 : 31, () => { if (gender !== v) { gender = v; look = randomLook(v); own = false; fresh(); } }, { small: true, color: gender === v ? "#e2573d" : "#6b6580" });
      // Country
      const columns = Math.floor((w - 8) / 24), rows = Math.ceil(HOMES.length / columns), fy = 47;
      panel(x, fy, w, rows * 16 + 19, "#2a2452");
      HOMES.forEach((n, i) => {
        const fx = x + 6 + i % columns * 24, y = fy + 5 + Math.floor(i / columns) * 16, on = spot(`f${n}`, fx - 2, y - 2, 22, 15, () => { nation = n; fresh(); });
        if (n === nation || on) rect(fx - 3, y - 3, 24, 17, n === nation ? GOLD : "#fff");
        putFlag(n, fx, y);
      });
      const team = strengthOf(nation, gender), ny = fy + rows * 16 + 7;
      text(NAMES[nation] ?? nation, x + 7, ny, GOLD);
      for (let i = 0; i < 4; i++) putIcon("star", x + 104 + i * 12, ny + 3, 0.8, i > team);
      text(TEAM[team][1], x + 154, ny, "#cfc8f2", { max: w - 160 });
      // Playstyle
      const ay = ny + 16, step = (w + 4) / ARCH_KEYS.length;
      ARCH_KEYS.forEach((a, i) => {
        const ax = x + i * step, can = open(a), on = spot(`a${a}`, ax, ay, step - 4, 42, can ? () => { arch = a; } : undefined), sel = a === arch;
        panel(ax, ay, step - 4, 42, sel ? "#c8433c" : on && can ? "#4a438a" : "#2a2452", sel ? GOLD : undefined);
        putIcon(can ? ARCHS[a].icon : "lock", ax + step / 2 - 2, ay + 16, can ? 1.6 : 1.3, !can);
        text(ARCHS[a].name.replace("The ", ""), ax + step / 2 - 2, ay + 31, can ? PAPER : DIM, { align: "center", max: step - 6 });
        if (on && !can) hint(() => tip(ARCHS[a].name, [`${ARCHS[a].lock!} to unlock`], ax + 20, ay - 2, 130));
      });
      const dy = ay + 46;
      panel(x, dy, w, size.h - dy - 30, "#2a2452");
      putIcon("star", x + 11, dy + 10); let ty = para(ARCHS[arch].rule, x + 22, dy + 7, w - 28, "#8cff7a");
      putIcon("cross", x + 11, ty + 4, 0.9); ty = para(ARCHS[arch].flaw, x + 22, ty + 1, w - 28, "#ffb0a8");
      button("start", "Start the career", size.w - 118, size.h - 25, 110, start);
      button("back", "Back", x, size.h - 25, 50, () => change(titleScene()), { color: "#5a4fb0", key: typing.into ? undefined : "Escape" });
      if (button("cards", "First cards", x + 56, size.h - 25, 76, () => {}, { color: "#5a4fb0" })) hint(() => firstCards(arch, t));
    },
  };
}
function firstCards(arch: Arch, t: number): void {
  const seen = new Map<string, [Card, number]>();
  for (const c of FIRST_DECK[arch]) seen.set(c.id, [c, (seen.get(c.id)?.[1] ?? 0) + 1]);
  const all = [...seen.values()], w = all.length * 66 + 6, x = size.w - w - 4, y = size.h - 134;
  panel(x, y, w, 104, "#201a40", GOLD);
  all.forEach(([c, n], i) => { drawCard(c, x + 5 + i * 66, y + 5, { time: t }); if (n > 1) text(`x${n}`, x + 60 + i * 66, y + 60, GOLD, { edge: INK, align: "right" }); });
}

// ---- The trophy room ---------------------------------------------------------

const MEDAL: Partial<Record<Portrait["ending"], string>> = { gold: "#ffcf3f", silver: "#dfe6f2", bronze: "#d98a4a" };
export function wallScene(): Scene {
  tune("title");
  let top = 0, open: Portrait | null = null;
  const all = [...pro.wall!.portraits].sort((a, b) => b.score - a.score || seeded(a.date) - seeded(b.date));
  return {
    draw() {
      // Timber, and a fire somewhere
      rect(0, 0, size.w, size.h, "#7a4a34");
      for (let y = 0; y < size.h; y += 14) { rect(0, y, size.w, 1, "#5a3324"); rect(0, y + 1, size.w, 1, "#8f5a40"); for (let i = 0; i < 6; i++) rect(seeded(`k${y}${i}`) % size.w, y + 6, 6, 1, "#6a3e2c"); }
      dither(0, 0, size.w, 40, "rgba(30,15,20,.25)");
      const step = 64, columns = Math.floor((size.w - 20) / step), left = Math.round((size.w - columns * step) / 2), rows = Math.max(1, Math.ceil(all.length / columns)), most = Math.max(0, rows * 84 - (size.h - 106));
      top = Math.max(0, Math.min(most, top + scrolled() * 30));
      g.save(); g.beginPath(); g.rect(0, 28, size.w, size.h - 92); g.clip();
      all.forEach((p, i) => {
        const x = left + i % columns * step + 8, y = 42 + Math.floor(i / columns) * 84 - top;
        if (y < -80 || y > size.h) return;
        const on = y > 0 && y < size.h - 100 && spot(`p${i}`, x - 4, y - 4, 56, 74, () => { open = p; });
        rect(x - 6, y - 5, 60, 77, "rgba(20,8,10,.35)");
        rect(x - 6, y - 7, 60, 64, INK); rect(x - 5, y - 6, 58, 62, MEDAL[p.ending] ?? (on ? "#fff" : "#c08a5a")); rect(x - 5, y + 53, 58, 3, "rgba(0,0,0,.25)");
        face(portrait(p.look, p.nation, MEDAL[p.ending] ? "happy" : "calm"), x, y, INK);
        text(p.name.split(" ").at(-1)!, x + 24, y + 60, on ? GOLD : PAPER, { align: "center", edge: INK, max: 60 });
        if (MEDAL[p.ending]) putIcon("trophy", x + 44, y + 46);
      });
      g.restore();
      if (!all.length) { text("Nobody here yet.", size.w / 2, 88, PAPER, { align: "center", edge: INK }); text("The first nail is already in the wall.", size.w / 2, 102, "#e8c9a8", { align: "center" }); rect(size.w / 2 - 1, 120, 3, 3, "#d9d2ec"); }
      text("Trophy room", size.w / 2, 8, GOLD, { align: "center", edge: INK, scale: 2, second: "#ff9a3c" });
      // What can still be earned
      const y = size.h - 58, wall = pro.wall!;
      rect(0, y, size.w, 58, "rgba(27,21,48,.92)"); rect(0, y, size.w, 1, "#c08a5a");
      const things = [...ARCH_KEYS.filter((a) => ARCHS[a].lock).map((a) => ({ id: a as string, icon: ARCHS[a].icon, name: ARCHS[a].name, how: ARCHS[a].lock! })), ...Object.values(GEAR).filter((x) => x.locked).map((x) => ({ id: x.locked!, icon: x.icon, name: x.name, how: { moose: "Five podiums in one career", bolt: "Hit every target in a final", medal: "Win an Olympic medal" }[x.locked!]! }))];
      things.forEach((x, i) => {
        const px = 10 + i * 40, has = wall.unlocked.includes(x.id), on = spot(`u${x.id}`, px, y + 10, 34, 34);
        panel(px, y + 10, 34, 34, has ? "#5a4320" : "#2a2452", has ? GOLD : undefined);
        putIcon(has ? x.icon : "lock", px + 17, y + 27, has ? 2 : 1.4, !has);
        if (on) hint(() => tip(x.name, [has ? "Yours" : x.how], px + 20, y + 6, 130));
      });
      button("back", "Back", size.w - 74, size.h - 40, 64, () => { if (!open) change(titleScene()); }, { key: open ? undefined : "Escape" });
      if (open) {
        const p = open, w = 260, x = (size.w - w) / 2;
        cover();
        rect(0, 0, size.w, size.h, "rgba(20,10,20,.7)");
        spot("shut", 0, 0, size.w, size.h, () => { open = null; }, "Escape");
        panel(x, 36, w, 176, "#2a2452", MEDAL[p.ending] ?? "#c08a5a");
        face(portrait(p.look, p.nation, MEDAL[p.ending] ? "happy" : "calm"), x + 12, 48, MEDAL[p.ending] ?? "#c08a5a");
        text(p.name, x + 72, 48, GOLD, { max: w - 80 });
        putFlag(p.nation, x + 73, 61); text(ARCHS[p.arch].name, x + 97, 63, PAPER);
        text(`${LEAGUE_NAME[LEAGUE_OF[p.winter - 1]]}, winter ${p.winter}`, x + 72, 78, "#cfc8f2");
        text(p.best ? `Best: ${ordinal(p.best.place)} in ${venue(p.best.venue)?.name ?? ""}` : "", x + 72, 90, "#cfc8f2", { max: w - 80 });
        text(`${p.races} ${p.races === 1 ? "race" : "races"}, ${p.wins} won, ${p.score} points`, x + 12, 110, "#8cff7a");
        para(p.text, x + 12, 126, w - 24, PAPER);
      }
    },
  };
}
