// What there is to hear beside the track: skis and poles of those who come past, the breath of the
// one it is about on a climb, and the crowd with its cowbells. Only when the race runs at its real speed.
import { clamp } from "../../core/util.ts";
import { loop, play } from "../sound.ts";

export interface Skier {
  id: string;
  /** Strokes before this picture and now, half a turn for every ski. */
  from: number; to: number;
  speed: number;
  up: number; tuck: number; free: number; tired: number;
  /** Metres from the camera, and from the left (-1) to the right (1). */
  away: number; side: number;
}
type Level = NonNullable<ReturnType<typeof loop>>;
const NEAREST = 4, REACH = 40; // metres
const PLANT = 0.4; // of a ski: when the poles come down
const HUSH = 0.05, BELLS = 3.2; // bells in a second, where it is loudest
let snow: Level | null = null, people: Level | null = null, hushed = 1, told = 0, heard = 0, watch = 0;

/** The crowd holds its breath. */
export const isQuiet = (): boolean => !!watch && hushed < 0.5;
const near = (away: number) => clamp(1 - away / REACH, 0, 1) / (1 + (away / 9) ** 2);
/** Something that happens once in every `turn` came by between two strokes. */
const came = (from: number, to: number, turn: number, at: number) => Math.floor(to / turn - at) > Math.floor(from / turn - at);

/** `crowd`: how loud the stands nearby are, from 0 to about 1.5. `quiet`: they wait for a last shot. `who`: the one it is about. */
export function listen(all: Skier[], who: string, crowd: number, quiet: boolean, summer: boolean, dt: number): void {
  const now = performance.now(), here = all.filter((s) => s.away < REACH && s.speed > 0.8).sort((a, b) => a.away - b.away).slice(0, NEAREST);
  for (const s of here) {
    const loud = near(s.away), skates = loud * (1 - s.tuck);
    if (skates < 0.02) continue;
    if (came(s.from, s.to, Math.PI, 0)) play(summer ? "wheels" : "ski", skates * (0.75 + 0.35 * s.up), s.side);
    // With every ski on the flat, with every other one uphill, and without them when it is fast
    if (s.free < 0.5 && (s.up > 0.5 ? came(s.from, s.to, 2 * Math.PI, 0.02) : came(s.from, s.to, Math.PI, PLANT))) play(summer ? "tip" : "pole", skates, s.side);
    const works = Math.max(s.up, s.tired);
    if (s.id === who && works > 0.4 && s.away < 20 && came(s.from, s.to, 2 * Math.PI, 0.3)) play("puff", loud * (0.5 + 0.7 * works), s.side);
  }
  hushed += ((quiet ? HUSH : 1) - hushed) * Math.min(1, dt * (quiet ? 3.5 : 7));
  if (!quiet && crowd > 0.05 && Math.random() < BELLS * crowd * dt) play("cowbell", clamp((0.2 + 0.8 * Math.random() ** 2) * crowd, 0, 1), 1.6 * Math.random() - 0.8);
  heard = now;
  if (now - told < 100) return;
  told = now;
  snow ??= loop(summer ? 420 : 3200, 0.08);
  people ??= loop(900, 0.18);
  snow?.(here.length ? Math.max(...here.map((s) => near(s.away) * clamp(s.speed / 8, 0, 1.4))) : 0);
  people?.(crowd * hushed);
  // Without the next picture it gets quiet by itself
  watch ||= setInterval(() => { if (performance.now() - heard > 300) silence(); }, 200);
}
export function silence(): void {
  if (!watch) return;
  clearInterval(watch);
  snow?.(null);
  people?.(null);
  [watch, snow, people, hushed] = [0, null, null, 1];
}
