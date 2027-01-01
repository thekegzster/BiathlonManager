// How people are drawn close up: limbs and bodies that bend without a seam, heads with a face on
// them, and bibs with a printed number. draw.ts puts them on the screen, people.ts says where.
import { flagFile } from "../theme.ts";
import type { Vec } from "./course.ts";
import type { Color } from "./draw.ts";

/** Numbers in rows, one row for every thing that is drawn. */
export class Rows {
  data: Float32Array;
  count = 0;
  constructor(readonly each: number) { this.data = new Float32Array(64 * each); }
  add(...values: number[]): void {
    if ((this.count + 1) * this.each > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; }
    this.data.set(values, this.count++ * this.each);
  }
}
export const LIMB = 29, SKULL = 27;
/** `hat`: 0 for a hat, 1 for a band round the forehead. `glasses`: 0 without. */
export interface Face { skin: Color; hat: Color; trim: Color; hair: Color; lens: Color; band: boolean; glasses: number }
/** People waiting to be drawn: those close by with all their corners, the others with fewer. */
export class Figures {
  limbs = [new Rows(LIMB), new Rows(LIMB)];
  skulls = [new Rows(SKULL), new Rows(SKULL)];
  clear(): void { for (const r of [...this.limbs, ...this.skulls]) r.count = 0; }
  /** `cut`: how the suit is made, from 0 to 4; 5 for a boot and 6 for a glove. From `a` over the joint `m` to `b`, as thick as `r` says at each of them, and `calf` more in the middle of the second half. `out`: the side with the stripe. */
  limb(near: boolean, a: Vec, m: Vec, b: Vec, out: Vec, r: Vec, calf: number, color: Color, stripe: Color, end: Color, cut = 0): void {
    this.limbs[near ? 0 : 1].add(...a, ...m, ...b, ...out, ...out, ...r, calf, ...color, ...stripe, ...end, -1 - cut);
  }
  /** `waist` and `across` point to their right; `cell`: where the number is printed, -1 without one. */
  torso(near: boolean, a: Vec, m: Vec, b: Vec, waist: Vec, across: Vec, size: number, bib: Color | null, suit: Color, trim: Color, cell: number, cut = 0): void {
    this.limbs[near ? 0 : 1].add(...a, ...m, ...b, ...waist, ...across, -size, bib ? 1 : 0, cut, 0, ...bib ?? suit, ...suit, ...trim, cell);
  }
  skull(near: boolean, at: Vec, up: Vec, face: Vec, size: number, f: Face): void {
    this.skulls[near ? 0 : 1].add(...at, ...up, ...face, size, ...f.skin, ...f.hat, ...f.trim, ...f.hair, ...f.lens, f.band ? 1 : 0, f.glasses);
  }
}

/** Around and along, each from 0 to 1, as triangles. */
export function grid(around: number, along: number): number[] {
  const out: number[] = [], p = (i: number, j: number) => [i / around, j / along];
  for (let i = 0; i < around; i++) for (let j = 0; j < along; j++) out.push(...p(i, j), ...p(i, j + 1), ...p(i + 1, j + 1), ...p(i, j), ...p(i + 1, j + 1), ...p(i + 1, j));
  return out;
}
const SHAPE = `const float X[8] = float[8](0.114, 0.137, 0.131, 0.132, 0.155, 0.181, 0.16, 0.06), Z[8] = float[8](0.1, 0.118, 0.109, 0.108, 0.121, 0.122, 0.102, 0.06);
vec2 body(float t){ float k = t * 7.0, i = min(floor(k), 6.0), f = k - i; int n = int(i), a = max(n - 1, 0), b = min(n + 2, 7); vec4 w = vec4(((-0.5 * f + 1.0) * f - 0.5) * f, (1.5 * f - 2.5) * f * f + 1.0, ((-1.5 * f + 2.0) * f + 0.5) * f, (0.5 * f - 0.5) * f * f); return vec2(dot(w, vec4(X[a], X[n], X[n + 1], X[b])), dot(w, vec4(Z[a], Z[n], Z[n + 1], Z[b]))); }
vec3 at(vec2 q){ bool torso = r.x < 0.0; float t = q.y, s = t * 2.0 - 1.0, k = torso ? 0.7 : 0.3, h = sqrt(s * s + k * k), e = 0.5 * (h - sqrt(1.0 + k * k)) + 0.5;
vec3 c = m + (b - m) * (0.5 * s + e) + (a - m) * (e - 0.5 * s), d = normalize((b - m) * (0.5 + 0.5 * s / h) - (a - m) * (0.5 - 0.5 * s / h)), x = mix(u0, u1, t); x = normalize(x - d * dot(x, d)); vec3 z = cross(d, x);
vec2 w = torso ? body(t) * -r.x : vec2(t < 0.5 ? mix(r.x, r.y, smoothstep(0.0, 1.0, t * 2.0)) : mix(r.y, r.z, smoothstep(0.0, 1.0, s)) + r.w * sin(3.14159 * pow(max(s, 0.0), 0.75)));
float o = min(min(t, 1.0 - t) / 0.07, 1.0); w *= sqrt(1.0 - (1.0 - o) * (1.0 - o)); float g = q.x * 6.2831853; return c + x * cos(g) * w.x + z * sin(g) * w.y; }`;
export const LIMBS = (head: string, lights: string) => [`${head}layout(location=0) in vec2 pos; layout(location=1) in vec3 a; layout(location=2) in vec3 m; layout(location=3) in vec3 b; layout(location=4) in vec3 u0; layout(location=5) in vec3 u1; layout(location=6) in vec4 r; layout(location=7) in vec3 c1; layout(location=8) in vec3 c2; layout(location=9) in vec3 c3; layout(location=10) in float cell;
uniform mat4 view; out vec3 p, n, k1, k2, k3; out vec2 q; flat out float where, kind, cut; ${SHAPE}
void main(){ q = pos; vec2 s = vec2(pos.x, clamp(pos.y, 0.004, 0.996)); p = at(pos); n = normalize(cross(at(s + vec2(0.01, 0.0)) - at(s - vec2(0.01, 0.0)), at(s + vec2(0.0, 0.003)) - at(s - vec2(0.0, 0.003)))); k1 = c1; k2 = c2; k3 = c3; where = cell; kind = r.x < 0.0 ? 1.0 + r.y : 0.0; cut = r.x < 0.0 ? r.z : -1.0 - cell; gl_Position = view * vec4(p, 1.0); }`,
`${head}${lights} in vec3 p, n, k1, k2, k3; in vec2 q; flat in float where, kind, cut; uniform sampler2D numbers; out vec4 o;
float in_(float e, float x){ float w = max(fwidth(x), 0.0005); return smoothstep(e - w, e + w, x); }
void main(){ vec3 m = normalize(n), c = k1; float t = q.y;
if (kind < 0.5) { float d = min(q.x, 1.0 - q.x), v = 1.0;
  if (cut > 5.5) c = mix(k1, k2, (1.0 - in_(0.17, t)) * 0.85); // a glove with its cuff
  else if (cut > 4.5) { c = mix(k1, k2, max((1.0 - in_(0.1, t)), (1.0 - in_(0.05, abs(t - 0.56 - 0.25 * d))) * (1.0 - in_(0.36, d)))); c = mix(c, k3, in_(0.52, t) * in_(0.62, -normalize(n).y)); }
  else {
    // How far it is into the other colour: a stripe, a wedge to the ankle, one from the hip, bands below the knee, or the inner side
    if (cut < 0.5) v = d - 0.07; else if (cut < 1.5) v = d - 0.3 * smoothstep(0.2, 0.95, t); else if (cut < 2.5) v = d - 0.29 * (1.0 - smoothstep(0.0, 0.7, t)); else if (cut < 3.5) v = min(abs(t - 0.64 - 0.3 * d) - 0.045, abs(t - 0.78 - 0.3 * d) - 0.02); else v = 0.33 - d - 0.1 * sin(t * 5.0);
    c = mix(mix(k1, vec3(0.94), (1.0 - in_(0.018, v)) * 0.8), k2, 1.0 - in_(0.0, v)); c = mix(c, k3, in_(0.93, t));
    c *= 1.0 - 0.14 * (1.0 - in_(0.006, abs(t - 0.5 - 0.02 * sin(q.x * 12.6)))); }
  // It folds where it bends
  if (cut < 4.5) m = normalize(m + 0.07 * vec3(sin(t * 60.0 + q.x * 9.0), sin(t * 74.0 - q.x * 7.0), cos(t * 66.0 + q.x * 11.0)) * exp(-60.0 * (t - 0.5) * (t - 0.5))); }
else { float back = step(0.5, q.x), x = fract(q.x * 2.0) - 0.5, e = abs(x);
  if (kind > 1.5) { float arm = mix(0.43, 0.2, smoothstep(0.5, 0.84, t)), neck = (back > 0.5 ? 0.95 : 0.9) + 1.6 * x * x, on = (1.0 - in_(arm, e)) * in_(0.1, t) * (1.0 - in_(neck, t)); vec3 cloth = k1;
    cloth = mix(cloth, k2, in_(0.135, t) * (1.0 - in_(0.185, t))); cloth = mix(cloth, k3, in_(0.185, t) * (1.0 - in_(0.225, t))); cloth *= 1.0 - 0.16 * max(in_(arm - 0.022, e), max(1.0 - in_(0.115, t), in_(neck - 0.02, t)));
    if (where >= 0.0) { vec2 z = back > 0.5 ? vec2((x + 0.085) / 0.52 + 0.5, (t - 0.31) / 0.45) : vec2(x / 0.64 + 0.5, (t - 0.27) / 0.5); if (all(greaterThan(z, vec2(0.0))) && all(lessThan(z, vec2(1.0)))) { vec4 ink = texture(numbers, (vec2(mod(where, 8.0), floor(where / 8.0)) + vec2(z.x, 1.0 - z.y) * 0.98 + 0.01) / 8.0); cloth = mix(cloth, z.y > 0.655 ? ink.rgb : dot(k1, vec3(0.34)) > 0.55 ? vec3(0.035, 0.045, 0.08) : vec3(0.97), ink.a); } }
    c = mix(k2, cloth, on); }
  else c = mix(k1, k3, 1.0 - in_(0.075, abs(e - 0.5)));
  if (cut > 1.5 && cut < 2.5 || cut > 3.5) { float yoke = t - 0.86 + 0.5 * e; if (kind < 1.5 || in_(mix(0.43, 0.2, smoothstep(0.5, 0.84, t)), e) > 0.5) c = mix(c, k3, in_(0.0, yoke)); }
  // The cloth is not quite smooth
  m = normalize(m + 0.055 * vec3(sin(t * 34.0 + q.x * 19.0), 0.6 * sin(q.x * 44.0 - t * 21.0), cos(t * 27.0 - q.x * 25.0)) * (1.0 - smoothstep(0.35, 0.95, t))); }
float e = 1.0 - max(dot(m, normalize(eye - p)), 0.0); o = done(misty(lit(c, m, p) + around * 0.2 * e * e * e, p)); }`];

const HEAD_SHAPE = `float line(vec3 d){ return 0.05 + 0.33 * d.z; }
float lens(vec3 d){ float a = abs(atan(d.x, d.z)); return smoothstep(1.32, 1.12, a) * smoothstep(-0.14 + 0.09 * exp(-a * a * 40.0), -0.05 + 0.1 * exp(-a * a * 40.0), d.y) * smoothstep(0.36, 0.29, d.y) * more.y; }
vec3 at(vec2 q){ float g = q.x * 6.2831853, h = (q.y - 0.5) * 3.14159265; vec3 d = vec3(cos(h) * sin(g), sin(h), cos(h) * cos(g)), k = d * vec3(0.9, 1.02, 0.97); k.x *= 1.0 - 0.2 * smoothstep(-0.1, -1.0, d.y); k.z += 0.07 * smoothstep(-0.2, -0.75, d.y) * step(0.0, d.z) * d.z;
float over = smoothstep(line(d) - 0.03, line(d) + 0.05, d.y); k += d * (0.075 * over + 0.03 * smoothstep(0.5, 1.0, d.y) * over + 0.1 * lens(d) + 0.035 * smoothstep(0.1, -0.3, d.z) * (1.0 - over) * smoothstep(-0.62, -0.4, d.y)); vec3 y = up, z = normalize(face - up * dot(face, up)), x = cross(y, z); return mid + (x * k.x + y * k.y + z * k.z) * size; }`;
export const SKULLS = (head: string, lights: string) => [`${head}layout(location=0) in vec2 pos; layout(location=1) in vec3 mid; layout(location=2) in vec3 up; layout(location=3) in vec3 face; layout(location=4) in float size; layout(location=5) in vec3 skin; layout(location=6) in vec3 hat; layout(location=7) in vec3 trim; layout(location=8) in vec3 hair; layout(location=9) in vec3 glass; layout(location=10) in vec2 more;
uniform mat4 view; out vec3 p, n, k1, k2, k3, k4, k5, d; out vec2 what; ${HEAD_SHAPE}
void main(){ vec2 s = vec2(pos.x, clamp(pos.y, 0.01, 0.99)); float g = pos.x * 6.2831853, h = (pos.y - 0.5) * 3.14159265; d = vec3(cos(h) * sin(g), sin(h), cos(h) * cos(g)); p = at(pos); n = normalize(cross(at(s + vec2(0.006, 0.0)) - at(s - vec2(0.006, 0.0)), at(s + vec2(0.0, 0.008)) - at(s - vec2(0.0, 0.008)))); k1 = skin; k2 = hat; k3 = trim; k4 = hair; k5 = glass; what = more; gl_Position = view * vec4(p, 1.0); }`,
`${head}${lights} in vec3 p, n, k1, k2, k3, k4, k5, d; in vec2 what; out vec4 o;
float in_(float e, float x){ float w = max(fwidth(x), 0.002); return smoothstep(e - w, e + w, x); }
void main(){ vec3 m = normalize(n), q = normalize(d), c = k1; float ax = abs(q.x), l = q.y - 0.05 - 0.33 * q.z, a = abs(atan(q.x, q.z)), front = step(0.0, q.z);
c = mix(c, vec3(0.93, 0.5, 0.45), 0.4 * front * smoothstep(0.24, 0.02, length(vec2(ax - 0.46, q.y + 0.3))));
float smile = abs(q.y + 0.55 - 1.1 * q.x * q.x); c = mix(c, vec3(0.5, 0.2, 0.19), front * (1.0 - in_(0.03, smile)) * (1.0 - in_(0.2, ax)));
if (what.y < 0.5) { float eye_ = length(vec2((ax - 0.33) / 0.075, (q.y - 0.02) / 0.12)); c = mix(c, vec3(0.09, 0.08, 0.1), front * (1.0 - in_(1.0, eye_))); c = mix(c, vec3(1.0), front * (1.0 - in_(0.28, length(vec2((ax - 0.33) / 0.075 + 0.3, (q.y - 0.02) / 0.12 - 0.35))))); c = mix(c, k4, front * (1.0 - in_(0.022, abs(q.y - 0.2 + 0.5 * (ax - 0.33) * (ax - 0.33)))) * (1.0 - in_(0.13, abs(ax - 0.33)))); }
c = mix(c, k4, in_(0.12, -q.z + 0.1 * step(0.0, q.y)) * in_(-0.62, q.y));
float over = in_(0.0, l); vec3 top = what.x > 0.5 ? mix(k3, k4, in_(0.3, l)) : mix(k3, k2, in_(0.17, l)); if (what.x > 0.5) top = mix(top, k2, in_(0.1, l) * (1.0 - in_(0.2, l))); c = mix(c, top, over);
float shine = 0.0; if (what.y > 0.5) { float low = -0.1 + 0.1 * exp(-a * a * 40.0), g = (1.0 - in_(1.22, a)) * in_(low, q.y) * (1.0 - in_(0.325, q.y)), rim = max(in_(0.265, q.y), in_(1.13, a)); vec3 v = mix(k5, k5 * 0.4 + 0.12, smoothstep(0.25, -0.1, q.y)); v = mix(v, v + 0.32, smoothstep(0.05, 0.0, abs(q.x * 0.8 + q.y - 0.52 * sign(q.x) * 0.0 - 0.36))); c = mix(c, mix(v, k3, rim), g); shine = g * (1.0 - rim);
c = mix(c, vec3(0.09, 0.1, 0.12), (1.0 - in_(0.035, abs(q.y - 0.14))) * in_(1.22, a) * (1.0 - in_(1.75, a)) * (1.0 - over)); }
vec3 v = normalize(eye - p); float e = 1.0 - max(dot(m, v), 0.0); o = done(misty(lit(c, m, p) + around * 0.2 * e * e * e + shine * (0.7 * direct * pow(max(dot(m, normalize(sun + v)), 0.0), 50.0) + 0.3 * haze * e * e), p)); }`];

/** Something new on a sheet, and where. */
export interface Print { x: number; y: number; canvas: HTMLCanvasElement }
const CELL = 256, ACROSS = 8;
/** What is on the bibs, a flag above a number, next to each other in one picture; the ones nobody has worn for longest make room. */
export class Prints {
  #at = new Map<string, number>();
  #used = new Float64Array(ACROSS * ACROSS);
  #turn = 1;
  readonly size = CELL * ACROSS;
  dirty: Print[] = [];
  /** Another picture begins. */
  next(): void { this.#turn++; }
  /** Where a bib is; -1 when there is no room. */
  cell(value: number, nation: string): number {
    const key = `${value} ${nation}`;
    let i = this.#at.get(key) ?? -1;
    if (i < 0) {
      i = this.#used.indexOf(Math.min(...this.#used));
      if (this.#used[i] === this.#turn) return -1;
      for (const [k, v] of this.#at) if (v === i) this.#at.delete(k);
      this.#at.set(key, i);
      this.#print(String(value), nation, i, key);
    }
    this.#used[i] = this.#turn;
    return i;
  }
  #print(text: string, nation: string, i: number, key: string): void {
    const canvas = document.createElement("canvas"), c = canvas.getContext("2d")!;
    canvas.width = canvas.height = CELL;
    c.font = '800 232px "Segoe UI", Inter, Arial, sans-serif';
    c.textAlign = "center";
    c.textBaseline = "alphabetic";
    const m = c.measureText(text), wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, high = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, k = Math.min(0.98, 216 / wide), print = { x: (i % ACROSS) * CELL, y: Math.floor(i / ACROSS) * CELL, canvas };
    // The flag above, and below it as high as there is room, narrower when there are three
    const img = new Image();
    img.onload = () => {
      const k = Math.min(108 / img.naturalWidth, 70 / img.naturalHeight), [w, h] = [img.naturalWidth * k, img.naturalHeight * k];
      c.resetTransform();
      c.drawImage(img, (CELL - w) / 2, 46 - h / 2, w, h);
      if (this.#at.get(key) === i) this.dirty.push(print);
    };
    if (nation) img.src = flagFile(nation);
    c.translate(CELL / 2, 172);
    c.scale(k, 146 / high);
    c.fillStyle = "#000";
    c.fillText(text, (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    this.dirty.push(print);
  }
}
