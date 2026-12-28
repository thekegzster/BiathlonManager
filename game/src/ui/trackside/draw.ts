// Puts the world on the screen with WebGL: ground with colours, trees by the thousand, and
// everything else (people, skis, boards, targets) made of rounded sticks and boxes.
import type { Vec } from "./course.ts";

export type Color = [number, number, number];
export const hex = (c: string): Color => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as Color;
export const mixed = (a: Color, b: Color, k: number): Color => a.map((x, i) => x + (b[i] - x) * k) as Color;

/** Sticks and boxes from one point to another. */
export class Shapes {
  data = new Float32Array(1024 * 12);
  count = 0;
  /** `wide`, `high`: half the size across; `up`: which way the high side points is worked out from the world's up. */
  add(a: Vec, b: Vec, wide: number, high: number, color: Color, fade = 1): void {
    if ((this.count + 1) * 12 > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; }
    this.data.set([...a, ...b, wide, high, ...color, fade], this.count++ * 12);
  }
}
interface Mesh { array: WebGLVertexArrayObject; buffers: WebGLBuffer[]; count: number }
interface Many extends Mesh { buffer: WebGLBuffer; amount: number }

export interface Light {
  sun: Vec;
  /** How bright the sun and the rest of the sky are. */
  direct: Color;
  around: Color;
  haze: Color;
  zenith: Color;
  /** Metres until everything is lost in the haze. */
  far: number;
}
export interface Camera { eye: Vec; to: Vec; /** Degrees from top to bottom. */ zoom: number }

const HEAD = "#version 300 es\nprecision highp float;\n";
const LIGHTS = `uniform vec3 sun, direct, around, haze; uniform vec3 eye; uniform float far;
vec3 lit(vec3 c, vec3 n){ float d = max(dot(n, sun), 0.0); return c * (around * (0.72 + 0.28 * n.y) + direct * d); }
vec3 misty(vec3 c, vec3 p){ float d = length(p - eye) / far; return mix(c, haze, 1.0 - exp(-d * d * 1.6)); }`;
const GROUND = [`${HEAD}layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec3 col; layout(location=3) in float comb; uniform mat4 view; out vec3 p, n, c; out float g;
void main(){ p = pos; n = nor; c = col; g = comb; gl_Position = view * vec4(pos, 1.0); }`,
`${HEAD}${LIGHTS} in vec3 p, n, c; in float g; out vec4 o; uniform float fade;
void main(){ float near = clamp(1.0 - length(p - eye) / 38.0, 0.0, 1.0); vec3 k = c * (1.0 - (g == 0.0 ? 0.0 : 0.055 * near * (0.5 + 0.5 * sin(g * 42.0)))); o = vec4(fade < 1.0 ? misty(k, p) : misty(lit(k, normalize(n)), p), fade); }`];
const TREES = [`${HEAD}layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in float white; layout(location=4) in vec4 at; layout(location=5) in float seed; uniform mat4 view; uniform vec3 dark, light; out vec3 p, n, c; out float f;
void main(){ float a = seed * 6.28, s = sin(a), k = cos(a), w = at.w * (0.85 + 0.3 * fract(seed * 7.0)); mat3 turn = mat3(k, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, k); p = at.xyz + turn * (pos * vec3(w, at.w, w)); n = turn * nor;
c = white < 0.0 ? vec3(0.27, 0.21, 0.18) : mix(dark, light, fract(seed * 13.0)); f = white < 0.0 ? 0.0 : white * (0.62 + 0.5 * fract(seed * 5.0)); gl_Position = view * vec4(p, 1.0); }`,
`${HEAD}${LIGHTS} in vec3 p, n, c; in float f; uniform vec3 frost; out vec4 o; void main(){ o = vec4(misty(lit(mix(c * (0.8 + 0.5 * f), frost, smoothstep(0.42, 0.5, f)), normalize(n)), p), 1.0); }`];
const SHAPES = [`${HEAD}layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=4) in vec3 a; layout(location=5) in vec3 b; layout(location=6) in vec2 size; layout(location=7) in vec4 col; uniform mat4 view; uniform float round; out vec3 p, n; out vec4 c;
void main(){ vec3 d = b - a; float l = max(length(d), 0.0001); d /= l; vec3 x = abs(d.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), d)), y = cross(d, x);
float ends = round * size.x; p = mix(a, b, clamp(pos.z, 0.0, 1.0)) + d * (pos.z < 0.0 ? pos.z : max(0.0, pos.z - 1.0)) * ends + x * pos.x * size.x + y * pos.y * size.y;
n = normalize(x * nor.x / max(size.x, 0.001) + y * nor.y / max(size.y, 0.001) + d * nor.z / max(ends, 0.001) ); if (round == 0.0) n = x * nor.x + y * nor.y + d * nor.z; c = col; gl_Position = view * vec4(p, 1.0); }`,
`${HEAD}${LIGHTS} in vec3 p, n; in vec4 c; out vec4 o; void main(){ o = c.a < 1.0 ? vec4(misty(c.rgb, p), c.a) : vec4(misty(lit(c.rgb, normalize(n)), p), 1.0); }`];
const SKY = [`${HEAD}out vec2 q; void main(){ q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0; gl_Position = vec4(q, 0.9999, 1.0); }`,
`${HEAD}in vec2 q; out vec4 o; uniform vec3 haze, zenith, ahead, right, up, sun, direct; void main(){ vec3 d = normalize(ahead + right * q.x + up * q.y); float h = clamp(d.y * 2.6, 0.0, 1.0); vec3 c = mix(haze, zenith, sqrt(h)); float s = max(dot(d, sun), 0.0); o = vec4(c + direct * (0.16 * pow(s, 12.0) + 0.5 * pow(s, 700.0)), 1.0); }`];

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
  #shapes: WebGLProgram;
  #sky: WebGLProgram;
  #tree: { points: WebGLBuffer; count: number };
  #stick: { points: WebGLBuffer; count: number };
  #box: { points: WebGLBuffer; count: number };
  #empty: WebGLVertexArrayObject;
  #light!: Light;
  view: Matrix = new Float32Array(16);

  /** Null where the browser can't. */
  static on(canvas: HTMLCanvasElement): Painter | null {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, stencil: true, powerPreference: "high-performance" });
    return gl && new Painter(gl);
  }
  constructor(gl: WebGL2RenderingContext) {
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
    [this.#ground, this.#trees, this.#shapes, this.#sky] = [GROUND, TREES, SHAPES, SKY].map(program);
    const points = (values: number[], each: number) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
      return { points: b, count: values.length / each };
    };
    this.#tree = points(fir(), 7);
    this.#stick = points(capsule(), 6);
    this.#box = points(cube(), 6);
    this.#empty = gl.createVertexArray()!;
  }
  /** Ten numbers a corner: place, normal, colour, and the grooves in the track. */
  mesh(values: Float32Array, corners: Uint32Array): Mesh {
    const gl = this.#gl, array = gl.createVertexArray()!;
    const buffers = [gl.createBuffer()!, gl.createBuffer()!];
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
    gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    this.#read([[0, 3], [1, 3], [2, 3], [3, 1]], 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { array, buffers, count: corners.length };
  }
  /** Gives back the memory of a world. */
  forget(world: object): void {
    for (const x of Object.values(world)) if (x && typeof x === "object" && "buffers" in x) {
      const { array, buffers } = x as Mesh;
      this.#gl.deleteVertexArray(array);
      for (const b of buffers) this.#gl.deleteBuffer(b);
    }
  }
  /** Things of the same form, `each` numbers for every one. */
  many(form: "tree" | "stick" | "box", values?: Float32Array): Many {
    const gl = this.#gl, array = gl.createVertexArray()!, shape = form === "tree" ? this.#tree : form === "stick" ? this.#stick : this.#box, buffer = gl.createBuffer()!, each = form === "tree" ? 5 : 12;
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, shape.points);
    this.#read(form === "tree" ? [[0, 3], [1, 3], [2, 1]] : [[0, 3], [1, 3]], 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    if (values) gl.bufferData(gl.ARRAY_BUFFER, values, gl.STATIC_DRAW);
    this.#read(form === "tree" ? [[4, 4], [5, 1]] : [[4, 3], [5, 3], [6, 2], [7, 4]], 1);
    gl.bindVertexArray(null);
    return { array, buffers: [buffer], count: shape.count, buffer, amount: values ? values.length / each : 0 };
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
  refill(many: Many, shapes: Shapes): void {
    const gl = this.#gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, many.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, shapes.data.subarray(0, shapes.count * 12), gl.DYNAMIC_DRAW);
    many.amount = shapes.count;
  }
  begin(width: number, height: number, { eye, to, zoom }: Camera, light: Light): void {
    const gl = this.#gl, ahead = unit(minus(to, eye)), right = unit(cross(ahead, [0, 1, 0])), up = cross(right, ahead), t = Math.tan(zoom * Math.PI / 360), wide = width / height, near = 0.3, far = 2600;
    this.#light = light;
    const k = -(far + near) / (far - near), e = -2 * far * near / (far - near);
    // Turned to the camera and seen from there, in one step
    const rows = [[...right.map((x) => x / (t * wide)), -dot(right, eye) / (t * wide)], [...up.map((x) => x / t), -dot(up, eye) / t], [...ahead.map((x) => -x * k), k * dot(ahead, eye) + e], [...ahead, -dot(ahead, eye)]];
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) this.view[c * 4 + r] = rows[r][c];
    gl.viewport(0, 0, width, height);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.STENCIL_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    this.#use(this.#sky, eye);
    this.#set(this.#sky, { zenith: light.zenith, ahead, right: right.map((x) => x * t * wide), up: up.map((x) => x * t) });
    gl.depthMask(false);
    gl.bindVertexArray(this.#empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
  }
  #eye: Vec = [0, 0, 0];
  #use(p: WebGLProgram, eye?: Vec): void {
    const gl = this.#gl;
    if (eye) this.#eye = eye;
    gl.useProgram(p);
    const { sun, direct, around, haze, far } = this.#light;
    gl.uniformMatrix4fv(gl.getUniformLocation(p, "view"), false, this.view);
    this.#set(p, { sun, direct, around, haze, eye: this.#eye, far });
  }
  #set(p: WebGLProgram, values: Record<string, number | number[]>): void {
    const gl = this.#gl;
    for (const [name, v] of Object.entries(values)) {
      const at = gl.getUniformLocation(p, name);
      if (typeof v === "number") gl.uniform1f(at, v);
      else gl.uniform3f(at, v[0], v[1], v[2]);
    }
  }
  ground(mesh: Mesh, fade = 1): void {
    const gl = this.#gl;
    this.#use(this.#ground);
    this.#set(this.#ground, { fade });
    if (fade < 1) this.#shade(true);
    gl.bindVertexArray(mesh.array);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    if (fade < 1) this.#shade(false);
  }
  /** Shadows darken a place only once, however many fall on it. */
  #shade(on: boolean): void {
    const gl = this.#gl;
    if (!on) { gl.disable(gl.BLEND); gl.disable(gl.STENCIL_TEST); gl.depthMask(true); return; }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.depthMask(false);
  }
  trees(all: Many, parts: [number, number][], look: { dark: Color; light: Color; frost: Color }): void {
    const gl = this.#gl;
    this.#use(this.#trees);
    this.#set(this.#trees, look);
    gl.bindVertexArray(all.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, all.buffer);
    for (const [from, amount] of parts) {
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 20, from * 20);
      gl.vertexAttribPointer(5, 1, gl.FLOAT, false, 20, from * 20 + 16);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, all.count, amount);
    }
  }
  shapes(many: Many, round: boolean, shadow = false): void {
    if (!many.amount) return;
    const gl = this.#gl;
    this.#use(this.#shapes);
    this.#set(this.#shapes, { round: round ? 1 : 0 });
    if (shadow) this.#shade(true);
    gl.bindVertexArray(many.array);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, many.count, many.amount);
    if (shadow) this.#shade(false);
  }
}

/** A fir one metre high: a trunk and four skirts, whiter towards their tops. */
function fir(): number[] {
  const out: number[] = [], sides = 7;
  const ring = (r0: number, y0: number, r1: number, y1: number, w0: number, w1: number) => {
    const slope = (r0 - r1) / (y1 - y0), l = Math.hypot(1, slope);
    for (let i = 0; i < sides; i++) {
      const [a, b] = [i, i + 1].map((k) => 2 * Math.PI * k / sides), m = (a + b) / 2, n = [Math.cos(m) / l, slope / l, Math.sin(m) / l];
      const p = (r: number, y: number, t: number, w: number) => [r * Math.cos(t), y, r * Math.sin(t), ...n, w];
      out.push(...p(r0, y0, a, w0), ...p(r1, y1, a, w1), ...p(r0, y0, b, w0));
      if (r1 > 0) out.push(...p(r1, y1, a, w1), ...p(r1, y1, b, w1), ...p(r0, y0, b, w0));
    }
  };
  ring(0.022, 0, 0.018, 0.2, -1, -1);
  ring(0.2, 0.13, 0.05, 0.42, 0.12, 0.75);
  ring(0.165, 0.32, 0.04, 0.6, 0.12, 0.8);
  ring(0.125, 0.52, 0.03, 0.78, 0.15, 0.85);
  ring(0.085, 0.7, 0, 1, 0.2, 1);
  return out;
}
/** A round stick along z from 0 to 1; its caps reach from -1 to 2. */
function capsule(): number[] {
  const out: number[] = [], sides = 8, rings: [number, number, number][] = [[-1, 0, -1], [-0.7, 0.71, -0.7], [0, 1, 0], [1, 1, 0], [1.7, 0.71, 0.7], [2, 0, 1]];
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
