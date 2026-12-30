// What stands around a stadium and nowhere else: churches, farms, ski jumps, towers, wind turbines
// and chairlifts. Which place has what is in places.ts.
import type { House, Place } from "../places.ts";
import { scatter } from "../stage.ts";
import { type Course, TARGETS, type Vec } from "./course.ts";
import { type Color, hex, mixed, type Shapes } from "./draw.ts";

/** What never stands still: the wheels of the turbines, and the chairs of a lift. */
export interface Moving { mills: { hub: Vec; way: [number, number] }[]; /** The tops of its posts, from below. */ lift: Vec[] | null }
export interface Landmarks extends Moving { /** Where no tree can stand. */ inTheWay: (p: Vec) => boolean; /** Lit at night, too. */ lit: { p: Vec; reach: number }[] }
/** Somewhere next to a building: along its front, out towards the stadium, and up. */
type At = (along: number, out: number, up: number) => Vec;
interface Yard { at: At; /** Turned a little, and somewhere else in the yard. */ turned: (angle: number, along?: number, out?: number) => At }

const WHITE: Color = [0.93, 0.94, 0.95], STONE = hex("#b9b4aa"), STEEL: Color = [0.72, 0.75, 0.79], SHINGLE = hex("#4a3a31"), BLADE = 23, HUB = 50;
/** Walls, corners and windows, and the stones they stand on. */
const HOUSES: Record<House, { wall: [string, string]; trim?: Color; high: number; long: number }> = {
  chalet: { wall: ["#6b4329", "#9a6a41"], high: 4.8, long: 5.8 }, red: { wall: ["#8e2f27", "#a23b2e"], trim: WHITE, high: 3.1, long: 4.6 }, yellow: { wall: ["#c9993d", "#d9b45c"], trim: WHITE, high: 3.4, long: 4.8 },
  dark: { wall: ["#33261f", "#4a372b"], high: 4.4, long: 4 }, log: { wall: ["#8a5a33", "#a8743f"], high: 3.6, long: 5.2 }, plaster: { wall: ["#e6dfd0", "#f1ece0"], trim: hex("#6b4a33"), high: 5, long: 6.2 },
};

export function landmarks(course: Course, place: Place, boxes: Shapes, sticks: Shapes, light: { summer: boolean; night: boolean }): Landmarks {
  const { p: o, fx, fz } = course.at(0.95 * course.long), { side, ground, away, box } = course, { summer, night } = light;
  const lit: Landmarks["lit"] = [], clear: { x: number; z: number; r: number }[] = [], live: Moving = { mills: [], lift: null }, slopes: ((p: Vec) => boolean)[] = [];
  /** `a`: along the straight from its middle; `u`: away from it, towards the targets. */
  const on = (a: number, u: number): [number, number] => [o[0] + fx * a - fz * side * u, o[2] + fz * a + fx * side * u];
  const snow: Color = summer ? hex("#7c4f3b") : [0.95, 0.97, 1], pane: Color = night ? [1.7, 1.25, 0.62] : hex("#f3d9a0"), glass: Color = night ? [1.6, 1.3, 0.8] : hex("#3f5563");

  /** The free ground nearest to there: off the track, out of the stadium, and with nothing else on it. */
  function yard(a: number, u: number, r: number): Yard | null {
    const inside = (x: number, z: number) => x > box.x0 + r && x < box.x1 - r && z > box.z0 + r && z < box.z1 - r;
    for (let ring = 0; ring < 12; ring++) for (let i = 0; i < (ring ? 10 : 1); i++) {
      const w = 0.63 * i + 0.3 * ring, b = a + 11 * ring * Math.cos(w), v = u + 11 * ring * Math.sin(w), [x, z] = on(b, v), far = Math.hypot(b, v);
      if (!inside(x, z) || away(x, z) < r + 13 || (Math.abs(b) < 135 && v > -31 - r && v < TARGETS + 24 + r) || (far + r > 88 && far - r < 116) || clear.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r)) continue;
      clear.push({ x, z, r });
      lit.push({ p: [x, ground(x, z), z], reach: 1.1 * r + 4 });
      // Nothing in front of those behind the range
      if (v > 0) for (let k = v - r; k > TARGETS + 20; k -= 8) { const [cx, cz] = on(b * (0.35 + 0.65 * k / v), k); slopes.push((p) => Math.hypot(p[0] - cx, p[2] - cz) < 0.55 * r + 4); }
      const to = Math.atan2(o[2] - z, o[0] - x), y = ground(x, z), turned = (angle: number, along = 0, forth = 0): At => {
        const c = Math.cos(to), s = Math.sin(to), px = x + c * forth - s * along, pz = z + s * forth + c * along, h = along || forth ? ground(px, pz) : y, cc = Math.cos(to + angle), ss = Math.sin(to + angle);
        return (l, f, up) => [px + cc * f - ss * l, h + up, pz + ss * f + cc * l];
      };
      return { at: turned(0), turned };
    }
    return null;
  }
  const block = (at: At, [a, b]: [number, number], out: number, [low, high]: [number, number], deep: number, color: Color) => boxes.add(at(a, out, (low + high) / 2), at(b, out, (low + high) / 2), deep, (high - low) / 2, color);
  /** A roof with two sides; `over`: how far it reaches past the walls. */
  function roof(at: At, half: number, deep: number, from: number, high: number, over: number, color: Color, steps = 7): void {
    for (let k = 0; k < steps; k++) block(at, [-half - over, half + over], 0, [from + high * k / steps, from + high * (k + 1) / steps + 0.03], (deep + over) * (1 - k / steps) + 0.12, color);
  }
  /** Round, with eight sides. */
  function drum(at: At, r: number, low: number, high: number, color: Color, along = 0): void {
    for (let i = 0; i < 4; i++) { const a = Math.PI * i / 4, c = r * Math.cos(a), s = r * Math.sin(a), y = (low + high) / 2; boxes.add(at(along - c, -s, y), at(along + c, s, y), 0.414 * r, (high - low) / 2, color); }
  }
  /** Turned on a lathe: how wide it is at which height. */
  function lathe(at: At, shape: [r: number, up: number][], from: number, color: Color, along = 0): void {
    for (let i = 0; i + 1 < shape.length; i++) { const [[r, a], [s, b]] = [shape[i], shape[i + 1]]; sticks.add(at(along, 0, from + a), at(along, 0, from + b), r, r, color, s / r); }
  }

  function house(at: At, kind: House, i: number): void {
    const { wall, trim, high, long } = HOUSES[kind], half = long * (0.85 + 0.35 * scatter(i + 50)), deep = 0.72 * long, wood = mixed(hex(wall[0]), hex(wall[1]), scatter(i + 70)), stand = kind === "chalet" ? 2.2 : 0.7, top = stand + high;
    block(at, [-half, half], 0, [-9, stand], deep, STONE);
    // The old barns stand on feet of stone
    if (kind === "dark" && i % 2) for (const a of [-0.8, 0.8]) for (const f of [-0.75, 0.75]) sticks.add(at(a * half, f * deep, 0), at(a * half, f * deep, 1.9), 0.3, 0.3, STONE);
    block(at, [-half, half], 0, [kind === "dark" && i % 2 ? 1.7 : stand, top], deep, wood);
    if (kind === "chalet") for (const f of [-1, 1]) boxes.add(at(-half - 0.4, f * (deep + 0.7), stand + 0.55 * high), at(half + 0.4, f * (deep + 0.7), stand + 0.55 * high), 0.06, 0.45, mixed(wood, [0, 0, 0], 0.35));
    if (trim) for (const a of [-1, 1]) for (const f of [-1, 1]) block(at, [a * half - 0.17, a * half + 0.17], f * deep, [stand, top], 0.17, trim);
    roof(at, half, deep, top, 0.62 * deep, 1, snow, 6);
    for (const f of [-1, 1]) for (const a of [-0.58, 0, 0.58]) for (const up of [stand + 1.5, stand + 3.9]) {
      if (up + 0.7 > top || (kind === "dark" && scatter(i * 9 + a + up) < 0.6)) continue;
      if (trim) boxes.add(at(a * half - 0.68, f * deep, up), at(a * half + 0.68, f * deep, up), 0.05, 0.72, trim);
      boxes.add(at(a * half - 0.5, f * deep, up), at(a * half + 0.5, f * deep, up), 0.09, 0.55, trim ? glass : pane);
    }
    if (kind !== "dark") block(at, [half * 0.45, half * 0.45 + 0.9], 0.3 * deep, [top, top + 0.62 * deep + 0.9], 0.45, STONE);
  }
  function church(at: At, kind: NonNullable<Place["church"]>): void {
    if (kind === "stave") {
      // Dark and tarred, one roof above the other
      const wood = hex("#4a2f20"), tar = summer ? hex("#33241b") : snow;
      block(at, [-8, 8], 0, [-9, 0.8], 5.6, STONE);
      for (const [half, deep, low, high, up] of [[7.6, 5.2, 0.8, 3.4, 2.2], [6, 3.4, 5.2, 8, 3.2], [2.6, 2.2, 10.6, 13.2, 1.9], [1.7, 1.5, 14.6, 16.6, 1.5]]) { block(at, [-half, half], 0, [low, high], deep, wood); roof(at, half, deep, high, up, 0.7, tar, 5); }
      lathe(at, [[1.1, 0], [0.08, 7.5]], 17.6, hex("#33241b"));
      for (const a of [-4.5, -1.5, 1.5, 4.5]) boxes.add(at(a - 0.35, 5.2, 2.3), at(a + 0.35, 5.2, 2.3), 0.08, 0.7, pane);
      for (const a of [-8.4, 8.4]) sticks.add(at(a * 0.98, 0, 5.6), at(a * 1.12, 0, 7.4), 0.14, 0.14, wood, 0.4);
      return;
    }
    const wall = kind === "wood" ? hex("#7a4f30") : hex("#efe9dc"), tower = kind === "wood" ? wall : hex("#f4efe4");
    block(at, [-9, 9], 0, [-9, 6.6], 4.4, wall);
    roof(at, 9, 4.4, 6.6, 5.4, 0.5, snow);
    for (const f of [-1, 1]) for (const a of [-5.5, -1.8, 1.9, 5.6]) { boxes.add(at(a - 0.55, f * 4.4, 3.4), at(a + 0.55, f * 4.4, 3.4), 0.07, 1.5, glass); }
    block(at, [-14.4, -9], 0, [-9, 18], 2.7, tower);
    block(at, [-14.8, -8.6], 0, [17.8, 18.5], 3.1, STONE);
    const mid = -11.7, dark: Color = [0.16, 0.18, 0.22];
    for (const f of [-1, 1]) {
      boxes.add(at(mid - 0.75, f * 2.7, 15.8), at(mid + 0.75, f * 2.7, 15.8), 0.06, 1.1, night ? pane : dark);
      boxes.add(at(mid - 1, f * 2.72, 12.4), at(mid + 1, f * 2.72, 12.4), 0.07, 1, hex("#23384f"));
      for (const [a, b, up, w] of [[0, 0.07, 0.4, 0.45], [0, 0.55, 0, 0.06]]) boxes.add(at(mid + a - 0.05, f * 2.74, 12.4 + up), at(mid + b, f * 2.74, 12.4 + up), 0.09, w, hex("#e6c25a"));
    }
    if (kind === "onion") lathe(at, [[2.5, 0], [2, 0.7], [2.7, 2], [2.75, 3], [1.9, 4.8], [0.8, 6.3], [0.75, 7.6], [0.95, 8.2], [0.12, 10]], 18.4, hex("#4e8b78"), mid);
    else lathe(at, [[3.2, 0], [0.12, kind === "wood" ? 8.5 : 13]], 18.3, kind === "wood" ? SHINGLE : hex("#7e3a33"), mid);
    const tip = kind === "onion" ? 28.4 : kind === "wood" ? 26.8 : 31.3, gold = hex("#e6c25a");
    sticks.add(at(mid, 0, tip - 0.3), at(mid, 0, tip + 1.9), 0.09, 0.09, gold);
    sticks.add(at(mid - 0.6, 0, tip + 1.2), at(mid + 0.6, 0, tip + 1.2), 0.09, 0.09, gold);
  }
  function maypole(at: At): void {
    const blue = hex("#2f7fc4"), green = hex("#2f6b3f");
    for (let k = 0; k < 11; k++) sticks.add(at(0, 0, 2 * k), at(0, 0, 2 * k + 2), 0.3 - 0.012 * k, 0.3 - 0.012 * k, k % 2 ? WHITE : blue);
    for (const [up, r] of [[17.6, 1.7], [20, 1.1]]) for (let i = 0; i < 12; i++) { const [a, b] = [i, i + 1].map((k) => k * Math.PI / 6); sticks.add(at(r * Math.cos(a), r * Math.sin(a), up), at(r * Math.cos(b), r * Math.sin(b), up), 0.2, 0.2, green); }
    // The signs of the trades
    [6.5, 9.5, 12.5, 15].forEach((up, k) => { const w = 3.2 - 0.45 * k; boxes.add(at(-w, 0, up), at(w, 0, up), 0.09, 0.09, WHITE); for (const a of [-1, -0.5, 0.5, 1]) boxes.add(at(a * w - 0.42, 0, up + 0.62), at(a * w + 0.42, 0, up + 0.62), 0.06, 0.5, ["#c0392b", "#e0a526", "#2f7d5b", "#2c5f9e"].map(hex)[Math.floor(4 * scatter(9 * k + 3 * a + 20))]); });
    lathe(at, [[0.9, 0], [0.05, 3]], 22, green);
  }
  /** Hay dries on it in summer. */
  function rack(at: At): void {
    for (let i = 0; i <= 5; i++) sticks.add(at(-10 + 4 * i, 0, -3), at(-10 + 4 * i, 0, 5.4), 0.19, 0.19, SHINGLE);
    for (let k = 0; k < 7; k++) sticks.add(at(-10.4, 0, 0.9 + 0.62 * k), at(10.4, 0, 0.9 + 0.62 * k), 0.07, 0.07, hex("#7d6552"));
    roof(at, 10.6, 0.9, 5.4, 0.9, 0.4, snow, 4);
  }
  function barn(at: At): void {
    const red = hex("#96291f");
    block(at, [-10, 10], 0, [-9, 0.6], 6, STONE);
    block(at, [-10, 10], 0, [0.6, 6], 6, red);
    // Steep below and flatter above
    for (let k = 0; k < 10; k++) { const w = k < 5 ? 6 - 0.36 * k : 4.2 - 0.84 * (k - 5), up = k < 5 ? 6 + 0.72 * k : 9.6 + 0.4 * (k - 5), more = k < 5 ? 0.72 : 0.4; block(at, [-10, 10], 0, [up, up + more], w - 0.1, red); block(at, [-9.6, 9.6], 0, [up + 0.1, up + more + 0.12], w + 0.12, summer ? hex("#5d6268") : snow); }
    for (const a of [-10, -5, 0, 5, 10]) for (const f of [-1, 1]) block(at, [a - 0.14, a + 0.14], f * 6, [0.6, 6], 0.1, WHITE);
    boxes.add(at(-2.2, 6, 2.5), at(2.2, 6, 2.5), 0.12, 1.9, WHITE);
    boxes.add(at(-1.9, 6, 2.5), at(1.9, 6, 2.5), 0.16, 1.6, mixed(red, [0, 0, 0], 0.25));
    drum(at, 2.4, -9, 13, hex("#aeb6bd"), 15);
    sticks.add(at(15, 0, 12.8), at(15, 0, 12.9), 2.3, 2.3, snow);
  }
  /** On the island across the water: hot water for the town, and a restaurant on top. */
  function arctura(at: At): void {
    drum(at, 6.6, -10, 44, hex("#c4ccd4"));
    for (let i = 0; i < 8; i++) { const a = Math.PI * (i + 0.5) / 4, [c, s] = [6.75 * Math.cos(a), 6.75 * Math.sin(a)]; sticks.add(at(c, s, 0), at(c, s, 44), 0.3, 0.3, night ? [0.9, 1.15, 1.6] : hex("#8d99a5")); }
    drum(at, 8.2, 44, 45.4, STEEL);
    drum(at, 9.6, 45.4, 48.6, night ? [2.1, 1.6, 0.85] : hex("#5a7286"));
    drum(at, 10.2, 48.6, 50, WHITE);
    drum(at, 6, 50, 53, night ? [1.5, 1.2, 0.7] : hex("#6b8396"));
    drum(at, 6.6, 53, 54, WHITE);
    sticks.add(at(0, 0, 54), at(0, 0, 66), 0.4, 0.4, STEEL, 0.3);
    if (night) sticks.add(at(0, 0, 66), at(0, 0, 66.1), 0.55, 0.55, [6, 0.5, 0.4]);
  }
  /** Four legs of wood, with a roof over the last floor. */
  function lookout(at: At): void {
    const wood = hex("#8a6340"), w = (up: number) => 4.4 - 0.095 * up, floors = [7, 14, 21, 27];
    for (const a of [-1, 1]) for (const f of [-1, 1]) sticks.add(at(a * w(0), f * w(0), -3), at(a * w(29), f * w(29), 30), 0.32, 0.32, wood, 0.7);
    floors.forEach((up, k) => {
      const low = k ? floors[k - 1] : 0, [x, y] = [w(low), w(up)];
      block(at, [-y - 0.5, y + 0.5], 0, [up - 0.15, up + 0.12], y + 0.5, wood);
      for (const s of [-1, 1]) { for (const [a, b] of [[-1, 1], [1, -1]]) { sticks.add(at(a * x, s * x, low), at(b * y, s * y, up), 0.13, 0.13, wood); sticks.add(at(s * x, a * x, low), at(s * y, b * y, up), 0.13, 0.13, wood); } boxes.add(at(-y - 0.4, s * (y + 0.4), up + 1), at(y + 0.4, s * (y + 0.4), up + 1), 0.05, 0.14, wood); }
    });
    roof(at, 2, 2, 30, 2.4, 0.9, snow, 6);
  }
  /** The old radar station on the summit. */
  function domes(yard: Yard): void {
    for (const [along, forth, high, r] of [[-9, 0, 11, 6.2], [12, -3, 7, 5]]) {
      const at = yard.turned(0, along, forth);
      drum(at, 0.72 * r, -10, high, hex("#9aa3aa"));
      drum(at, 0.8 * r, high - 1, high, STEEL);
      sticks.add(at(0, 0, high + 0.72 * r), at(0, 0, high + 0.72 * r + 0.05), r, r, WHITE);
    }
  }
  /** Where they ski in summer: a tunnel of snow under a round roof. */
  function hall(at: At): void {
    const grey = hex("#8f9ba6");
    for (let k = 0; k < 6; k++) { const a = Math.PI / 2 * k / 6, b = Math.PI / 2 * (k + 1) / 6; block(at, [-34, 34], 0, [k ? 2 + 7 * Math.sin(a) : -9, 2 + 7 * Math.sin(b)], 10 * Math.cos(a), k > 2 ? mixed(grey, snow, 0.8) : grey); }
    for (let a = -34; a <= 34; a += 8.5) for (let k = 0; k < 6; k++) { const [p, q] = [k, k + 1].map((x) => Math.PI / 2 * x / 6); sticks.add(at(a, 10.2 * Math.cos(p), 2 + 7.2 * Math.sin(p)), at(a, 10.2 * Math.cos(q), 2 + 7.2 * Math.sin(q)), 0.22, 0.22, WHITE); }
    block(at, [34, 45], 0, [-9, 6], 8, hex("#5f6f7d"));
    boxes.add(at(35, 8, 2.6), at(44, 8, 2.6), 0.1, 1.5, pane);
  }
  function mill(a: number, u: number): void {
    const at = yard(a, u, 5)?.at;
    if (!at) return;
    sticks.add(at(0, 0, -4), at(0, 0, HUB), 1.5, 1.5, WHITE, 0.55);
    boxes.add(at(0, -3.4, HUB + 0.3), at(0, 1.4, HUB + 0.3), 1.05, 1.05, WHITE);
    if (night) sticks.add(at(0, -2.6, HUB + 2), at(0, -2.6, HUB + 2.05), 0.5, 0.5, [6, 0.5, 0.4]);
    const hub = at(0, 2, HUB + 0.3), [x, , z] = at(1, 2, 0);
    live.mills.push({ hub, way: [x - hub[0], z - hub[2]] });
  }
  /** A slope through the woods behind the range, with the chairs going up beside it. */
  function lift(a: number): void {
    const [f, t]: [number, number][] = [[a, TARGETS + 38], [a + 62, TARGETS + 118]], spot = (k: number, x: number): [number, number] => { const l = Math.hypot(t[0] - f[0], t[1] - f[1]); return on(f[0] + (t[0] - f[0]) * k + (t[1] - f[1]) / l * x, f[1] + (t[1] - f[1]) * k - (t[0] - f[0]) / l * x); };
    const at = (k: number, x: number, up: number): Vec => { const [px, pz] = spot(k, x); return [px, ground(px, pz) + up, pz]; }, dark = hex("#46525e"), HIGH = 8.5;
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      const p = at(k, -11, HIGH), [l, r] = [at(k, -13.4, 0), at(k, -8.6, 0)].map(([x, , z]): Vec => [x, p[1], z]);
      sticks.add(at(k, -11, -2), p, 0.36, 0.36, dark, 0.7);
      boxes.add(l, r, 0.16, 0.2, dark);
    }
    for (let i = 0; i < 4; i++) for (const x of [-13.2, -8.8]) sticks.add(at(i / 4, x, 0).map((v, j) => j === 1 ? at(i / 4, -11, HIGH)[1] : v) as Vec, at((i + 1) / 4, x, 0).map((v, j) => j === 1 ? at((i + 1) / 4, -11, HIGH)[1] : v) as Vec, 0.05, 0.05, dark);
    // Its houses, the fences along the slope, and lamps at night
    for (const k of [-0.03, 1.03]) { const [x, y, z] = at(k, -11, 0), a: At = (l, f, up) => [x + fx * l - fz * f, y + up, z + fz * l + fx * f]; block(a, [-4.5, 4.5], 0, [-9, 4.2], 3, hex("#a9b3bb")); block(a, [-5, 5], 0, [4.2, 4.7], 3.5, snow); boxes.add(a(-3.4, side * -3, 2.2), a(3.4, side * -3, 2.2), 0.06, 0.9, pane); }
    for (let k = 0.05; k < 1; k += 0.06) for (const x of [-6, 17]) sticks.add(at(k, x, 0), at(k, x, 1.6), 0.07, 0.07, hex(x < 0 ? "#d8322c" : "#2b6cb8"));
    if (night) for (const k of [0.15, 0.42, 0.7, 0.97]) { const p = at(k, 18.5, 9); sticks.add(at(k, 18.5, 0), p, 0.12, 0.12, dark); boxes.add([p[0] - 0.5, p[1], p[2]], [p[0] + 0.5, p[1], p[2]], 0.2, 0.25, [7, 7.2, 7.6]); }
    const [ax, az] = spot(0, 0), [bx, bz] = spot(1, 0), l2 = (bx - ax) ** 2 + (bz - az) ** 2;
    slopes.push(([x, , z]) => { const k = ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2; if (k < -0.22 || k > 1.3) return false; const c = ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / Math.sqrt(l2); return Math.abs(c) < 20; });
    live.lift = [0, 0.25, 0.5, 0.75, 1].map((k) => at(k, -11, HIGH));
    clear.push({ x: (ax + bx) / 2, z: (az + bz) / 2, r: 55 });
  }
  /** A jump beside the range, seen from the side: the steel track they come down, the table, and the slope they land on. `size`: next to the one on the Holmenkollen; `more`: metres further out. */
  function jump(size: number, more: number): void {
    const { p: m } = course.at(course.mats.from + 88), far = TARGETS + 88 * Math.max(0.72, size) + more, spotOf = (a: number, u: number): [number, number] => [m[0] + fx * a * size - fz * side * (far + u * size), m[2] + fz * a * size + fx * side * (far + u * size)];
    const base = Math.min(...[-20, 20, 60, 95].map((a) => ground(...spotOf(a, 0)))), spot = (a: number, u: number, y: number): Vec => { const [x, z] = spotOf(a, u); return [x, base + y * size, z]; };
    const steel: Color = [0.82, 0.85, 0.89], dark = hex("#4c5865"), white: Color = summer ? hex("#6f9a55") : [0.95, 0.97, 1], beam = (a: Vec, b: Vec, wide: number, high: number, color: Color) => boxes.add(a, b, wide * size, high * size, color);
    // The way down gets flatter towards the table
    const high = (a: number) => { const t = (a + 118) / 100; return 19 + 49 * (1 - t) ** 1.7; }, STEPS = 16, run = Array.from({ length: STEPS + 1 }, (_, i) => -118 + 100 * i / STEPS);
    for (let i = 0; i < STEPS; i++) {
      const [a, b] = [run[i], run[i + 1]], ya = high(a), yb = high(b);
      beam(spot(a, 0, ya), spot(b, 0, yb), 2.6, 0.9, dark);
      beam(spot(a, 0, ya + 0.95), spot(b, 0, yb + 0.95), 1.6, 0.1, white);
      for (const w of [-2.7, 2.7]) beam(spot(a, w, ya + 1), spot(b, w, yb + 1), 0.14, 1.7, steel);
      if (i % 3 === 1) for (const w of [-2, 2]) { const foot = spotOf(a, w); sticks.add([...spot(a + (i < 8 ? 10 : 2), w * 2, 0)].map((v, j) => j === 1 ? ground(...foot) - 2 : v) as Vec, spot(a, w, ya - 0.8), 0.42 * size, 0.42 * size, steel, 0.7); }
    }
    // The tower at the top
    const top = high(-118);
    beam(spot(-125, 0, top / 2 - 4), spot(-120, 0, top / 2 - 4), 2.4, top / 2 + 4, steel);
    beam(spot(-129, 0, top + 3.6), spot(-115, 0, top + 3.6), 4.6, 2.3, night ? glass : hex("#2f3d4d"));
    beam(spot(-130, 0, top + 6.3), spot(-114, 0, top + 6.3), 5.1, 0.45, steel);
    beam(spot(-130, 0, top + 1), spot(-114, 0, top + 1), 5.1, 0.35, steel);
    // Where they land, with snow heaped up on both sides
    const land = (a: number) => { const t = (a + 14) / 118; return 1 + 14 * (1 - t * t * (3 - 2 * t)); };
    for (let i = 0; i < 16; i++) {
      const a = -14 + 118 * i / 16, b = -14 + 118 * (i + 1) / 16;
      for (let k = 0; k < 6; k++) beam(spot(a, 0, land(a) - 8 - 1.5 * k), spot(b, 0, land(b) - 8 - 1.5 * k), 12 + 1.9 * k, 8, white);
      for (const w of [-12.4, 12.4]) beam(spot(a, w, land(a) + 0.3), spot(b, w, land(b) + 0.3), 0.18, 0.7, i % 2 ? steel : hex("#c9302c"));
    }
    slopes.push(([x, , z]) => { const dx = x - m[0], dz = z - m[2], a = (dx * fx + dz * fz) / size, u = ((-dx * fz + dz * fx) * side - far) / size; return Math.abs(u) < 23 && a > -134 && a < 112; });
    for (const a of [-95, -40, 15, 70]) { const [x, z] = spotOf(a, 0); clear.push({ x, z, r: 30 * size }); lit.push({ p: [x, 0, z], reach: 34 * size }); }
  }

  // The biggest first: the others find a place around them
  let more = 0;
  for (const size of place.jumps ?? []) { jump(size, more); more += 34 * size; }
  if (place.lift) lift(-40);
  if (place.hall) { const y = yard(-10, 154, 36); if (y) hall(y.at); }
  if (place.tower === "arctura") { const y = yard(-34, 150, 11); if (y) arctura(y.at); }
  if (place.tower === "lookout") { const y = yard(-30, 134, 8); if (y) lookout(y.at); }
  if (place.tower === "domes") { const y = yard(-20, 146, 20); if (y) domes(y); }
  for (let i = 0; i < (place.mills ?? 0); i++) mill(-150 + 62 * i, i % 2 ? 158 : 138);
  if (place.church) { const y = yard(-52, 128, 16); if (y) church(y.turned(place.church === "stave" ? 0.5 : 0.35), place.church); }
  if (place.maypole) { const y = yard(-14, 122, 6); if (y) maypole(y.at); }
  if (place.barn) { const y = yard(-30, 128, 18); if (y) barn(y.turned(-0.4)); }
  for (let i = 0; i < (place.racks ?? 0); i++) { const y = yard(-70 + 40 * i, 122 + 12 * (i % 2), 11); if (y) rack(y.turned(0.5 * (scatter(i + 8) - 0.5))); }
  if (place.houses) {
    const [kind, many] = place.houses;
    // Some behind the stand, and the rest up the hill behind the targets
    for (let i = 0; i < many; i++) { const y = i % 3 === 0 ? yard(-60 + 40 * i, -52, 8) : yard(-78 + 24 * i + 8 * scatter(i + 31), 126 + 26 * scatter(i + 40), 8); if (y) house(y.turned(1.1 * (scatter(i + 60) - 0.5)), kind, i); }
  }
  return { ...live, lit, inTheWay: (p) => clear.some((c) => Math.hypot(c.x - p[0], c.z - p[2]) < c.r + 2) || slopes.some((s) => s(p)) };
}

/** The wheels turn faster in more wind, and the chairs go round. */
export function moving({ mills, lift }: Moving, t: number, blown: number, near: (p: Vec) => boolean, sticks: Shapes): void {
  mills.forEach(({ hub: [x, y, z], way: [wx, wz] }, i) => {
    for (let k = 0; k < 3; k++) { const a = 0.35 * t + 0.08 * blown + 2.1 * i + k * 2.0944, c = Math.cos(a), s = Math.sin(a); sticks.add([x + wx * c * 1.2, y + 1.2 * s, z + wz * c * 1.2], [x + wx * c * BLADE, y + BLADE * s, z + wz * c * BLADE], 0.62, 0.3, WHITE, 0.25); }
    sticks.add([x, y, z], [x, y + 0.05, z], 1.05, 1.05, WHITE);
  });
  if (!lift || !near(lift[0])) return;
  const from = lift[0], to = lift[lift.length - 1], l = Math.hypot(to[0] - from[0], to[2] - from[2]), rx = (to[2] - from[2]) / l, rz = -(to[0] - from[0]) / l, dark = hex("#2f3942"), seat = hex("#d9a52e"), MANY = 9;
  for (const way of [-1, 1]) for (let i = 0; i < MANY; i++) {
    const k = ((i + 0.021 * t * MANY / 4) / MANY) % 1, s = way > 0 ? k : 1 - k, post = Math.min(lift.length - 2, Math.floor(s * (lift.length - 1))), part = s * (lift.length - 1) - post, x = from[0] + (to[0] - from[0]) * s + 2.2 * way * rx, y = lift[post][1] + (lift[post + 1][1] - lift[post][1]) * part, z = from[2] + (to[2] - from[2]) * s + 2.2 * way * rz;
    sticks.add([x, y, z], [x, y - 2.4, z], 0.06, 0.06, dark);
    sticks.add([x - rx * 0.9, y - 2.5, z - rz * 0.9], [x + rx * 0.9, y - 2.5, z + rz * 0.9], 0.28, 0.28, seat);
  }
}
