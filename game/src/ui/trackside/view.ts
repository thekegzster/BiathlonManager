// The race from beside the track, as on television: the real loop with its climbs, everyone where
// they really are, and a camera that cuts between them. The race itself knows nothing about it.
import { clamp, sortBy, surname } from "../../core/util.ts";
import { firedBy, MATS, type Place, type Shoot, targetStates } from "../../race/live.ts";
import type { RaceEvent } from "../../race/simulate.ts";
import type { RaceType } from "../../core/types.ts";
import { snowfall } from "../stage.ts";
import { flagColors, flagFile } from "../theme.ts";
import { TICK_MS } from "../scenes.ts";
import { type Course, courseOf, type Vec } from "./course.ts";
import { type Camera, type Color, hex, Painter, project, Shapes } from "./draw.ts";
import { type Now, whereIs, type Walker, walkers } from "./paths.ts";
import { type Body, biathlete } from "./people.ts";
import { build, drawFan, type Fan, fans, type Look, lookOf, targetAt, type World } from "./scene.ts";

/** What the race tells the camera, about twice a second. */
export interface Scene {
  events: readonly RaceEvent[];
  shoots: Shoot[];
  type: RaceType;
  venue: string;
  km: number;
  /** Changes with every race. */
  day: string;
  time: number;
  pace: number;
  running: boolean;
  nation: string;
  /** Whom to follow, if the player has picked somebody. */
  follow: string;
  /** Everyone goes at once, or behind each other: gaps on the track count. */
  together: boolean;
  /** Labels are nations. */
  team: boolean;
  places: Map<string, Place>;
  /** Yellow and red bibs, by name. */
  bibs: Map<string, string>;
  /** Those with a name wherever they are. */
  known: ReadonlySet<string>;
  snow: number;
  wind: number;
  summer: boolean;
  crowded: boolean;
  home: string;
  own: boolean;
}

type Shot = "behind" | "front" | "beside" | "low" | "post" | "sky" | "mat" | "face";
const HOLD = { behind: 9, front: 8, beside: 8, low: 6, post: 14, sky: 0, mat: 7, face: 6 };
const FAST = 5; // from this pace on it is watched from the air
const BIBS: Record<string, Color> = { yellow: hex("#ffd21f"), red: hex("#e0322b") };

let canvas: HTMLCanvasElement | null = null, over: HTMLCanvasElement | null = null, paint: Painter | null = null, broken = false;
let scene: Scene | null = null, world: World | null = null, worldKey = "", look: Look, people: Walker[] = [], peopleOf: readonly RaceEvent[] | null = null, crowd: Fan[] = [];
let clock = 0, rate = 0, last = 0, frame = 0, seconds = 0;
let focus = "", since = 0, shot: Shot = "behind", cut = 0, post = 0, count = 0, eye: Vec = [0, 0, 0], aim: Vec = [0, 0, 0], jump = true, stroke = new Map<string, number>(), zoomed = 45;
const flags = new Map<string, HTMLImageElement>(), parts = { sticks: new Shapes(), shade: new Shapes() };
let many: Record<keyof typeof parts, ReturnType<Painter["many"]>>;

/** The browser can draw it. */
export function tracksideWorks(): boolean {
  if (broken) return false;
  if (paint) return true;
  canvas = document.createElement("canvas");
  over = document.createElement("canvas");
  try {
    paint = Painter.on(canvas);
    if (paint) many = { sticks: paint.many("stick"), shade: paint.many("stick") };
  } catch (e) { console.error(e); paint = null; }
  broken = !paint;
  canvas.addEventListener("webglcontextlost", () => { broken = true; });
  return !broken;
}
/** Who is on the picture now. */
export const inPicture = (): string => focus;

/** Goes on with what the race says; `box` is where the picture belongs. */
export function updateTrackside(box: HTMLElement, next: Scene): void {
  if (!tracksideWorks() || !paint) return;
  if (canvas!.parentElement !== box) { box.replaceChildren(canvas!, over!); jump = true; }
  const key = [next.venue, next.km, next.day, next.snow >= 0.3 ? next.snow >= 1.5 ? 2 : 1 : 0, next.home].join();
  if (key !== worldKey) {
    look = lookOf(next.venue, next.day, next.snow, next.summer);
    // The place stays the same when only the weather changes; what is no longer needed goes with it
    const course = courseOf(next.venue, next.km), colors = flagColors(next.home);
    if (world) paint.forget(world);
    world = build(paint, course, look, colors, next.crowded);
    crowd = next.crowded ? fans(course, colors, next.own ? 1 : 0.75) : [];
    if (!worldKey.startsWith([next.venue, next.km, next.day].join())) { focus = ""; jump = true; stroke.clear(); clock = next.time; }
    worldKey = key;
    peopleOf = null;
  }
  if (peopleOf !== next.events) {
    people = walkers(next.events, next.shoots, world!.course, next.type, next.together && next.type !== "PU");
    peopleOf = next.events;
  }
  // The picture is one tick behind and gets there just in time for the next
  const behind = next.time - clock;
  if (behind < -0.5 || behind > Math.max(4, 4 * next.pace)) { clock = next.time; rate = 0; jump = true; } else rate = Math.max(0, behind) / (TICK_MS + 40) * 1000;
  scene = next;
  if (!frame) { last = performance.now(); frame = requestAnimationFrame(run); }
}
function run(t: number): void {
  if (!canvas?.isConnected || !scene || broken) { frame = 0; return; }
  frame = requestAnimationFrame(run);
  if (document.querySelector(".stage")) { last = t; return; } // something else fills the screen
  const dt = Math.min(0.1, (t - last) / 1000);
  last = t;
  seconds += dt;
  clock = Math.min(scene.time, clock + rate * dt);
  picture(dt);
}

/** The one of the player's athletes it is about: whoever shoots, comes to the line, or is in front. */
function whom(out: Now[]): string {
  const { nation, follow, places } = scene!, there = new Map(out.map((o) => [o.walker.name, o]));
  if (follow && there.has(follow)) return follow;
  const mine = out.filter((o) => o.walker.nation === nation && clock <= o.walker.end + 4), all = mine.length ? mine : out.filter((o) => clock <= o.walker.end + 4);
  const urgent = (o: Now) => o.pose !== "ski" || o.walker.end - clock < 14 ? 0 : 1, rank = (o: Now) => places.get(o.walker.name)?.place ?? 99;
  const now = all.find((o) => o.walker.name === focus);
  const [best] = sortBy(all, urgent, (o) => o.pose !== "ski" ? -(o.shot?.tStart ?? 0) : rank(o));
  if (now && (seconds - since < 12 || !best) && (urgent(now) === 0 || !best || urgent(best) === 1)) return focus;
  return best?.walker.name ?? out[0]?.walker.name ?? "";
}
function next(f: Now, course: Course): Shot {
  if (scene!.pace >= FAST && scene!.running) return "sky";
  if (f.pose !== "ski") return shot === "mat" ? "face" : "mat";
  const s = f.s % course.long, home = course.long - s, up = s > course.climb.from - 20 && s < course.climb.to;
  if (f.walker.end - clock < 16 && home < 140) return "front";
  const order: Shot[] = up ? ["front", "beside", "behind", "low"] : ["behind", "beside", "post", "front", "low"];
  count++;
  return order[count % order.length];
}
/** Where the camera wants to be. */
function camera(f: Now, course: Course): Camera {
  const { s, side } = f, at = (ds: number, x: number, y: number): Vec => { const { p } = course.at(s + ds, x); return [p[0], p[1] + y, p[2]]; }, [x, y, z] = f.spot.p, way = count % 2 ? 1 : -1, k = f.s % course.long, targets = course.side;
  // In the penalty loop they aren't on the track
  if (f.pose === "ski" && Math.abs(side) > 6 && shot !== "sky") return { eye: course.at(course.loop.s - course.loop.a - 9, course.loop.side * 0.35).p.map((v, i) => i === 1 ? v + 3 : v) as Vec, to: [x, y + 0.9, z], zoom: 34 };
  switch (shot) {
    case "behind": return { eye: at(-6.6, side * 0.5 + 1.7 * way, 2.3), to: at(5, side * 0.7, 0.9), zoom: 48 };
    case "front": return { eye: at(8.5, side * 0.4 - 2.3 * way, 1.7), to: at(-2.5, side, 1), zoom: 42 };
    case "beside": return { eye: at(2.2, (k > course.mats.from - 40 ? -targets : way) * 7, 1.7), to: at(0.4, side, 1), zoom: 46 };
    case "low": return { eye: at(5.2, 3.2 * way, 0.75), to: at(-1, side, 1.05), zoom: 50 };
    case "post": {
      const { p } = course.at(post, 5 * way), d = Math.hypot(p[0] - x, p[2] - z);
      return { eye: [p[0], p[1] + 2, p[2]], to: [x, y + 1, z], zoom: clamp(700 / (d + 4), 14, 52) };
    }
    case "mat": return { eye: at(-3.6, course.mats.side - targets * 4.6, 2.15), to: at(1.6, course.mats.side + targets * 9, 0.5), zoom: 40 };
    case "face": return { eye: at(3.1, course.mats.side + targets * 2.7, 1.15), to: at(-0.6, course.mats.side - targets * 0.9, f.pose === "prone" ? 0.35 : 1), zoom: 46 };
    case "sky": {
      const a = course.at(s - 50).p, b = course.at(s + 80).p, d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, fx = (b[0] - a[0]) / d, fz = (b[2] - a[2]) / d;
      return { eye: [x - fx * 33 - fz * 11, y + 24, z - fz * 33 + fx * 11], to: [x + fx * 13, y, z + fz * 13], zoom: 44 };
    }
  }
}

/** A tree stands between the camera and them, or right in front of it. */
function hidden({ eye: a, to: b }: Camera, course: Course): boolean {
  const dx = b[0] - a[0], dz = b[2] - a[2], long = dx * dx + dz * dz || 1;
  return course.trees.some(({ p, high }) => {
    const x = p[0] - a[0], z = p[2] - a[2];
    if (Math.abs(x) > 60 || Math.abs(z) > 60) return false;
    const k = clamp((x * dx + z * dz) / long, 0, 1), up = (a[1] + k * (b[1] - a[1]) - p[1]) / high;
    return up < 1 && Math.hypot(x - k * dx, z - k * dz) < 0.5 + 0.27 * high * (1 - Math.max(0, up));
  });
}

function picture(dt: number): void {
  const { course } = world!, s = scene!, sharp = Math.min(2, devicePixelRatio || 1), w = canvas!.clientWidth, h = canvas!.clientHeight;
  if (!w || !h) return;
  for (const c of [canvas!, over!]) if (c.width !== Math.round(w * sharp) || c.height !== Math.round(h * sharp)) { c.width = Math.round(w * sharp); c.height = Math.round(h * sharp); }
  const out = people.flatMap((p) => whereIs(p, clock, course, s.together && s.type !== "PU" ? 60 : 6) ?? []), who = whom(out);
  if (who !== focus) { focus = who; since = seconds; cut = 0; }
  const f = out.find((o) => o.walker.name === focus) ?? null;
  // Cut when it is time, when they have gone past, or when something else begins
  if (f) {
    const fast = s.pace >= FAST && s.running, passed = shot === "post" && f.s - post > 9;
    if (cut <= 0 || passed || fast !== (shot === "sky") || (f.pose !== "ski") !== (shot === "mat" || shot === "face")) {
      const was = shot;
      shot = next(f, course);
      cut = HOLD[shot] || 1;
      post = f.s + 46;
      // Another place if there are trees in the way now or in a moment; right behind them it is always free
      const later = { ...f, s: f.s + 15, spot: course.at(f.s + 15, f.side) }, clear = () => !hidden(camera(f, course), course) && !hidden(camera(later, course), course);
      for (let i = 0; i < 5 && f.pose === "ski" && shot !== "sky" && !clear(); i++) { shot = next(f, course); if (i === 4) shot = "behind"; }
      cut = HOLD[shot] || 1;
      if (shot !== was || passed) jump = true;
    }
    if (s.running) cut -= dt * (shot !== "behind" && shot !== "sky" && f.pose === "ski" && hidden({ eye, to: aim, zoom: zoomed }, course) ? 12 : 1);
    const c = camera(f, course), k = jump ? 1 : 1 - Math.exp(-dt * (shot === "sky" ? 2.2 : shot === "post" ? 20 : 9)), go = f.speed * rate * dt;
    // It goes along with them, and only what is left is made up for bit by bit
    if (!jump && shot !== "post" && f.pose === "ski") { eye[0] += f.spot.fx * go; eye[2] += f.spot.fz * go; aim[0] += f.spot.fx * go; aim[2] += f.spot.fz * go; }
    eye = eye.map((v, i) => v + (c.eye[i] - v) * k) as Vec;
    aim = aim.map((v, i) => v + (c.to[i] - v) * k) as Vec;
    zoomed += (c.zoom - zoomed) * (jump ? 1 : Math.min(1, dt * 4));
    jump = false;
    eye[1] = Math.max(eye[1], course.ground(eye[0], eye[2]) + (shot === "sky" ? 19 : 0.6));
  }

  const { sticks, shade } = parts, { sun } = look.light, away = (p: Vec) => Math.hypot(p[0] - eye[0], p[2] - eye[2]), g = paint!;
  sticks.count = shade.count = 0;
  for (const o of out) {
    const { walker: a, spot } = o;
    if (away(spot.p) > 240) continue;
    // Strokes follow the speed on the snow, but nobody skates faster than they could
    const beat = (stroke.get(a.id) ?? a.lane * 2) + dt * (o.speed > 0.5 && rate > 0 ? clamp(2.6 + 0.35 * o.speed + 9 * Math.max(0, spot.grade), 3, 7) * Math.min(1.35, 0.4 + 0.6 * rate) : 0);
    stroke.set(a.id, beat);
    const [suit, trim] = suitOf(a.nation), body: Body = { spot, pose: o.pose, facing: course.side, stroke: beat, effort: clamp(0.35 + 5 * spot.grade, 0, 1), suit, trim, bib: BIBS[s.bibs.get(a.name) ?? ""] ?? null };
    biathlete(body, sticks, look.shadows ? shade : null, sun);
  }
  // The targets of everyone on the range: black until they are hit
  if (away(course.at(course.mats.from).p) < 420) {
    const taken = new Map(out.filter((o) => o.shot).map((o) => [o.shot!.mat, o.shot!]));
    const { fx, fz } = course.at(course.mats.from), dx = fz * course.side, dz = -fx * course.side; // towards the shooters
    for (let m = 1; m <= MATS; m++) {
      const states = taken.has(m) ? targetStates(taken.get(m)!, clock) : null;
      for (let i = 0; i < 5; i++) {
        if (states?.[i] === "hit" || states?.[i] === "spare") continue; // white, like what is behind it
        const p = targetAt(course, m, i);
        sticks.add([p[0] + dx * 0.04, p[1], p[2] + dz * 0.04], [p[0] + dx * 0.075, p[1], p[2] + dz * 0.075], 0.17, 0.17, [0.06, 0.07, 0.09]);
      }
    }
  }
  const { fx, fz } = f?.spot ?? { fx: 1, fz: 0 }, banner = flagColors(s.home).map(hex), loud = f && s.running ? clamp(1.2 - Math.min(...crowd.length ? [away(f.spot.p) / 60] : [1]), 0.25, 1) : 0.15;
  for (const c of crowd) if (away(c.p) < (shot === "sky" ? 130 : 85)) drawFan(c, seconds, loud, banner, sticks, [fx, 0, fz], away(c.p) < 24);

  g.begin(canvas!.width, canvas!.height, { eye, to: aim, zoom: zoomed }, look.light);
  g.ground(world!.land);
  g.ground(world!.track);
  if (world!.shade) g.ground(world!.shade, 0.3);
  const ahead: [number, number] = [aim[0] - eye[0], aim[2] - eye[2]], len = Math.hypot(...ahead) || 1, reach = Math.min(620, look.light.far * 1.5);
  g.trees(world!.trees, world!.squares.filter((q) => { const x = q.x - eye[0], z = q.z - eye[2], d = Math.hypot(x, z); return d < 170 || (d < reach && (x * ahead[0] + z * ahead[1]) / (d * len) > 0.45); }).map((q) => [q.from, q.amount]), look.trees);
  g.shapes(world!.boxes, false);
  g.shapes(world!.sticks, true);
  for (const k of ["shade", "sticks"] as const) g.refill(many[k], parts[k]);
  g.shapes(many.shade, true, true);
  g.shapes(many.sticks, true);
  names(out, f, w, h, sharp);
}
const suits = new Map<string, [Color, Color]>();
function suitOf(nation: string): [Color, Color] {
  let s = suits.get(nation);
  // Nobody races in white: it would be lost in the snow
  if (!s) { const [a, b] = sortBy(flagColors(nation), (c) => c === "#ffffff" ? 1 : 0); suits.set(nation, s = [hex(a), hex(b ?? "#ffffff")]); }
  return s;
}

/** Name tags above their heads, and the falling snow. */
function names(out: Now[], f: Now | null, w: number, h: number, sharp: number): void {
  const c = over!.getContext("2d")!, s = scene!, taken: { x: number; y: number; w: number }[] = [];
  c.setTransform(sharp, 0, 0, sharp, 0, 0);
  c.clearRect(0, 0, w, h);
  if (!s.summer) snowfall(c, w, h, seconds, s.snow, s.wind);
  c.font = '700 12px Inter, "Segoe UI", sans-serif';
  c.textBaseline = "middle";
  const near = out.flatMap((o) => { const [x, y, z] = o.spot.p, top = project(paint!.view, [x, y + (o.pose === "prone" ? 0.9 : 2.05), z]); return top && top.x > 0.02 && top.x < 0.98 && top.y > 0 && top.y < 1 ? [{ o, top }] : []; });
  const rank = (o: Now) => o === f ? 0 : o.walker.nation === s.nation ? 1 : s.known.has(o.walker.name) || s.known.has(o.walker.nation) ? 2 : 3;
  let shown = 0;
  for (const { o, top } of sortBy(near, (n) => rank(n.o), (n) => n.top.away)) {
    if (top.away > 190 || (rank(o) === 3 && top.away > 70) || ++shown > 6) continue;
    const { walker: a } = o, place = s.places.get(a.name)?.place, apart = f && o !== f && s.together ? s.places.get(a.name)?.gap : undefined, mine = f && s.places.get(f.walker.name)?.gap;
    const gap = apart !== undefined && mine !== undefined && mine !== null ? apart - mine : null, by = gap !== null && Math.abs(gap) < 60 ? `${gap < 0 ? "+" : "\u2212"}${Math.abs(gap).toFixed(1)}` : "";
    const name = s.team ? a.nation : surname(a.name), text = `${place ?? ""} ${name}`.trim(), wide = 30 + c.measureText(text).width + (by ? 8 + c.measureText(by).width : 0), x = clamp(top.x * w - wide / 2, 4, w - wide - 4);
    let y = Math.max(13, top.y * h - 13), tries = 0;
    while (taken.some((t) => Math.abs(t.y - y) < 21 && x < t.x + t.w + 4 && t.x < x + wide + 4) && tries++ < 5) y -= 21;
    if (y < 12 || tries > 4) continue;
    taken.push({ x, y, w: wide });
    c.fillStyle = o === f ? "rgba(246,248,251,0.95)" : "rgba(14,18,26,0.78)";
    c.beginPath();
    c.roundRect(x, y - 10, wide, 20, 4);
    c.fill();
    let flag = flags.get(a.nation);
    if (!flag) { flag = new Image(); flag.src = flagFile(a.nation); flags.set(a.nation, flag); }
    if (flag.complete && flag.naturalWidth) c.drawImage(flag, x + 6, y - 5, 15, 10);
    c.fillStyle = o === f ? "#10151d" : "#fff";
    c.fillText(text, x + 25, y + 0.5);
    if (by) { c.fillStyle = "#a9b7c9"; c.fillText(by, x + wide - 5 - c.measureText(by).width, y + 0.5); }
  }
}
/** What lies ahead of whoever is on the picture. */
export function aheadOf(): { text: string; climb: number } | null {
  const w = people.find((p) => p.name === focus && clock <= p.end + 4 && clock >= p.start), o = w && world && whereIs(w, clock, world.course, 0);
  if (!world || !o) return null;
  const { long, climb, mats } = world.course, s = o.s % long, to = (x: number) => Math.max(0, 10 * Math.round((x - s) / 10)), grade = 100 * o.spot.grade;
  if (o.shot) return { text: `${firedBy(o.shot, clock)} of ${o.shot.shotTimes!.length} shots`, climb: 0 };
  const lastLap = w.pieces[w.pieces.length - 1].s1 - o.s < long;
  const text = s < climb.from ? `${to(climb.from)} m to the big climb` : s < climb.to ? "On the big climb" : lastLap ? `${to(long)} m to the line` : s < mats.from ? `${to(mats.from)} m to the range` : "";
  return { text, climb: Math.round(grade) };
}
