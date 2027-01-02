// The race from beside the track, as on television: the real loop with its climbs, everyone where
// they really are, and a camera that cuts between them. The race itself knows nothing about it.
import { clamp, formatMS, hash, sortBy, surname } from "../../core/util.ts";
import { aimedAt, checkpointName, firedBy, leaderboardAt, MATS, type Place, type Shoot, targetStates } from "../../race/live.ts";
import { PACE_NAME } from "../../race/pace.ts";
import { decides, lastShotNext } from "../../race/deciding.ts";
import { isTeamRace } from "../../race/formats.ts";
import type { RaceEvent } from "../../race/simulate.ts";
import type { TurningPoint } from "../../race/turning_point.ts";
import type { RaceType } from "../../core/types.ts";
import { PRONE_RING } from "../parts.ts";
import { play } from "../sound.ts";
import { flagColors, flagFile } from "../theme.ts";
import { type Course, courseOf, onMat, type Spot, timingAt, type Vec } from "./course.ts";
import { type Camera, type Color, hex, Painter, project, Shapes, Specks } from "./draw.ts";
import { Figures } from "./figure.ts";
import { moving } from "./landmarks.ts";
import { byMat, ease, clearOf, driveAt, type Now, orderOnTrack, rangePlace, sinceThere, tiredAt, whereIs, type Walker, walkers } from "./paths.ts";
import { biathlete, type Body, cadence, type Touch } from "./people.ts";
import { listen, type Skier } from "./hearing.ts";
import { makeRoom } from "./roomy.ts";
import { startCamera, startLanes } from "./gates.ts";
import { type Honours, honoursCamera, honoursEnd, placesOf, theStand } from "./podium.ts";
import { build, type Fan, fanFlag, fans, fanSign, flagOf, type Look, lookOf, POLE, targetAt, targetGap, type World } from "./scene.ts";
import { type Cut, front, type Take, takeFrom } from "./show.ts";
import { type Posters, Signs } from "./stadium.ts";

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
  /** The player's athletes who are left to themselves: the picture doesn't go to them for their shooting. */
  alone?: ReadonlySet<string>;
  /** They come to the range to shoot for the player: the picture may not be behind. */
  coming?: boolean;
  /** The same events, with the time after a shooting taken at the timing line. */
  seen?: readonly RaceEvent[];
  /** Everyone goes at once, or behind each other: gaps on the track count. */
  together: boolean;
  /** Labels are nations. */
  team: boolean;
  places: Map<string, Place>;
  /** Yellow and red bibs, by name. */
  bibs: Map<string, string>;
  /** The numbers on them, by name or nation. */
  numbers?: Record<string, number>;
  /** Those with a name wherever they are. */
  known: ReadonlySet<string>;
  snow: number;
  wind: number;
  summer: boolean;
  crowded: boolean;
  home: string;
  own: boolean;
  /** Somebody who isn't really there, to chase: as `label` calls them. */
  ghost?: { id: string; of: string; events: readonly RaceEvent[]; label: string } | null;
  /** The camera stays at one place instead of going along with somebody. */
  post?: "range" | "finish" | null;
  /** A pursuit: until when it is about the start, where they go one after the other. */
  starts?: number;
  /** Whoever races for the last time, with the teammates who wait for them behind the line. */
  byes?: { name: string; friends: { name: string; nation: string; woman: boolean }[] }[];
  /** Two come over the line almost together: then it stands still until the camera there has told them apart. */
  photo?: Photo | null;
}
export interface Photo { at: number; gap: number; race: unknown; pair: { name: string; nation: string; place: number }[] }

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
type Shot = "behind" | "front" | "beside" | "low" | "post" | "sky" | "mat" | "face" | "loop" | "round" | "plate" | "line" | "swap" | "clock" | "home";
const HOLD = { behind: 11, front: 10, beside: 10, low: 8, post: 14, sky: 10, mat: 9, face: 8, loop: 12, round: 12, plate: 9, line: 9, swap: 20, clock: 40, home: 30 };
/** Shots that only fit one place. */
const PLACE = (f: Now): readonly Shot[] | null => f.pose !== "ski" ? ["mat", "face", "plate"] : f.piece?.kind === "loop" ? ["loop", "round"] : swapping(f.walker) ? ["swap", "swap"] : leaving(f.walker) ? ["clock", "clock"] : null, SPECIAL: readonly Shot[] = ["mat", "face", "loop", "round", "plate", "line", "swap", "clock"];
/** A handover, from when the one who comes in is close until the next one is away. */
const swapping = ({ from, to, start, end }: Walker): boolean => !film && ((!!to && clock > end - 5.2) || (!!from && clock < start + 2.3));
/** Their way from the mat to the timing line, and just over it. */
const leaving = (w: Walker, after = 0.8): boolean => !film && !!w.pieces.some((p) => p.kind === "mat" && p.t1 + after <= clock && p.t1 > clock - 150) && !!scene?.seen?.some((e) => e.fullName === w.name && e.checkpointType === "SHOOT" && !e.isFinish && !e.lapped && e.tStart < clock && e.tEnd > clock - 1.8);
/** Coming to the finish line, or just over it: watched from in front, and then round them as they let it run. */
const finishing = ({ to, end }: Walker): boolean => !film && !to && clock > end - 9;
// When the race runs faster than this, the picture doesn't: it shows a while of real skiing, and
// then fades to where the race has got to by then
const CALM = 2, SCENE_SEC = 6.5;
const LATE = 0.7; // the picture is this many seconds behind, so that it never has to wait
const WHITE: Color = [0.95, 0.96, 0.98], BIBS: Record<string, Color> = { yellow: hex("#ffd21f"), red: hex("#e0322b") };

let canvas: HTMLCanvasElement | null = null, held: HTMLCanvasElement | null = null, over: HTMLCanvasElement | null = null, card: HTMLElement | null = null, arrival: HTMLElement | null = null, cost: HTMLElement | null = null, slit: HTMLElement | null = null, paint: Painter | null = null, broken = false;
let scene: Scene | null = null, world: World | null = null, worldKey = "", look: Look, people: Walker[] = [], peopleOf: readonly RaceEvent[] | null = null, crowd: Fan[] = [];
let women = new Set<string>(), clock = 0, rate = 0, last = 0, frame = 0, seconds = 0, air = 0, told = 0, shown = 0, fade = 0, fadeSec = 1;
let focus = "", since = 0, shot: Shot = "behind", cut = 0, post = 0, count = 0, eye: Vec = [0, 0, 0], aim: Vec = [0, 0, 0], jump = true, stroke = new Map<string, number>(), zoomed = 45, began = 0;
const flags = new Map<string, HTMLImageElement>(), sticks = new Shapes(), smooth = new Shapes(), figures = new Figures(), discs = new Shapes(), blocks = new Shapes(), banners = new Signs(), specks = new Specks(), airy = new Figures(), poles = new Shapes();
let many: ReturnType<Painter["many"]>, fine: ReturnType<Painter["many"]>, round: ReturnType<Painter["many"]>, cubes: ReturnType<Painter["many"]>, cloths: ReturnType<Painter["many"]>, thin: ReturnType<Painter["many"]>;

/** The browser can draw it. */
export function tracksideWorks(): boolean {
  if (broken) return false;
  if (paint) return true;
  canvas = document.createElement("canvas");
  held = document.createElement("canvas");
  over = document.createElement("canvas");
  card = document.createElement("div");
  card.className = "watch__passed";
  cost = document.createElement("div");
  cost.className = "watch__loop";
  arrival = document.createElement("div");
  arrival.className = "watch__home";
  slit = document.createElement("div");
  slit.className = "watch__photo";
  slit.addEventListener("click", () => { if (photo) photo.t = Infinity; });
  try {
    paint = Painter.on(canvas);
    if (paint) [many, fine, round, cubes, cloths, thin] = [paint.many("stick"), paint.many("fine"), paint.many("disc"), paint.many("box"), paint.many("sign"), paint.many("fine")];
  } catch (e) { console.error(e); paint = null; }
  broken = !paint;
  for (const what of ["pointermove", "pointerdown"] as const) canvas.addEventListener(what, underPointer);
  canvas.addEventListener("webglcontextlost", () => { broken = true; });
  return !broken;
}
/** A short piece of the race once more, slowly. */
interface Film extends TurningPoint { to: number; slow: number; done: () => void; /** It stands still while this is true. */ held?: () => boolean; /** From where it is filmed until `at`, and from then on. */ views?: [Shot, Shot] }
let film: Film | null = null;
export function filmAgain(box: HTMLElement, point: TurningPoint, sceneAt: (time: number) => Scene, done: () => void): void {
  const [before, after] = { sprint: [3.9, 0.9], pass: [4.4, 2.6], shot: [2.3, 2.3] }[point.kind], set = (at: number) => updateTrackside(box, { ...sceneAt(at), time: at - before, running: true, pace: 1, follow: point.name, places: new Map() });
  film = null;
  release();
  set(point.at);
  if (!people.length) return done();
  // To the moment when one is really past the other
  const [a, b] = [point.name, point.other].map((n) => people.find((p) => p.name === n)), ahead = (t: number) => { const [x, y] = [a, b].map((p) => p && whereIs(p, t, world!.course, 0)); return x && y ? x.s - y.s : null; };
  let { at } = point;
  if (point.kind === "pass") for (let t = at - 25; t < at + 25; t += 0.1) { const was = ahead(t), is = ahead(t + 0.1); if (was !== null && is !== null && was <= 0 && is > 0) { at = t; break; } }
  if (at !== point.at) set(at);
  film = { ...point, at, to: at + after, slow: point.kind === "pass" ? 0.68 : 0.46, done };
  [clock, fade, focus, cut, jump] = [at - before, 0, "", 0, true];
  held!.style.opacity = "0";
  bits = [];
  stroke.clear();
  if (!frame) { last = performance.now(); frame = requestAnimationFrame(run); }
}
/** A few seconds of somebody at their real speed: from one side, and from `turn` on from another. */
export function filmGlimpse(box: HTMLElement, sceneAt: (time: number) => Scene, g: { name: string; from: number; to: number; turn: number; first: Shot; second: Shot; held?: () => boolean }, done: () => void): void {
  if (film || (scene && canvas?.parentElement === box)) hold(0.45);
  film = null;
  release();
  updateTrackside(box, { ...sceneAt(g.from), time: g.from, follow: g.name });
  film = { kind: "sprint", name: g.name, other: "", at: g.turn, to: g.to, slow: 1, done, held: g.held, views: [g.first, g.second] };
  [clock, focus, cut, jump] = [g.from, "", 0, true];
  bits = [];
  if (!frame) { last = performance.now(); frame = requestAnimationFrame(run); }
}
export const filmClock = (): number => clock;
export function stopFilm(): void {
  if (film) [film, jump, focus, scene] = [null, true, "", null];
}
/** From where it is filmed. */
function filmed({ kind, at, views }: Film): Shot {
  if (views) return views[clock < at ? 0 : 1];
  if (kind === "shot") return clock < at - 0.75 || clock > at + 1.25 ? "face" : "plate";
  if (kind === "sprint") return clock < at - 2.1 ? "beside" : "line";
  return clock < at + 0.2 ? "front" : "beside";
}
/** Whoever is chased but isn't there. */
let chased: { id: string; events: readonly RaceEvent[]; walker: Walker } | null = null, seenAt = 0;
const PALE: Color = [0.16, 0.56, 1], PALER: Color = [0.75, 0.9, 1];
/** How they look: all of one colour. `seen`: from 0 to 1. */
const GHOST = { suit: PALE, trim: PALER, bib: null, number: 0, close: true }, SEEN = 0.5;
/** Seconds the one who is chased is ahead of the one in the picture, on the track. */
export function chasedBy(): number | null {
  const w = scene?.ghost && !film && Math.abs(scene.time - clock) < 8 && people.find((p) => p.name === scene!.ghost!.of), g = chased?.walker;
  if (!w || !g || !world || clock < w.start + 3) return null;
  if (clock >= g.end) return Math.min(clock, w.end) - g.end;
  const [me, them] = [w, g].map((x) => whereIs(x, clock, world!.course, 0)?.s);
  if (them === undefined) return null;
  // Home before them: what is left of their way
  if (clock >= w.end || me === undefined) return w.end - g.end;
  return them >= me ? sinceThere(g, me, clock, world.course) : -(sinceThere(w, them, clock, world.course) ?? 0);
}
/** Who is on the picture now. */
export const inPicture = (): string => focus || (film?.name ?? "");
/** Places as the picture shows them, by name or in a relay by nation, when the first across the line wins. In the first metres nobody has one. */
let order = new Map<string, number>(), line: Walker[] = [];
const SETTLED = 15; // seconds
function placeOf(w: Walker): number | undefined {
  if (film) return undefined; // a replay is of another moment
  const s = scene!;
  return s.together ? rangePlace(w, people, clock, world!.course) ?? order.get(s.team ? w.nation : w.name) : s.places.get(w.name)?.place;
}
/** The same for the lists beside the picture. Not when it is behind the race. */
export const seenPlace = (who: string): number | undefined => scene?.together && scene.pace <= CALM && Math.abs(scene.time - clock) < 3 ? order.get(who) : undefined;

/** The number beside their name on the picture: on the range it stays what it was on the way in. */
export const tagPlace = (who: string): number | undefined => { const live = seenPlace(who), w = live === undefined ? undefined : line.find((w) => (scene!.team ? w.nation : w.name) === who); return (w && placeOf(w)) ?? live; };

/** Nothing is left of the picture before. */
function clean(): void {
  fade = 0;
  if (held) held.style.opacity = "0";
  card?.classList.remove("is-on");
  cost?.classList.remove("is-on");
  arrival?.classList.remove("is-on");
}
/** Slowly around the stadium of a place, with nobody racing: behind the headquarters, the race setup and the menu. `wide`: from further away. */
interface Flight { wide: boolean; turn: number; show?: Show }
/** Behind the menu: a race, filmed in a few shots; then `done` brings the next one. */
interface Show { cuts: Cut[]; now: number; t: number; mats: [number, number]; done: (() => void) | null }
let flight: Flight | null = null;
const NOBODY: readonly RaceEvent[] = [];
/** A place where something is played by hand. */
export type StagePlace = PlaceView & Pick<Scene, "crowded" | "own" | "team">;
export type PlaceView = Pick<Scene, "venue" | "km" | "day" | "snow" | "wind" | "summer" | "home">;
export function flyOver(box: HTMLElement, place: PlaceView, wide: boolean): void {
  if (!flight) { [film, focus, people, shot, bits] = [null, "", [], "sky", []]; clean(); }
  flight = { wide, turn: flight?.turn ?? Math.random() * 6 };
  updateTrackside(box, { ...place, events: NOBODY, shoots: [], type: "SP", time: 0, pace: 1, running: true, nation: "", follow: "", together: false, team: false, places: new Map(), bibs: new Map(), known: new Set(), crowded: true, own: false }, true);
}
const CUT_SEC = 1.3;
/** A mass start somewhere, in shots of `sec` seconds; called again with the next one it goes over to it softly. */
export function filmShow(box: HTMLElement, place: PlaceView, race: Pick<Scene, "events" | "shoots" | "bibs" | "numbers">, takes: { take: Take; sec: number }[], done: () => void): void {
  if (flight?.show && canvas?.parentElement === box) hold(CUT_SEC);
  else { [film, focus, people, bits] = [null, "", [], []]; clean(); jump = true; }
  shot = "sky";
  flight = { wide: true, turn: 0 };
  const at = (time: number) => updateTrackside(box, { ...place, ...race, type: "MS", time, pace: 1, running: true, nation: "", follow: "", together: true, team: false, places: new Map(), known: new Set(), crowded: true, own: false }, true);
  clock = 0;
  at(0);
  const { course } = world!, best = sortBy(people, (p) => p.end)[0], rounds = race.shoots.filter((x) => x.fullName === best.name).map((x) => x.tStart);
  const when = (s: number) => { let t = 0; while (t < best.end && front(people, t, course) < s) t += 1; return t; };
  const from: Record<Take, () => number> = { crane: () => rounds[0] + 7, arrive: () => -0.8, chase: () => when(mix(course.climb.from, course.climb.to, 0.25)), roadside: () => when(course.climb.from - 20), faces: () => rounds[0] + 11, mats: () => rounds[2] + 16, sights: () => rounds[0] + 13 };
  const cuts = takes.map(({ take, sec }): Cut => {
    const cut: Cut = { take, sec, from: from[take]() }, leads = [0, 0.5, 1].map((k) => front(people, cut.from + k * sec, course));
    // Clear of trees all the time, also beside the middle
    const free = (c: Cut) => leads.every((lead, i) => { const v = takeFrom(c, i / 2 * sec, course, lead, [course.mats.from, course.mats.from]); return !hidden(v, course) && !crossed(v, course); });
    return [0, 1, 2].map((other) => ({ ...cut, other })).find(free) ?? (take === "roadside" ? { ...cut, take: "chase" } : { ...cut, other: 2 });
  });
  flight.show = { cuts, now: 0, t: 0, mats: [0, 0], done };
  begin(flight.show, 0);
}
function begin(show: Show, now: number): void {
  const { course } = world!, cut = show.cuts[now], places = people.flatMap((p) => { const o = whereIs(p, cut.from + 0.45 * cut.sec, course, 0); return o && o.pose !== "ski" ? [o.s % course.long] : []; }).sort((a, b) => a - b);
  // Where three of them are closest together
  const i = sortBy(places.slice(0, -2).map((p, i) => ({ i, wide: places[i + 2] - p })), (x) => x.wide)[0]?.i ?? 0, one = places[i] ?? course.mats.from;
  Object.assign(show, { now, t: 0, mats: [one, places[i + 2] ?? places.at(-1) ?? one + 5] });
  [clock, jump] = [cut.from, true];
  bits = [];
  stroke.clear();
}
/** The flower ceremony in the stadium. `called`: the next one steps up; the sixth is the first. */
let honours: Honours | null = null;
export function filmHonours(box: HTMLElement, at: Scene, teams: Honours["teams"], women: Set<string>, own: string, called: (rank: number) => void, done: () => void): void {
  [film, focus, shot, bits] = [null, "", "low", []];
  clean();
  release();
  honours = { teams, women, own, called, done, t: 0, last: 0 };
  updateTrackside(box, { ...at, events: NOBODY, shoots: [], running: true, pace: 1, follow: "", places: new Map() }, true);
  jump = true;
}
export function stopHonours(): void {
  if (honours) [honours, jump, focus, scene] = [null, true, "", null];
}
/** A place with everything around the track, as it is now. True when it is another one than before. */
function settle(box: HTMLElement, next: StagePlace): boolean {
  if (canvas!.parentElement !== box) { box.replaceChildren(canvas!, held!, over!, card!, cost!, arrival!, slit!); jump = true; }
  const key = [next.venue, next.km, next.day, next.snow >= 0.3 ? next.snow >= 1.5 ? 2 : 1 : 0, next.home, next.team].join();
  if (key === worldKey) return false;
  const same = worldKey.startsWith([next.venue, next.km, next.day].join()), lying = same ? look.trees.load : 0;
  look = lookOf(next.venue, next.day, next.snow, next.summer);
  look.trees.load = lying;
  // The place stays the same when only the weather changes; what is no longer needed goes with it
  const course = courseOf(next.venue, next.km), colors = flagColors(next.home);
  if (world) paint!.forget(world);
  crowd = next.crowded ? fans(course, colors, next.own || look.place.loud ? 1 : 0.86, look.place.loud) : [];
  world = build(paint!, course, look, colors, { venue: next.venue, home: next.home, crowd, crowded: next.crowded, relay: next.team });
  paint!.glow = world.glow;
  worldKey = key;
  peopleOf = null;
  return !same;
}
/** Goes on with what the race says; `box` is where the picture belongs. */
export function updateTrackside(box: HTMLElement, next: Scene, flying = false): void {
  if (!tracksideWorks() || !paint) return;
  // Something is played in front of it: it goes on afterwards
  if (acting && before && canvas!.isConnected && canvas!.parentElement !== box && !flying && !honours) { before = { ...before, box, scene: next }; return; }
  if ((!flying || honours) && flight) [flight, shot, scene] = [null, "behind", null];
  if (next.type !== scene?.type) order = new Map();
  if ((next.post ?? null) !== (scene?.post ?? null)) [jump, focus, cut] = [true, "", 0];
  if (settle(box, next) || acting) { [focus, jump, clock, acting] = ["", true, next.time, false]; stroke.clear(); }
  if (peopleOf !== next.events) {
    people = walkers(next.events, next.shoots, world!.course, next.type, next.together);
    peopleOf = next.events;
    women = new Set(next.events.filter((e) => e.gender === "W").map((e) => e.fullName));
  }
  if (next.ghost?.events !== chased?.events) {
    const { events, id, of } = next.ghost ?? {}, mat = next.shoots.find((s) => s.fullName === of);
    const [walker] = events ? walkers(events, events.filter((e) => e.checkpointType === "SHOOT").map((e) => ({ ...e, shootEnd: e.tEnd, mat: ((next.shoots.find((s) => s.fullName === of && s.checkpointIndex === e.checkpointIndex) ?? mat)?.mat ?? 1) % MATS + 1, short: "" })), world!.course, next.type, false) : [];
    if (chased?.id !== id) { seenAt = seconds; if (id && of === focus) cut = 0; }
    const lane = people.find((p) => p.name === of)?.lane ?? 0;
    chased = walker && events ? { id: id!, events, walker: { ...walker, lane: lane + (lane > 0 ? -1.7 : 1.7) } } : null;
  }
  if (!scene || next.time !== scene.time || next.running !== scene.running) told = performance.now();
  scene = next;
  if (next.time < clock - 0.5) { clock = next.time; jump = true; }
  if (!frame) { last = performance.now(); frame = requestAnimationFrame(run); }
}
function run(t: number): void {
  if (!canvas?.isConnected || !scene || broken || acting) { frame = 0; return; }
  frame = requestAnimationFrame(run);
  if (flight && !flight.show && (t - last < 30 || (still && !jump))) return; // calm enough for half the pictures
  const dt = clamp((t - last) / 1000, 0, 0.1); // the first frame may be from before it began
  keepUp(t - last);
  last = t;
  seconds += dt;
  air += dt * (film?.slow ?? 1);
  if (flight?.show) return playShow(flight.show, dt);
  if (flight) return canvas.getBoundingClientRect().bottom > 0 ? picture(dt) : undefined;
  if (honours) {
    if (honours.t > honoursEnd(honours)) return honours.done();
    honours.t += dt;
    return picture(dt);
  }
  if (film) {
    rate = film.held?.() ? 0 : film.slow;
    clock += dt * rate;
    if (film.views) unveil(dt);
    if (clock >= film.to) film.done();
    else picture(dt);
    return;
  }
  // Real skiing in between, however fast the race goes; otherwise it goes along with the race
  const { time, pace, running } = scene, montage = running && pace > CALM;
  shown = montage ? shown + dt : 0;
  const moment = montage ? worthSeeing(Math.max(clock + 5, time - 40), time) : null;
  // Nobody is left just before the line, or before their time was there to read
  const arriving = !scene.coming && people.some((p) => p.name === focus && p.nation === scene!.nation && !p.to && clock > p.end - 8 && clock < p.end + 3.5);
  if (!arriving && time - clock > (montage ? 8 : scene.coming ? 1.8 : 4 * CALM) && (!montage || shown > sceneSec || (moment !== null && sceneSec === SCENE_SEC && shown > 2) || !focus)) {
    hold(0.7);
    sceneSec = moment !== null ? 10 : SCENE_SEC;
    clock = Math.max(clock, moment ?? time - (montage ? 1 : LATE));
    [shown, since, cut] = [0, -99, 0];
    jump = true;
  }
  const was = clock, now = time + (running ? pace * Math.min(0.9, (t - told) / 1000) : 0) - (running ? pace * LATE : 0);
  clock = Math.min(time, montage ? clock + dt : Math.max(clock, clock + (running ? pace * dt : 0) + (now - clock) * Math.min(1, 1.6 * dt)));
  rate = dt > 0 ? (clock - was) / dt : 0;
  const { photo: due } = scene;
  if (photo && (photo.t += dt) > PHOTO_SEC) endPhoto();
  if (photo) [clock, rate] = [photo.of.at - 0.002, 0];
  else if (due && due.race !== taken && !montage && was < due.at && was > due.at - 5 && clock >= due.at - 0.01 && !scene.coming && (scene.post === "finish" || due.pair.some((p) => p.name === focus))) {
    taken = due.race;
    photo = { of: due, t: 0, by: [0, 0] };
    [clock, rate, jump] = [due.at - 0.002, 0, true];
  }
  unveil(dt);
  picture(dt);
}
// The camera at the line: first only the picture, then the line of the first one, and then the second's with what is between them
const PHOTO_SEC = 6.2, PHOTO_LINES = [1.7, 2.9];
let photo: { of: Photo; t: number; /** How far the two are moved so that their front foot is where their time says. */ by: number[] } | null = null, taken: unknown = null;
/** Whether the camera there has told who was first. */
export const photoTold = (race: unknown): boolean => photo?.of.race === race ? photo!.t > PHOTO_LINES[1] : taken === race;
/** The race waits for it. */
export const photoOn = (): boolean => !!photo && !acting && !film && !!canvas?.isConnected;
function endPhoto(): void {
  if (!photo) return;
  photo = null;
  slit!.classList.remove("is-on");
  slit!.replaceChildren();
  canvas!.style.filter = "";
  hold(0.6);
  [jump, cut] = [true, 0];
}
/** What the camera at the line says so far. `feet`: where their front feet are in the picture, from 0 to 1. */
function develop(feet: (number | null)[]): void {
  const { of: { pair, gap }, t } = photo!, el = (tag: string, kind: string, ...inside: (Node | string)[]) => { const x = document.createElement(tag); x.className = kind; x.append(...inside); return x; };
  canvas!.style.filter = "grayscale(0.9) contrast(1.12) brightness(1.04)";
  if (!slit!.children.length) {
    const row = pair.map((p, i) => { const flag = new Image(); flag.src = flagFile(p.nation); flag.alt = ""; return el("div", "watch__photo-row", el("b", "", String(p.place)), flag, el("span", "", scene!.team ? p.nation : surname(p.name)), el("em", "", i ? `+${Math.max(0.01, gap).toFixed(2)}` : "")); });
    slit!.append(el("i", "watch__photo-flash"), el("u", "is-first"), el("u", "is-second"), el("div", "watch__photo-plate", el("div", "watch__photo-title", "Photo finish"), ...row));
  }
  const [, first, second, plate] = slit!.children as unknown as HTMLElement[];
  [first, second].forEach((x, i) => { const at = feet[i], on = t > PHOTO_LINES[i] && at !== null; x.classList.toggle("is-on", on); if (at !== null) x.style.left = `${100 * at}%`; plate.children[i + 1].classList.toggle("is-on", t > PHOTO_LINES[i]); });
  slit!.classList.add("is-on");
}
const unveil = (dt: number): void => { if (fade > 0) { fade = Math.max(0, fade - dt / fadeSec); held!.style.opacity = String(fade * fade * (3 - 2 * fade)); } };
function playShow(show: Show, dt: number): void {
  const { cuts } = show;
  unveil(dt);
  show.t += dt;
  if (still) {
    // One picture of every stop is enough
    if (jump) { rate = 0; picture(0); }
    if (show.t > cuts.reduce((sum, c) => sum + c.sec, 0)) { const { done } = show; show.done = null; done?.(); }
    return;
  }
  clock += dt;
  rate = 1;
  if (show.t >= cuts[show.now].sec && show.now + 1 < cuts.length) { hold(CUT_SEC); begin(show, show.now + 1); }
  else if (show.t >= cuts[show.now].sec && show.done) { const { done } = show; show.done = null; return done(); }
  picture(dt);
}
/** The picture is drawn a little less sharp on a computer that can't keep up. Some screens just don't show more than 30 a second: there it stays sharp. */
let detail = 1, slow = 0, frames = 0, unsharp = 0;
function keepUp(ms: number): void {
  if (ms > 200) return; // the window was away
  slow += (ms - slow) * 0.03;
  if (++frames < 150) return;
  frames = 0;
  if (unsharp && slow > 0.88 * unsharp) [detail, frames] = [1, -1e9]; // it wasn't that
  else if (detail === 1 && slow > 20) [detail, unsharp] = [0.7, slow];
  else unsharp = 0;
}
let sceneSec = SCENE_SEC;
/** Just before the first shot of the player's athletes, or before their finish, if there was one in that time: nobody wants to miss it. */
function worthSeeing(from: number, to: number): number | null {
  const { nation, follow, post, alone } = scene!;
  // At the line whoever crosses it, and on the range whoever shoots
  if (post) return people.flatMap((p) => post === "finish" ? p.end - 5 : p.pieces.flatMap(({ shot }) => shot ? shot.tStart + 3 : [])).filter((t) => t > from && t < to - 2).reduce<number | null>((a, t) => a === null || t > a ? t : a, null);
  const mine = people.filter((p) => follow ? p.name === follow : p.nation === nation);
  const at = mine.flatMap((p) => [p.end - (p.to ? 6.2 : 6.5), ...p.pieces.flatMap(({ shot, kind, t0 }) => shot ? !follow && alone?.has(p.name) ? [] : shot.tStart + shot.shotTimes![0] - 3 : kind === "halt" ? t0 - 4 : [])]).filter((t) => t > from && t < to - 2);
  return at.length ? Math.max(...at) : null;
}
/** Keeps the last picture on top of the next one and lets it fade. */
function hold(sec: number): void {
  if (!world || !canvas!.width || jump) return;
  paintAll();
  // It is gone in a moment: half the dots are enough, and two full pictures at once are slow
  [held!.width, held!.height] = [canvas!.width, canvas!.height].map((x) => Math.round(x * 0.6));
  held!.getContext("2d")!.drawImage(canvas!, 0, 0, held!.width, held!.height);
  held!.style.opacity = "1";
  fade = 1;
  fadeSec = sec;
}

/** The one of the player's athletes it is about: whoever shoots, comes to the line, or is in front. */
function whom(out: Now[]): string {
  const { nation, follow, alone } = scene!, there = new Map(out.map((o) => [o.walker.name, o]));
  // With the touch it goes on with the next one
  const over = there.get(focus)?.walker;
  if (over?.to && clock > over.end + 0.05 && !film) return over.to.name;
  if (follow && there.has(follow)) return follow;
  const going = out.filter((o) => clock >= o.walker.start && !(o.walker.to && clock > o.walker.end)), mine = (going.length ? going : out).filter((o) => o.walker.nation === nation && clock <= o.walker.end + 4), all = mine.length ? mine : out.filter((o) => clock <= o.walker.end + 4);
  const now = all.find((o) => o.walker.name === focus);
  // They are seen until their time is taken, also when the picture comes back from the player's own shooting
  const off = now ?? mine.find((o) => o.pose === "ski" && !alone?.has(o.walker.name) && leaving(o.walker, 0));
  if (off && off.pose === "ski" && leaving(off.walker, 0)) return off.walker.name;
  // Shooting on their own, from just before the range until over the timing line: no reason to go there, and none to leave
  const apart = (o: Now) => !!alone?.has(o.walker.name) && (o.pose !== "ski" || o.piece?.kind === "loop" || leaving(o.walker, 0) || o.walker.pieces.some((p) => p.kind === "mat" && p.t0 > clock && p.t0 < clock + 20));
  const urgent = (o: Now) => apart(o) ? o === now ? 1 : 1.5 : o.pose !== "ski" || o.piece?.kind === "halt" || o.walker.end - clock < 14 ? 0 : o.piece?.kind === "loop" ? 0.5 : 1, rank = (o: Now) => placeOf(o.walker) ?? 99;
  const [best] = sortBy(all, urgent, (o) => o.pose !== "ski" && !apart(o) ? -(o.shot?.tStart ?? 0) : rank(o));
  if (now && (seconds - since < 12 || !best) && (urgent(now) === 0 || !best || urgent(best) >= urgent(now))) return focus;
  return best?.walker.name ?? out[0]?.walker.name ?? "";
}
/** Their pole has just broken. */
const snapped = ({ walker: { onePole } }: Now) => !!onePole && clock > onePole[0] - 0.8 && clock < onePole[0] + 3;
const IN_REACH = 90; // metres
function next(f: Now, course: Course): Shot {
  const [one, two] = PLACE(f) ?? [];
  if (one) return shot === one ? two : one;
  const s = f.s % course.long, home = course.long - s, up = s > course.climb.from - 20 && s < course.climb.to;
  if (f.piece?.kind === "halt" || snapped(f)) return "front";
  if (finishing(f.walker)) return "home";
  if (f.walker.end - clock < 16 && home < 140) return "front";
  // From the timing line until the finish arch is behind them: on the track, where neither its posts nor the clock get in the way
  if (s > timingAt(course) - 10 || (s < 10 && f.s > course.long)) return shot === "front" ? "behind" : "front";
  // Whoever they chase should be in the picture as well
  const by = f.walker.name === scene!.ghost?.of ? chasedBy() : null, far = by === null ? Infinity : by * f.speed;
  const order: Shot[] = far > 1 && far < IN_REACH ? ["behind", "sky"] : far < -1 && far > -IN_REACH ? ["front", "low"] : up ? ["front", "post", "beside", "low", "behind"] : ["behind", "post", "front", "beside", "post", "sky", "low"];
  count++;
  return order[count % order.length];
}
/** Who skis with them: the middle of the group seen from them, how far it goes ahead, and how long it is. */
interface Pack { mid: Vec; ahead: number; long: number }
let pack: Pack = { mid: [0, 0, 0], ahead: 0, long: 0 };
function packOf(f: Now, out: Now[], dt: number): void {
  const [x, , z] = f.spot.p, own = f.pose === "ski" && !f.piece ? out.filter((o) => o.pose === "ski" && !o.piece && o.speed > 1 && Math.hypot(o.spot.p[0] - x, o.spot.p[2] - z) < 11) : [f], n = own.length || 1;
  const on = own.map((o) => (o.spot.p[0] - x) * f.spot.fx + (o.spot.p[2] - z) * f.spot.fz), most = Math.max(0, ...on), k = jump ? 1 : 1 - Math.exp(-1.3 * dt), to = (a: number, b: number) => a + (b - a) * k;
  // They themselves stay the one it is about
  pack = { mid: [0, 1, 2].map((i) => to(pack.mid[i], 0.55 * own.reduce((sum, o) => sum + o.spot.p[i] - f.spot.p[i], 0) / n)) as Vec, ahead: to(pack.ahead, most), long: to(pack.long, most - Math.min(0, ...on)) };
}
/** Where the camera wants to be. */
function camera(f: Now, course: Course): Camera {
  const { s, side } = f, { mid: [gx, gy, gz], ahead, long: group } = pack, all = ([x, y, z]: Vec): Vec => [x + gx, y + gy, z + gz], at = (ds: number, x: number, y: number): Vec => { const { p } = course.at(s + ds, x); return [p[0], p[1] + y, p[2]]; }, [x, y, z] = f.spot.p, way = count % 2 ? 1 : -1, k = f.s % course.long, targets = course.side;
  const { loop } = course, inLoop = (ds: number, across: number, up: number): Vec => { const { p } = course.at(loop.s + ds, loop.side + targets * across); return [p[0], p[1] + up, p[2]]; };
  switch (shot) {
    // Ahead of the line, low, with both of them in it: first the one who comes in, then the two, then the one who leaves
    case "swap": {
      const a = f.walker.from && clock < f.walker.start + 5 ? f.walker.from : f.walker, b = a.to!, way = Math.sign(course.side), A = whereIs(a, clock, course, 0), B = whereIs(b, clock, course, 0) ?? A, left = a.end - clock, e = course.at(11.5, clamp(b.slot + way * 2.1, -3.6, 3.6)).p, p = A?.spot.p ?? f.spot.p, q = B?.spot.p ?? p;
      const k = 0.45 * (1 - clamp((left - 1.2) / 2.8, 0, 1)) + 0.55 * clamp((0.2 - left) / 0.9, 0, 1), to = p.map((v, i) => mix(v, q[i], k)) as Vec, d = Math.hypot(e[0] - to[0], e[2] - to[2]);
      return { eye: [e[0], e[1] + 1.25, e[2]], to: [to[0], to[1] + 1.02, to[2]], zoom: clamp(265 / (d + 2), 13, 46) };
    }
    // Right in front of the targets, and behind the line, where they come from
    case "plate": { const mat = f.shot?.mat ?? 1, [tx, ty, tz] = targetAt(course, mat, 2), { fx, fz } = course.at(course.mats.from), dx = fz * targets, dz = -fx * targets; return { eye: [tx + dx * 5 + fx * 1.1, ty + 0.35, tz + dz * 5 + fz * 1.1], to: [tx, ty - 0.02, tz], zoom: 20 }; }
    case "line": { const { p } = course.at(f.walker.pieces[f.walker.pieces.length - 1].s1 + 8.5, -targets * 2.4), d = Math.hypot(p[0] - x, p[2] - z); return { eye: [p[0], p[1] + 1.35, p[2]], to: [x, y + 1.05, z], zoom: clamp(430 / (d + 3), 17, 46) }; }
    // From the middle of the loop, turning with them; and from a crane with all of it in sight
    case "loop": { const e = inLoop(loop.straight * 0.27, loop.r * 1.15, 1.9), d = Math.hypot(e[0] - x, e[2] - z); return { eye: e, to: [x, y + 0.92, z], zoom: clamp(520 / (d + 3), 17, 44) }; }
    case "round": { const m = inLoop(0, loop.r * 0.9, 0.4); return { eye: inLoop(-loop.straight / 2 - loop.r - 13, -3.5, 5.6), to: [mix(m[0], x, 0.62), mix(m[1], y + 0.7, 0.62), mix(m[2], z, 0.62)], zoom: 29 }; }
    case "behind": return { eye: at(-6.2, side * 0.5 + 1.9 * way, 2), to: at(3.2, side * 0.8, 1), zoom: 40 };
    case "front": return { eye: at(12.5 + ahead, side * 0.4 - 2.1 * way, 1.65), to: all(at(-1, side, 0.98)), zoom: 23 - 0.25 * ahead + 0.35 * group };
    case "home": {
      const gone = clamp(0.5 + (clock - f.walker.end + 0.4) / 7, 0, 1), k = mix(gone, ease(gone), 0.6), round = Math.PI * k, out = (side > 0 ? -1 : 1) * (1.4 + 2.1 * Math.sin(round)); // between the posts of the arch
      return { eye: at(mix(12.5, 6.2, k) * Math.cos(round), out, mix(1.65, 2, k)), to: at(mix(-1, 3.2, k), side * mix(1, 0.8, k), 0.98), zoom: mix(23, 40, k) };
    }
    case "beside": return { eye: at(1.8, (k > course.mats.from - 40 ? -targets : way) * (5.1 + 0.16 * group), 1.5), to: all(at(0.3, side, 0.95)), zoom: 41 + 0.5 * group };
    case "low": return { eye: at(6.4 + ahead, 2.9 * way, 0.62), to: all(at(-0.6, side, 1)), zoom: 36 };
    // On its tripod, or up on a scaffold: with a long lens while they are far away, and it turns as they come past
    case "post": {
      const { p } = course.at(post, 5 * way), d = Math.hypot(p[0] - x, p[2] - z), near = clamp(1.6 - d / 22, 0, 1);
      return { eye: [p[0], p[1] + (count % 4 > 1 ? 4.2 : 1.9), p[2]], to: [x + gx * (1 - near), y + 1 + gy * (1 - near), z + gz * (1 - near)], zoom: clamp((330 + 14 * group) / (d + 3), 6.5, 44) };
    }
    // In front of them out of the range, so that the timing line goes past below and never lies across the picture
    case "clock": return { eye: at(11.5, clamp(side * 0.4 - targets * 1.6, -3, 3), 1.7), to: at(-0.8, side, 0.98), zoom: 25 };
    case "mat": return { eye: at(-2.7, course.mats.side - targets * 4.9, 2), to: at(0.5, course.mats.side + targets * 6, 0.35), zoom: 38 };
    case "face": return { eye: at(2.7, course.mats.side + targets * 3.1, f.pose === "prone" ? 0.75 : 1.35), to: at(-0.1, course.mats.side - targets * 0.35, f.pose === "prone" ? 0.32 : 1.05), zoom: 38 };
    case "sky": {
      const a = course.at(s - 50).p, b = course.at(s + 80).p, d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, fx = (b[0] - a[0]) / d, fz = (b[2] - a[2]) / d;
      return { eye: [x - fx * 25 - fz * 8 * way, y + 18, z - fz * 25 + fx * 8 * way], to: [x + fx * 5, y, z + fz * 5], zoom: 30 };
    }
  }
}

const nearLine = (out: Now[]) => out.some(({ walker: { end, to } }) => !to && end - clock < 9 && end - clock > -3);
/** The cameras of the range and the finish line. On the range it cuts between along the mats, the faces, and all of it. */
let angle = 0, turnedAt = 0;
function postCamera(post: "range" | "finish", out: Now[], course: Course, dt: number, across: number): Camera {
  const { mats, side, long, at } = course, up = (s: number, x: number, y: number): Vec => { const { p } = at(s, x); return [p[0], p[1] + y, p[2]]; };
  if (post === "finish") {
    // Behind the line, looking to whoever comes next
    const next = sortBy(out.filter((o) => clock >= o.walker.start && o.walker.end - clock < 14 && o.walker.end - clock > -2.2), (o) => o.walker.end)[0], s = next ? clamp((next.s - next.walker.pieces[next.walker.pieces.length - 1].s1), -75, 7) : -30, wide = across < 1.5;
    return { eye: up(long + 19, -side * 3.1, 2.5), to: up(long + mix(s, -6, 0.35), next ? next.side * 0.5 : 0, 1.5), zoom: clamp(34 + s * 0.16, 21, 34) * (wide ? 1.25 : 1), shift: wide ? -0.36 : -0.25 };
  }
  // Where most of them lie; the player's athletes count for more
  const there = out.filter((o) => o.pose !== "ski").map((o) => ({ s: o.s % long, own: o.walker.nation === scene!.nation })), span = 9 * mats.step, whole = mats.step * MATS;
  const from = sortBy(there, (a) => -there.filter((b) => b.s >= a.s && b.s <= a.s + span).reduce((sum, b) => sum + (b.own ? 3 : 1), 0))[0]?.s, own = there.filter((b) => from !== undefined && b.s >= from && b.s <= from + span).map((b) => b.s), last = Math.max(...own);
  turnedAt += dt;
  if (turnedAt > 11) { [angle, turnedAt] = [angle + 1, 0]; jump = true; }
  const slide = 1.2 * Math.sin(turnedAt * 0.14), kind = from === undefined ? 2 : angle % (there.length > own.length + 2 || there.length > 7 ? 3 : 2);
  // From the corner over all of them
  if (kind === 2) return { eye: up(mats.from + whole + 7, mats.side + side * (15 + 2 * slide), 6.5), to: up(mats.from + 0.52 * whole, mats.side + side * 1.5, -1.5), zoom: 40 };
  const wide = Math.max(3.4 * mats.step, last - from! + 2 * mats.step), m = (from! + last) / 2;
  if (kind === 0) return { eye: up(from! - 5.4 + slide, mats.side - side * 6.2, 3), to: up(from! + 0.34 * wide + 1, mats.side + side * 5, -0.9), zoom: 46 };
  const d = clamp(wide * 0.5 + 2, 5.5, 15);
  return { eye: up(m + slide + 0.16 * wide, mats.side + side * d, 1 + 0.07 * d), to: up(m, mats.side, 0.3 - 0.06 * d), zoom: clamp(2 * Math.atan(wide / 2 / d / across * 1.08) * 180 / Math.PI, 24, 52) };
}

/** When it was last checked for trees in the way, and what came out. */
let looked = 0, blocked = false;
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

/** A tree stands in the picture, large and close. */
function crossed({ eye: a, to: b }: Camera, course: Course): boolean {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
  return course.trees.some(({ p, high }) => { const x = p[0] - a[0], z = p[2] - a[2], on = (x * dx + z * dz) / l; return on > 0 && on < 30 && p[1] + high > a[1] - 0.2 * on && Math.abs(x * dz - z * dx) / l < 1.5 + 0.55 * on; });
}

/** It is about the start of a pursuit now, and from where it was seen last. */
let atGates = false, gateCut = -1, roomAt = 0;
function picture(dt: number): void {
  const { course } = world!, s = scene!, sharp = Math.min(2, devicePixelRatio || 1), w = canvas!.clientWidth, h = canvas!.clientHeight;
  if (!w || !h) return;
  const share = Math.min(sharp, Math.sqrt((flight && !flight.show ? 1.3e6 : 2e6) / (w * h))) * detail;
  for (const [c, k] of [[canvas!, share], [over!, sharp]] as const) if (c.width !== Math.round(w * k) || c.height !== Math.round(h * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); }
  const first = s.together ? Math.min(...people.map((p) => p.start)) : 0;
  line = s.together && clock > first + SETTLED ? orderOnTrack(people, clock, course, s.team) : [];
  order = new Map(line.map((w, i) => [s.team ? w.nation : w.name, i + 1]));
  const out = people.flatMap((p) => whereIs(p, clock, course, s.together && s.type !== "PU" ? 60 : 6) ?? []), who = whom(out);
  makeRoom(out, clock, course, jump || Math.abs(clock - roomAt) > 2 ? Infinity : Math.max(0, clock - roomAt));
  roomAt = clock;
  if (who !== focus) {
    // From the one who came in to the next: the picture goes on
    if (shot === "home" && !fade) hold(0.8);
    const same = shot === "swap" && out.some((o) => o.walker.name === who && o.walker.from?.name === focus);
    [focus, since] = [who, seconds];
    if (!same) cut = 0;
  }
  const gates = !flight && !film && !honours && !s.post && !s.follow && s.pace <= CALM && clock < (s.starts ?? 0);
  if (gates !== atGates) {
    // Over to those who are out there, or back
    if (!fade) hold(0.9);
    [atGates, jump, cut, began] = [gates, true, 0, seconds];
  }
  const f = flight || s.post || gates ? null : out.find((o) => o.walker.name === focus) ?? null;
  // Cut when it is time, when they have gone past, or when something else begins
  if (f) {
    packOf(f, out, dt);
    if (film && shot !== filmed(film)) {
      shot = filmed(film);
      if (shot !== "line" && !PLACE(f) && hidden(camera(f, course), course)) count++;
      [jump, began] = [true, seconds];
    }
    const passed = (shot === "post" && f.s - post > 9) || ((f.piece?.kind === "halt" || snapped(f)) && (shot === "post" || shot === "sky")) || (shot !== "home" && !PLACE(f) && finishing(f.walker));
    if (!film && (cut <= 0 || passed || !(PLACE(f)?.includes(shot) ?? !SPECIAL.includes(shot)))) {
      const was = shot;
      if (!fade) hold(0.32);
      shot = next(f, course);
      cut = HOLD[shot] || 1;
      post = f.s + clamp(8 * f.speed, 34, 74);
      // Not in the arch or the clock at the timing line, nor with the clock in front of it
      for (const at of [0, timingAt(course)]) { const d = (post - at + course.long / 2) % course.long - course.long / 2; if (d > -3 && d < 14) post -= d + 3; }
      // Another place if there are trees in the way now or in a moment; right behind them it is always free
      const later = { ...f, s: f.s + 15, spot: course.at(f.s + 15, f.side) }, clear = () => !hidden(camera(f, course), course) && !hidden(camera(later, course), course);
      for (let i = 0; i < 5 && shot !== "home" && !PLACE(f) && !clear(); i++) { shot = next(f, course); if (i === 4) shot = "behind"; }
      cut = HOLD[shot] || 1;
      if (shot !== was || passed) { jump = true; began = seconds; }
    }
    if (seconds - looked > 0.15 || seconds < looked) [looked, blocked] = [seconds, shot !== "behind" && shot !== "home" && !PLACE(f) && hidden({ eye, to: aim, zoom: zoomed }, course)];
    // Not for two seconds: the range, the loop or the line are next
    const soon = !blocked && cut < 1 && !PLACE(f) && (f.walker.end - clock < 13 && f.walker.end - clock > 8.5 || f.walker.pieces.some((p) => p.kind !== "ski" && p.t0 > clock && p.t0 < clock + 4));
    if (s.running && !soon) cut -= dt * (blocked ? 12 : 1);
    const c = camera(f, course), partner = film?.kind === "pass" && out.find((o) => o.walker.name === film!.other);
    // In a pass both of them count
    if (partner && Math.hypot(partner.spot.p[0] - f.spot.p[0], partner.spot.p[2] - f.spot.p[2]) < 9) c.to = c.to.map((v, i) => v + 0.5 * (partner.spot.p[i] - f.spot.p[i])) as Vec;
    const k = jump ? 1 : 1 - Math.exp(-dt * (shot === "sky" ? 1.8 : shot === "post" || shot === "loop" || shot === "swap" ? 9 : 4.5)), go = f.speed * rate * dt;
    // It goes along with them, and only what is left is made up for bit by bit
    if (!jump && shot !== "post" && !PLACE(f)) { eye[0] += f.spot.fx * go; eye[2] += f.spot.fz * go; aim[0] += f.spot.fx * go; aim[2] += f.spot.fz * go; }
    eye = eye.map((v, i) => v + (c.eye[i] - v) * k) as Vec;
    aim = aim.map((v, i) => v + (c.to[i] - v) * k) as Vec;
    c.zoom *= 1.03 - 0.09 * Math.min(1, (seconds - began) / 9); // slowly closer
    zoomed += (c.zoom - zoomed) * (jump ? 1 : Math.min(1, dt * 4));
    jump = false;
    eye[1] = Math.max(eye[1], course.ground(eye[0], eye[2]) + (shot === "sky" ? 15 : 0.5));
  }

  // In the middle of what is free between the panels
  seeCovers();
  const open = f ? free : 0;
  beside = Math.abs(open - beside) < 0.002 || jump ? open : beside + (open - beside) * Math.min(1, 2.5 * dt);
  aside = beside;
  if (gates) {
    const c = startCamera(clock, course), k = jump || c.cut !== gateCut ? 1 : 1 - Math.exp(-3 * dt);
    if (c.cut !== gateCut && !jump && !fade) hold(0.5);
    gateCut = c.cut;
    eye = eye.map((v, i) => v + (c.eye[i] - v) * k) as Vec;
    aim = aim.map((v, i) => v + (c.to[i] - v) * k) as Vec;
    zoomed += (c.zoom * (w < 1.2 * h ? 1.25 : 1) - zoomed) * k;
    jump = false;
  }
  if (s.post) {
    const c = postCamera(s.post, out, course, dt, w / h), k = jump ? 1 : 1 - Math.exp(-1.6 * dt);
    eye = eye.map((v, i) => v + (c.eye[i] - v) * k) as Vec;
    aim = aim.map((v, i) => v + (c.to[i] - v) * k) as Vec;
    zoomed += (c.zoom - zoomed) * k;
    aside = c.shift ?? 0;
    jump = false;
  }
  if (flight?.show) {
    const { cuts, now, t, mats } = flight.show, c = takeFrom(cuts[now], t, course, front(people, clock, course), mats);
    [eye, aim, zoomed, jump] = [c.eye, c.to, c.zoom, false];
    eye[1] = Math.max(eye[1], course.ground(eye[0], eye[2]) + 1.1);
    aside = w > 1.2 * h ? 0.24 : 0; // beside the menu
  } else if (flight) {
    const { mats, long, side } = course, { wide } = flight, [x, y, z] = course.at((mats.from + long) / 2, side * 6).p, r = wide ? 104 : 74, a = flight.turn += dt * 0.022;
    eye = [x + r * Math.cos(a), 0, z + r * Math.sin(a)];
    eye[1] = Math.max(y + (wide ? 25 : 15), course.ground(eye[0], eye[2]) + (wide ? 24 : 17));
    [aim, zoomed, jump] = [[x, y + (wide ? 7 : 4), z], wide ? 48 : 34, false];
  }
  const winner = photo && out.find((o) => o.walker.name === photo!.of.pair[0].name);
  if (photo && !winner) endPhoto();
  if (photo) {
    // Right above the line, across the track
    const s0 = winner!.walker.pieces.at(-1)!.s1, a = course.at(s0, course.side * 4.1).p, b = course.at(s0, -course.side * 0.9).p;
    [eye, aim, zoomed, aside] = [[a[0], a[1] + 3.1, a[2]], [b[0], b[1] + 0.68, b[2]], w > h ? 36 : 46, 0];
  }
  if (honours) {
    const c = honoursCamera(honours, course, w / h);
    if (c.cut) jump = true;
    const k = jump ? 1 : 1 - Math.exp(-3 * dt);
    eye = eye.map((v, i) => v + (c.eye[i] - v) * k) as Vec;
    aim = aim.map((v, i) => v + (c.to[i] - v) * k) as Vec;
    [zoomed, jump] = [c.zoom, false];
  }
  const away = (p: Vec) => Math.hypot(p[0] - eye[0], p[2] - eye[2]), sharpness = Math.tan(zoomed * Math.PI / 360);
  sticks.count = smooth.count = discs.count = blocks.count = banners.count = poles.count = 0;
  figures.clear();
  airy.clear();
  paint!.prints.next();
  const print = (value: number, nation: string) => paint!.prints.cell(value, nation);
  if (s.starts && !flight && !honours && !film) startLanes(clock, people, course, blocks);
  if (honours) {
    theStand(honours, course, blocks, sticks, banners, paint!.posters);
    for (const { name, nation, spot, flowers, seed } of placesOf(honours, course)) {
      const [suit, trim] = suitOf(nation), number = s.numbers?.[name] ?? s.numbers?.[nation] ?? 0;
      biathlete({ spot, pose: "ski", ready: 0, kick: 0, bolt: 0, facing: 1, stroke: air + 6 * seed, beat: 1, speed: 0, up: 0, tuck: 0, free: 0, lean: 0, touch: 0, back: 0, spent: 0, hand: 1, going: 0, effort: 0, own: ownOf(name), suit, trim, bib: number ? WHITE : null, number, nation, face: hash(`${name} face`), woman: honours.women.has(name), close: true, flowers }, smooth, figures, print);
    }
  }
  const feet: (number | null)[] = [null, null], lines = photo ? photo.of.pair.map((p) => p.name) : [];
  // The sound goes with the picture only at the real speed of the race
  const real = s.running && s.pace === 1 && !film && !flight && !honours && !photo && !jump, skiers: Skier[] = [], ahead = Math.hypot(aim[0] - eye[0], aim[2] - eye[2]) || 1;
  for (const o of out) {
    const { walker: a } = o, nth = lines.indexOf(a.name), by = nth < 0 ? 0 : photo!.by[nth], spot: Spot = by ? { ...o.spot, p: [o.spot.p[0] + o.spot.fx * by, o.spot.p[1], o.spot.p[2] + o.spot.fz * by] } : o.spot;
    if (away(spot.p) > 240) continue;
    if (f && !photo && away(spot.p) < (shot === "swap" ? 3.2 : 2.6) && a !== f.walker && a !== f.walker.from && a !== f.walker.to) continue;
    if (gates && away(spot.p) < 2.2) continue; // right in front of the camera
    const how = manner(o, dt), own = ownOf(a.id), pulse = cadence(o.speed, how.up, how.free, own) * (1 + 0.17 * how.drive), beat = (stroke.get(a.id) ?? a.lane * 2) + dt * (o.speed > 0.5 ? pulse * Math.min(1.35, rate) : 0);
    if (real && o.pose === "ski") { const d = Math.hypot(away(spot.p), eye[1] - spot.p[1]); skiers.push({ id: a.id, from: stroke.get(a.id) ?? beat, to: beat, speed: o.speed, ...how, away: d, side: clamp(0.8 * ((spot.p[2] - eye[2]) * (aim[0] - eye[0]) - (spot.p[0] - eye[0]) * (aim[2] - eye[2])) / ahead / (d || 1), -0.8, 0.8) }); }
    stroke.set(a.id, beat);
    const [suit, trim] = suitOf(a.nation), number = s.numbers?.[a.name] ?? s.numbers?.[a.nation] ?? 0, close = away(spot.p) * sharpness < 13, moving = going.get(a.id) ?? 0, mat = byMat(a, clock), wanted = mat !== "in" && (o.speed > 0.8 || mat === "out") ? 1 : 0;
    going.set(a.id, moving + (wanted - moving) * Math.min(1, dt * 2.5 * Math.max(1, rate)));
    const body: Body = { spot, pose: o.pose, ...atMat(o), facing: course.side, stroke: beat, beat: pulse, speed: o.speed, ...how, ...atSwap(o), ...atHalt(o), going: moving, effort: clamp(0.35 + 5 * spot.grade, 0, 1), own, suit, trim, bib: BIBS[s.bibs.get(a.name) ?? ""] ?? (number ? WHITE : null), number, nation: a.nation, face: hash(`${a.name} face`), woman: women.has(a.name), close };
    const touch = biathlete(body, close ? smooth : sticks, figures, print);
    if (nth >= 0) {
      // In the next picture their foot is right where their time was taken
      const line = course.at(a.pieces.at(-1)!.s1), ahead = (p: Vec) => (p[0] - line.p[0]) * line.fx + (p[2] - line.p[2]) * line.fz, toe = Math.max(...touch.feet.map(ahead)), front = touch.feet.find((p) => ahead(p) === toe)!;
      photo!.by[nth] -= toe + (nth ? photo!.of.gap * Math.max(5, o.speed) : 0);
      feet[nth] = project(paint!.view, front)?.x ?? null;
    }
    if (close && !s.summer && rate > 0 && o.piece?.fell && clock - o.piece.t0 < 0.8) for (let i = 0; i < 6; i++) if (bits.length < 700) bits.push({ p: [spot.p[0] + Math.random() - 0.5, spot.p[1] + 0.15, spot.p[2] + Math.random() - 0.5], v: [spot.fx * o.speed * 0.5 + 2 * (Math.random() - 0.5), 1 + 2 * Math.random(), spot.fz * o.speed * 0.5 + 2 * (Math.random() - 0.5)], age: 0, life: 0.6 + 0.6 * Math.random(), size: 0.2 + 0.25 * Math.random(), alpha: 0.5 });
    if (close && !s.summer && rate > 0) spray(a.id, touch, o, beat, pulse, how, dt * (film?.slow ?? 1));
  }
  if (photo) develop(feet);
  // Teammates at the side behind the line, where somebody comes home for the last time
  for (const { name, friends } of photo ? [] : s.byes ?? []) {
    const who = people.find((p) => p.name === name), home = who?.pieces.at(-1)?.s1;
    if (!who || home === undefined || clock < who.end - 25 || clock > who.end + 9) continue;
    const way = who.lane > 0 ? 1 : -1, joy = clamp((clock - who.end + 3) / 1.5, 0, 1);
    for (const [i, a] of friends.entries()) {
      const { p, fx, fz } = course.at(home + 6.5 + 1.05 * i, way * (3.1 + 0.25 * (i % 2)));
      if (away(p) < 1.6 || away(p) > 160) continue;
      const seed = hash(`${a.name} waits`), look: [number, number] = [fz * way - 0.55 * fx, -fx * way - 0.55 * fz], n = Math.hypot(...look), [suit, trim] = suitOf(a.nation);
      biathlete({ spot: { p: [p[0], p[1] + 0.07 * joy * Math.abs(Math.sin(air * 5 + 6 * seed)), p[2]], fx: look[0] / n, fz: look[1] / n, grade: 0 }, pose: "ski", ready: 0, kick: 0, bolt: 0, facing: 1, stroke: air + 6 * seed, beat: 1, speed: 0, up: 0, tuck: 0, free: 0, lean: 0, touch: 0, back: 0, spent: 0, hand: 1, going: 0, effort: 0, own: ownOf(a.name), suit, trim, bib: null, number: 0, nation: a.nation, face: hash(`${a.name} face`), woman: a.woman, close: away(p) * sharpness < 13, flowers: { up: joy * (0.6 + 0.4 * Math.sin(air * 2.2 + 6 * seed)), wave: joy } }, smooth, figures, print);
    }
  }
  // On a mat that isn't free there is no room for them
  const pale = chased && s.ghost && !film && !flight && !honours && !s.post ? whereIs(chased.walker, clock, course, 0) : null, there = pale && away(pale.spot.p) < 240 && !(pale.shot && out.some((o) => o.shot?.mat === pale.shot!.mat)) ? pale : null;
  if (there && away(there.spot.p) > 2.6) {
    const how = manner(there, dt), pulse = cadence(there.speed, how.up, how.free, 0.5), beat = (stroke.get(PACE_NAME) ?? 0) + dt * (there.speed > 0.5 ? pulse * Math.min(1.35, rate) : 0);
    stroke.set(PACE_NAME, beat);
    biathlete({ spot: there.spot, pose: there.pose, ...atMat(there), facing: course.side, stroke: beat, beat: pulse, speed: there.speed, ...how, touch: 0, back: 0, spent: 0, hand: 1, ...atHalt(there), going: there.speed > 0.8 ? 1 : 0, effort: clamp(0.35 + 5 * there.spot.grade, 0, 1), own: 0.5, face: 0.5, woman: women.has(s.ghost!.of), ...GHOST }, poles, airy, print);
  }
  if (away(course.at(course.mats.from).p) < 420) {
    const taken = new Map(out.filter((o) => o.shot).map((o) => [o.shot!.mat, o.shot!]));
    black(course, (m) => taken.has(m) ? targetStates(taken.get(m)!, clock) : null, shot === "plate" ? discs : sticks);
    if (film?.kind === "shot" && f?.shot) bulletHoles(f.shot, course);
  }
  // Flashes in the dark when somebody comes by
  if (look.light.night && rate > 0 && !honours) for (const p of world!.snaps) if (Math.random() < 0.9 * dt && away(p) < 90 && out.some((o) => o.speed > 1 && Math.hypot(o.spot.p[0] - p[0], o.spot.p[2] - p[2]) < 14)) bits.push({ p: [...p], v: [0, 0.01, 0], age: 0, life: 0.12, size: 0.8, alpha: 1 });
  const last = f && s.byes?.some((b) => b.name === f.walker.name) && clock > f.walker.end - 75;
  const loud = honours ? 1 : last && s.running ? 1.6 : flight?.show ? 0.7 : s.post ? s.running ? nearLine(out) ? 1 : 0.35 : 0.15 : f && s.running ? clamp(1.2 - Math.min(...crowd.length ? [away(f.spot.p) / 60] : [1]), 0.25, 1) * (look.place.loud ? 1.4 : 1) : 0.15;
  cheering += (loud - cheering) * (jump ? 1 : Math.min(1, 1.5 * dt));
  around(dt * (film?.slow ?? 1), away);
  watched = f ? f.spot.p : aim;
  if (real) listen(skiers, f?.walker.id ?? "", cheering * nearStands(), holdsBreath(away(course.at(course.mats.from).p) < 200), s.summer, dt);
  paintAll();
  if (flight) return;
  if (photo) {
    over!.width = over!.width; // nothing says yet who it was
    for (const el of [card!, cost!, arrival!]) el.classList.remove("is-on");
    return;
  }
  names(out, f, w, h, sharp, dt);
  if (there) ghostName(there, w, h);
  penalty(f);
  passing(f);
}
/** How close the camera is to the crowd. */
let stands = 0, standsAt = -1;
function nearStands(): number {
  if (Math.abs(seconds - standsAt) > 0.5) [stands, standsAt] = [clamp(1.15 - Math.min(Infinity, ...world!.blocks.map((b) => Math.hypot(b.x - eye[0], b.z - eye[2]))) / 75, 0, 1), seconds];
  return stands;
}
/** Somebody has one shot left that the race may hang on: nobody makes a sound until it is gone. */
const deciders = new WeakMap<readonly RaceEvent[], Shoot[]>();
let waiting: Shoot | null = null;
function holdsBreath(here: boolean): boolean {
  const { shoots, events, together, type, nation, home, crowded } = scene!;
  if (!here || !crowded) { waiting = null; return false; }
  if (!deciders.has(events)) deciders.set(events, shoots.filter((x) => decides(events, x, together)));
  const fired = (x: Shoot) => x.shotHits!.slice(0, firedBy(x, clock)), now = deciders.get(events)!.find((x) => x.tStart <= clock && clock < x.shootEnd && lastShotNext(fired(x), isTeamRace(type)));
  // It has just gone; what the home crowd does at its own comes from the race
  if (waiting && waiting !== now && waiting.nation !== home && clock - waiting.shootEnd < 1 && clock >= waiting.tStart) play(fired(waiting).at(-1) ? "cheer" : "groan", waiting.nation === nation ? 0.6 : 0.4);
  waiting = now ?? null;
  return !!now;
}
/** The names on the signs in the crowd: some of those who race at home. */
let heroes: { of: readonly RaceEvent[]; home: string; names: string[] } | null = null;
function cheeredFor({ events, home }: Scene): string[] {
  if (heroes?.of !== events || heroes.home !== home) heroes = { of: events, home, names: [...new Set(events.filter((e) => e.nation === home).map((e) => surname(e.fullName)))].slice(0, 6) };
  return heroes.names;
}
/** What moves around them: flags in the crowd, the wind, and snow in the air. */
function around(dt: number, away: (p: Vec) => number): void {
  const { posters } = paint!, { home } = scene!, cheered = cheeredFor(scene!), [main] = flagColors(home);
  for (const c of crowd) {
    if (!(c.flag || c.sign) || away(c.p) > 90) continue;
    if (c.flag) fanFlag(c, air, posters.flag(flagOf(c, home)), sticks, banners);
    else if (cheered.length) fanSign(c, air, posters.words(cheered[c.seed % cheered.length], c.seed % 3 ? "#1b2433" : main, "#f6f4ee", 3.2), sticks, blocks, banners);
  }
  weather(dt, away);
  moving(world!.live, air, blown, (p) => away(p) < 330, sticks);
  drift(dt);
}
/** The targets on the range: black until they are hit. `flat`: close up they are really round, and flat. */
function black(course: Course, statesOf: (mat: number) => readonly string[] | null, to: Shapes): void {
  const { fx, fz } = course.at(course.mats.from), dx = fz * course.side, dz = -fx * course.side; // towards the shooters
  for (let m = 1; m <= MATS; m++) {
    const states = statesOf(m);
    for (let i = 0; i < 5; i++) {
      if (states?.[i] === "hit" || states?.[i] === "spare") continue; // white, like what is behind it
      const p = targetAt(course, m, i);
      to.add([p[0] + dx * 0.04, p[1], p[2] + dz * 0.04], [p[0] + dx * 0.075, p[1], p[2] + dz * 0.075], DISC, DISC, BLACK);
    }
  }
}

// ---- Scenes that are played by hand --------------------------------------------

/** Somebody in such a scene: what is left out is as usual. */
export interface Actor extends Partial<Omit<Body, "spot" | "stroke" | "bib">> { ghost?: boolean; name: string; nation: string; spot: Spot; stroke: number; bib?: string }
export interface Act {
  actors: Actor[];
  camera: Camera;
  /** What it is about: the shadows are sharp there. */
  mid: Vec;
  loud: number;
  /** The targets of a mat, where the range is in the picture. */
  states?: (mat: number) => readonly string[] | null;
  /** Little flags at places of their own. */
  flags?: { foot: Vec; high: number }[];
  /** Whatever else stands there. */
  props?: (boxes: Shapes, sticks: Shapes, signs: Signs, posters: Posters) => void;
}
let watchdog = 0;
let acting = false;
/** What was shown before, to go on with it. */
let before: { box: HTMLElement; scene: Scene; flight: Flight | null; clock: number } | null = null;
const leftover = (): void => {
  if (!acting || (canvas!.isConnected && !canvas!.closest(".is-leaving"))) return;
  const was = before;
  before = null;
  if (!was?.box.isConnected) return;
  flight = was.flight;
  jump = true;
  acting = false;
  worldless();
  updateTrackside(was.box, was.scene, true);
  clock = was.clock;
};
/** A film takes the picture from whatever is played on the page behind it. */
function release(): void { if (acting) { [acting, before, jump] = [false, null, true]; worldless(); } }
/** Nobody of the scene before is still there. */
function worldless(): void { [peopleOf, people, focus] = [null, [], ""]; stroke.clear(); }
/** Whether a picture may use the canvas: not while something else on the screen does. */
export const freeFor = (box: HTMLElement): boolean => (film || honours) && canvas!.isConnected ? false : acting ? canvas!.parentElement === box || !canvas!.isConnected || box.closest("dialog, .bm-modal, .modal") !== null : true;
/** One picture of it, drawn at once. Says where things are on it, or null where the browser can't draw it. */
export function act(box: HTMLElement, place: StagePlace, dt: number, what: (course: Course) => Act): ((p: Vec) => { x: number; y: number; away: number } | null) | null {
  if (!tracksideWorks()) return null;
  if (!acting) {
    const old = canvas!.parentElement;
    if (old?.isConnected && scene && !film && !honours && old !== box) {
      before = { box: old, scene, flight, clock };
      // The last picture stays behind
      if (world && canvas!.width && !jump) {
        paintAll();
        const kept = document.createElement("canvas");
        [kept.width, kept.height] = [canvas!.width, canvas!.height];
        kept.getContext("2d")!.drawImage(canvas!, 0, 0);
        old.append(kept);
        canvas!.after(kept);
      }
    } else before = null;
    if (!watchdog) watchdog = setInterval(leftover, 150);
    [film, flight, honours, focus, people, bits, shot, acting, jump] = [null, null, null, "", [], [], "behind", true, true];
    clean();
    if (photo) endPhoto();
    over!.width = over!.width; // the names of the race
  }
  scene = { ...place, events: NOBODY, shoots: [], type: "SP", time: 0, pace: 1, running: true, nation: "", follow: "", together: false, places: new Map(), bibs: new Map(), known: new Set() };
  settle(box, place);
  const { course } = world!, { actors, camera: c, mid, loud, states, flags: own = [], props } = what(course), w = box.clientWidth, h = box.clientHeight, share = Math.min(Math.min(2, devicePixelRatio || 1), Math.sqrt(2e6 / (w * h || 1))) * detail;
  if (canvas!.width !== Math.round(w * share) || canvas!.height !== Math.round(h * share)) { canvas!.width = Math.round(w * share); canvas!.height = Math.round(h * share); }
  if (dt) keepUp(1000 * dt);
  seconds += dt;
  air += dt;
  rate = 1;
  [eye, aim, zoomed, aside, watched] = [c.eye, c.to, c.zoom, c.shift ?? 0, mid];
  eye[1] = Math.max(eye[1], course.ground(eye[0], eye[2]) + 0.5);
  sticks.count = smooth.count = discs.count = blocks.count = banners.count = poles.count = 0;
  figures.clear();
  airy.clear();
  seenAt = -9;
  paint!.prints.next();
  for (const a of actors) {
    const [suit, trim] = suitOf(a.nation), number = a.number ?? 0, body: Body = { pose: "ski", ready: 1, kick: 0, bolt: 0, facing: course.side, beat: 4.5, speed: 6, up: 0, tuck: 0, free: 0, lean: 0, touch: 0, back: 0, spent: 0, hand: 1, going: 1, effort: 0.5, own: ownOf(a.name), suit, trim, face: hash(`${a.name} face`), woman: false, close: true, ...a, spot: a.pose && a.pose !== "ski" ? onMat(a.spot) : a.spot, number, bib: BIBS[a.bib ?? ""] ?? (number ? WHITE : null) };
    if (a.ghost) { biathlete({ ...body, ...GHOST }, poles, airy, () => -1); continue; }
    const touch = biathlete(body, smooth, figures, (value, nation) => paint!.prints.cell(value, nation));
    if (!place.summer && body.pose === "ski" && dt) spray(a.name, touch, body, body.stroke, body.beat, body, dt);
  }
  const away = (p: Vec) => Math.hypot(p[0] - eye[0], p[2] - eye[2]);
  if (states) {
    black(course, states, discs);
    // Fresh white paint, in the shade of the box as well
    const { fx, fz } = course.at(course.mats.from), k = course.side, more = 1.05 * targetGap(course);
    for (let m = 1; m <= MATS; m++) {
      const a = targetAt(course, m, 0), b = targetAt(course, m, 4), to = (p: Vec, by: number): Vec => [p[0] + fx * by * k + fz * k * 0.04, p[1], p[2] + fz * by * k - fx * k * 0.04];
      blocks.add(to(a, more), to(b, -more), 0.02, 0.32, [1.95, 1.97, 2]);
    }
  }
  cheering += (loud - cheering) * (jump ? 1 : Math.min(1, 1.5 * dt));
  around(dt, away);
  for (const { foot, high } of own) { const [x, y, z] = foot, { fx, fz } = course.at(course.mats.from), k = -course.side * Math.sign(blowing || 1); sticks.add(foot, [x, y + high, z], 0.014, 0.014, [0.93, 0.95, 0.97]); banners.flag([x, y + high, z], [fx * k, 0, fz * k], 1.5 * Math.abs(blowing), 0.34, 0.19, paint!.posters.words("", "#d8322c", "#d8322c", 1), 3); }
  props?.(blocks, sticks, banners, paint!.posters);
  jump = false;
  paintAll();
  const { view } = paint!;
  return (p) => project(view, p);
}

// The wind swells and drops, the flakes and the flags go along with it, and snow gathers on the trees
let blowing = 0, blown = 0, swept = 0, cheering = 0.2;
const NATIONS = ["NOR", "GER", "FRA", "SWE", "ITA", "AUT", "FIN", "CZE", "SUI", "SLO", "UKR", "EST"];
function weather(dt: number, away: (p: Vec) => number): void {
  const s = scene!, { course, flags } = world!, base = Math.abs(s.wind), puff = 0.55 * Math.sin(air * 0.9) * Math.sin(air * 0.37 + 2) + 0.3 * Math.sin(air * 2.3 + 1), now = Math.sign(s.wind || 1) * Math.max(0, base * (1 + puff) + 0.06);
  blowing += (now - blowing) * (jump ? 1 : Math.min(1, 1.6 * dt));
  blown += blowing * 6.5 * dt;
  swept += Math.abs(blowing) * 1.6 * dt;
  const piled = s.summer ? 0 : s.snow < 0.3 ? 0 : 0.1 + 0.13 * Math.min(2, s.snow);
  look.trees.load += clamp(piled - look.trees.load, -dt / 200, look.trees.load ? dt / 200 : 0.12);
  const { fx, fz } = course.at(course.mats.from), k = -course.side * Math.sign(blowing || 1), way: Vec = [fx * k, 0, fz * k], wind = 1.5 * Math.abs(blowing);
  flags.small.forEach((p, i) => { if (away(p) < 160) banners.flag([p[0], p[1] + POLE.small, p[2]], way, wind, 0.55, 0.3, paint!.posters.words("", "#d8322c", "#d8322c", 1), i); });
  flags.tall.forEach((p, i) => { if (away(p) < 260) banners.flag([p[0], p[1] + POLE.tall - 0.1, p[2]], way, 0.12 + wind, 2.6, 1.7, paint!.posters.flag(i === 4 ? s.home : NATIONS[(i * 5 + look.light.seed) % NATIONS.length]), 2 * i); });
}
interface Near { nation: string; name: string; place: number; gap: string; close?: boolean; mine?: boolean }
/** Who is around them while they are in the penalty loop: the one just ahead, and the one who may come past. */
function nearLoop({ walker: w, piece }: Now): Near[] {
  const s = scene!, { course } = world!, { t1, s0 } = piece!, text = (sec: number, sign: string) => `${sign}${sec < 60 ? Math.max(0, sec).toFixed(1) : `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`}`, name = (o: Pick<Walker, "name" | "nation">) => s.team ? o.nation : surname(o.name);
  if (!s.together) {
    // Against the clock: their time runs on, past the times of those who are through already
    const e = s.events.filter((e) => e.fullName === w.name && e.checkpointType === "SHOOT" && e.tStart < clock).at(-1);
    if (!e) return [];
    const time = e.raceTime - (t1 - clock), there = sortBy(s.events.filter((o) => o.checkpointIndex === e.checkpointIndex && o !== e && !o.lapped && o.tEnd <= clock), (o) => o.raceTime), i = there.filter((o) => o.raceTime < time).length, before = there[i - 1], after = there[i];
    return [...before ? [{ nation: before.nation, name: surname(before.fullName), place: i, gap: text(time - before.raceTime, "+") }] : [], { nation: w.nation, name: name(w), place: i + 1, gap: "", mine: true }, ...after ? [{ nation: after.nation, name: surname(after.fullName), place: i + 2, gap: text(after.raceTime - time, "\u2212"), close: after.raceTime - time < 4 }] : []];
  }
  const i = line.indexOf(w);
  if (i < 0) return [];
  // Somebody of another team may be a leg further on: it counts when their own one was here
  const same = (o: Walker) => o.leg === w.leg ? o : people.find((p) => p.leg === w.leg && p.nation === o.nation), near = (o: Walker | undefined, place: number): Near[] => {
    const one = o && same(o), out = one && clearOf(one, s0, course), at = one && whereIs(one, clock, course, 0);
    if (!o || !one) return [];
    const ahead = place <= i, row = { nation: o.nation, name: name(o), place };
    if (ahead) return [{ ...row, gap: out === undefined ? "" : text(out > clock ? t1 - out : clock - out, "+") }];
    if (at?.pose !== "ski") return [{ ...row, gap: at ? "Shooting" : "" }];
    const loops = one.pieces.some((p) => p.kind === "loop" && Math.abs(p.s0 - s0) < 1), left = out === undefined ? Infinity : loops ? out - t1 : out - clock, past = one.pieces.some((p) => p.kind === "mat" && p.t1 <= clock && s0 - p.s0 < course.long / 2 && p.s0 < s0);
    // Those who still have to shoot are as far behind as they are on the course
    return [{ ...row, gap: text(past && Number.isFinite(left) ? left : sinceThere(w, at.s, clock, course) ?? 0, "\u2212"), close: past && !loops && left < 4 }];
  };
  return [...near(line[i - 1], i), { nation: w.nation, name: name(w), place: i + 1, gap: "", mine: true }, ...near(line[i + 1], i + 2)];
}
/** What the misses cost, while they go round. */
let costAt = -9, costOf = "", stood = 0, lostAt = -9;
function penalty(f: Now | null): void {
  const on = !!f && !film && f.piece?.kind === "loop";
  if (!on) { cost!.classList.remove("is-on"); costOf = ""; return; }
  if (costOf === f.walker.id && Math.abs(seconds - costAt) < 0.1) return;
  const rows = nearLoop(f), own = rows.find((r) => r.mine)?.place ?? 0;
  if (costOf === f.walker.id && own > stood) lostAt = seconds;
  [costAt, costOf, stood] = [seconds, f.walker.id, own];
  fill(cost!, rows);
  cost!.classList.toggle("is-on", rows.length > 1);
}
function fill(box: HTMLElement, rows: Near[]): void {
  while (box.children.length > rows.length) box.lastElementChild!.remove();
  rows.forEach((r, i) => {
    let row = box.children[i] as HTMLElement | undefined;
    if (!row) { row = document.createElement("div"); row.append(document.createElement("b"), new Image(), document.createElement("span"), document.createElement("em")); box.append(row); }
    const [place, flag, who, gap] = row.children as unknown as [HTMLElement, HTMLImageElement, HTMLElement, HTMLElement], src = flagFile(r.nation);
    for (const [el, text] of [[place, String(r.place)], [who, r.name], [gap, r.gap]] as const) if (el.textContent !== text) el.textContent = text;
    if (flag.getAttribute("src") !== src) { flag.src = src; flag.alt = ""; }
    row.className = [r.mine && "is-mine", r.mine && seconds - lostAt < 1.4 && "is-lost", r.close && "is-close"].filter(Boolean).join(" ");
  });
}
/** On the way to the line: their time runs, and against the clock the times to beat go by. It stays for a moment when they are there. */
const HOME = { from: 40, stays: 6 };
let homeAt = -9, homeOf = "", homePlace = 0;
function comingHome(f: Now | null): boolean {
  const w = f?.walker, s = scene!, e = w && !film && !w.to && f.piece?.kind !== "loop" && f.pose === "ski" && clock > w.end - HOME.from && clock < w.end + HOME.stays ? s.events.findLast((e) => e.fullName === w.name && e.isFinish && !e.lapped) : undefined;
  if (!w || !e) { arrival!.classList.remove("is-on"); homeOf = ""; return false; }
  if (homeOf === w.id && Math.abs(seconds - homeAt) < 0.07) return true;
  const there = clock >= w.end, time = e.raceTime - Math.max(0, w.end - clock), clockText = (x: number) => `${Math.floor(x / 60)}:${(Math.floor(10 * (x % 60)) / 10).toFixed(1).padStart(4, "0")}`, gapText = (x: number, sign: string) => `${sign}${x < 60 ? Math.max(0, x).toFixed(1) : clockText(x)}`;
  const done = sortBy(s.events.filter((o) => o.checkpointIndex === e.checkpointIndex && o !== e && !o.lapped && o.tEnd <= clock), (o) => o.raceTime), rows: Near[] = [], label = (o: { nation: string; name: string }) => s.team ? o.nation : surname(o.name);
  let lead: number | null = null, place = 0;
  if (!s.together) {
    place = done.filter((o) => o.raceTime < time).length + 1;
    lead = done.length ? time - done[0].raceTime : null;
    const before = done[place - 2], after = done[place - 1], row = (o: RaceEvent, at: number, gap: string, close = false) => ({ nation: o.nation, name: surname(o.fullName), place: at, gap, close });
    if (before) rows.push(row(before, place - 1, gapText(time - before.raceTime, "+")));
    rows.push({ nation: w.nation, name: label(w), place, gap: "", mine: true });
    if (after) rows.push(row(after, place + 1, gapText(after.raceTime - time, "\u2212"), !there && after.raceTime - time < 5));
  } else {
    const order = line.includes(w) ? line : [], i = order.indexOf(w), before = there ? undefined : order[i - 1], after = there ? undefined : order[i + 1], at = (x: Walker) => whereIs(x, clock, world!.course, 0)?.s;
    place = there ? done.filter((o) => o.raceTime < e.raceTime).length + 1 : i + 1;
    if (!place) { arrival!.classList.remove("is-on"); return false; }
    lead = done.length && place > 1 ? time - done[0].raceTime : null;
    const [mine, theirs] = [at(w), after && after.leg === w.leg ? at(after) : undefined], ahead = before && mine !== undefined ? sinceThere(before, mine, clock, world!.course) : null, behind = theirs !== undefined ? sinceThere(w, theirs, clock, world!.course) : null;
    if (before && before.leg === w.leg && ahead !== null) rows.push({ nation: before.nation, name: label(before), place: i, gap: gapText(ahead, "+"), close: ahead < 2 });
    rows.push({ nation: w.nation, name: label(w), place, gap: "", mine: true });
    if (after && behind !== null) rows.push({ nation: after.nation, name: label(after), place: i + 2, gap: gapText(behind, "\u2212"), close: behind < 2 });
  }
  if (homeOf === w.id && place > homePlace) lostAt = seconds;
  [homeAt, homeOf, homePlace] = [seconds, w.id, place];
  if (!arrival!.children.length) arrival!.append(...["b", "strong", "div"].map((tag) => document.createElement(tag)));
  const [run, gap, list] = arrival!.children as unknown as HTMLElement[], g = lead === null ? there || !done.length ? place === 1 && there ? "First" : "" : "" : gapText(Math.abs(lead), lead > 0 ? "+" : "\u2212");
  run.textContent = clockText(time);
  gap.textContent = g;
  gap.className = lead === null ? "" : lead > 0 ? "is-behind" : "is-ahead";
  list.className = "watch__home-rows";
  fill(list, rows);
  arrival!.classList.toggle("is-there", there);
  arrival!.classList.add("is-on");
  return true;
}
/** When the one in the picture passes a checkpoint: their place there, for a few seconds. */
let passer = "", passedAt = 0, until = 0;
function passing(f: Now | null): void {
  if (comingHome(f)) { card!.classList.remove("is-on"); [passer, passedAt] = [f!.walker.name, clock]; return; }
  const name = f?.walker.name ?? "", from = name === passer ? passedAt : clock;
  // Not on top of the penalty loop: it comes when they are out of it
  if (f?.piece?.kind === "loop") { card!.classList.remove("is-on"); [passer, passedAt] = [name, from]; return; }
  if ((name !== passer && f?.walker.from?.name !== passer) || seconds > until) card!.classList.remove("is-on");
  [passer, passedAt] = [name, clock];
  if (f && toTheLine(f)) return;
  if (!f || from >= clock) return;
  const at = (e: RaceEvent) => e.isFinish && f.walker.to ? f.walker.end : e.tEnd, all = scene!.seen ?? scene!.events, e = all.filter((e) => e.fullName === name && !e.lapped && at(e) > Math.max(from, clock - 60) && at(e) <= clock).at(-1);
  if (!e) return;
  const board = leaderboardAt(all, e.checkpointIndex, e.tEnd), mine = board.find((l) => l.fullName === name || (scene!.team && l.nation === e.nation));
  if (!mine) return;
  tell(mine.place, mine.gap, f.walker.to && e.isFinish ? `Hands over to ${surname(f.walker.to.name)}` : checkpointName(scene!.events, e.checkpointIndex).replace(/^Leg \d+ \u00b7 /, ""));
  until = seconds + 5;
}
/** From the mat to the timing line the time runs on: their place, and how far behind the best time they are. */
let ranAt = -9;
function toTheLine({ walker: w, pose }: Now): boolean {
  const all = scene!.seen, e = pose === "ski" ? all?.find((e) => e.fullName === w.name && e.checkpointType === "SHOOT" && !e.isFinish && !e.lapped && e.tStart < clock && e.tEnd > clock) : undefined;
  if (!e || !w.pieces.some((p) => p.kind === "mat" && p.t0 > e.tStart - 1 && p.t1 <= clock)) return false;
  if (Math.abs(seconds - ranAt) < 0.1 && card!.classList.contains("is-running")) return true;
  ranAt = seconds;
  const time = e.raceTime - (e.tEnd - clock), there = all!.filter((o) => o.checkpointIndex === e.checkpointIndex && !o.lapped && o.tEnd <= clock).map((o) => o.raceTime), best = Math.min(...there);
  tell(there.filter((t) => t < time).length + 1, there.length ? time - best : null, "To the timing line", true);
  until = seconds + 1;
  return true;
}
function tell(rank: number, gap: number | null, what: string, running = false): void {
  const last = rank % 10, th = rank % 100 > 10 && rank % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][last] ?? "th", part = (tag: string, text: string, kind = "") => { const el = document.createElement(tag); el.textContent = text; el.className = kind; return el; };
  const place = part("b", String(rank)), where = part("div", ""), g = Math.floor(10 * Math.abs(gap ?? 0) + 0.5) / 10, time = g < 60 ? g.toFixed(1) : `${Math.floor(g / 60)}:${(g % 60).toFixed(1).padStart(4, "0")}`;
  place.append(part("sup", th));
  where.append(part("span", what), part("strong", gap === null ? "First through" : rank > 1 ? `+${time}` : running ? `\u2212${time}` : "In the lead"));
  card!.replaceChildren(place, where);
  card!.classList.toggle("is-first", rank === 1);
  card!.classList.toggle("is-running", running);
  card!.classList.add("is-on");
}
let watched: Vec = [0, 0, 0], aside = 0;
/** Uphill step, tuck, or no poles. They stay with one of them until the slope is clearly another, and change over in half a second. */
interface Manner { up: number; tuck: number; free: number; lean: number; drive: number; tired: number }
const manners = new Map<string, Manner & { is: "flat" | "up" | "tuck" | "free" }>();
function manner(o: Now, dt: number): Manner {
  const { grade } = o.spot, v = o.speed, id = o.walker.id, m = manners.get(id) ?? { up: 0, tuck: 0, free: 0, lean: 0, drive: 0, tired: 0, is: "flat" }, fresh = !manners.has(id) || jump, drive = driveAt(o.walker, clock), easy = Math.max(0, -drive), hard = Math.max(0, drive);
  // Those who recover rest their arms and get down early; those who attack keep pushing

  // Away from a mat with short, quick steps, as on a climb
  if (byMat(o.walker, clock) === "out") m.is = "up";
  else if (m.is === "up" ? grade < 0.032 : grade > 0.05) m.is = grade < 0.032 ? "flat" : "up";
  else if (m.is !== "up") m.is = grade < (m.is === "tuck" ? -0.022 : -0.038) + 0.012 * easy - 0.02 * hard && v > 4.5 ? "tuck" : v > (m.is === "free" ? 7.6 : 8.3) - 2.3 * easy + 2 * hard ? "free" : "flat";
  const k = fresh ? 1 : Math.min(1, dt * rate * 3), to = (x: number, on: boolean) => { const want = on ? 1 : 0; return fresh ? want : x + clamp(want - x, -0.8 * k, 0.8 * k); };
  const want = clamp(v * v * o.bend / 9.8, -0.34, 0.34);
  Object.assign(m, { up: to(m.up, m.is === "up"), tuck: to(m.tuck, m.is === "tuck"), free: to(m.free, m.is === "free"), lean: m.lean + (want - m.lean) * k, drive: m.drive + clamp(drive - m.drive, -0.5 * k, 0.5 * k) });
  manners.set(id, m);
  const soft = (x: number) => x * x * (3 - 2 * x);
  return { up: soft(m.up), tuck: soft(m.tuck), free: soft(m.free), lean: m.lean, drive: m.drive, tired: tiredAt(o.walker, clock) };
}
/** Down in the snow and up again, and with one pole. */
function atHalt({ walker: { onePole }, piece }: Now): Pick<Body, "down" | "onePole"> & Partial<Pick<Body, "tuck" | "up" | "free">> {
  const broken = { onePole: !!onePole && clock > onePole[0] && clock < onePole[1] };
  if (piece?.kind !== "halt" || !piece.fell) return broken;
  const soft = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); }, down = soft((clock - piece.t0) / 0.5) * (1 - soft((clock - piece.t1 + 2.1) / 1.4));
  return { ...broken, down, tuck: 0.75 * soft((clock - piece.t0) / 0.6) * (1 - soft((clock - piece.t1 + 1.1) / 1.1)), up: 0, free: 0 };
}
const going = new Map<string, number>();
export const ownOf = (id: string): number => hash(`${id} style`);
/** Getting ready, the shots, and getting up again. */
function atMat({ shot, pose, piece }: Now): Pick<Body, "ready" | "kick" | "bolt"> {
  if (pose === "ski" || !piece) return { ready: 0, kick: 0, bolt: 0 };
  let at = shot?.tStart ?? 0, ago = 99;
  const takes = clamp(at + (shot?.shotTimes?.[0] ?? 9) - piece.t0 - 0.8, 2.6, 4.6), ready = Math.min((clock - piece.t0) / takes, (piece.t1 - clock) / 2.3);
  for (const x of shot?.shotTimes ?? []) { at += x; if (at <= clock) ago = clock - at; }
  return { ready: clamp(ready, 0, 1), kick: Math.max(0, 1 - ago / 0.22), bolt: ago < 0.85 ? Math.sin(Math.PI * clamp((ago - 0.12) / 0.7, 0, 1)) : 0 };
}

/** The touch, looking back for it, and out of breath afterwards or over the finish line. */
function atSwap({ walker: w, speed }: Now): Pick<Body, "touch" | "back" | "spent" | "hand"> {
  const past = clock - w.end, left = w.start - clock, toRight = Math.sign(world!.course.side), soft = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
  return {
    touch: w.to ? soft((past + 0.55) / 0.45) * (1 - soft((past - 0.12) / 0.4)) : 0, back: w.from && left > 0 ? soft((left - 0.25) / 0.7) * soft((9 + 5 * ownOf(w.id) - left) / 0.8) : 0,
    spent: past > 0 && w.pieces[w.pieces.length - 1].kind === "ski" ? soft((past - (w.to ? 2.6 : 3.4)) / 1.6) * soft((3.4 - speed) / 1.6) : 0, hand: w.to ? -toRight : toRight,
  };
}

// Powder from the edges and the poles, and breath in the cold
interface Bit { p: Vec; v: Vec; age: number; life: number; size: number; alpha: number }
let bits: Bit[] = [];
function spray(id: string, { feet, tips, head, look: face }: Touch, o: Pick<Now, "spot" | "speed" | "pose">, beat: number, pulse: number, how: Omit<Manner, "lean" | "drive" | "tired"> & { drive?: number }, dt: number): void {
  const { fx, fz } = o.spot, wild = () => Math.random() - 0.5, puff = (p: Vec, many: number, size: number, alpha: number, up: number) => {
    for (let i = 0; i < many; i++) if (bits.length < 700) bits.push({ p: [p[0] + 0.1 * wild(), p[1], p[2] + 0.1 * wild()], v: [fx * o.speed * 0.25 + wild() * 0.9, up * (0.4 + Math.random()), fz * o.speed * 0.25 + wild() * 0.9], age: 0, life: 0.45 + 0.5 * Math.random(), size: size * (0.6 + Math.random()), alpha });
  };
  if (o.speed > 2 && o.pose === "ski") {
    const turn = beat / (2 * Math.PI), was = turn - dt * rate * pulse / (2 * Math.PI), pushes = how.tuck < 0.5;
    // At the end of every push the edge throws snow; the poles leave a little
    for (const i of [0, 1] as const) { const u = (turn + (i ? 0 : 0.5)) % 1; if (pushes && u > 0.36 && u < 0.58 && Math.random() < dt * 60) puff([feet[i][0], feet[i][1] - 0.06, feet[i][2]], (how.drive ?? 0) > 0.5 ? 4 : 2, 0.13 + 0.04 * (how.drive ?? 0), 0.4, 0.7); }
    if (pushes && how.free < 0.5 && (how.up > 0.5 ? Math.floor(turn) !== Math.floor(was) : Math.floor(2 * turn - 0.4) !== Math.floor(2 * was - 0.4))) for (const tip of tips) puff(tip, 3, 0.09, 0.4, 0.6);
    if (o.spot.grade < -0.04 && Math.random() < dt * 50) puff([feet[0][0] - fx * 0.7, feet[0][1] - 0.06, feet[0][2] - fz * 0.7], 2, 0.16, 0.25, 0.4);
  }
  if (Math.sin(air * 2.6 + 9 * ownOf(id)) > 0.55 && Math.random() < dt * 22 && bits.length < 700) bits.push({ p: [head[0] + face[0] * 0.16, head[1] - 0.03, head[2] + face[2] * 0.16], v: [fx * o.speed * 0.8 + face[0] * 0.5, 0.18, fz * o.speed * 0.8 + face[2] * 0.5], age: 0, life: 0.8, size: 0.13, alpha: 0.13 });
}
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const DISC = 0.17;
const HOLE = 0.024, BLACK: Color = [0.02, 0.02, 0.025], WORN: Color = [0.2, 0.21, 0.23]; // metres; a little larger than life
/** Where the bullets that missed have hit, for the replay. In prone only the middle counts: what is around it is a little lighter. */
function bulletHoles(shot: Shoot, course: Course): void {
  const { fx, fz } = course.at(course.mats.from), dx = fz * course.side, dz = -fx * course.side, prone = shot.checkpointLabel.includes("prone"), scale = prone ? PRONE_RING : 1, aimed = aimedAt(shot.shotHits!), states = targetStates(shot, clock);
  // `x` to the right and `y` up as the shooter sees it, `out` towards them
  const spot = (i: number, x: number, y: number, out: number, wide: number, color: Color) => {
    const p = targetAt(course, shot.mat, i), q: Vec = [p[0] - fx * course.side * x, p[1] + y, p[2] - fz * course.side * x];
    discs.add([q[0] + dx * 0.04, q[1], q[2] + dz * 0.04], [q[0] + dx * out, q[1], q[2] + dz * out], wide, wide, color);
  };
  if (prone) states.forEach((state, i) => {
    if (i > 4 || state === "hit" || state === "spare") return;
    spot(i, 0, 0, 0.077, DISC, WORN);
    spot(i, 0, 0, 0.079, DISC * PRONE_RING, BLACK);
  });
  let fired = shot.tStart;
  shot.shotHits!.forEach((hit, k) => {
    fired += shot.shotTimes![k];
    if (hit || fired > clock) return;
    const turn = 6.28 * hash(`${shot.fullName} ${k}`), x = shot.shotX?.[k] ?? 1.3 * Math.cos(turn), y = shot.shotY?.[k] ?? 1.3 * Math.sin(turn), far = Math.hypot(x, y) || 1;
    // Never further away than the plate is wide, and clear of the edge
    const off = DISC * clamp(scale * far, scale + 0.17, 1.42) / far;
    spot(aimed[k], off * x, off * y, off * far > DISC ? 0.055 : 0.082, HOLE, BLACK); // flush with what it went through
  });
}
function drift(dt: number): void {
  const go = scene!.running || rate > 0 ? dt : 0, slow = Math.exp(-2.4 * go);
  specks.count = 0;
  bits = bits.filter((b) => (b.age += go) < b.life);
  for (const b of bits) {
    b.p = b.p.map((x, i) => x + b.v[i] * go) as Vec;
    b.v = [b.v[0] * slow, b.v[1] * slow - 1.1 * go, b.v[2] * slow];
    const k = b.age / b.life;
    specks.add(b.p, b.size * (0.6 + 2.2 * k), b.alpha * Math.min(1, 8 * k) * (1 - k) ** 1.4);
  }
}

/** The whole picture from where the camera is now. */
function paintAll(): void {
  const g = paint!, w = world!, { light } = look, ahead: [number, number] = [aim[0] - eye[0], aim[2] - eye[2]], len = Math.hypot(...ahead) || 1, reach = Math.min(620, light.far * 1.5);
  g.refill(many, sticks);
  g.refill(fine, smooth);
  g.people(figures);
  g.refill(round, discs);
  g.refill(cubes, blocks);
  g.refill(cloths, banners);
  // Shadows around the one in the picture
  const wide = shot === "sky" ? 75 : 55, middle: Vec = [(eye[0] + 2 * watched[0] + 0.25 * wide * ahead[0] / len) / 3 + 0.17 * wide * ahead[0] / len, watched[1], (eye[2] + 2 * watched[2] + 0.25 * wide * ahead[1] / len) / 3 + 0.17 * wide * ahead[1] / len];
  // Nobody of the crowd stands right in front of the camera
  const near = Math.hypot(watched[0] - eye[0], watched[2] - eye[2]), stand = { t: air, loud: cheering, from: eye, aim: [ahead[0] / len, ahead[1] / len, near, shot === "sky" ? 0 : 1] as [number, number, number, number] }, sharpness = Math.tan(zoomed * Math.PI / 360);
  const fansAt = (b: World["blocks"][number]) => Math.hypot(b.x - eye[0], b.z - eye[2]) * sharpness, inSight = w.blocks.filter((b) => { const x = b.x - eye[0], z = b.z - eye[2], d = Math.hypot(x, z); return d < 25 || (d < Math.min(330, light.far * 1.3) && (x * ahead[0] + z * ahead[1]) / (d * len) > 0.4); });
  g.shadows(light, middle, wide, () => {
    g.fans(w.farFans, w.blocks.filter((b) => Math.hypot(b.x - middle[0], b.z - middle[2]) < wide + 12), stand);
    const shady = w.squares.map((q) => ({ q, d: Math.hypot(q.x - middle[0], q.z - middle[2]) })).filter(({ d }) => d < wide + 105), sort = (near: boolean) => shady.filter(({ d }) => d < 75 === near).map(({ q }): [number, number] => [q.from, q.amount]);
    g.trees(w.trees, sort(true), look.trees);
    g.trees(w.farTrees, sort(false), look.trees);
    g.shapes(w.boxes, false);
    g.shapes(w.sticks, true);
    g.shapes(many, true);
    g.shapes(fine, true);
    g.figures();
    if (blocks.count) g.shapes(cubes, false);
  });
  g.begin(canvas!.width, canvas!.height, { eye, to: aim, zoom: zoomed, shift: aside }, light);
  const seen = w.squares.flatMap((q) => { const x = q.x - eye[0], z = q.z - eye[2], d = Math.hypot(x, z); return d < 100 || (d < reach && (x * ahead[0] + z * ahead[1]) / (d * len) > (d < 170 ? 0 : 0.5)) ? [{ q, d: d * Math.tan(zoomed * Math.PI / 360) / 0.36 }] : []; });
  seen.sort((a, b) => a.d - b.d);
  const which = (near: boolean) => seen.filter(({ d }) => d < 125 === near).map(({ q }): [number, number] => [q.from, q.amount]);
  g.trees(w.trees, which(true), look.trees, true);
  g.trees(w.farTrees, which(false), look.trees);
  g.shapes(w.boxes, false);
  g.shapes(w.sticks, true);
  g.shapes(many, true);
  g.shapes(fine, true);
  g.figures();
  if (blocks.count) g.shapes(cubes, false);
  g.fans(w.fans, inSight.filter((b) => fansAt(b) < 11), stand);
  g.fans(w.farFans, inSight.filter((b) => fansAt(b) >= 11), stand);
  g.signs(w.signs, air);
  g.signs(cloths, air);
  g.shapes(round, "flat");
  // From the front to the back: what is hidden doesn't have to be painted
  const { fx, fz } = w.course.at(w.course.mats.from), k = -w.course.side * Math.sign(blowing || 1), blow: [number, number, number, number] = [fx * k, fz * k, swept, look.dry ? 0 : clamp(1.3 * (Math.abs(blowing) - 0.25), 0, 1)];
  g.ground(w.track, !scene!.summer, blow);
  g.ground(w.land, !scene!.summer, blow);
  g.beyond(w.peaks);
  if (poles.count) { g.refill(thin, poles); g.ghost(airy, thin, SEEN * clamp((seconds - seenAt) / 0.8, 0.02, 1)); }
  g.shine(w.shine);
  g.air(specks, scene!.summer ? 0 : scene!.snow, blown, air);
}
const suits = new Map<string, [Color, Color]>();
export function suitOf(nation: string): [Color, Color] {
  let s = suits.get(nation);
  // Nobody races in white: it would be lost in the snow
  if (!s) { const all = flagColors(nation), [a] = sortBy(all, (c) => c === "#ffffff" ? 1 : 0), b = all.find((c) => c !== a); suits.set(nation, s = [hex(a), hex(b ?? "#ffffff")]); }
  return s;
}

/** What lies on top of the picture, in its own pixels: no name goes behind it. */
let covers: { x0: number; x1: number; y0: number; y1: number }[] = [], coveredAt = -9, free = 0, beside = 0;
const COVERS = ".watch .course, .is-big :is(.sky, #zero_room > *, .race-col > .race-col__title, #leaderboard, #own_range > *, #coach_call > *), .is-big > .race-col:not(:nth-child(2)), .post-cover";
function seeCovers(): void {
  if (Math.abs(seconds - coveredAt) < 0.4) return;
  coveredAt = seconds;
  const { left, top } = canvas!.getBoundingClientRect(), body = canvas!.closest(".race-body");
  covers = body ? [...body.querySelectorAll(COVERS)].map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height).map((r) => ({ x0: r.left - left, x1: r.right - left, y0: r.top - top, y1: r.bottom - top })) : [];
  // Tall ones at the edges
  const w = canvas!.clientWidth, h = canvas!.clientHeight, tall = covers.filter((c) => c.y1 - c.y0 > 0.45 * h), fromLeft = Math.max(0, ...tall.filter((c) => c.x0 < 0.1 * w).map((c) => c.x1)), fromRight = Math.max(0, ...tall.filter((c) => c.x1 > 0.9 * w).map((c) => w - c.x0));
  free = w > 0 ? clamp((fromLeft - fromRight) / w, -0.3, 0.3) : 0;
}
/** Name tags above their heads. They come and go softly, and move without a shake. */
const tags = new Map<string, { x: number; y: number; wide: number; name: string; seen: number; cut: number }>();
/** The name under the pointer can be clicked: it opens their page. */
function underPointer(e: PointerEvent): void {
  const { left, top } = canvas!.getBoundingClientRect(), x = e.clientX - left, y = e.clientY - top, tag = film ? undefined : [...tags.values()].find((t) => x > t.x - 3 && x < t.x + t.wide + 3 && Math.abs(y - t.y) < 14);
  if (tag) Object.assign(canvas!.dataset, { do: "view_athlete", name: tag.name });
  else for (const k of ["do", "name"]) delete canvas!.dataset[k];
  canvas!.style.cursor = tag ? "pointer" : "";
}
function names(out: Now[], f: Now | null, w: number, h: number, sharp: number, dt: number): void {
  const c = over!.getContext("2d")!, s = scene!, taken: { x: number; y: number; w: number }[] = [], fresh = new Set<string>(), montage = s.running && s.pace > CALM;
  c.setTransform(sharp, 0, 0, sharp, 0, 0);
  c.clearRect(0, 0, w, h);
  c.font = '700 12px Inter, "Segoe UI", sans-serif';
  c.textBaseline = "middle";
  const near = out.flatMap((o) => { const [x, y, z] = o.spot.p, top = project(paint!.view, [x, y + (o.pose === "prone" ? 0.9 : 2.05), z]); return top && top.x > 0.02 && top.x < 0.98 && top.y > 0 && top.y < 1 ? [{ o, top }] : []; });
  const rank = (o: Now) => o === f ? 0 : o.walker.nation === s.nation ? 1 : s.known.has(o.walker.name) || s.known.has(o.walker.nation) ? 2 : 3;
  seeCovers();
  let shown = 0;
  for (const { o, top } of sortBy(near, (n) => rank(n.o), (n) => n.top.away)) {
    if ((o.walker.from && clock < o.walker.start && o.walker !== f?.walker.to) || (o.walker.to && clock > o.walker.end + 0.3 && o !== f)) continue;
    if (top.away > 190 || (rank(o) === 3 && top.away > (s.post || atGates ? 75 : 45)) || ++shown > (s.post || atGates ? 8 : 4)) continue;
    // Side by side only the one it is about has a place when they started at different times: it says nothing about who is in front there
    const { walker: a } = o, place = s.together || o === f ? placeOf(a) : undefined, mine = f && placeOf(f.walker), ahead = place !== undefined && mine != null && place < mine;
    const gap = f && o !== f && s.together && !montage && place !== undefined && mine != null && a.leg === f.walker.leg ? ahead ? sinceThere(a, f.s, clock, world!.course) : sinceThere(f.walker, o.s, clock, world!.course) : null, by = a.gate && clock < a.start ? formatMS(Math.ceil(a.start - clock)) : gap !== null && gap < 60 ? `${ahead ? "+" : "\u2212"}${gap.toFixed(1)}` : "";
    const pair = f && (a === f.walker.to || a === f.walker.from || (a === f.walker && swapping(a))), name = s.team && !pair ? a.nation : surname(a.name), text = `${(clock >= a.start && place) || ""} ${name}`.trim(), wide = 30 + c.measureText(text).width + (by ? 8 + c.measureText(by).width : 0), x = clamp(top.x * w - wide / 2, 4, w - wide - 4);
    let y = Math.max(13, top.y * h - 13), tries = 0;
    while (taken.some((t) => Math.abs(t.y - y) < 20 && x < t.x + t.w + 4 && t.x < x + wide + 4) && tries++ < 5) y -= 21;
    // Below what hangs in from the top; beside anything else there is no room
    for (let i = 0; i < 2; i++) { const c = covers.find((c) => x < c.x1 + 4 && x + wide > c.x0 - 4 && y + 11 > c.y0 && y - 11 < c.y1); if (c) y = c.y1 < h * 0.3 ? c.y1 + 14 : -1; }
    if (y < 12 || tries > 4) continue;
    let tag = tags.get(a.id);
    if (!tag || tag.cut !== began) tags.set(a.id, tag = { x, y, wide, name: a.name, seen: 0, cut: began });
    tag.wide = wide;
    fresh.add(a.id);
    const k = Math.min(1, dt * 9);
    tag.x += (x - tag.x) * Math.min(1, dt * 22);
    tag.y += (y - tag.y) * k;
    // Never one over the other, not even on the way: the closer they come, the more it makes room
    for (let i = 0; i < 4; i++) for (const t of taken) { const near = clamp((26 - Math.max(tag.x - t.x - t.w, t.x - tag.x - wide)) / 22, 0, 1), over = 22 * near - Math.abs(tag.y - t.y); if (over > 0) tag.y -= over; }
    if (tag.y < 11) { tags.delete(a.id); fresh.delete(a.id); continue; }
    taken.push({ x: tag.x, y: tag.y, w: wide });
    tag.seen = Math.min(1, tag.seen + dt * 3.5);
    c.globalAlpha = tag.seen;
    c.fillStyle = o === f ? "rgba(246,248,251,0.95)" : "rgba(14,18,26,0.78)";
    c.beginPath();
    c.roundRect(tag.x, tag.y - 10, wide, 20, 4);
    c.fill();
    let flag = flags.get(a.nation);
    if (!flag) { flag = new Image(); flag.src = flagFile(a.nation); flags.set(a.nation, flag); }
    if (flag.complete && flag.naturalWidth) c.drawImage(flag, tag.x + 6, tag.y - 5, 15, 10);
    c.fillStyle = o === f ? "#10151d" : "#fff";
    c.fillText(text, tag.x + 25, tag.y + 0.5);
    if (by) { c.fillStyle = "#a9b7c9"; c.fillText(by, tag.x + wide - 5 - c.measureText(by).width, tag.y + 0.5); }
    c.globalAlpha = 1;
  }
  for (const id of tags.keys()) if (!fresh.has(id)) tags.delete(id);
}
/** The one who is chased has a name in their own colour. */
function ghostName({ spot: { p: [x, y, z] }, pose }: Now, w: number, h: number): void {
  const top = project(paint!.view, [x, y + (pose === "prone" ? 0.9 : 2.05), z]);
  if (!top || top.away > 190 || top.x < 0.02 || top.x > 0.98 || top.y < 0.02 || top.y > 1) return;
  const c = over!.getContext("2d")!, text = scene!.ghost!.label, wide = 16 + c.measureText(text).width, left = clamp(top.x * w - wide / 2, 4, w - wide - 4);
  let mid = Math.max(13, top.y * h - 13);
  for (const t of [...tags.values()].sort((a, b) => b.y - a.y)) if (Math.abs(t.y - mid) < 21 && left < t.x + t.wide + 4 && t.x < left + wide + 4) mid = t.y - 21;
  if (mid < 12) return;
  c.globalAlpha = clamp((seconds - seenAt) / 0.8, 0, 1);
  c.fillStyle = "rgba(24,92,176,0.88)";
  c.beginPath();
  c.roundRect(left, mid - 10, wide, 20, 4);
  c.fill();
  c.fillStyle = "#fff";
  c.fillText(text, left + 8, mid + 0.5);
  c.globalAlpha = 1;
}
/** What lies ahead of whoever is on the picture. */
export function aheadOf(): { text: string; climb: number } | null {
  const w = people.find((p) => p.name === focus && clock <= p.end + 4 && clock >= p.start), o = w && world && whereIs(w, clock, world.course, 0);
  if (!world || !o) return null;
  const { long, climb, mats } = world.course, s = o.s % long, to = (x: number) => Math.max(0, 10 * Math.round((x - s) / 10)), grade = 100 * o.spot.grade;
  if (o.shot) return { text: `${firedBy(o.shot, clock)} of ${o.shot.shotTimes!.length} shots`, climb: 0 };
  if (o.piece?.kind === "loop") { const { loops, t0, t1 } = o.piece; return { text: loops > 1 ? `Penalty loop ${Math.min(loops, 1 + Math.floor(loops * (clock - t0) / (t1 - t0)))} of ${loops}` : "Penalty loop", climb: 0 }; }
  if (w.onePole && clock > w.onePole[0] && clock < w.onePole[1]) return { text: "With one pole", climb: 0 };
  if (w.from && clock < w.start + 6) return { text: `Takes over from ${surname(w.from.name)}`, climb: 0 };
  if (w.to && clock > w.end - 5) return { text: `Hands over to ${surname(w.to.name)}`, climb: 0 };
  // Home: nothing lies ahead of them any more
  if (clock > w.end) return { text: "", climb: 0 };
  const lastLap = w.pieces[w.pieces.length - 1].s1 - o.s < long;
  const text = s < climb.from ? `${to(climb.from)} m to the big climb` : s < climb.to ? "On the big climb" : lastLap ? `${to(long)} m to the ${w.to ? "handover" : "line"}` : s < mats.from ? `${to(mats.from)} m to the range` : "";
  return { text, climb: Math.round(grade) };
}
