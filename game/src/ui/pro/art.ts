// Everything that is painted: athletes, faces, landscapes and small pictures. Nothing is loaded;
// limbs, trees and mountains become pixels here, get an outline and some light from the upper left.
import { clamp, hash } from "../../core/util.ts";
import type { Gender } from "../../core/types.ts";
import { EXTRAS, STYLES } from "../../pro/people.ts";
import type { Ground, Look, Pose, Sky } from "../../pro/types.ts";
import { flagColors, flagFile } from "../theme.ts";
import { g, INK } from "./pixel.ts";

/** A whole number that is always the same for a text. */
export const seeded = (text: string): number => Math.floor(1e6 * hash(text));
type Rgb = [number, number, number];
const rgb = (c: string): Rgb => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;
export const mix = (a: string, b: string, t: number): string => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`; };
const full = (c: string) => c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join("")}` : c;

/** A small picture while it is being painted. */
class Grid {
  dots: (string | null)[];
  constructor(readonly w: number, readonly h: number) { this.dots = Array(w * h).fill(null); }
  at(x: number, y: number): string | null { return x < 0 || y < 0 || x >= this.w || y >= this.h ? null : this.dots[y * this.w + x]; }
  dot(x: number, y: number, c: string | null): void { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.dots[y * this.w + x] = c; }
  box(x: number, y: number, w: number, h: number, c: string | null): void { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, c); }
  disc(x: number, y: number, r: number, c: string, ry = r): void { for (let j = Math.floor(-ry); j <= ry; j++) for (let i = Math.floor(-r); i <= r; i++) if ((i / r) ** 2 + (j / ry) ** 2 <= 1.08) this.dot(x + i, y + j, c); }
  limb(x0: number, y0: number, x1: number, y1: number, w: number, c: string): void {
    const n = Math.ceil(2 * Math.hypot(x1 - x0, y1 - y0)) + 1;
    for (let k = 0; k <= n; k++) {
      const x = x0 + (x1 - x0) * k / n, y = y0 + (y1 - y0) * k / n;
      if (w <= 1.2) this.dot(x, y, c); else this.disc(x, y, w / 2, c);
    }
  }
  /** Light from the upper left, shade at the lower right. */
  light(): this {
    const out = [...this.dots];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.at(x, y);
      if (!c) continue;
      if (!this.at(x + 1, y + 1) || !this.at(x, y + 1)) out[y * this.w + x] = mix(c, "#1b1550", 0.3);
      else if (!this.at(x - 1, y - 1) || !this.at(x, y - 1)) out[y * this.w + x] = mix(c, "#fffbe6", 0.32);
    }
    this.dots = out;
    return this;
  }
  line(c = INK): this {
    const out = [...this.dots];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.at(x, y) && (this.at(x + 1, y) || this.at(x - 1, y) || this.at(x, y + 1) || this.at(x, y - 1))) out[y * this.w + x] = c;
    this.dots = out;
    return this;
  }
  done(): HTMLCanvasElement {
    const c = document.createElement("canvas"), d = c.getContext("2d")!;
    c.width = this.w;
    c.height = this.h;
    this.dots.forEach((p, i) => { if (p) { d.fillStyle = p; d.fillRect(i % this.w, Math.floor(i / this.w), 1, 1); } });
    return c;
  }
}
const kept = new Map<string, HTMLCanvasElement>();
function keep(name: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = kept.get(name);
  if (!c) { if (kept.size > 1500) kept.clear(); kept.set(name, c = make()); }
  return c;
}

// ---- Athletes ----------------------------------------------------------------

const SKIN = ["#ffdcc0", "#f6c79f", "#dfa274", "#a86b44", "#6f4630"], HAIR = ["#f4d77a", "#c98b3f", "#7a4a28", "#3a2620", "#d5552f", "#e9e2d2", "#8c5bd0"], EYES = ["#3a62b8", "#3c8a55", "#5a3a28", "#33283f"];
const of = <T>(xs: T[], n: number) => xs[n % xs.length];
export const lookOf = (name: string, g: Gender = "M"): Look => ({ skin: [0, 0, 1, 1, 0, 1, 2][seeded(name + "s") % 7], hair: seeded(name + "h") % 6, style: of(STYLES[g], seeded(name + "t")), eyes: seeded(name + "e") % 4, extra: of(EXTRAS[g], seeded(name + "x")) });
/** Three colours of a country, never a suit as white as the snow. */
export function suit(nation: string): [string, string, string] {
  const all = flagColors(nation).map(full), pale = (c: string) => { const [r, gr, b] = rgb(c); return r + gr + b > 640; }, main = all.find((c) => !pale(c)) ?? "#4a6fd8", rest = all.filter((c) => c !== main);
  return [main, rest[0] ?? "#ffffff", rest[1] ?? rest[0] ?? "#ffffff"];
}
type Point = [number, number];
interface Bones { hip: Point; neck: Point; head: Point; knees: [Point, Point]; feet: [Point, Point]; elbows: [Point, Point]; hands: [Point, Point]; poles: [Point, Point] | null; skis: [Point, Point][]; gun?: [Point, Point] }
const FRAMES = 8;
/** Where every joint is; `p` runs from 0 to 1 and round again. The feet stand at (24, 41). */
function bones(pose: Pose, p: number): Bones {
  const s = Math.sin(2 * Math.PI * p), c = Math.cos(2 * Math.PI * p), up = Math.max(0, s), dn = Math.max(0, -s);
  if (pose === "tuck") { const b = 0.6 * s; return { hip: [17, 28 + b], neck: [26, 25 + b], head: [31, 21 + b], knees: [[24, 33 + b], [22, 34 + b]], feet: [[21, 40], [18, 40]], elbows: [[29, 30 + b], [27, 31 + b]], hands: [[33, 28 + b], [31, 29 + b]], poles: [[12, 27 + b], [11, 29 + b]], skis: [[[11, 41], [36, 41]], [[8, 41], [33, 41]]] }; }
  if (pose === "stand") return { hip: [21, 27], neck: [22, 18], head: [24, 12], knees: [[24, 34], [18, 34]], feet: [[25, 40], [17, 40]], elbows: [[27, 22], [22, 23]], hands: [[33, 15], [26, 16]], poles: null, skis: [[[16, 41], [34, 41]], [[8, 41], [26, 41]]], gun: [[21, 16], [44, 14]] };
  if (pose === "prone") return { hip: [14, 37], neck: [25, 35], head: [30, 31], knees: [[8, 38], [8, 39]], feet: [[2, 39], [2, 40]], elbows: [[30, 40], [28, 40]], hands: [[36, 34], [31, 35]], poles: null, skis: [], gun: [[27, 34], [47, 33]] };
  if (pose === "cheer") { const b = 2.5 * up; return { hip: [22, 27 - b], neck: [23, 18 - b], head: [24, 11 - b], knees: [[26, 34 - b], [19, 34 - b]], feet: [[27, 40 - b], [18, 40 - b]], elbows: [[30, 14 - b], [16, 14 - b]], hands: [[33, 6 - b - s], [13, 6 - b + s]], poles: [[37, 0 - b], [9, 0 - b]], skis: [[[17, 41 - b], [38, 41 - b]], [[9, 41 - b], [30, 41 - b]]] }; }
  if (pose === "rest") { const b = 0.8 * s; return { hip: [19, 27 + b / 2], neck: [25, 20 + b], head: [28, 15 + b], knees: [[25, 33], [20, 34]], feet: [[25, 40], [19, 40]], elbows: [[28, 26 + b], [25, 27 + b]], hands: [[29, 30], [27, 31]], poles: [[30, 40], [27, 40]], skis: [[[14, 41], [37, 41]], [[9, 41], [31, 41]]] }; }
  if (pose === "pole") { const b = 3 * dn; return { hip: [19 - dn, 26 + b / 2], neck: [25 + 2 * dn, 18 + b], head: [28 + 2 * dn, 12 + b], knees: [[24, 33 + b / 3], [21, 34 + b / 3]], feet: [[23, 40], [20, 40]], elbows: [[30 - 6 * dn, 19 + 6 * dn], [28 - 6 * dn, 20 + 6 * dn]], hands: [[35 - 16 * dn, 15 + 14 * dn], [33 - 16 * dn, 16 + 14 * dn]], poles: [[36 - 22 * dn, 40], [33 - 22 * dn, 40]], skis: [[[11, 41], [37, 41]], [[8, 41], [34, 41]]] }; }
  // Skating: one long ski after the other; on a climb bent forward and in short steps
  const climb = pose === "climb", lean = climb ? 3 : 0, wide = climb ? 4 : 7;
  return {
    hip: [20 - lean / 2, 27 - up + dn / 2], neck: [26 + lean, 18 + lean / 2 + dn], head: [29 + lean, 12 + lean / 2 + dn],
    knees: [[24 + 2 * c, 33], [20 - 2 * c, 34 - up]], feet: [[23 + wide * c / 2, 40 - 2 * dn], [18 - wide * c / 2, 40 - 3 * up]],
    elbows: [[29 - 5 * c, 23 + 2 * dn], [26 + 5 * c, 23 + 2 * up]], hands: [[32 - 8 * c, 21 + 6 * Math.max(0, c)], [28 + 8 * c, 21 + 6 * Math.max(0, -c)]],
    poles: [[29 - 15 * c, 40], [24 + 13 * c, 40]], skis: [[[12 + wide * c / 2, 42 - 2 * dn], [37 + wide * c / 2, 40 - 3 * dn]], [[6 - wide * c / 2, 42 - 4 * up], [31 - wide * c / 2, 41 - 3 * up]]],
  };
}
export interface Skier { nation: string; look: Look; bib?: string; gold?: boolean }
/** An athlete, `scale` times as detailed; feet in the middle of the bottom edge. */
export function skier(who: Skier, pose: Pose, phase: number, scale = 1): HTMLCanvasElement {
  const f = ((Math.floor(phase * FRAMES) % FRAMES) + FRAMES) % FRAMES, l = who.look;
  return keep(`k${who.nation}|${l.skin}${l.hair}${l.style}${l.extra}|${who.bib ?? ""}|${pose}|${f}|${scale}|${who.gold ? 1 : 0}`, () => {
    const z = scale, m = new Grid(50 * z, 46 * z), b = bones(pose, f / FRAMES), [main, second, third] = who.gold ? ["#f2b632", "#fff3b0", "#c97f1c"] : suit(who.nation), skin = SKIN[l.skin], hair = HAIR[l.hair], dark = mix(main, "#1b1550", 0.35);
    const limb = (p: Point, q: Point, w: number, c: string) => m.limb(p[0] * z, p[1] * z, q[0] * z, q[1] * z, w * z, c);
    const leg = (i: 0 | 1, c: string) => { limb(b.hip, b.knees[i], 5, c); limb(b.knees[i], b.feet[i], 4, c); limb(b.feet[i], [b.feet[i][0] + 2, b.feet[i][1]], 3, "#f2f0ea"); };
    const arm = (i: 0 | 1, c: string) => { limb([b.neck[0] - 1, b.neck[1] + 2], b.elbows[i], 3.6, c); limb(b.elbows[i], b.hands[i], 3, c); limb(b.hands[i], b.hands[i], 3, "#2b2540"); };
    if (b.skis[1]) limb(...b.skis[1], 1.1, second);
    if (b.poles) limb(b.hands[1], b.poles[1], 1, "#6a6480");
    arm(1, dark);
    leg(1, dark);
    if (b.skis[0]) limb(...b.skis[0], 1.1, third);
    leg(0, main);
    // The rifle on the back
    if (!b.gun && pose !== "cheer") { limb([b.hip[0] - 3, b.hip[1] - 1], [b.neck[0] - 7, b.neck[1] - 4], 2, "#8a5a34"); limb([b.neck[0] - 7, b.neck[1] - 4], [b.neck[0] - 9, b.neck[1] - 9], 1, "#3a3550"); }
    limb(b.hip, b.neck, 8, main);
    limb([b.hip[0] + 1, b.hip[1] - 2], [b.neck[0], b.neck[1] + 2], 4.5, who.bib ?? "#fffaf0");
    if (b.gun) { const [p, q] = b.gun; limb([p[0], p[1] + 2], [p[0] + 9, p[1]], 2.6, "#8a5a34"); limb([p[0] + 8, p[1] - 1], q, 1.1, "#3a3550"); }
    // A big head, as it should be
    const [hx, hy] = b.head;
    if (l.style === 1 || l.style === 3) limb([hx - 5, hy + 2], [hx - 8, hy + (l.style === 3 ? 9 : 5)], 2.6, hair);
    m.disc(hx * z, hy * z, 5.6 * z, skin);
    if (l.style !== 4) m.box((hx - 5.6) * z, hy * z, 3 * z, 3 * z, hair);
    if (l.extra === 1) m.box((hx - 1) * z, (hy + 3) * z, 5 * z, 2 * z, hair);
    for (let y = -6; y <= -1; y++) for (let x = -6; x <= 6; x++) if (x * x + y * y <= 36) m.box((hx + x) * z, (hy + y) * z, z, z, y >= -2 ? second : main);
    if (l.style !== 2) m.disc(hx * z, (hy - 8) * z, 1.7 * z, third);
    if (l.extra === 3) m.box((hx + 1) * z, hy * z, 5 * z, 2 * z, "#ffb52e");
    else m.box((hx + 2) * z, hy * z, z, 2 * z, INK);
    m.box((hx + 5) * z, (hy + 1) * z, z, z, mix(skin, "#e06a5a", 0.4));
    if (z > 1) m.box((hx + 2) * z, (hy + 4) * z, 3 * z - 1, 1, mix(skin, "#7a2030", 0.6));
    arm(0, main);
    if (b.poles) limb(b.hands[0], b.poles[0], 1, "#8d87a6");
    return m.light().line().done();
  });
}
/** Draws one with the feet at (x, y), tilted like the slope. */
export function putSkier(who: Skier, pose: Pose, phase: number, x: number, y: number, scale = 1, tilt = 0): void {
  const c = skier(who, pose, phase, scale);
  g.save();
  g.imageSmoothingEnabled = false;
  g.translate(Math.round(x), Math.round(y));
  if (Math.abs(tilt) > 0.04) g.rotate(tilt);
  g.drawImage(c, -23 * scale, -43 * scale);
  g.restore();
}

/** A face for frames: 48 by 52. */
export function portrait(look: Look, nation: string, mood: "calm" | "happy" | "sad" = "calm"): HTMLCanvasElement {
  return keep(`p${nation}${Object.values(look).join("")}${mood}`, () => {
    const m = new Grid(48, 52), [main, second, third] = suit(nation), skin = SKIN[look.skin], hair = HAIR[look.hair], shade = mix(skin, "#8a3a4a", 0.28);
    if (look.style === 3) { m.limb(12, 26, 9, 46, 6, hair); m.limb(36, 26, 39, 46, 6, hair); }
    if (look.style === 1) m.disc(24, 30, 15, hair, 16);
    m.disc(24, 54, 19, main, 12);
    m.box(20, 40, 8, 6, shade);
    m.limb(14, 46, 24, 50, 3, second);
    m.limb(34, 46, 24, 50, 3, second);
    m.disc(24, 28, 12, skin, 14);
    m.disc(12, 29, 2.5, skin);
    m.disc(36, 29, 2.5, skin);
    if (look.extra === 1) { m.disc(24, 38, 9, hair, 6); m.box(20, 35, 8, 2, skin); }
    if (look.style === 0 || look.style === 2) { m.box(12, 21, 3, 7, hair); m.box(33, 21, 3, 7, hair); }
    // Hat with a bobble
    for (let y = 6; y < 20; y++) for (let x = 9; x < 40; x++) if (((x - 24) / 14.5) ** 2 + ((y - 20) / 14) ** 2 <= 1) m.dot(x, y, y > 15 ? second : (x + y) % 9 < 2 ? third : main);
    if (look.style !== 2) m.disc(24, 5, 3.6, third);
    m.light().line();
    // Eyes, nose and mouth stay clear
    const eye = EYES[look.eyes], blink = mood === "sad" ? 1 : 0;
    for (const x of [17, 28]) { m.box(x, 26 + blink, 4, 4 - blink, "#ffffff"); m.box(x + 1, 26 + blink, 2, 3 - blink, eye); m.box(x, 25 + blink, 4, 1, INK); m.box(x, 22 + (mood === "sad" ? (x < 20 ? 1 : 0) : 0), 4, 1, mix(hair, INK, 0.4)); }
    m.box(23, 30, 2, 3, shade);
    if (mood === "happy") { m.box(20, 36, 8, 3, "#8a2436"); m.box(20, 36, 8, 1, "#ffffff"); } else if (mood === "sad") { m.box(21, 36, 6, 1, "#8a2436"); m.dot(20, 37, "#8a2436"); m.dot(27, 37, "#8a2436"); } else m.box(21, 36, 6, 1, "#8a2436");
    m.box(14, 32, 3, 2, mix(skin, "#ff7a6a", 0.45));
    m.box(31, 32, 3, 2, mix(skin, "#ff7a6a", 0.45));
    if (look.extra === 2) for (const [x, y] of [[17, 31], [19, 32], [29, 31], [31, 30], [27, 32]]) m.dot(x, y, shade);
    if (look.extra === 3) { for (const x of [15, 26]) { m.box(x, 25, 8, 6, null as never); m.box(x, 25, 8, 6, "#ffb52e"); m.box(x + 1, 26, 3, 1, "#fff0b0"); } m.box(23, 27, 3, 1, INK); }
    if (look.extra === 4) m.box(28, 34, 4, 2, "#fff3d8");
    return m.done();
  });
}

// ---- Small pictures ----------------------------------------------------------

const INKS: Record<string, string> = { w: "#ffffff", l: "#cfd6ea", d: "#7c86a8", k: "#332c4c", r: "#e8434f", R: "#a3263f", y: "#ffd34d", o: "#f58b2d", b: "#4b8df0", B: "#2b4fa8", c: "#8fe0f5", n: "#a3683a", N: "#6d4024", e: "#5ec95b", E: "#2f8a4c", p: "#f59bc0", s: "#f6c79f", v: "#8c5bd0", t: "#d9b382" };
const ICONS: Record<string, string> = {
  bolt: "....yyy/...yyy/..yyy/.yyyyyy/....yyy/...yy/..yy/.yy/.y", ski: "......bb/.....bb/....bb..r/...bb..rr/..bb..rr/.bb..rr/bb..rr/b..rr/..rr", peak: "....w/...www/...wwl/..wwwll/..bwlBl/.bbbBBB/.bbbBBBB/bbbbBBBBB",
  wind: ".....ccc/........c/ccccccccc//cccccc/......c/.wwww.c/.....cc", cloud: "...www/..wwwww/.wwwwwww/wwwwwwwww/wwwwwwwwl/.lllllll", bend: "......y/......yy/.yyyyyyy/yyyyyyyyy/yyy...yy/yy....y/yy/yy/yy", leaf: "......ee/...eeeee/..eeeEe/.eeeEee/.eeEeee/.eEeee/..Nee/.N/N",
  cup: "..l.l/...l.l/..l.l/rrrrrrr/rwrrrrrrr/rwrrrrr.r/rrrrrrrrr/rRRRRR/.RRRR", eye: "..wwwww/.wwbbbww/wwbbkbbww/wwbkkkbww/wwbbkbbww/.wwbbbww/..wwwww", target: "..rrrrr/.rwwwwwr/rwwrrrwwr/rwrwwwrwr/rwrwrwrwr/rwrwwwrwr/rwwrrrwwr/.rwwwwwr/..rrrrr", note: "...yyyyy/...yyyyy/...y...y/...y...y/...y...y/.yyy.yyy/yyyyyyyy/yyy.yyy",
  flame: "....r/...rr..r/..rroorr/.rroooor/.rooyyoor/rrooyyoor/rooyyyyor/.ooyyyyo/..oywyo", fist: ".sss.ss/sssssss.s/ssssssssss/sstssssss/sssssssst/.ssssssst/.tssssst/..rrrrr/..rrrrr", door: ".nnnnnn/.nNNNNn/.nNnnNn/.nNnnNn/.nnnnyn/.nNNNNn/.nNnnNn/.nNnnNn/.nnnnnn", clock: "..rr.rr/..yyyyy/.ywwwwwy/ywwwkwwwy/ywwwkwwwy/ywwwkkkwy/ywwwwwwwy/.ywwwwwy/..yyyyy",
  flake: "....c/.c..c..c/..c.c.c/...ccc/ccccwcccc/...ccc/..c.c.c/.c..c..c/....c", moon: "...yyy/..yyy/.yyy/.yyy/.yyy/.yyyy...y/..yyyyyy/...yyyy", wax: "..eeee/..eeee/.eeeeee/.ewwwwe/.eeeeee/.ewwwwe/.eeeeee/.EEEEEE/.EEEEEE", flag: ".nkwkwkw/.nwkwkwk/.nkwkwkw/.nwkwkwk/.n/.n/.n/.n/.n", bell: "....N/...yyy/..ywyyy/..ywyyy/.yywyyyy/.yyyyyyy/yyyyyyyyy/....N",
  moose: "n.n...n.n/n.n...n.n/nnnn.nnnn/..nnnnn/..nknkn/...nnn/...nnnn/...NNNN/....NN", mitten: "..rrrr/.rrrrrr/.rrwrrr/.rwwwrr.r/.rrwrrrrr/.rrrrrrr/.rrrrrr/.wwwwww/.wwwwww", star: "....y/....y/...yyy/yyyyyyyyy/.yyywyyy/..yyyyy/..yyyyy/.yyy.yyy/.y.....y", again: "...ccc/..ccccc.c/.cc...ccc/.c...cccc/.c/.c.....c/.cc...cc/..ccccc/...ccc",
  stone: "...ddd/..dldddd/.dlldddd/.dldddddd/dddddddddd/dddddddddk/.dddddddkk/..kkkkkk", cross: "...rr/...rr/...rr/rrrrrrrr/rrrrrrrr/...rr/...rr/...rr", heart: ".rr...rr/rrrr.rrrr/rwrrrrrrr/rwrrrrrrr/rrrrrrrrr/.rrrrrrr/..rrrrr/...rrr/....r",
  hat: "....w/...www/....b/..bbbbb/.bbbybbb/.bybbbyb/.bbbbbbb/wwwwwwwww/wwwwwwwww", whistle: "......r/.....r.r/...lll.r/..lllllll/.llkklllll/.lkkkl/.llkkl/..lll", glasses: "k.......k/kk.....kk/yyyy.yyyy/ywyykywyy/yyyy.yyyy/.yy...yy", sock: "...rrrr/...wwww/...rrrr/...eeee/...eeee/..eeeee/.eereee/eeerree/.eeeee",
  magnet: ".rr...rr/rrr...rrr/rr.....rr/rr.....rr/rr.....rr/rrr...rrr/.rr...rr/.ll...ll/.ll...ll", honey: "..NNNNN/..NNNNN/.ooooooo/.oyyyyyo/.oywwwyo/.oywwwyo/.oyyyyyo/.ooooooo/..ooooo", rope: "...ttt/..t...t/.t.ttt.t/.t.t.t.t/.t.ttt.t/..t...tt/...ttt.tt/........t", drum: "n.......n/.n.....n/..wwwww/.wwwwwww/.rrrrrrr/.ryryryr/.rryryrr/.rrrrrrr/..RRRRR",
  candle: "...y/..yoy/..yoy/...k/..www/..wwl/..wwl/..wwl/.nnnnn/..nnn", coin: "..yyyyy/.ywyyyyy/ywyyoyyyy/ywyoooyyy/yyyoyyyyy/yyyoooyyy/yyyyoyyyo/.yyyyyoo/..ooooo", boot: "..nnnn/..nNNn/..nnnn/..nnwn/..nnnw/..nnnnnn/.nnnnnnnn/.nnnnnnnn/.kkkkkkkk", map: "ttt.ttttt/twttttrtt/tttbttttt/ttbttrttt/tbtttttrt/tbbtttttt/tttbttttt/ttttt.ttt", scarf: ".rrrrrr/rwrwrwrr/.rrrrrr/..rr.ww/..ww.rr/..rr.ww/..ww.rr/..r.r.w", sled: ".......nn/.........n/.nnnnnnnn/n.r...r/..r...r.r/rrrrrrrrr/.rrrrrrr",
  cheese: "......yy/....yyyyy/..yyyyoyy/yyyyyyyyy/yoyyyoyyy/yyyyyyyyy/yyyoyyyoy/yyyyyyyyy", tv: "..k...k/...k.k/nnnnnnnnn/nccccccnn/ncwcccc.n/nccccccnn/nccccccnn/nnnnnnnnn/.n.....n", umbrella: "....r/..rrwrr/.rrwwwrr/rrrwwwrrr/r.r.k.r.r/....k/....k/..k.k/...k", book: ".vvvvvvv/vvvvvvvv/vvyyyyvv/vvvvvvvv/vvvvvvvv/vvvvvvvv/vwwwwwww/vwllllll/.vvvvvvv",
  trophy: ".yyyyyyy/yyywyyyyy/y.ywyyy.y/y.ywyyy.y/.yyyyyyy/...yyy/....y/...yyy/..NNNNN", lock: "...ddd/..d...d/..d...d/.yyyyyyy/.yyykyyy/.yyykyyy/.yyyyyyy/.ooooooo", shop: ".rwrwrwr/rrwwrrwwr/rrwwrrwwr/nnnnnnnnn/nccncccnn/nccncccnn/nccnnnnnn/nccnnnnnn", train: ".k.....k/kk.....kk/kkdddddkk/kkdddddkk/kk.....kk/.k.....k", bed: "......z/n......./nww...../nwwbbbbb/nbbbbbbbb/nnnnnnnnn/n.......n", baton: ".......yy/......yyr/.....yyrr/....wyrr/...wwyr/..rwwy/.rrrw/rrrr/.rr", legs: ".bbb/.bbb/.bbb/..bbb/..bbb/..bbb/.wwwww/kkkkkkkk", small_heart: ".r.r/rwrrr/rrrrr/.rrr/..r", small_legs: "bbb/bbb/.bb/.bb/www", small_cross: "r...r/.r.r/..r/.r.r/r...r", small_star: "..y/yyyyy/.yyy/.y.y", small_coin: ".yy/yyyo/yyyo/.oo",
};
export function icon(name: string): HTMLCanvasElement {
  return keep(`i${name}`, () => {
    const rows = (ICONS[name] ?? ICONS.star).split("/"), w = Math.max(...rows.map((r) => r.length)), m = new Grid(w + 2, rows.length + 2);
    rows.forEach((r, y) => [...r].forEach((c, x) => { if (INKS[c]) m.dot(x + 1, y + 1, INKS[c]); }));
    return m.line().done();
  });
}
export function putIcon(name: string, x: number, y: number, scale = 1, faded = false): void {
  // Half pixels look bad: small ones are painted small
  if (scale < 1) [name, scale] = [`small_${name}`, 1];
  const c = icon(ICONS[name] ? name : name.replace("small_", ""));
  g.imageSmoothingEnabled = false;
  g.globalAlpha = faded ? 0.35 : 1;
  g.drawImage(c, Math.round(x - c.width * scale / 2), Math.round(y - c.height * scale / 2), c.width * scale, c.height * scale);
  g.globalAlpha = 1;
}
const flags = new Map<string, HTMLImageElement>();
/** A flag in big pixels, once it is there. */
export function putFlag(nation: string, x: number, y: number, w = 18, h = 11): void {
  let img = flags.get(nation);
  if (!img) { flags.set(nation, img = new Image()); img.src = flagFile(nation); }
  g.fillStyle = INK;
  g.fillRect(Math.round(x) - 1, Math.round(y) - 1, w + 2, h + 2);
  if (img.complete && img.naturalWidth) g.drawImage(keep(`f${nation}${w}`, () => { const c = document.createElement("canvas"), d = c.getContext("2d")!; c.width = w; c.height = h; d.imageSmoothingQuality = "high"; d.drawImage(img!, 0, 0, w, h); return c; }), Math.round(x), Math.round(y));
}

// ---- Landscapes --------------------------------------------------------------

interface Light { sky: string[]; far: string; near: string; forest: string; forest2: string; snow: string; shade: string; sun: string | null; stars?: boolean; lamps?: boolean }
/** The skies of the races, and the one between two winters. */
export type Scene = Sky | "summer";
export const LIGHTS: Record<Scene, Light> = {
  dawn: { sky: ["#4a4a9a", "#8a68b8", "#e08aa8", "#ffc39a", "#ffe6b0"], far: "#9a86c0", near: "#7a6cae", forest: "#4d5590", forest2: "#2f3a6b", snow: "#fdeef4", shade: "#d3b9dc", sun: "#fff0b8" },
  day: { sky: ["#2f7fd6", "#4a9ae6", "#74bcf2", "#a4d9f8", "#d6f0fb"], far: "#a9c6e8", near: "#7fa4d4", forest: "#3f7a78", forest2: "#1f5550", snow: "#ffffff", shade: "#bcdcf2", sun: "#fff6c8" },
  sunset: { sky: ["#3a2a6e", "#7a3a86", "#c94f7c", "#f5815a", "#ffc163"], far: "#a05a92", near: "#75427f", forest: "#4c2f68", forest2: "#2c1d4a", snow: "#ffe3cf", shade: "#d99bb0", sun: "#ffe88a" },
  night: { sky: ["#0c1030", "#121a48", "#1b2860", "#263a78", "#37528e"], far: "#2b3b72", near: "#1f2c5a", forest: "#172448", forest2: "#0d1630", snow: "#c9dcf7", shade: "#7f9acb", sun: "#f4f1d8", stars: true, lamps: true },
  snow: { sky: ["#7e92ae", "#92a6c0", "#a9bbd1", "#c0cfe0", "#d9e4ee"], far: "#aebfd4", near: "#8fa3be", forest: "#5d7892", forest2: "#3f5a74", snow: "#f7fbff", shade: "#c4d5e6", sun: null },
  summer: { sky: ["#3f93dc", "#5fb0ea", "#8accf2", "#b8e4f4", "#e4f4dc"], far: "#8fbfd0", near: "#6aa79c", forest: "#3f8a5c", forest2: "#22604a", snow: "#a5d86e", shade: "#7dbb5c", sun: "#fff6c8" },
  fog: { sky: ["#a7b4bc", "#b3bfc6", "#c0cad0", "#cdd5d9", "#dae0e2"], far: "#bac6cc", near: "#a5b4bb", forest: "#84989e", forest2: "#647a80", snow: "#f1f5f5", shade: "#cad6d8", sun: null },
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Bands of colour that melt into each other through dots. */
function skyLayer(sky: Scene, w: number, h: number): HTMLCanvasElement {
  return keep(`s${sky}${w}x${h}`, () => {
    const c = document.createElement("canvas"), d = c.getContext("2d")!, img = d.createImageData(c.width = w, c.height = h), light = LIGHTS[sky], colors = light.sky.map(rgb);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const t = clamp(y / h, 0, 0.999) * (colors.length - 1), i = Math.floor(t), p = colors[t - i > (BAYER[(y % 4) * 4 + x % 4] + 0.5) / 16 ? i + 1 : i], k = 4 * (y * w + x);
      img.data.set([...p, 255], k);
    }
    d.putImageData(img, 0, 0);
    if (light.stars) for (let i = 0; i < w / 5; i++) { d.fillStyle = i % 4 ? "#8fa6dc" : "#ffffff"; d.fillRect(seeded(`x${i}`) % w, seeded(`y${i}`) % Math.floor(h * 0.75), 1, 1); }
    return c;
  });
}
/** Hills or mountains that fit onto themselves at the edge. */
const LOOP = 640;
function ridge(name: string, base: number, tall: number, color: string, cap: string | null, waves: number[]): HTMLCanvasElement {
  return keep(name, () => {
    const c = document.createElement("canvas"), d = c.getContext("2d")!, seed = seeded(name) % 100;
    c.width = LOOP;
    c.height = base;
    for (let x = 0; x < LOOP; x++) {
      let y = 0;
      waves.forEach((n, i) => { const t = (x / LOOP * n + seed * 0.13 * (i + 1)) % 1; y += (1 - Math.abs(2 * t - 1)) * tall / (i + 1.4); });
      const top = Math.round(base - 8 - y);
      d.fillStyle = color;
      d.fillRect(x, top, 1, base - top);
      if (cap) { d.fillStyle = cap; const deep = Math.max(0, y - tall * 0.62) * 0.7; for (let k = 0; k < deep; k++) if (k < deep - 4 || (x + k) % 2) d.fillRect(x, top + k, 1, 1); }
    }
    return c;
  });
}
/** A spruce with snow on it. */
function tree(d: CanvasRenderingContext2D, x: number, y: number, h: number, dark: string, light: string, snow: string | null): void {
  for (let i = 0; i < h; i++) {
    const part = i / h, w = Math.max(1, Math.round((part * 0.62 + ((i % 6) / 6) * 0.22) * h * 0.42));
    d.fillStyle = dark;
    d.fillRect(x - w, y - h + i, 2 * w + 1, 1);
    d.fillStyle = light;
    d.fillRect(x - w, y - h + i, Math.max(1, Math.floor(w * 0.7)), 1);
    if (snow && i % 6 < 2) { d.fillStyle = snow; d.fillRect(x - w + 1, y - h + i, Math.max(1, w), 1); }
  }
  d.fillStyle = "#4a3040";
  d.fillRect(x - 1, y, 2, Math.max(2, h / 10));
}
function forest(name: string, h: number, count: number, from: number, to: number, dark: string, light: string, snow: string | null): HTMLCanvasElement {
  return keep(name, () => {
    const c = document.createElement("canvas"), d = c.getContext("2d")!;
    c.width = LOOP;
    c.height = h;
    for (let i = 0; i < count; i++) {
      const x = Math.round((i + (seeded(name + i) % 100) / 100) * LOOP / count), tall = from + seeded(`${i}${name}`) % (to - from);
      for (const dx of [-LOOP, 0, LOOP]) tree(d, x + dx, h - 2, tall, dark, light, snow);
    }
    return c;
  });
}
const loop = (c: HTMLCanvasElement, x: number, y: number, w: number) => { for (let k = -(((Math.round(x) % LOOP) + LOOP) % LOOP); k < w; k += LOOP) g.drawImage(c, k, Math.round(y)); };
/** Everything behind the track. `way`: how far they have come. */
export function backdrop(sky: Scene, way: number, w: number, horizon: number, time: number): void {
  const l = LIGHTS[sky];
  g.drawImage(skyLayer(sky, w, horizon), 0, 0);
  if (l.sun) {
    const x = Math.round(w * 0.74), y = Math.round(horizon * (sky === "sunset" ? 0.66 : sky === "dawn" ? 0.6 : 0.3)), r = sky === "sunset" ? 24 : sky === "night" ? 11 : 15;
    g.fillStyle = l.sun;
    for (let j = -r; j <= r; j++) { const s = Math.round(Math.sqrt(r * r - j * j)); if (sky !== "sunset" || j < 6 || j % 4) g.fillRect(x - s, y + j, 2 * s, 1); }
    if (sky === "night") { g.fillStyle = l.sky[1]; for (let j = -r; j <= r; j++) { const s = Math.round(Math.sqrt(r * r - j * j)); g.fillRect(x - s + 7, y + j - 3, 2 * s - 3, 1); } }
  }
  if (sky === "day" || sky === "dawn" || sky === "sunset") for (let i = 0; i < 4; i++) {
    const c = icon("cloud"), x = ((i * 190 + time * (2 + i) - way * 0.04) % (w + 80) + w + 80) % (w + 80) - 40;
    g.globalAlpha = 0.75;
    g.drawImage(c, Math.round(x), 14 + 17 * ((i * 7) % 4), c.width * (i % 2 ? 2 : 3), c.height * 2);
    g.globalAlpha = 1;
  }
  loop(ridge(`m1${sky}`, 110, 78, l.far, mix(l.snow, l.far, 0.25), [3, 7, 13]), way * 0.05, horizon - 104, w);
  loop(ridge(`m2${sky}`, 80, 40, l.near, mix(l.snow, l.near, 0.4), [4, 9, 17]), way * 0.12, horizon - 66, w);
  loop(forest(`t1${sky}`, 46, 62, 16, 34, mix(l.forest, l.near, 0.35), mix(l.forest, l.near, 0.15), null), way * 0.25, horizon - 38, w);
  loop(forest(`t2${sky}`, 70, 34, 30, 58, l.forest2, l.forest, mix(l.snow, l.forest, 0.35)), way * 0.5, horizon - 56, w);
}
/** Snow in the air, or stars of it in the sun. */
export function weather(sky: Scene, w: number, h: number, time: number): void {
  const n = sky === "snow" ? 110 : sky === "night" ? 34 : sky === "fog" || sky === "summer" ? 0 : 14;
  g.fillStyle = "#ffffff";
  for (let i = 0; i < n; i++) {
    const fast = 16 + i % 5 * 9, x = ((seeded(`a${i}`) % w) - time * fast * 1.4 + 9 * Math.sin(time + i)) % w, y = ((seeded(`b${i}`) % h) + time * fast) % h;
    g.fillRect(Math.round(x < 0 ? x + w : x), Math.round(y), i % 4 ? 1 : 2, i % 4 ? 1 : 2);
  }
  if (sky === "fog") for (let i = 0; i < 5; i++) { g.globalAlpha = 0.2; g.fillStyle = "#f4f7f7"; g.fillRect(0, Math.round(h * 0.3 + i * 17 + 5 * Math.sin(time / 2 + i)), w, 13); g.globalAlpha = 1; }
}
export const SLOPE: Record<Ground, number> = { climb: -0.2, flat: 0, down: 0.2, turns: 0.02 };
/** The snow with the track. Says how high it is at any x. */
export function track(sky: Scene, way: number, w: number, bottom: number, base: number, slope: number, bend: number, race: boolean): (x: number) => number {
  const l = LIGHTS[sky], mid = w * 0.42, at = (x: number) => base + (x - mid) * slope + 5 * Math.sin((x + way * 1.0) / 90) * (0.35 + bend);
  // Fields behind it, where the track drops away
  g.fillStyle = mix(l.snow, l.shade, 0.55);
  g.fillRect(0, Math.round(base) - 38, w, bottom - base + 38);
  for (let x = 0; x < w; x += 2) {
    const y = Math.round(at(x));
    g.fillStyle = l.snow;
    g.fillRect(x, y - 20, 2, bottom - y + 20);
    g.fillStyle = l.shade;
    g.fillRect(x, y - 21, 2, 1);
    g.fillRect(x, y - 7, 2, 1);
    g.fillRect(x, y + 11, 2, 1);
    // Marks of a thousand skis
    const k = Math.floor((x + way) / 9);
    if ((k * 7) % 3 === 0) g.fillRect(x, y - 1 + ((k * 5) % 9), 2, 1);
    if ((k * 11) % 5 === 0) g.fillRect(x, y + 20 + ((k * 13) % 23), 2, 1);
  }
  if (race) {
    // Poles with little flags along the track
    for (let i = 0; i < w / 60 + 2; i++) {
      const x = Math.round(i * 60 - way % 60), n = Math.floor(way / 60) + i, y = Math.round(at(x)) - 21;
      g.fillStyle = INK;
      g.fillRect(x, y - 9, 1, 10);
      g.fillStyle = bend > 0.5 ? (n % 2 ? "#e8434f" : "#ffffff") : ["#e8434f", "#4b8df0", "#ffcf3f"][n % 3];
      g.fillRect(x + 1, y - 9, 5, 3);
    }
  }
  return at;
}
/** People at the fence, who jump when something happens. */
export function crowd(at: (x: number) => number, way: number, w: number, time: number, excited: number): void {
  for (let i = -1; i < w / 9 + 2; i++) {
    const n = Math.floor(way / 9) + i;
    if (seeded(`gap${Math.floor(n / 14)}`) % 3) continue;
    const x = Math.round(i * 9 - way % 9), h = seeded(`c${n}`), y = Math.round(at(x)) - 23 - (Math.sin(time * 9 + h) > 0.4 - excited ? 2 : 0);
    g.fillStyle = INK;
    g.fillRect(x - 1, y - 11, 8, 12);
    g.fillStyle = ["#e8434f", "#3d7be0", "#ffcf3f", "#5ec95b", "#f58b2d", "#8c5bd0"][h % 6];
    g.fillRect(x, y - 5, 6, 6);
    g.fillStyle = SKIN[h % 3];
    g.fillRect(x + 1, y - 9, 4, 4);
    g.fillStyle = ["#ffffff", "#2b4fa8", "#a3263f"][h % 3];
    g.fillRect(x + 1, y - 10, 4, 2);
    if (h % 5 === 0) { g.fillStyle = "#ffd34d"; g.fillRect(x + 6, y - 9 - (Math.sin(time * 14 + h) > 0 ? 2 : 0), 3, 3); }
  }
}
/** Trees that go by in front, quickly. */
export function foreground(sky: Scene, way: number, w: number, bottom: number): void {
  const l = LIGHTS[sky], c = forest(`t3${sky}`, 96, 5, 60, 92, mix(l.forest2, INK, 0.35), l.forest2, mix(l.snow, l.forest2, 0.3));
  loop(c, way * 1.7, bottom - 52, w);
}
