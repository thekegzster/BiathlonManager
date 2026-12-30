// The mountains behind the woods: a real range all the way round, that the sun lights from its side.
import { scatter } from "../stage.ts";

const AROUND = 540, DEEP = 34, NEAR = 620, FAR = 2350;
const cell = (i: number, j: number, seed: number) => scatter(((i * 374761 + j * 668265 + seed * 9176) % 1000003 + 1000003) % 1000003);
function noise(x: number, z: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * u * (u * (6 * u - 15) + 10), b = v * v * v * (v * (6 * v - 15) + 10);
  const [p, q, r, s] = [cell(i, j, seed), cell(i + 1, j, seed), cell(i, j + 1, seed), cell(i + 1, j + 1, seed)];
  return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
}
const soft = (from: number, to: number, x: number) => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
/** Corners with place and normal. `high`: how far they reach up, as the slope to their tops; `walls`: how much they stand up like walls. */
export function mountains(high: number, walls: number, seed: number): { values: Float32Array; corners: Uint32Array } {
  const height = (x: number, z: number): number => {
    let ridge = 0, k = 0.55, w = 1 / 620, last = 1;
    for (let i = 0; i < 6; i++) {
      const n = 1 - Math.abs(2 * noise(x * w + 31 * i, z * w - 17 * i, seed + i) - 1), sharp = n * n * last;
      ridge += k * sharp;
      last = Math.min(1, 1.5 * n);
      w *= 2.06;
      k *= 0.48;
    }
    const r = Math.hypot(x, z), up = soft(NEAR, 1500, r) * (1 - 0.55 * soft(1800, FAR, r)), big = 0.55 + 0.9 * noise(x / 900 + 7, z / 900, seed + 40);
    // Walls: a gentle foot, then straight up to a crest
    const shaped = ridge + walls * (0.62 * soft(0.22, 0.5, ridge) + 0.26 * soft(0.46, 0.66, ridge) - 0.45 * ridge);
    return 1500 * high * 1.55 * up * big * shaped + 26 * soft(NEAR, 1100, r) * noise(x / 160, z / 160, seed + 50);
  };
  const row = DEEP + 1, tall = new Float32Array((AROUND + 1) * row), spot = (i: number, j: number) => { const a = 2 * Math.PI * i / AROUND, r = NEAR + (FAR - NEAR) * (j / DEEP) ** 1.15; return [r * Math.cos(a), r * Math.sin(a)]; };
  for (let i = 0; i < AROUND; i++) for (let j = 0; j <= DEEP; j++) { const [x, z] = spot(i, j); tall[i * row + j] = height(x, z); }
  for (let j = 0; j <= DEEP; j++) tall[AROUND * row + j] = tall[j];
  const values = new Float32Array((AROUND + 1) * row * 11), corners = new Uint32Array(AROUND * DEEP * 6);
  for (let i = 0; i <= AROUND; i++) for (let j = 0; j <= DEEP; j++) {
    const at = (a: number, b: number) => { const [x, z] = spot(a, b); return [x, tall[((a + AROUND) % AROUND) * row + b], z]; }, p = at(i, j), a = at(i - 1, j), b = at(i + 1, j), c = at(i, Math.max(0, j - 1)), d = at(i, Math.min(DEEP, j + 1));
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [vx, vy, vz] = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx], l = (n[1] < 0 ? -1 : 1) * Math.hypot(...n);
    values.set([...p, n[0] / l, n[1] / l, n[2] / l], (i * row + j) * 11);
    if (i < AROUND && j < DEEP) { const k = i * row + j; corners.set([k, k + 1, k + row, k + row, k + 1, k + row + 1], (i * DEEP + j) * 6); }
  }
  return { values, corners };
}
/** Snow where it can lie, rock where it is too steep, woods at the foot, all of it paler further away. */
export const PEAKS = (head: string, noises: string) => [`${head}layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; uniform mat4 view; uniform vec3 eye; out vec3 p, n; void main(){ p = pos; n = nor; gl_Position = view * vec4(pos + vec3(eye.x, eye.y * 0.6 - 14.0, eye.z), 1.0); }`,
`${head}${noises} in vec3 p, n; out vec4 o; uniform vec3 sun, direct, around, haze, zenith; uniform float walls, bare, top;
float rough(vec3 q){ return 0.5 * noise(q.xz + q.y * 0.35) + 0.3 * noise(q.zx * 2.1 + q.y * 0.9) + 0.2 * noise(q.xz * 4.3 - q.y * 1.7); }
void main(){ vec3 m = normalize(n), q = vec3(p.x, p.y * mix(0.75, 0.5, walls), p.z) / 21.0; float e = 0.1, a = rough(q), dx = rough(q + vec3(e, 0.0, 0.0)) - a, dy = rough(q + vec3(0.0, e, 0.0)) - a, dz = rough(q + vec3(0.0, 0.0, e)) - a; float steep = 1.0 - m.y;
m = normalize(m - vec3(dx, dy, dz) / e * (0.16 + 0.42 * steep)); float h = p.y / top, ledges = noise(vec2(p.y / 9.0 + 3.0 * a, (p.x + p.z) / 260.0));
float lies = mix(normalize(n).y, m.y, 0.6) + 0.34 * (a - 0.5) + 0.3 * (noise(p.xz / 90.0) - 0.5) + 0.12 * (ledges - 0.5) * (1.0 + walls), white = smoothstep(0.5, 0.72, lies + 0.1 * h - 0.55 * bare * (1.0 - h));
vec3 rock = mix(mix(vec3(0.36, 0.38, 0.43), vec3(0.49, 0.45, 0.42), walls), vec3(0.6, 0.56, 0.53), 0.55 * ledges + 0.25 * a), c = mix(rock, vec3(0.95, 0.97, 1.0), white);
float wood = smoothstep(0.27, 0.12, h + 0.16 * (a - 0.5) + 0.1 * (noise(p.xz / 120.0) - 0.5)) * smoothstep(0.45, 0.7, n.y); c = mix(c, mix(vec3(0.2, 0.29, 0.28), vec3(0.42, 0.5, 0.5), smoothstep(0.45, 0.75, 0.5 * noise(p.xz / 9.0) + 0.5 * a) * (1.0 - bare)), wood * 0.85);
float d = max(dot(m, sun), 0.0) * smoothstep(-0.12, 0.2, dot(normalize(n), sun)); vec3 r = c * (around * (0.62 + 0.3 * m.y) + direct * 1.25 * d);
r = mix(r, mix(haze, zenith, 0.12), clamp(0.16 + 0.66 * exp(-7.0 * max(h, 0.0)) + 0.12 * smoothstep(1300.0, 2300.0, length(p.xz)), 0.0, 1.0)); r = mix(vec3(dot(r, vec3(0.3, 0.59, 0.11))), r, 1.1); o = vec4(r, 1.0); }`];
