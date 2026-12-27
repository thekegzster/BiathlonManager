// What all scenes of Pro Biathlete share: which scene is on, cards, windows with details, the row
// with trust, energy and money.
import { canImprove, CARDS, defOf, linesOf, nameOf } from "../../pro/cards.ts";
import { GEAR, SPONSORS } from "../../pro/gear.ts";
import type { Card, Look, Mate, Rival, Run, Wall } from "../../pro/types.ts";
import { clamp } from "../../core/util.ts";
import { putIcon, portrait, putSkier, lookOf, type Skier } from "./art.ts";
import { button, cover, DIM, dither, g, GOLD, INK, panel, PAPER, rect, scrolled, size, spot, text, wrap, widthOf } from "./pixel.ts";

export interface Scene {
  /** `t`: seconds since it began. */
  draw(t: number, dt: number): void;
  key?(e: KeyboardEvent): boolean;
  /** The race and the range go on by themselves. */
  leave?(): void;
}
export const pro = { scene: null as Scene | null, since: 0, run: null as Run | null, wall: null as Wall | null, wipe: 1, next: null as Scene | null, paused: false };
/** On to another scene, behind a curtain of blocks. */
export function change(scene: Scene): void {
  if (pro.next) return;
  pro.next = scene;
  if (!pro.scene) { pro.scene = scene; pro.next = null; pro.since = performance.now(); }
  pro.wipe = pro.next ? 1 : -1;
}
export const NAMES: Record<string, string> = Object.fromEntries("ARG Argentina,ARM Armenia,AUS Australia,AUT Austria,BEL Belgium,BIH Bosnia,BLR Belarus,BRA Brazil,BUL Bulgaria,CAN Canada,CHI Chile,CHN China,CRO Croatia,CZE Czechia,DEN Denmark,ESP Spain,EST Estonia,FIN Finland,FRA France,GBR Great Britain,GEO Georgia,GER Germany,GRE Greece,GRL Greenland,HUN Hungary,IND India,IRL Ireland,ISL Iceland,ITA Italy,JPN Japan,KAZ Kazakhstan,KGZ Kyrgyzstan,KOR South Korea,LAT Latvia,LIE Liechtenstein,LTU Lithuania,MAR Morocco,MDA Moldova,MEX Mexico,MGL Mongolia,MKD North Macedonia,NED Netherlands,NOR Norway,NZL New Zealand,POL Poland,ROU Romania,RUS Russia,SLO Slovenia,SRB Serbia,SUI Switzerland,SVK Slovakia,SWE Sweden,THA Thailand,TPE Taiwan,TUR Turkey,UKR Ukraine,USA USA,UZB Uzbekistan".split(",").map((x) => [x.slice(0, 3), x.slice(4)]));

export const me = (run: Run): Skier => ({ nation: run.nation, look: run.look });
export const other = (r: Pick<Rival, "name" | "nation">): Skier => ({ nation: r.nation, look: lookFor(r.name) });
/** Whoever the player meets races in the same category. */
export const lookFor = (name: string): Look => lookOf(name, pro.run?.gender);

// ---- Cards -------------------------------------------------------------------

export const CARD_W = 58, CARD_H = 90;
const TONE = { attack: ["#c8433c", "#f0846a"], tactic: ["#2f6fc4", "#79b4ee"], calm: ["#2f8f6a", "#86d6a4"], junk: ["#5c5668", "#8d8799"] };
export const second = (x: number): string => `${x > 0 ? "+" : ""}${Math.abs(x) < 0.05 ? "0" : x.toFixed(1)}s`;
export interface CardLook { gain?: number; legs?: number; hot?: boolean; off?: boolean; hidden?: boolean; time?: number; nation?: Skier }
/** A card with its picture, what it wins, and what it costs. */
export function drawCard(card: Card, x: number, y: number, { gain, legs, hot = false, off = false, time = 0, nation }: CardLook = {}): void {
  const d = defOf(card), [dark, light] = TONE[d.kind], win = gain ?? d.gain, better = gain !== undefined && gain > d.gain + 0.05;
  x = Math.round(x); y = Math.round(y);
  rect(x + 2, y + 3, CARD_W, CARD_H, "rgba(10,5,30,.4)");
  panel(x, y, CARD_W, CARD_H, dark, hot ? GOLD : d.rarity === 3 ? "#ffcf3f" : d.rarity === 2 ? "#e9f1ff" : light);
  // Name
  const name = nameOf(card), lines = wrap(name, CARD_W - 8);
  rect(x + 2, y + 2, CARD_W - 4, 20, INK);
  lines.slice(0, 2).forEach((l, i) => text(l, x + CARD_W / 2, y + (lines.length > 1 ? 3 : 8) + 9 * i, card.up ? GOLD : PAPER, { align: "center", max: CARD_W - 6 }));
  // Picture
  g.save();
  g.beginPath();
  g.rect(x + 3, y + 23, CARD_W - 6, 40);
  g.clip();
  rect(x + 3, y + 23, CARD_W - 6, 40, light);
  dither(x + 3, y + 33, CARD_W - 6, 10, "rgba(255,255,255,.35)");
  const tilt = d.pose === "climb" ? -0.25 : d.pose === "tuck" ? 0.2 : 0;
  for (let i = 0; i < CARD_W; i++) rect(x + i, y + 58 + (i - 31) * tilt * 0.6, 1, 20, "#ffffff");
  putSkier(nation ?? (pro.run ? me(pro.run) : { nation: "SWE", look: lookOf("x") }), d.pose, time * (hot ? 1.2 : 0), x + 25, y + 60, 1, tilt * 0.6);
  g.restore();
  putIcon(d.icon, x + CARD_W - 11, y + 32);
  // What it wins now
  if (d.kind === "junk") text(second(-(d.held ?? 0)), x + CARD_W / 2, y + 66, "#ffb0a8", { align: "center", edge: INK });
  else text(second(win), x + CARD_W / 2, y + 66, better ? "#8cff7a" : win < 0 ? "#ffb0a8" : win === 0 ? DIM : "#fff", { align: "center", edge: INK });
  // Legs and pulse
  rect(x + 2, y + CARD_H - 14, CARD_W - 4, 11, "rgba(0,0,0,.35)");
  const cost = legs ?? d.legs;
  text(d.back ? `+${d.back}` : cost ? `-${cost}` : "0", x + 6, y + CARD_H - 12, d.back ? "#8cff7a" : legs !== undefined && legs < d.legs ? "#8cff7a" : "#cfe4ff");
  const beat = d.still ? "=" : d.pulse > 0 ? `+${d.pulse}` : `${d.pulse}`;
  text(beat, x + CARD_W - 6, y + CARD_H - 12, d.pulse > 0 ? "#ff9a9a" : d.pulse < 0 || d.still ? "#8cff7a" : DIM, { align: "right" });
  putIcon("legs", x + 24, y + CARD_H - 9, 0.7);
  putIcon("heart", x + 33, y + CARD_H - 9, 0.7);
  if (off) dither(x + 1, y + 1, CARD_W - 2, CARD_H - 2, "rgba(20,14,40,.85)");
}
/** Window with details, kept on screen. `y` is its lower edge. */
export function tip(title: string, lines: string[], x: number, y: number, width = 132, color = GOLD): void {
  const all = lines.flatMap((l) => wrap(l, width - 12)), h = 17 + 10 * all.length, left = clamp(Math.round(x - width / 2), 2, size.w - width - 2), up = clamp(Math.round(y - h), 2, size.h - h - 2);
  panel(left, up, width, h, "#201a40", color);
  text(title, left + 6, up + 5, color, { max: width - 12 });
  all.forEach((l, i) => text(l, left + 6, up + 16 + 10 * i, PAPER));
}
export function cardTip(card: Card, x: number, y: number): void {
  const d = defOf(card), all = linesOf(card);
  if (all.length) tip(nameOf(card), [...all, ...(d.kind === "junk" ? [] : [`Legs ${d.legs ? -d.legs : 0}, pulse ${d.pulse > 0 ? "+" : ""}${d.pulse}`])], x, y);
}

// ---- Frame around the stops --------------------------------------------------

export const faceOf = (m: { name: string }, run: Run, mood: "calm" | "happy" | "sad" = "calm"): HTMLCanvasElement => portrait(lookFor(m.name), run.nation, mood);
export function face(c: HTMLCanvasElement, x: number, y: number, edge = "#8f86d8"): void {
  rect(x - 2, y - 2, 52, 56, INK);
  rect(x - 1, y - 1, 50, 54, edge);
  rect(x, y, 48, 52, "#a8d4ee");
  dither(x, y + 24, 48, 28, "#cfe9f7");
  g.drawImage(c, Math.round(x), Math.round(y));
}
/** Friends and enemies as hearts. */
export function bondIcons(m: Mate, x: number, y: number): void {
  if (!m.bond) return text("-", x, y, DIM), undefined;
  for (let i = 0; i < Math.abs(m.bond); i++) putIcon(m.bond > 0 ? "heart" : "cross", x + 4 + i * 9, y + 4, 0.8);
}
/** Trust as five hearts, energy, money; says what is under the mouse. */
export function statusRow(run: Run, y = 3): void {
  rect(0, 0, size.w, 22, "rgba(27,21,48,.88)");
  if (spot("trust", 2, 1, 76, 20)) hints.push(() => tip("The coach's trust", ["Beat the coach's goal and it grows. At zero you are off the team."], 60, 74, 150));
  for (let i = 0; i < 5; i++) { const part = clamp(run.trust / 20 - i, 0, 1); putIcon("heart", 11 + i * 13, y + 8, 1, true); if (part > 0.04) { g.save(); g.beginPath(); g.rect(4 + i * 13, 0, 1 + 13 * part, 24); g.clip(); putIcon("heart", 11 + i * 13, y + 8); g.restore(); } }
  if (spot("energy", 80, 1, 44, 20)) hints.push(() => tip("Energy", ["What you start races with. Races cost 20, training 10. Resting brings it back."], 110, 74, 150));
  putIcon("bolt", 89, y + 8);
  text(`${Math.round(run.energy)}`, 98, y + 5, run.energy < 25 ? "#ff9a9a" : PAPER);
  putIcon("coin", 133, y + 8);
  text(`${run.money}`, 142, y + 5, PAPER);
}
const hints: (() => void)[] = [];
export const hint = (f: () => void): void => void hints.push(f);
export const showHints = (): void => { for (const f of hints.splice(0)) f(); };
/** What they carry, as small pictures. */
export function bag(run: Run, x: number, y: number, width: number): void {
  const all = [...run.sponsors.map((id) => ({ id, s: SPONSORS[id], title: SPONSORS[id].name, text: SPONSORS[id].wish, edge: "#5ec95b" })), ...run.gear.map((id) => ({ id, s: GEAR[id], title: GEAR[id].name, text: GEAR[id].text, edge: "#8f86d8" }))], step = Math.min(18, (width - 16) / Math.max(1, all.length - 1));
  all.forEach((a, i) => {
    const at = x + i * step, on = spot(`bag${a.id}`, at, y, 17, 17);
    panel(at, y, 17, 17, on ? "#4a438a" : "#2f2a5c", on ? GOLD : a.edge);
    putIcon(a.s.icon, at + 8.5, y + 8.5);
    if (on) hint(() => tip(a.title, [a.text], at + 8, y < 60 ? y + 60 : y - 3, 150));
  });
}

// ---- The whole deck ----------------------------------------------------------

let deckTop = 0;
/** All cards in rows, to look at or to choose one. */
export function deckView(title: string, run: Run, t: number, pick: ((i: number) => void) | null, close: (() => void) | null, only: (c: Card) => boolean = () => true, better = false): void {
  cover();
  rect(0, 0, size.w, size.h, "rgba(20,14,44,.93)");
  text(title, size.w / 2, 7, GOLD, { align: "center", edge: INK, scale: 1 });
  const step = CARD_W + 6, columns = Math.floor((size.w - 30) / step), left = Math.round((size.w - columns * step + 6) / 2), rows = Math.ceil(run.deck.length / columns), most = Math.max(0, rows * (CARD_H + 7) - (size.h - 56));
  deckTop = clamp(deckTop + scrolled() * 34, 0, most);
  const order = run.deck.map((c, i) => ({ c, i })).sort((a, b) => Number(only(b.c)) - Number(only(a.c)) || CARDS[b.c.id].rarity - CARDS[a.c.id].rarity || a.c.id.localeCompare(b.c.id));
  g.save();
  g.beginPath();
  g.rect(0, 20, size.w, size.h - 48);
  g.clip();
  order.forEach(({ c, i }, k) => {
    const x = left + k % columns * step, y = 24 + Math.floor(k / columns) * (CARD_H + 7) - deckTop, can = only(c);
    if (y < -CARD_H || y > size.h) return;
    const on = y > 8 && y < size.h - 50 && spot(`deck${i}`, x, Math.max(20, y), CARD_W, CARD_H, pick && can ? () => { deckTop = 0; pick(i); } : undefined);
    drawCard(better && on && canImprove(c) ? { ...c, up: true } : c, x, y - (on ? 2 : 0), { hot: on, off: !can, time: t });
    if (on) hint(() => cardTip(better && canImprove(c) ? { ...c, up: true } : c, x + CARD_W + 70 < size.w ? x + CARD_W + 68 : x - 68, y + 60));
  });
  g.restore();
  if (most) {
    button("deckup", "Up", size.w - 74, size.h - 23, 32, () => { deckTop = clamp(deckTop - 97, 0, most); }, { color: "#5a4fb0" });
    button("deckdown", "Down", size.w - 38, size.h - 23, 34, () => { deckTop = clamp(deckTop + 97, 0, most); }, { color: "#5a4fb0" });
  }
  if (close) button("deckclose", "Back", size.w / 2 - 30, size.h - 23, 60, () => { deckTop = 0; close(); }, { key: "Escape", color: "#5a4fb0" });
  showHints();
}

// ---- Things that fly by ------------------------------------------------------

export interface Pop { text: string; x: number; y: number; color: string; born: number; big?: boolean }
export function pops(all: Pop[], now: number): Pop[] {
  for (const p of all) {
    const age = now - p.born;
    if (age < 0) continue;
    text(p.text, p.x, p.y - 22 * (1 - (1 - Math.min(1, age)) ** 3), p.color, { align: "center", edge: INK, scale: p.big ? 2 : 1 });
  }
  return all.filter((p) => now - p.born < (p.big ? 1.6 : 1.2));
}
/** A bubble for somebody who talks. */
export function bubble(s: string, x: number, y: number, width: number, color = "#fffaf0"): void {
  const lines = wrap(s, width - 12), w = Math.max(...lines.map((l) => widthOf(l))) + 12, h = lines.length * 10 + 8, left = clamp(Math.round(x - w / 2), 2, size.w - w - 2);
  rect(left + 1, y, w - 2, h, INK);
  rect(left, y + 1, w, h - 2, INK);
  rect(left + 1, y + 1, w - 2, h - 2, color);
  rect(x - 3, y + h - 1, 6, 2, color);
  rect(x - 2, y + h + 1, 4, 2, color);
  rect(x - 1, y + h + 3, 2, 1, INK);
  lines.forEach((l, i) => text(l, left + 6, y + 5 + 10 * i, INK));
}
