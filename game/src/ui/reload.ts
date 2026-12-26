// A spare round is loaded by hand: the rifle comes down from the eye, the bolt goes back, a round
// comes out of the holder on the stock and into the chamber, and the bolt shuts behind it.
import { clamp } from "../core/util.ts";
import type { Sound } from "./sound.ts";
import { flagColors } from "./theme.ts";

type Spot = [number, number];
/** Moments of the reload, as a share of it. */
const DOWN = 0.1, GRAB = 0.15, OPEN = 0.25, PICK = 0.42, TAKEN = 0.46, DROP = 0.62, LET_GO = 0.67, BACK = 0.75, SHUT = 0.84, UP = 0.89;
export const RELOAD_SOUNDS: [number, Sound][] = [[OPEN - 0.03, "boltOpen"], [TAKEN, "round"], [LET_GO - 0.02, "round"], [SHUT - 0.02, "boltShut"]];
/** From here on the round is no longer in the holder. */
export const ROUND_TAKEN = TAKEN;

const smooth = (from: number, to: number, x: number) => { const t = clamp((x - from) / (to - from), 0, 1); return t * t * (3 - 2 * t); };
/** How far the rifle is from the eye, 0-1. */
export const lowered = (t: number): number => smooth(0, DOWN, t) * (1 - smooth(UP, 1, t));

// Everything is drawn around the loading port, with the muzzle to the right
const TRAVEL = 16, SLOT = (i: number): Spot => [29 + 6 * i, 9], KNOB: Spot = [-9, 7], PORT: Spot = [0, -2];
/** `t`: how far the reload is, 0-1. `left`: rounds in the holder before this one is taken, of `all`. */
export function drawReload(c: CanvasRenderingContext2D, w: number, h: number, t: number, left: number, all: number, nation: string): void {
  const away = lowered(t), k = Math.min(h * 0.0125, w * 0.0085), open = smooth(GRAB, OPEN, t) * (1 - smooth(BACK, SHUT, t)), slot = SLOT(left - 1);
  const knob = (o: number): Spot => [KNOB[0] - TRAVEL * o, KNOB[1]];
  // Where the fingers are
  const path: [number, Spot][] = [[0, [-14, 75]], [DOWN * 0.6, [-14, 75]], [GRAB, knob(0)], [OPEN, knob(1)], [PICK, slot], [TAKEN, slot], [DROP, [PORT[0], PORT[1] - 1]], [LET_GO, PORT], [BACK, knob(1)], [SHUT, knob(0)], [UP + 0.03, [-14, 75]], [1, [-14, 75]]];
  const n = Math.max(1, path.findIndex(([at]) => at >= t)), [from, a] = path[n - 1], [to, b] = path[n], along = smooth(from, to, t);
  const lift = t > OPEN && t < BACK ? -7 * Math.sin(Math.PI * along) * (n === 4 || n === 6 ? 1 : 0) : 0, hand: Spot = [a[0] + (b[0] - a[0]) * along, a[1] + (b[1] - a[1]) * along + lift];

  const shape = (color: string | CanvasGradient, ...at: Spot[]) => {
    c.fillStyle = color;
    c.beginPath();
    for (const [x, y] of at) c.lineTo(x, y);
    c.fill();
  };
  const box = (color: string | CanvasGradient, x: number, y: number, wide: number, high: number, r = 0) => {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, wide, high, r);
    c.fill();
  };
  const shine = (y: number, high: number, ...colors: string[]) => {
    const g = c.createLinearGradient(0, y, 0, y + high);
    colors.forEach((x, i) => g.addColorStop(i / (colors.length - 1), x));
    return g;
  };
  /** A round, or only its case, around its middle; `turn` 0 points to the muzzle. */
  const round = ([x, y]: Spot, turn: number, bullet = true) => {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    box(shine(-1.2, 2.4, "#f3d98c", "#c99a3c", "#8a6220"), -4.6, -1.2, 6.2, 2.4, 0.3);
    box("#a87a2c", -4.9, -1.45, 0.7, 2.9, 0.2);
    if (bullet) {
      c.fillStyle = shine(-1.1, 2.2, "#c3c8ce", "#868e98", "#59616b");
      c.beginPath();
      c.moveTo(1.6, -1.1);
      c.quadraticCurveTo(4.6, -1, 4.8, 0);
      c.quadraticCurveTo(4.6, 1, 1.6, 1.1);
      c.fill();
    } else box("#3a2a10", 1.1, -0.9, 0.6, 1.8, 0.3);
    c.restore();
  };

  c.fillStyle = `rgba(8,12,18,${0.42 * away})`;
  c.fillRect(0, 0, w, h);
  c.save();
  c.translate(w / 2 - 6 * k, h * 0.6 + (1 - away) * h * 0.75);
  c.scale(k, k);
  c.rotate(-0.05 + 0.02 * open);

  // The stock, with the hole behind the grip
  const wood = shine(0, 24, "#c08a55", "#9a6536", "#6b4120");
  c.fillStyle = wood;
  c.beginPath();
  c.moveTo(74, 3);
  c.lineTo(-30, 3);
  c.quadraticCurveTo(-36, 3, -40, 0);
  c.lineTo(-110, -3);
  c.lineTo(-110, 32);
  c.lineTo(-84, 30);
  c.quadraticCurveTo(-60, 14, -47, 16);
  c.quadraticCurveTo(-43, 28, -41, 34);
  c.lineTo(-29, 34);
  c.quadraticCurveTo(-28, 20, -20, 14);
  c.lineTo(66, 13);
  c.quadraticCurveTo(76, 12, 74, 3);
  c.fill();
  c.strokeStyle = "rgba(60,32,12,0.28)";
  c.lineWidth = 0.35;
  for (const y of [6, 8.4, 10.8]) {
    c.beginPath();
    c.moveTo(-26, y);
    c.quadraticCurveTo(20, y + 1.2, 70, y - 0.4);
    c.stroke();
  }
  // Trigger and magazine
  c.strokeStyle = "#1a1f26";
  c.lineWidth = 1.1;
  c.beginPath();
  c.moveTo(-27, 14);
  c.quadraticCurveTo(-24, 23, -14, 21.5);
  c.lineTo(-13, 13);
  c.moveTo(-20, 13.5);
  c.quadraticCurveTo(-18.5, 16.5, -20, 19);
  c.stroke();
  box("#151a20", -9, 12, 15, 9, 0.8);
  box("#2b323b", -9, 19.6, 15, 1.8, 0.6);
  // Barrel and receiver
  box(shine(-4.4, 5, "#59636f", "#252b33", "#0f1318"), 14, -4.4, 140, 5);
  box(shine(-6.5, 10, "#4a545f", "#262d35", "#12161b"), -30, -6.5, 48, 10, 1);
  // The rear sight the player looks through
  box("#14181e", -27, -16, 6, 10, 0.8);
  box("#2b323b", -29, -13.5, 10, 4, 0.8);
  // The port: behind the round there is the bolt
  box("#050709", -8, -4.6, 18, 5, 0.6);
  const face = 9 - TRAVEL * open;
  c.save();
  c.beginPath();
  c.rect(-8, -6, 17.4, 9);
  c.clip();
  if (t >= LET_GO) round([Math.max(PORT[0], face + 4.9), PORT[1]], 0);
  c.restore();
  const steel = shine(-3.8, 3.6, "#eef2f6", "#aeb8c2", "#6d7884");
  c.save();
  c.beginPath();
  c.rect(-8, -6, 18, 9);
  c.rect(-70, -6, 40, 9);
  c.clip();
  box(steel, face - 44, -3.8, 44, 3.6, 0.4);
  c.restore();
  // The holder and what is left in it
  box("#12161b", SLOT(0)[0] - 3.6, 3.6, 6 * (all - 1) + 7.2, 11.4, 1);
  for (let i = 0; i < all; i++) {
    box("#07090c", SLOT(i)[0] - 1.6, 4, 3.2, 10, 1.4);
    if (i < left - (t >= TAKEN ? 1 : 0)) round(SLOT(i), Math.PI / 2);
  }
  // The empty case flies out
  if (t > OPEN - 0.02 && t < OPEN + 0.16) {
    const f = (t - OPEN + 0.02) / 0.18;
    c.globalAlpha = 1 - smooth(0.8, 1, f);
    round([-2 + 26 * f, -5 - 62 * f + 62 * f * f], 11 * f, false);
    c.globalAlpha = 1;
  }
  if (t >= TAKEN && t < LET_GO) round(hand, Math.PI / 2 * (1 - smooth(TAKEN + 0.03, DROP, t)));
  // The handle of the bolt
  const [hx, hy] = knob(open);
  c.strokeStyle = "#98a3af";
  c.lineCap = "round";
  c.lineWidth = 1.9;
  c.beginPath();
  c.moveTo(hx - 1, -2);
  c.lineTo(hx, hy);
  c.stroke();
  c.fillStyle = "#1b2027";
  c.beginPath();
  c.arc(hx, hy, 2.3, 0, 7);
  c.fill();
  // Fingers open on the way to something, and close around it
  glove(c, hand, [2, 4, 8, 10].includes(n) ? Math.sin(Math.PI * along) : 0, nation);
  c.restore();
}

/** The back of a gloved right hand, from below; thumb and forefinger meet at the point, or part a little (`apart`, 0-1). */
function glove(c: CanvasRenderingContext2D, [x, y]: Spot, apart: number, nation: string): void {
  const [suit, trim] = [...flagColors(nation)].sort((a, b) => +(a === "#ffffff") - +(b === "#ffffff"));
  const EDGE = "#12171e", DARK = "#28313c", MID = "#36414e", LIGHT = "#475464";
  c.save();
  c.translate(x, y);
  // The elbow stays where it is, so the arm turns as the hand moves
  c.rotate(0.85 * Math.atan2(x + 22, 120 - y));
  c.lineCap = c.lineJoin = "round";
  const outline = (fill: string | CanvasGradient, draw: () => void) => {
    c.beginPath();
    draw();
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = EDGE;
    c.lineWidth = 0.55;
    c.stroke();
  };
  /** A finger along a bend, from `thick` at the knuckle to `thin` at the tip. */
  const finger = (from: Spot, bend: Spot, tip: Spot, thick: number, thin: number) => {
    const sides: [Spot[], Spot[]] = [[], []], steps = 14;
    let turn = 0;
    for (let i = 0; i <= steps; i++) {
      const s = i / steps, at = (k: 0 | 1) => (1 - s) ** 2 * from[k] + 2 * s * (1 - s) * bend[k] + s * s * tip[k], slope = (k: 0 | 1) => (1 - s) * (bend[k] - from[k]) + s * (tip[k] - bend[k]);
      turn = Math.atan2(slope(1), slope(0));
      const wide = (thick + (thin - thick) * s) / 2;
      sides[0].push([at(0) + Math.sin(turn) * wide, at(1) - Math.cos(turn) * wide]);
      sides[1].unshift([at(0) - Math.sin(turn) * wide, at(1) + Math.cos(turn) * wide]);
    }
    const g = c.createLinearGradient(from[0] - thick / 2, 0, from[0] + thick / 2, 0);
    g.addColorStop(0, LIGHT);
    g.addColorStop(0.5, MID);
    g.addColorStop(1, DARK);
    outline(g, () => {
      for (const [px, py] of sides[0]) c.lineTo(px, py);
      c.arc(tip[0], tip[1], thin / 2, turn - Math.PI / 2, turn + Math.PI / 2);
      for (const [px, py] of sides[1]) c.lineTo(px, py);
    });
  };
  const crease = (color: string, wide: number, a: Spot, b: Spot, to: Spot) => {
    c.strokeStyle = color;
    c.lineWidth = wide;
    c.beginPath();
    c.moveTo(...a);
    c.quadraticCurveTo(...b, ...to);
    c.stroke();
  };

  // The sleeve
  const cloth = c.createLinearGradient(-10, 0, 14, 0);
  cloth.addColorStop(0, "rgba(255,255,255,0.12)");
  cloth.addColorStop(0.45, "rgba(0,0,0,0)");
  cloth.addColorStop(1, "rgba(0,0,0,0.3)");
  for (const fill of [suit, cloth]) outline(fill, () => {
    c.moveTo(-5.5, 41);
    c.quadraticCurveTo(-9, 70, -13, 130);
    c.lineTo(20, 130);
    c.quadraticCurveTo(15.5, 70, 11, 41);
  });
  // Little, ring and middle finger, curled out of the way
  finger([13.6, 21], [18.2, 16.5], [16.4, 11.8], 4.4, 3.4);
  finger([10.8, 18.5], [16, 12], [13, 7.2], 5, 3.8);
  finger([7.4, 17], [12.4, 9.4], [8.6, 4], 5.2, 4);
  // The thumb comes from below, the forefinger from above
  finger([-3.4, 27], [-9.4, 14], [-1.8 - 1.8 * apart, 2.4 + apart], 6.4, 3.8);
  // The back of the hand
  const back = c.createLinearGradient(-6, 0, 16, 0);
  back.addColorStop(0, LIGHT);
  back.addColorStop(0.45, MID);
  back.addColorStop(1, DARK);
  outline(back, () => {
    c.moveTo(-4.4, 39);
    c.bezierCurveTo(-7, 32, -6.4, 26, -2.4, 21);
    c.bezierCurveTo(-0.6, 17, 2, 14.6, 5.4, 14.8);
    c.bezierCurveTo(9.6, 14.6, 13.4, 16.6, 15.8, 20);
    c.bezierCurveTo(16.8, 26, 13, 33, 10.6, 39);
  });
  finger([2.8, 18.6], [6.2, 7], [1.2 + 1.4 * apart, 0.6 - 0.6 * apart], 5.8, 3.8);
  // Knuckles and seams
  for (const [kx, ky] of [[7.2, 18.4], [10.8, 19.6], [13.6, 22]] as Spot[]) crease("rgba(255,255,255,0.13)", 1, [kx - 1.3, ky + 0.4], [kx, ky - 1], [kx + 1.3, ky + 0.6]);
  crease("rgba(10,14,20,0.45)", 0.45, [8.6, 21], [7.6, 27], [6, 32]);
  crease("rgba(10,14,20,0.45)", 0.45, [12, 22.6], [10.6, 28], [8.4, 32.4]);
  crease("rgba(10,14,20,0.4)", 0.4, [3.2, 9.4], [5, 9.2], [6.4, 10.4]);
  // The cuff
  outline(DARK, () => {
    c.moveTo(-5.4, 36.5);
    c.quadraticCurveTo(3, 39, 11.6, 36.5);
    c.lineTo(12.2, 43);
    c.quadraticCurveTo(3, 45.6, -6.2, 43);
  });
  crease(trim ?? "#ffffff", 1.5, [-5.2, 39.8], [3, 42.2], [11.2, 39.8]);
  c.restore();
}
