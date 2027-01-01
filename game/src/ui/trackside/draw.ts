// Puts the world on the screen with WebGL: ground with colours, trees by the thousand, and
// everything else (people, skis, boards, targets) made of rounded sticks and boxes.
import { scatter } from "../stage.ts";
import type { Vec } from "./course.ts";
import { type Figures, grid, LIMB, LIMBS, type Print, Prints, SKULL, SKULLS } from "./figure.ts";
import { PEAKS } from "./peaks.ts";
import { FAN, fan, FANS, Posters, SIGN, SIGNS } from "./stadium.ts";

export type Color = [number, number, number];
export const hex = (c: string): Color => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as Color;
export const mixed = (a: Color, b: Color, k: number): Color => a.map((x, i) => x + (b[i] - x) * k) as Color;

/** How many numbers make one stick or box, and one speck of snow. */
const EACH = 13, SPECK = 6;
/** Sticks and boxes from one point to another. */
export class Shapes {
  data = new Float32Array(1024 * EACH);
  count = 0;
  /** `wide`, `high`: half the size across; `end`: how thick the far end is next to the near one. */
  add(a: Vec, b: Vec, wide: number, high: number, color: Color, end = 1): void {
    if ((this.count + 1) * EACH > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; }
    this.data.set([...a, ...b, wide, high, ...color, 1, end], this.count++ * EACH);
  }
}
/** Snow in the air behind the skis, and breath. */
export class Specks {
  data = new Float32Array(900 * SPECK);
  count = 0;
  /** `size` in metres. */
  add([x, y, z]: Vec, size: number, alpha: number): void {
    if (this.count < 900) this.data.set([x, y, z, size, alpha, 0], this.count++ * SPECK);
  }
}
interface Mesh { array: WebGLVertexArrayObject; buffers: WebGLBuffer[]; count: number }
interface Many extends Mesh { buffer: WebGLBuffer; amount: number; each: number }
/** Things that are drawn many times: what one of them is made of, and what is different about each. */
const PARTS: Record<"tree" | "shape" | "limb" | "skull" | "fan" | "sign", { corner: [number, number][]; own: [number, number][]; each: number }> = {
  tree: { corner: [[0, 3], [1, 3], [2, 1]], own: [[4, 4], [5, 1]], each: 5 }, shape: { corner: [[0, 3], [1, 3]], own: [[4, 3], [5, 3], [6, 2], [7, 4], [8, 1]], each: EACH },
  limb: { corner: [[0, 2]], own: [[1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 4], [7, 3], [8, 3], [9, 3], [10, 1]], each: LIMB }, skull: { corner: [[0, 2]], own: [[1, 3], [2, 3], [3, 3], [4, 1], [5, 3], [6, 3], [7, 3], [8, 3], [9, 3], [10, 2]], each: SKULL },
  fan: { corner: [[0, 3], [1, 3], [2, 1]], own: [[4, 3], [5, 1], [6, 3], [7, 3]], each: FAN }, sign: { corner: [[0, 2]], own: [[1, 3], [2, 3], [3, 1], [4, 4], [5, 3]], each: SIGN },
};
type Form = "tree" | "farTree" | "stick" | "fine" | "disc" | "box" | "limb" | "farLimb" | "skull" | "farSkull" | "fan" | "farFan" | "sign";

export interface Light {
  sun: Vec;
  /** How bright the sun and the rest of the sky are. */
  direct: Color;
  around: Color;
  haze: Color;
  zenith: Color;
  /** Metres until everything is lost in the haze. */
  far: number;
  /** How dark a shadow is, from 0 to 1. */
  shadow: number;
  /** How high the mountains stand behind the woods, and which ones. */
  peaks: number;
  seed: number;
  clouds: number;
  /** 1 where only the lamps give light. */
  night: number;
  /** 1: the mountains stand up like walls. */
  walls: number;
  /** Northern lights: 0 for none. */
  polar: number;
  /** 1 in summer: little snow up there. */
  bare: number;
}
/** Where the light of the lamps falls, seen from above. */
export interface Glow { map: WebGLTexture; box: [x: number, z: number, wide: number, deep: number] }
export interface Camera { eye: Vec; to: Vec; /** Degrees from top to bottom. */ zoom: number; /** Moves what it looks at to the right, up to 1 at the edge. */ shift?: number }

/** Dots across the picture the sun takes. */
const SHADE = 2048;
/** How deep the world is; what is left is for the mountains and the sky. */
const NEARER = 0.9995;
const HEAD = "#version 300 es\nprecision highp float; precision highp sampler2DShadow;\n";
const NOISE = `float dice(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + vec2(1, 1)), f.x), f.y); }`;
const LIGHTS = `uniform vec3 sun, direct, around, haze, eye; uniform float far, dark_, night; uniform vec4 glowBox; uniform mat4 sunView; uniform sampler2DShadow shade; uniform sampler2D glow;
float open(vec3 p, vec3 n){ vec3 q = (sunView * vec4(p + n * 0.07, 1.0)).xyz * 0.5 + 0.5; vec2 e = abs(q.xy - 0.5) * 2.0; float edge = smoothstep(0.8, 1.0, max(e.x, e.y)); if (edge >= 1.0 || q.z >= 1.0) return 1.0;
const float w = 0.00062; float a = texture(shade, vec3(q.xy + vec2(-w, -w), q.z)) + texture(shade, vec3(q.xy + vec2(w, -w), q.z)) + texture(shade, vec3(q.xy + vec2(-w, w), q.z)) + texture(shade, vec3(q.xy + vec2(w, w), q.z));
// Right in the light or in the shade four of them are enough
if (a > 0.001 && a < 3.999) a = (a + texture(shade, q) + texture(shade, vec3(q.xy + vec2(w, 0.0), q.z)) + texture(shade, vec3(q.xy - vec2(w, 0.0), q.z)) + texture(shade, vec3(q.xy + vec2(0.0, w), q.z)) + texture(shade, vec3(q.xy - vec2(0.0, w), q.z))) / 9.0; else a *= 0.25; return mix(a, 1.0, edge); }
vec3 lit(vec3 c, vec3 n, vec3 p){ float d = max(dot(n, sun), 0.0), o = mix(1.0, d > 0.0 ? open(p, n) : 0.0, dark_), g = night > 0.0 ? texture(glow, (p.xz - glowBox.xy) / glowBox.zw).r : 1.0; float h = 0.5 + 0.5 * n.y; return c * (mix(around * 0.5 + direct * 0.2, around, h * h * (3.0 - 2.0 * h)) * (0.78 + 0.22 * o) * mix(1.0, 0.45 + 0.75 * g, night) + direct * d * o * g); }
vec3 misty(vec3 c, vec3 p){ float d = length(p - eye) / far; vec3 to = normalize(p - eye); return mix(c, haze + (1.0 - night) * direct * 0.14 * pow(max(dot(to, sun), 0.0), 6.0), 1.0 - exp(-d * d * 1.6)); }
// What is very bright gets soft instead of white, and a grain nobody sees keeps the dusk free of stripes
vec4 done(vec3 c){ c = max(mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.12), 0.0); c = mix(c, 0.74 + 0.26 * (1.0 - exp((0.74 - c) / 0.26)), step(0.74, c)); c = mix(c, c * c * (3.0 - 2.0 * c), 0.34); return vec4(c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 1.0); }`;
const NOTHING = `${HEAD}void main(){}`;
const GROUND = [`${HEAD}layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec3 col; layout(location=3) in vec2 groomed; uniform mat4 view; out vec3 p, n, c; out vec2 g;
void main(){ p = pos; n = nor; c = col; g = groomed; gl_Position = view * vec4(pos, 1.0); }`,
// Wind-blown snow beside the track; on it the grooves of the groomer and the marks of everybody's skates
`${HEAD}${LIGHTS}${NOISE} in vec3 p, n, c; in vec2 g; out vec4 o; uniform float snowy; uniform vec4 blow;
// The groove of an edge, with the snow it has pushed out beside it
float mark(vec2 q, float lean, float shift, float every){ float s = q.y / every + q.x * lean + shift, i = floor(s), x = (fract(s) - 0.5) * sign(lean) * every; float a = x / 0.07, b = (x - 0.13) / 0.08; return (exp(-a * a) - 0.75 * exp(-b * b)) * step(0.25, dice(vec2(i, shift * 9.0))) * smoothstep(0.0, 0.4, 1.0 - abs(q.x - (dice(vec2(i, 3.0)) - 0.5) * 5.2) / 0.8); }
void main(){ float away = length(p - eye), near = clamp(1.0 - away / 45.0, 0.0, 1.0); vec3 m = normalize(n), k = c;
if (g.y == 0.0) { float a = noise(p.xz * 0.21) + 0.5 * noise(p.xz * 0.6), b = noise(p.xz * 0.21 + vec2(0.13, 0.0)) + 0.5 * noise(p.xz * 0.6 + vec2(0.35, 0.0)), d = noise(p.xz * 0.21 + vec2(0.0, 0.13)) + 0.5 * noise(p.xz * 0.6 + vec2(0.0, 0.35)); m = normalize(m + vec3(a - b, 0.0, a - d) * 0.45); if (away < 160.0) { float e = 0.09, q = noise(p.xz * vec2(2.6, 1.7)); m = normalize(m + vec3(q - noise((p.xz + vec2(e, 0.0)) * vec2(2.6, 1.7)), 0.0, q - noise((p.xz + vec2(0.0, e)) * vec2(2.6, 1.7))) * 0.62 * smoothstep(160.0, 20.0, away)); } k *= 0.965 + 0.05 * a; }
else if (snowy > 0.0) { float w = smoothstep(4.0, 3.3, abs(g.x)), seen = smoothstep(80.0, 8.0, away), fine = 1.0 - smoothstep(0.35, 1.3, fwidth(g.x * 130.0)), worn = smoothstep(0.25, 0.75, noise(vec2(g.x * 0.9 + 3.0, g.y * 0.07))) * smoothstep(3.9, 2.6, abs(g.x));
  vec3 across = dFdx(p) * dFdx(g.x) + dFdy(p) * dFdy(g.x); across /= max(length(across), 1e-6);
  // Groomed like corduroy where nobody has been, soft and grey where everybody skis
  float v = 0.0, loose = 0.0; if (seen > 0.0) { v = mark(g, 1.05, 0.1, 3.1) + mark(g, -1.05, 0.6, 3.1) + mark(g, 0.9, 0.37, 3.1) + mark(g, -0.9, 0.83, 3.1) + 0.7 * (mark(g, 1.3, 0.21, 2.3) + mark(g, -1.3, 0.47, 2.3)); if (worn > 0.0) loose = noise(g * vec2(6.0, 4.5)) + 0.6 * noise(g * vec2(15.0, 12.0)) - 0.8; }
  m = normalize(m + across * (0.2 * cos(g.x * 130.0) * fine * (1.0 - 0.85 * worn) + 0.16 * loose * worn * seen)); k *= 1.0 - 0.035 * fine * (1.0 - worn) * (0.5 + 0.5 * sin(g.x * 130.0)); k *= 0.97 + 0.05 * noise(vec2(g.x * 1.6, g.y * 0.35)) - 0.03 * worn + 0.03 * loose * worn * seen; k *= 1.0 - vec3(0.13, 0.105, 0.07) * w * clamp(v, -0.6, 1.0) * seen; }
else k *= 0.96 + 0.07 * noise(p.xz * 9.0) * near;
vec3 r = lit(k, m, p); if (snowy > 0.0) { vec2 u = p.xz * 46.0; float t = dice(floor(u)), w = pow(0.5 + 0.5 * sin(t * 9000.0 + dot(p - eye, vec3(2.3, 0.0, 1.7))), 10.0); if (t > 0.9945 && near > 0.0) r += direct * near * smoothstep(2.0, 7.0, away) * smoothstep(0.5, 0.15, length(fract(u) - 0.5)) * (0.15 + 2.6 * w) * open(p, m); }
// Loose snow runs over the ground in a gust
if (blow.w > 0.01 && snowy > 0.0 && away < 90.0) { vec2 q = vec2(dot(p.xz, blow.xy), dot(p.xz, vec2(-blow.y, blow.x))); float s = noise(vec2(q.x * 0.2 - blow.z, q.y * 1.7 + 2.5 * noise(q * vec2(0.07, 0.2)))) * (0.5 + noise(vec2(q.x * 0.05 - 0.4 * blow.z, q.y * 0.12))); r = mix(r, lit(vec3(1.02), vec3(0.0, 1.0, 0.0), p) * 1.06, smoothstep(0.55, 1.05, s) * blow.w * 0.6 * smoothstep(90.0, 30.0, away)); }
o = done(misty(r, p)); }`];
/** `close`: with ragged boughs. Further away nobody sees them, and without them the painter can skip what is hidden. */
const woods = (close: boolean) => [`${HEAD}layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in float white; layout(location=4) in vec4 at; layout(location=5) in float seed; uniform mat4 view; uniform vec3 dark, light; out vec3 p, n, c; out float f, y, edge;
void main(){ float a = seed * 6.28, s = sin(a), k = cos(a), w = at.w * (0.8 + 0.4 * fract(seed * 7.0)), kind = fract(seed * 31.0); vec3 b = pos;
// Slender ones with hanging boughs, and pines with a bare trunk below a round crown
if (kind < 0.34) { b.xz *= 0.76; if (white > 0.0) b.y -= 0.42 * length(pos.xz); } else if (kind > 0.8) { if (white < 0.0) b.y *= 2.6; else b = vec3(pos.x * mix(0.72, 1.7, pos.y), 0.38 + 0.6 * pos.y, pos.z * mix(0.72, 1.7, pos.y)); }
b.x += 0.07 * (fract(seed * 17.0) - 0.5) * pos.y; mat3 turn = mat3(k, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, k); p = at.xyz + turn * (b * vec3(w, at.w, w)); n = turn * nor; y = pos.y; edge = white;
c = white < 0.0 ? mix(vec3(0.25, 0.19, 0.16), vec3(0.42, 0.27, 0.19), step(0.8, kind)) : mix(dark, light, fract(seed * 13.0)); f = white < 0.0 ? 0.0 : white * (0.66 + 0.5 * fract(seed * 5.0)); gl_Position = view * vec4(p, 1.0); }`,
`${HEAD}${LIGHTS}${NOISE} in vec3 p, n, c; in float f, y, edge; uniform vec3 frost; uniform float load; out vec4 o; void main(){ ${close ? "float near = smoothstep(75.0, 20.0, length(p - eye)), twig = near > 0.0 && edge > 0.0 ? noise(vec2(atan(n.x, n.z) * 38.0, p.y * 5.0 + edge * 9.0)) : 0.5; if (edge > 0.0 && edge < 0.09 + 0.24 * (twig - 0.35) * near) discard;" : "const float near = 0.0, twig = 0.5;"} float r = noise(vec2(p.x + p.z, p.y) * 3.1) - 0.5 + 0.55 * near * (twig - 0.5), s = smoothstep(0.4, 0.54, f + 0.3 * r + load * step(0.001, f)); vec3 k = mix(c * (0.62 + 0.8 * f + 0.5 * r) * (0.78 + 0.3 * y), frost * (0.93 + 0.14 * r), s); o = done(misty(lit(k, normalize(n), p), p)); }`];
const SHAPES = [`${HEAD}layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=4) in vec3 a; layout(location=5) in vec3 b; layout(location=6) in vec2 size; layout(location=7) in vec4 col; layout(location=8) in float thin; uniform mat4 view; uniform float round; out vec3 p, n; out vec4 c;
void main(){ vec3 d = b - a; float l = max(length(d), 0.0001); d /= l; vec3 x = abs(d.y) > 0.995 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), d)), y = cross(d, x);
float k = clamp(pos.z, 0.0, 1.0); vec2 z = size * mix(1.0, thin, k); float ends = max(round, 0.0) * min(z.x, z.y); p = mix(a, b, k) + d * (pos.z < 0.0 ? pos.z : max(0.0, pos.z - 1.0)) * ends + x * pos.x * z.x + y * pos.y * z.y;
n = normalize(x * nor.x / max(z.x, 0.001) + y * nor.y / max(z.y, 0.001) + d * nor.z / max(ends, 0.001) ); if (round == 0.0) n = x * nor.x + y * nor.y + d * nor.z; if (round < 0.0) n = k < 0.5 ? -d : d; c = col; gl_Position = view * vec4(p, 1.0); }`,
// A little light around the edges lifts people off the snow and the woods
`${HEAD}${LIGHTS} in vec3 p, n; in vec4 c; uniform float round; out vec4 o; void main(){ vec3 m = normalize(n); float e = 1.0 - max(dot(m, normalize(eye - p)), 0.0); o = done(misty(lit(c.rgb, m, p) + max(round, 0.0) * around * 0.24 * e * e, p)); }`];
const SKY = [`${HEAD}out vec2 q; void main(){ q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(q, 1.0, 1.0); }`,
`${HEAD}${NOISE} in vec2 q; out vec4 o; uniform vec3 haze, zenith, ahead, right, up, sun, direct; uniform float seed, clouds, night, polar, t;
void main(){ vec3 d = normalize(ahead + right * q.x + up * q.y); float h = clamp(d.y * 2.4, 0.0, 1.0); vec3 c = mix(haze, zenith, pow(h, 0.62)); float s = max(dot(d, sun), 0.0);
if (d.y > 0.0) { vec2 u = d.xz / (d.y + 0.34) * 2.4 + seed; mat2 m = mat2(0.8, 0.6, -0.6, 0.8); float b = 0.0, k = 0.5; for (int i = 0; i < 5; i++) { b += k * noise(u); u = m * u * 2.07 + 3.1; k *= 0.5; } c = mix(c, mix(vec3(0.97), haze, 0.35), smoothstep(0.44, 0.78, b) * clouds * smoothstep(0.03, 0.3, d.y)); }
if (night > 0.6 && d.y > 0.0) { vec2 u = vec2(atan(d.z, d.x) * 210.0, d.y * 240.0), i = floor(u); float t = dice(i); c += step(0.99, t) * smoothstep(0.42, 0.05, length(fract(u) - 0.5)) * (0.08 + 0.6 * pow(fract(t * 911.0), 3.0)) * smoothstep(0.05, 0.3, d.y); }
if (polar > 0.0 && d.y > 0.0) { vec2 u = d.xz / (d.y + 0.3); float w = 0.0, bend = 1.3 * noise(u * 0.8 + vec2(t * 0.02, seed)) + 0.35 * noise(u * 2.3 - vec2(0.0, t * 0.035)); for (int i = 0; i < 2; i++) { float n = 1.0 - abs(2.0 * noise(vec2(u.x * 0.45 + bend + float(i) * 7.3, u.y * 1.25 + bend * 0.8 + seed)) - 1.0); w += pow(n, 7.0) * (i == 0 ? 1.0 : 0.55); }
float rays = 0.55 + 0.45 * noise(vec2((u.x - 0.6 * u.y) * 13.0 + bend * 5.0, t * 0.16)), g = w * rays * smoothstep(0.03, 0.2, d.y) * smoothstep(0.95, 0.3, d.y) * polar; c += g * mix(vec3(0.1, 0.62, 0.36), vec3(0.36, 0.2, 0.6), smoothstep(0.22, 0.62, d.y)) * 0.75; }
c += (1.0 - night) * direct * (0.2 * pow(s, 10.0) + 0.7 * pow(s, 900.0));
o = vec4(mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 1.1), 1.0); }`];
const DOTS = [`${HEAD}layout(location=0) in vec4 at; layout(location=1) in vec2 more; uniform mat4 view; uniform float tall; out float a; void main(){ gl_Position = view * vec4(at.xyz, 1.0); gl_PointSize = clamp(at.w * tall / gl_Position.w, 1.0, 220.0); a = more.x; }`,
`${HEAD}in float a; uniform vec3 tint; out vec4 o; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; o = vec4(tint, a * smoothstep(1.0, 0.15, r)); }`];
// Flakes fill a block of air that goes with the camera
const FLAKES = [`${HEAD}layout(location=0) in vec4 at; uniform mat4 view; uniform float tall, t, gone; uniform vec3 eye; out float a; void main(){ vec3 b = vec3(34.0, 20.0, 34.0), v = at.xyz + vec3(gone * (0.8 + 0.4 * at.w) + 0.4 * sin(t * 0.9 + at.w * 40.0), -t * (1.3 + 0.7 * at.w), 0.4 * gone + 0.4 * cos(t * 0.7 + at.w * 60.0)) / b, p = eye + (fract(v - eye / b) - 0.5) * b; gl_Position = view * vec4(p, 1.0); float w = gl_Position.w; gl_PointSize = clamp((0.032 + 0.036 * at.w) * tall / w, 1.0, 17.0); a = smoothstep(0.6, 2.0, w) * smoothstep(19.0, 9.0, w); }`,
`${HEAD}in float a; uniform vec3 tint; out vec4 o; void main(){ o = vec4(tint, 0.85 * a * smoothstep(1.0, 0.3, length(gl_PointCoord - 0.5) * 2.0)); }`];

export type Matrix = Float32Array;
/** Where a point is on the screen, from 0 to 1, and how far away; null behind the camera. */
export function project(m: Matrix, [x, y, z]: Vec): { x: number; y: number; away: number } | null {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return w <= 0.3 ? null : { x: 0.5 + 0.5 * (m[0] * x + m[4] * y + m[8] * z + m[12]) / w, y: 0.5 - 0.5 * (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, away: w };
}
const minus = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: Vec): Vec => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Painter {
  #gl: WebGL2RenderingContext;
  #ground: WebGLProgram;
  #trees: WebGLProgram;
  #farTrees: WebGLProgram;
  #shapes: WebGLProgram;
  #sky: WebGLProgram;
  #limbs: WebGLProgram;
  #skulls: WebGLProgram;
  #fans: WebGLProgram;
  #peaks: WebGLProgram;
  #signs: WebGLProgram;
  #cast: Record<"ground" | "trees" | "shapes" | "limbs" | "skulls" | "fans", WebGLProgram>;
  #figures: Many[];
  readonly prints = new Prints();
  readonly posters = new Posters();
  #printed: WebGLTexture;
  #posted: WebGLTexture;
  #dots: WebGLProgram;
  #flakes: WebGLProgram;
  #sunlit: { frame: WebGLFramebuffer; map: WebGLTexture };
  #sunView: Matrix = new Float32Array(16);
  #casting = false;
  #speck: { array: WebGLVertexArrayObject; buffer: WebGLBuffer };
  #flake: { array: WebGLVertexArrayObject; count: number };
  #forms: Record<Form, { points: WebGLBuffer; count: number }>;
  #empty: WebGLVertexArrayObject;
  #unlit: WebGLTexture;
  /** The lamps of the course, at night. */
  glow: Glow | null = null;
  #light!: Light;
  view: Matrix = new Float32Array(16);

  /** Null where the browser can't. */
  static on(canvas: HTMLCanvasElement, clear = false): Painter | null {
    const gl = canvas.getContext("webgl2", { alpha: clear, antialias: true, powerPreference: "high-performance" });
    return gl && new Painter(gl, clear);
  }
  /** `clear`: nothing behind what is drawn. */
  constructor(gl: WebGL2RenderingContext, readonly clear: boolean) {
    this.#gl = gl;
    const program = ([v, f]: string[]) => {
      const p = gl.createProgram()!;
      for (const [type, code] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, code);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      return p;
    };
    [this.#ground, this.#trees, this.#shapes, this.#sky] = [GROUND, woods(true), SHAPES, SKY].map(program);
    this.#farTrees = program(woods(false));
    [this.#dots, this.#flakes, this.#peaks] = [DOTS, FLAKES, PEAKS(HEAD, NOISE)].map(program);
    const limb = LIMBS(HEAD, LIGHTS), skull = SKULLS(HEAD, LIGHTS), people = FANS(HEAD, LIGHTS);
    [this.#limbs, this.#skulls, this.#fans, this.#signs] = [limb, skull, people, SIGNS(HEAD, LIGHTS)].map(program);
    const [ground, trees, shapes, limbs, skulls, fans] = [GROUND, woods(false), SHAPES, limb, skull, people].map(([v]) => program([v, NOTHING]));
    this.#cast = { ground, trees, shapes, limbs, skulls, fans };
    // What the sun sees: everything it doesn't is in the shade
    const map = gl.createTexture()!, frame = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE, SHADE);
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.#sunlit = { frame, map };
    this.#unlit = this.lamps(new Uint8Array([0]), 1, [0, 0, 1, 1]).map;
    const points = (values: number[], each: number) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
      return { points: b, count: values.length / each };
    };
    this.#forms = { tree: points(fir(true), 7), farTree: points(fir(false), 7), stick: points(capsule(10), 6), fine: points(capsule(18, 5), 6), disc: points(capsule(48), 6), box: points(cube(), 6), limb: points(grid(22, 18), 2), farLimb: points(grid(8, 8), 2), skull: points(grid(40, 30), 2), farSkull: points(grid(12, 10), 2), fan: points(fan(true), 7), farFan: points(fan(false), 7), sign: points(grid(12, 1), 2) };
    this.#figures = (["limb", "farLimb", "skull", "farSkull"] as const).map((f) => this.many(f));
    const fine = gl.getExtension("EXT_texture_filter_anisotropic"), sheet = (size: number) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RGBA8, size, size);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      return t;
    };
    [this.#printed, this.#posted] = [this.prints, this.posters].map((p) => sheet(p.size));
    this.#empty = gl.createVertexArray()!;
    const loose = (values: Float32Array | null, parts: [number, number][]) => {
      const array = gl.createVertexArray()!, buffer = gl.createBuffer()!;
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      if (values) gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
      this.#read(parts, 0);
      gl.bindVertexArray(null);
      return { array, buffer };
    };
    this.#speck = loose(null, [[0, 4], [1, 2]]);
    this.#flake = { ...loose(Float32Array.from({ length: 4 * 9000 }, (_, i) => scatter(i)), [[0, 4]]), count: 9000 };
  }
  /** Eleven numbers a corner: place, normal, colour, and on the track metres to the right and along it. */
  mesh(values: Float32Array, corners: Uint32Array): Mesh {
    const gl = this.#gl, array = gl.createVertexArray()!;
    const buffers = [gl.createBuffer()!, gl.createBuffer()!];
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    this.#read([[0, 3], [1, 3], [2, 3], [3, 2]], 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { array, buffers, count: corners.length };
  }
  /** How bright it is under the lamps, from 0 to 255 in rows of `wide`; `box`: where on the ground. */
  lamps(values: Uint8Array, wide: number, box: Glow["box"]): Glow {
    const gl = this.#gl, map = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, wide, values.length / wide, 0, gl.RED, gl.UNSIGNED_BYTE, values);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return { map, box };
  }
  /** Gives back the memory of a world. */
  forget(world: object): void {
    for (const x of Object.values(world)) if (x?.map instanceof WebGLTexture) this.#gl.deleteTexture(x.map);
    else if (x && typeof x === "object" && "buffers" in x) {
      const { array, buffers } = x as Mesh;
      this.#gl.deleteVertexArray(array);
      for (const b of buffers) this.#gl.deleteBuffer(b);
    }
  }
  /** Things of the same form, `each` numbers for every one. */
  many(form: Form, values?: Float32Array): Many {
    const gl = this.#gl, array = gl.createVertexArray()!, shape = this.#forms[form], buffer = gl.createBuffer()!, { corner, own, each } = PARTS[(["tree", "limb", "skull", "fan", "sign"] as const).find((x) => form.toLowerCase().endsWith(x)) ?? "shape"];
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, shape.points);
    this.#read(corner, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (values) gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    this.#read(own, 1);
    gl.bindVertexArray(null);
    return { array, buffers: [buffer], count: shape.count, buffer, each, amount: values ? values.length / each : 0 };
  }
  #read(parts: [number, number][], every: number): void {
    const gl = this.#gl, all = 4 * parts.reduce((a, [, n]) => a + n, 0);
    let from = 0;
    for (const [i, n] of parts) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, all, from);
      gl.vertexAttribDivisor(i, every);
      from += 4 * n;
    }
  }
  refill(many: Many, shapes: { data: Float32Array; count: number }): void {
    const gl = this.#gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, many.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, shapes.data.subarray(0, shapes.count * many.each), gl.DYNAMIC_DRAW);
    many.amount = shapes.count;
  }
  /** `draw`: everything that throws a shadow within `reach` metres of `middle`. */
  shadows(light: Light, middle: Vec, reach: number, draw: () => void): void {
    const gl = this.#gl, d = light.sun.map((x) => -x) as Vec, right = unit(cross(d, [0, 1, 0])), up = cross(right, d), grid = 2 * reach / SHADE, snap = (a: Vec) => Math.round(dot(a, middle) / grid) * grid, deep = 170;
    // In steps of its own dots, or the edges would crawl
    const rows = [[...right.map((x) => x / reach), -snap(right) / reach], [...up.map((x) => x / reach), -snap(up) / reach], [...d.map((x) => x / deep), -dot(d, middle) / deep], [0, 0, 0, 1]];
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) this.#sunView[c * 4 + r] = rows[r][c];
    this.#light = light;
    this.#casting = true;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.#sunlit.frame);
    gl.viewport(0, 0, SHADE, SHADE);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 3);
    draw();
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.#casting = false;
  }
  #tall = 1;
  #behind: Record<"ahead" | "right" | "up", number[]> = { ahead: [], right: [], up: [] };
  begin(width: number, height: number, { eye, to, zoom, shift = 0 }: Camera, light: Light): void {
    const gl = this.#gl, ahead = unit(minus(to, eye)), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead), t = Math.tan(zoom * Math.PI / 360), wide = width / height, near = 0.3, far = 2600;
    this.#tall = height / (2 * t);
    this.#light = light;
    const k = -(far + near) / (far - near), e = -2 * far * near / (far - near);
    // Turned to the camera and seen from there, in one step
    const rows = [[...right.map((x, i) => x / (t * wide) + shift * ahead[i]), -dot(right, eye) / (t * wide) - shift * dot(ahead, eye)], [...up.map((x) => x / t), -dot(up, eye) / t], [...ahead.map((x) => -x * k), k * dot(ahead, eye) + e], [...ahead, -dot(ahead, eye)]];
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) this.view[c * 4 + r] = rows[r][c];
    gl.viewport(0, 0, width, height);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.#eye = eye;
    this.#behind = { ahead: ahead.map((x, i) => x - right[i] * shift * t * wide), right: right.map((x) => x * t * wide), up: up.map((x) => x * t) };
    gl.depthRange(0, NEARER);
  }
  /** The mountains and the sky, behind everything else. They come last, and only where nothing hides them: that is a lot less work. */
  beyond(peaks: Mesh | null): void {
    const gl = this.#gl, light = this.#light;
    gl.depthRange(NEARER, 1);
    if (peaks) {
      this.#use(this.#peaks);
      this.#set(this.#peaks, { zenith: light.zenith, walls: light.walls, bare: light.bare, top: 1500 * light.peaks });
      gl.bindVertexArray(peaks.array);
      gl.drawElements(gl.TRIANGLES, peaks.count, gl.UNSIGNED_INT, 0);
    }
    this.#use(this.#sky);
    this.#set(this.#sky, { ...this.#behind, zenith: light.zenith, seed: light.seed, clouds: light.clouds, night: light.night, polar: light.polar, t: performance.now() / 1000 % 5000 });
    gl.depthFunc(gl.LEQUAL);
    gl.bindVertexArray(this.#empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthFunc(gl.LESS);
    gl.depthRange(0, NEARER);
  }
  #eye: Vec = [0, 0, 0];
  #use(p: WebGLProgram, eye?: Vec): void {
    const gl = this.#gl;
    if (eye) this.#eye = eye;
    gl.useProgram(p);
    gl.uniformMatrix4fv(this.#at(p, "view"), false, this.#casting ? this.#sunView : this.view);
    if (this.#casting) return;
    const { sun, direct, around, haze, far, shadow, night } = this.#light;
    this.#set(p, { sun, direct, around, haze, eye: this.#eye, far, dark_: shadow, night, glowBox: this.glow?.box ?? [0, 0, 1, 1] });
    gl.uniformMatrix4fv(this.#at(p, "sunView"), false, this.#sunView);
    gl.uniform1i(this.#at(p, "glow"), 1);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.glow?.map ?? this.#unlit);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.#sunlit.map);
  }
  #places = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  #at(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    let all = this.#places.get(p);
    if (!all) this.#places.set(p, all = new Map());
    let at = all.get(name);
    if (at === undefined) all.set(name, at = this.#gl.getUniformLocation(p, name));
    return at;
  }
  #set(p: WebGLProgram, values: Record<string, number | number[]>): void {
    const gl = this.#gl;
    for (const [name, v] of Object.entries(values)) {
      const at = this.#at(p, name);
      if (typeof v === "number") gl.uniform1f(at, v);
      else if (v.length === 4) gl.uniform4f(at, v[0], v[1], v[2], v[3]);
      else gl.uniform3f(at, v[0], v[1], v[2]);
    }
  }
  /** `blow`: which way the wind goes, how far it has gone, and how much snow it carries. */
  ground(mesh: Mesh, snowy: boolean, blow: [number, number, number, number] = [0, 0, 0, 0]): void {
    const gl = this.#gl, p = this.#casting ? this.#cast.ground : this.#ground;
    this.#use(p);
    this.#set(p, { snowy: snowy ? 1 : 0, blow });
    gl.bindVertexArray(mesh.array);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  }
  trees(all: Many, parts: [number, number][], look: { dark: Color; light: Color; frost: Color; /** Fresh snow on the boughs, from 0. */ load: number }, close = false): void {
    const gl = this.#gl, p = this.#casting ? this.#cast.trees : close ? this.#trees : this.#farTrees;
    this.#use(p);
    this.#set(p, look);
    gl.bindVertexArray(all.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, all.buffer);
    for (const [from, amount] of parts) {
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 20, from * 20);
      gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 20, from * 20 + 16);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, all.count, amount);
    }
  }
  /** Takes over who is there now, and prints their numbers. */
  people({ limbs, skulls }: Figures): void {
    [...limbs, ...skulls].forEach((r, i) => this.refill(this.#figures[i], r));
    this.#print(this.#printed, this.prints);
  }
  /** Puts what is new on a sheet. */
  #print(texture: WebGLTexture, sheet: { dirty: Print[] }): void {
    if (!sheet.dirty.length) return;
    const gl = this.#gl;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const { x, y, canvas } of sheet.dirty) gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.activeTexture(gl.TEXTURE0);
    sheet.dirty.length = 0;
  }
  /** Boards and flags. */
  signs(many: Many, t: number): void {
    if (!many.amount || this.#casting) return;
    const gl = this.#gl, p = this.#signs;
    this.#print(this.#posted, this.posters);
    this.#use(p);
    this.#set(p, { t });
    gl.uniform1i(this.#at(p, "sheet"), 2);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.#posted);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(many.array);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, many.count, many.amount);
  }
  /** The crowd, block by block. `aim`: where the camera looks and how far that is, and 1 where nobody may stand in between. */
  fans(all: Many, blocks: { from: number; amount: number }[], look: { t: number; loud: number; from: Vec; aim: [number, number, number, number] }): void {
    const gl = this.#gl, p = this.#casting ? this.#cast.fans : this.#fans, long = 4 * FAN;
    this.#use(p);
    this.#set(p, look);
    gl.bindVertexArray(all.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, all.buffer);
    for (const { from, amount } of blocks) {
      [[4, 3, 0], [5, 1, 12], [6, 3, 16], [7, 3, 28]].forEach(([i, n, at]) => gl.vertexAttribPointer(i, n, gl.FLOAT, false, long, from * long + at));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, all.count, amount);
    }
  }
  figures(): void {
    const gl = this.#gl;
    this.#figures.forEach((f, i) => {
      if (!f.amount) return;
      const kind = i < 2 ? "limbs" : "skulls", p = this.#casting ? this.#cast[kind] : i < 2 ? this.#limbs : this.#skulls;
      this.#use(p);
      if (!this.#casting && i < 2) { gl.uniform1i(this.#at(p, "numbers"), 2); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.#printed); gl.activeTexture(gl.TEXTURE0); }
      gl.bindVertexArray(f.array);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, f.count, f.amount);
    });
  }
  /** Somebody who isn't really there: they shine through. */
  ghost(who: Figures, poles: Many, seen: number): void {
    const gl = this.#gl, draw = () => { this.figures(); this.shapes(poles, true); };
    this.people(who);
    // First only how far away they are, so that nobody sees the arm behind the body
    gl.colorMask(false, false, false, false);
    draw();
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    gl.blendColor(0, 0, 0, seen);
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    gl.depthFunc(gl.LEQUAL);
    draw();
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
  }
  /** `flat`: round seen from the front, like a sheet of metal. */
  shapes(many: Many, round: boolean | "flat"): void {
    if (!many.amount) return;
    const gl = this.#gl, p = this.#casting ? this.#cast.shapes : this.#shapes;
    this.#use(p);
    this.#set(p, { round: round === "flat" ? -1 : round ? 1 : 0 });
    gl.bindVertexArray(many.array);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, many.count, many.amount);
  }
  /** The shine around the lamps. */
  shine(lamps: Specks): void {
    if (!lamps.count) return;
    const gl = this.#gl;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    this.#specks(lamps, [0.93, 0.95, 1]);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  #specks(specks: Specks, tint: Color): void {
    const gl = this.#gl;
    this.#use(this.#dots);
    this.#set(this.#dots, { tint, tall: this.#tall });
    gl.bindVertexArray(this.#speck.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#speck.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, specks.data.subarray(0, specks.count * SPECK), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.POINTS, 0, specks.count);
  }
  /** Snow in the air: what the skis throw up, and what falls (`level`: how much; `gone`: metres the wind has carried it). Always last. */
  air(specks: Specks, level: number, gone: number, t: number): void {
    const gl = this.#gl, { around, direct } = this.#light, tint = around.map((x, i) => Math.min(1, 0.25 + 0.75 * x + 0.5 * direct[i])) as Color;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (specks.count) this.#specks(specks, tint);
    if (level >= 0.3) {
      this.#use(this.#flakes);
      this.#set(this.#flakes, { tint, tall: this.#tall, t, gone });
      gl.bindVertexArray(this.#flake.array);
      gl.drawArrays(gl.POINTS, 0, Math.min(this.#flake.count, Math.round(3800 * level)));
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
}

/** A fir one metre high: a trunk and skirts of boughs that hang down at their tips, whiter towards their tops. */
function fir(close: boolean): number[] {
  const out: number[] = [], skirts = close ? 7 : 4, sides = close ? 12 : 6;
  type Point = [r: number, y: number, a: number, white: number];
  const put = (a: Point, b: Point, c: Point) => {
    for (const [r, y, t, w] of [a, b, c]) { const up = 0.62; out.push(r * Math.cos(t), y, r * Math.sin(t), Math.cos(t) * 0.78, up, Math.sin(t) * 0.78, w); }
  };
  const step = 2 * Math.PI / (close ? 5 : 3);
  for (let i = 0; i < (close ? 5 : 3); i++) { const [a, b] = [i * step, (i + 1) * step]; put([0.022, 0, a, -1], [0.018, 0.2, a, -1], [0.022, 0, b, -1]); put([0.018, 0.2, a, -1], [0.018, 0.2, b, -1], [0.022, 0, b, -1]); }
  for (let k = 0; k < skirts; k++) {
    const low = 0.11 + 0.8 * k / skirts, high = Math.min(1, low + (close ? 0.27 : 0.36)), r = 0.205 * (1 - low) ** 0.85 + 0.012, turn = k * 1.9;
    for (let i = 0; i < sides; i++) {
      // Tip, and the gaps beside it
      const at = (j: number, tip: boolean): Point => { const a = turn + 2 * Math.PI * j / sides, own = 1 + 0.16 * Math.sin(j * 2.6 + k * 1.7); return tip ? [r * own, low - 0.03 * (1 - low) * own, a, 0.1] : [r * 0.66, low + 0.045, a, 0.34]; };
      const top = (j: number): Point => [k === skirts - 1 ? 0 : r * 0.13, high, turn + 2 * Math.PI * j / sides, 1], half = (j: number): Point => [r * 0.5, low + 0.42 * (high - low), turn + 2 * Math.PI * j / sides, 0.72];
      if (!close) { put(at(i, true), top(i + 0.5), at(i + 1, true)); continue; }
      put(at(i, false), half(i + 0.5), at(i + 0.5, true));
      put(at(i + 0.5, true), half(i + 0.5), at(i + 1, false));
      put(at(i, false), top(i), half(i + 0.5));
      put(at(i + 1, false), half(i + 0.5), top(i + 1));
      put(top(i), top(i + 1), half(i + 0.5));
    }
  }
  return out;
}
/** A round stick along z from 0 to 1; its caps reach from -1 to 2. */
function capsule(sides: number, caps = 0): number[] {
  const out: number[] = [], bow = Array.from({ length: caps }, (_, i): [number, number] => { const a = i / caps * Math.PI / 2; return [Math.cos(a), Math.sin(a)]; });
  const rings: [number, number, number][] = caps ? [...bow.map(([z, r]): [number, number, number] => [-z, r, -z]), [0, 1, 0], [1, 1, 0], ...bow.reverse().map(([z, r]): [number, number, number] => [1 + z, r, z])] : [[-1, 0, -1], [-0.75, 0.66, -0.75], [0, 1, 0], [1, 1, 0], [1.75, 0.66, 0.75], [2, 0, 1]];
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < sides; i++) {
    const p = ([z, r, nz]: [number, number, number], j: number) => { const t = 2 * Math.PI * j / sides, q = Math.sqrt(1 - nz * nz); return [r * Math.cos(t), r * Math.sin(t), z, q * Math.cos(t), q * Math.sin(t), nz]; };
    const [a, b] = [rings[k], rings[k + 1]];
    out.push(...p(a, i), ...p(b, i), ...p(b, i + 1), ...p(a, i), ...p(b, i + 1), ...p(a, i + 1));
  }
  return out;
}
/** From -1 to 1 across, along z from 0 to 1. */
function cube(): number[] {
  const out: number[] = [];
  for (let axis = 0; axis < 3; axis++) for (const way of [-1, 1]) {
    const n = [0, 0, 0], [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    n[axis] = way;
    const p = (a: number, b: number) => { const q = [0, 0, 0]; q[axis] = way; q[u] = a; q[v] = b; q[2] = (q[2] + 1) / 2; return [...q, ...n]; };
    out.push(...p(-1, -1), ...p(1, -1), ...p(1, 1), ...p(-1, -1), ...p(1, 1), ...p(-1, 1));
  }
  return out;
}
