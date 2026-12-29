// What is printed or moves by itself around the track: boards, flags and screens, and the crowd.
// draw.ts puts them on the screen, scene.ts says where.
import { flagFile } from "../theme.ts";
import type { Vec } from "./course.ts";
import { type Print, Rows } from "./figure.ts";

const SIZE = 2048;
/** Where something is on the sheet, from 0 to 1. */
export type Spot4 = [x: number, y: number, wide: number, high: number];
/** Words, numbers and flags next to each other in one picture. */
export class Posters {
  readonly size = SIZE;
  #at = new Map<string, Spot4>();
  #next = { x: 0, y: 0, high: 0 };
  dirty: Print[] = [];
  /** Everything new, for another place. */
  clear(): void {
    this.#at.clear();
    this.#next = { x: 0, y: 0, high: 0 };
    this.dirty = [];
  }
  #room(key: string, wide: number, high: number): { spot: Spot4; print: Print; c: CanvasRenderingContext2D } {
    const n = this.#next;
    if (n.x + wide > SIZE) { n.x = 0; n.y += n.high; n.high = 0; }
    const x = n.x, y = Math.min(n.y, SIZE - high), canvas = document.createElement("canvas");
    n.x += wide;
    n.high = Math.max(n.high, high);
    [canvas.width, canvas.height] = [wide, high];
    const spot: Spot4 = [(x + 1) / SIZE, (y + 1) / SIZE, (wide - 2) / SIZE, (high - 2) / SIZE], print = { x, y, canvas };
    this.#at.set(key, spot);
    this.dirty.push(print);
    return { spot, print, c: canvas.getContext("2d")! };
  }
  /** `text` as large as it fits. `across`: how many times wider than high. */
  words(text: string, ink: string, paper: string, across = 3.55, band = ""): Spot4 {
    const key = [text, ink, paper, across].join("|"), known = this.#at.get(key);
    if (known) return known;
    const high = across < 1.5 ? 96 : 116, wide = Math.round(high * across), { spot, c } = this.#room(key, wide, high);
    c.fillStyle = paper;
    c.fillRect(0, 0, wide, high);
    if (band) { c.fillStyle = band; c.fillRect(0, high * 0.86, wide, high * 0.14); }
    c.font = `800 ${Math.round(high * 0.62)}px "Segoe UI", Inter, Arial, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    const m = c.measureText(text), k = Math.min(1, wide * 0.88 / m.width);
    c.translate(wide / 2, high * (band ? 0.46 : 0.51));
    c.scale(k, Math.min(1, k * 1.25));
    c.fillStyle = ink;
    c.fillText(text, 0, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    return spot;
  }
  flag(nation: string): Spot4 {
    const key = `flag ${nation}`, known = this.#at.get(key);
    if (known) return known;
    const { spot, print, c } = this.#room(key, 168, 116), img = new Image(), { dirty } = this;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 168, 116);
    img.onload = () => {
      c.drawImage(img, 0, 0, 168, 116);
      if (dirty === this.dirty) this.dirty.push(print);
    };
    img.src = flagFile(nation);
    return spot;
  }
  /** The big screen: where they are, above the flag of the country. */
  screen(text: string, nation: string): Spot4 {
    const key = `screen ${text}`, known = this.#at.get(key);
    if (known) return known;
    const { spot, print, c } = this.#room(key, 640, 360), img = new Image(), { dirty } = this, g = c.createLinearGradient(0, 0, 640, 360);
    g.addColorStop(0, "#12305c");
    g.addColorStop(1, "#0a1830");
    c.fillStyle = g;
    c.fillRect(0, 0, 640, 360);
    c.fillStyle = "#d8322c";
    c.fillRect(0, 336, 640, 24);
    c.fillStyle = "#fff";
    c.textAlign = "center";
    c.font = '800 88px "Segoe UI", Inter, Arial, sans-serif';
    c.fillText(text, 320, 262, 580);
    img.onload = () => {
      c.drawImage(img, 254, 52, 132, 88);
      if (dirty === this.dirty) this.dirty.push(print);
    };
    img.src = flagFile(nation);
    return spot;
  }
}
export const SIGN = 14;
/** Boards and flags: `a` is the upper corner, `way` goes along the upper edge. */
export class Signs extends Rows {
  constructor() { super(SIGN); }
  board(a: Vec, b: Vec, high: number, spot: Spot4, glow = 0): void { this.add(...a, b[0] - a[0], b[1] - a[1], b[2] - a[2], high, ...spot, -1, 0, glow); }
  /** It hangs down when it is calm, and stands and beats in a gust. */
  flag(top: Vec, way: Vec, wind: number, long: number, high: number, spot: Spot4, seed: number): void { this.add(...top, way[0] * long, way[1] * long, way[2] * long, high, ...spot, Math.min(1, wind), seed, 0); }
}
export const SIGNS = (head: string, lights: string) => [`${head}layout(location=0) in vec2 pos; layout(location=1) in vec3 a; layout(location=2) in vec3 way; layout(location=3) in float high; layout(location=4) in vec4 spot; layout(location=5) in vec3 blow; uniform mat4 view; uniform float t; out vec3 p, n; out vec2 u; flat out float own;
void main(){ vec3 q = a, along = way; if (blow.x < 0.0) q += way * pos.x; else { float each = length(way) / 12.0, beat = 3.0 + 9.0 * blow.x; vec3 w = way / (each * 12.0); for (int k = 1; k <= int(pos.x * 12.0 + 0.5); k++) { float s = float(k) / 12.0, flap = sin(t * beat + blow.y - 6.9 * s) * (0.1 + 0.25 * blow.x) * s, up = -1.35 * pow(1.0 - blow.x, 1.6) + 0.35 * flap, side = 0.9 * flap; along = vec3(cos(up) * w.x - side * w.z, sin(up), cos(up) * w.z + side * w.x); q += each * along; } }
q.y -= high * pos.y; p = q; n = normalize(cross(vec3(0.0, 1.0, 0.0), along)); u = spot.xy + spot.zw * pos; own = blow.z; gl_Position = view * vec4(q, 1.0); }`,
`${head}${lights} in vec3 p, n; in vec2 u; flat in float own; uniform sampler2D sheet; out vec4 o; void main(){ vec3 m = dot(n, eye - p) < 0.0 ? -n : n, c = texture(sheet, u).rgb; o = done(misty(mix(lit(c, m, p), c * 1.05, own), p)); }`];

export const FAN = 10;
/** A small person: three numbers for the place, three for which way it faces, and what it belongs to. */
export function fan(near: boolean): number[] {
  const out: number[] = [], [around, along] = near ? [10, 7] : [6, 3];
  type P = [x: number, y: number, z: number];
  const skin = (at: (g: number, t: number) => [P, P], part: number, a = around, b = along) => {
    const p = (i: number, j: number) => { const [q, n] = at(2 * Math.PI * i / a, j / b); return [...q, ...n, part]; };
    for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) out.push(...p(i, j), ...p(i, j + 1), ...p(i + 1, j + 1), ...p(i, j), ...p(i + 1, j + 1), ...p(i + 1, j));
  };
  const ball = ([x, y, z]: P, [a, b, c]: P, part: number) => skin((g, t) => { const h = (t - 0.5) * Math.PI, n: P = [Math.cos(h) * Math.sin(g), Math.sin(h), Math.cos(h) * Math.cos(g)]; return [[x + a * n[0], y + b * n[1], z + c * n[2]], [n[0] / a * 0.1, n[1] / b * 0.1, n[2] / c * 0.1]]; }, part);
  /** Upright, with round ends; `r` at the bottom and the top. */
  const post = (x: number, z: number, from: number, to: number, r: [number, number], flat: number, part: number) => skin((g, t) => { const e = Math.min(Math.min(t, 1 - t) / 0.22, 1), w = (r[0] + (r[1] - r[0]) * t) * Math.sqrt(1 - (1 - e) ** 2); return [[x + w * Math.sin(g), from + (to - from) * t, z + w * flat * Math.cos(g)], [Math.sin(g), t < 0.2 ? -0.6 : t > 0.8 ? 0.8 : 0, Math.cos(g)]]; }, part);
  for (const w of [-1, 1]) { post(0.1 * w, 0, 0.02, 0.8, [0.09, 0.11], 1, 0); if (near) ball([0.1 * w, 0.06, 0.05], [0.075, 0.06, 0.13], 0); }
  post(0, 0, 0.62, 1.36, [0.24, 0.19], 0.8, 1);
  for (const [i, w] of [-1, 1].entries()) { post(0.255 * w, 0.02, 0.82, 1.3, [0.058, 0.075], 1, 6 + i); if (near) ball([0.262 * w, 0.8, 0.03], [0.062, 0.07, 0.062], 8 + i); }
  ball([0, 1.52, 0.01], [0.142, 0.155, 0.145], 2);
  ball([0, 1.36, 0.015], [0.125, 0.06, 0.115], 3);
  ball([0, 1.595, -0.008], [0.157, 0.118, 0.158], 4);
  if (near) {
    ball([0, 1.735, -0.01], [0.045, 0.045, 0.045], 5);
    for (const w of [-1, 1]) ball([0.052 * w, 1.52, 0.146], [0.014, 0.021, 0.012], 10);
    ball([0, 1.487, 0.158], [0.02, 0.018, 0.02], 2);
  }
  return out;
}
/** They jump and throw up their arms as loud as it is; nobody stands right in front of the camera (`aim`: where it looks, and how far that is). */
export const FANS = (head: string, lights: string) => [`${head}layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in float part; layout(location=4) in vec3 at; layout(location=5) in float seed; layout(location=6) in vec3 coat; layout(location=7) in vec3 look; uniform mat4 view; uniform vec3 from; uniform vec4 aim; uniform float t, loud; out vec3 p, n, c;
float roll(float k){ return fract(sin(seed * 12.9898 + k * 78.233) * 43758.5453); }
vec3 pick(vec3 a, vec3 b, vec3 c_, vec3 d, float k){ return k < 0.25 ? a : k < 0.5 ? b : k < 0.75 ? c_ : d; }
void main(){ vec3 q = pos, m = nor; float go = loud * look.z, mood = 0.5 + 0.5 * sin(t * (0.5 + 0.6 * roll(1.0)) + 40.0 * roll(2.0)), up = go * smoothstep(0.35, 0.8, mood * (0.55 + 0.75 * roll(3.0)));
bool left = part == 6.0 || part == 8.0, right = part == 7.0 || part == 9.0; if (left || right) { float s = left ? -1.0 : 1.0, a = s * (0.12 + 2.55 * up * (0.75 + 0.25 * roll(left ? 4.0 : 5.0)) + 0.22 * up * sin(t * 8.0 + 30.0 * roll(6.0))), k = cos(a), w = sin(a); vec3 o = vec3(0.225 * s, 1.24, 0.0); q -= o; q = vec3(k * q.x - w * q.y, w * q.x + k * q.y, q.z + 0.28 * (1.0 - up) * (1.24 - pos.y)) + o; m = vec3(k * m.x - w * m.y, w * m.x + k * m.y, m.z); }
float tall = 0.93 + 0.16 * roll(7.0), wide = 0.94 + 0.2 * roll(8.0), hop = abs(sin(t * (4.2 + 1.6 * roll(9.0)) + 20.0 * roll(10.0))) * 0.17 * up, sway = 0.03 * sin(t * 1.3 + 30.0 * roll(11.0)) * look.z; q.x += sway * q.y;
q *= vec3(wide, tall, wide); vec2 f = normalize(look.xy); p = at + vec3(q.x * f.y + q.z * f.x, q.y + hop, -q.x * f.x + q.z * f.y); n = vec3(m.x * f.y + m.z * f.x, m.y, -m.x * f.x + m.z * f.y);
bool bare = roll(12.0) < 0.16; vec3 hat = pick(vec3(0.75, 0.2, 0.17), vec3(0.16, 0.35, 0.62), vec3(0.93, 0.93, 0.95), vec3(0.16, 0.19, 0.25), roll(13.0));
c = part == 0.0 ? pick(vec3(0.15, 0.18, 0.24), vec3(0.2, 0.22, 0.27), vec3(0.24, 0.27, 0.36), vec3(0.12, 0.13, 0.17), roll(14.0)) : part == 1.0 || left && part < 8.0 || right && part < 8.0 ? coat : part == 2.0 ? pick(vec3(0.89, 0.71, 0.6), vec3(0.93, 0.77, 0.66), vec3(0.8, 0.59, 0.46), vec3(0.57, 0.38, 0.27), roll(15.0)) : part == 3.0 ? pick(coat * 0.6, vec3(0.94), vec3(0.75, 0.2, 0.17), vec3(0.9, 0.7, 0.22), roll(16.0)) : part == 4.0 ? bare ? pick(vec3(0.3, 0.2, 0.15), vec3(0.55, 0.42, 0.28), vec3(0.16, 0.14, 0.13), vec3(0.78, 0.65, 0.42), roll(17.0)) : roll(18.0) < 0.35 ? mix(coat, vec3(1.0), 0.12) : hat : part == 5.0 ? vec3(0.95) : part == 10.0 ? vec3(0.08, 0.07, 0.09) : vec3(0.14, 0.16, 0.21);
if (part == 5.0 && (bare || roll(19.0) < 0.35)) p = at;
vec2 e = at.xz - from.xz; float k = dot(e, aim.xy); if (length(e) < 1.7 && abs(at.y - from.y) < 3.5 || aim.w > 0.5 && k > 0.0 && k < min(aim.z, 9.0) && abs(e.x * aim.y - e.y * aim.x) < 0.9 + 0.12 * k) p = vec3(0.0, -900.0, 0.0);
gl_Position = view * vec4(p, 1.0); }`,
`${head}${lights} in vec3 p, n, c; out vec4 o; void main(){ vec3 m = normalize(n); float e = 1.0 - max(dot(m, normalize(eye - p)), 0.0); o = done(misty(lit(c, m, p) + around * 0.13 * e * e, p)); }`];
