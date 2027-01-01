// Pictures of athletes for cards and lists: the same people as beside the track, in the colours of
// their country, each drawn once and kept.
import { hash } from "../../core/util.ts";
import type { Vec } from "./course.ts";
import { type Light, Painter, Shapes } from "./draw.ts";
import { Figures } from "./figure.ts";
import { biathlete } from "./people.ts";
import { ownOf, suitOf } from "./view.ts";

const WIDE = 320, HIGH = 300;
const LIGHT: Light = { polar: 0, sun: [-0.5, 0.42, 0.75], direct: [0.5, 0.47, 0.41], around: [0.66, 0.71, 0.8], haze: [1, 1, 1], zenith: [1, 1, 1], far: 1e6, shadow: 0.8, peaks: 0, clouds: 0, seed: 0, night: 0, walls: 0, bare: 0 };
let canvas: HTMLCanvasElement | null = null, paint: Painter | null | undefined, body: ReturnType<Painter["many"]>;
const kept = new Map<string, string>(), figures = new Figures(), sticks = new Shapes();

/** The address of the picture; null where the browser can't draw it. */
export function athletePicture(name: string, nation: string, woman: boolean): string | null {
  const key = `${name} ${nation}`, old = kept.get(key);
  if (old) return old;
  if (paint === undefined) {
    canvas = Object.assign(document.createElement("canvas"), { width: WIDE, height: HIGH });
    canvas.addEventListener("webglcontextlost", () => { paint = null; });
    try { paint = Painter.on(canvas, true); if (paint) body = paint.many("fine"); } catch { paint = null; }
  }
  if (!paint) return null;
  const [suit, trim] = suitOf(nation), face = hash(`${name} face`), own = ownOf(name), turn = -0.42 - 0.12 * face, up: Vec = [0, 1.45, 0];
  figures.clear();
  sticks.count = 0;
  paint.prints.next();
  biathlete({ spot: { p: [0, 0, 0], fx: Math.sin(turn), fz: Math.cos(turn), grade: 0 }, pose: "ski", ready: 0, kick: 0, bolt: 0, facing: 1, stroke: 0, beat: 1, speed: 0, up: 0, tuck: 0, free: 0, lean: 0, touch: 0, back: 0, spent: 0, hand: 1, going: 0, effort: 0, own, suit, trim, nation, bib: null, number: 0, face, woman, close: true, flowers: { up: 0, wave: 0 }, plain: true }, sticks, figures, () => -1);
  paint.refill(body, sticks);
  paint.people(figures);
  const all = () => { paint!.shapes(body, true); paint!.figures(); };
  paint.shadows(LIGHT, up, 3, () => {}); // from this close they would only be stains on the chest
  paint.begin(WIDE, HIGH, { eye: [0, up[1] + 0.12, 3.4], to: up, zoom: 12.4 }, LIGHT);
  all();
  // A short address, so that the page stays small
  const [, data] = canvas!.toDataURL("image/webp", 0.92).split(","), url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/webp" }));
  kept.set(key, url);
  return url;
}
