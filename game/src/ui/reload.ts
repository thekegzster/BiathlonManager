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
  glove(c, hand, nation);
  c.restore();
}

/** A gloved hand from below; thumb and finger meet at the point. */
function glove(c: CanvasRenderingContext2D, [x, y]: Spot, nation: string): void {
  const [suit, trim] = [...flagColors(nation)].sort((a, b) => +(a === "#ffffff") - +(b === "#ffffff"));
  c.save();
  c.translate(x, y);
  c.rotate(-0.28);
  c.lineCap = c.lineJoin = "round";
  const line = (color: string, wide: number, ...at: Spot[]) => {
    c.strokeStyle = color;
    c.lineWidth = wide;
    c.beginPath();
    at.forEach(([px, py], i) => i === 0 ? c.moveTo(px, py) : i === 1 ? c.quadraticCurveTo(px, py, at[2][0], at[2][1]) : undefined);
    c.stroke();
  };
  // The sleeve, the back of the hand, the folded fingers, then finger and thumb
  line(suit, 19, [-3, 36], [-5, 60], [-8, 95]);
  line(trim ?? "#ffffff", 19.5, [-3, 34], [-3, 35], [-3.2, 36.5]);
  line("#252d38", 16, [1.5, 17], [0, 23], [-2, 29]);
  line("#2b343f", 5.6, [6, 15], [9, 19], [5, 24]);
  line("#27303a", 5.6, [9, 18], [11.5, 23], [6, 27]);
  line("#364150", 5.2, [1.8, 1], [8.5, 6], [5, 16]);
  line("#3f4a59", 5.2, [-2, 1.6], [-7, 8], [-3, 19]);
  line("rgba(255,255,255,0.12)", 1, [-3, 3], [-6.5, 8.5], [-4, 15]);
  c.restore();
}
