// Athletes who have stopped, for the cards of an Ultimate Team. Skiing and hits come from the times
// and misses of all sprints and individual races at the Olympics and World Championships since 2006
// (data/retired.json), on the scale of today's athletes who raced there as well. How good the ones in
// the record book are overall goes by what they won and scored a season.
import { athletes as real } from "../core/data.ts";
import type { Athlete, Gender } from "../core/types.ts";
import { clamp, hash, interpolate, sortBy } from "../core/util.ts";
import realBook from "../../data/book.json" with { type: "json" };
import raced from "../../data/retired.json" with { type: "json" };
import { shiftRatings } from "../career/scouting.ts";
import type { BookLine } from "../career/types.ts";

export interface Past {
  /** Seasons in the World Cup, or at the championships; the book begins with 2005, so that can mean earlier. */
  first: number;
  last: number;
  legend: boolean;
}
type Skills = [ski: number, prone: number, stand: number, speed: number];

/** One of each, hard to get. */
const LEGENDS: Record<string, Skills> = {
  "Johannes Thingnes Boe": [99, 90, 92, 93], "Martin Fourcade": [97, 96, 96, 90], "Ole Einar Bjoerndalen": [98, 90, 90, 92], "Emil Hegle Svendsen": [96, 92, 90, 90], "Raphael Poiree": [94, 94, 93, 88], "Tarjei Boe": [95, 93, 91, 86],
  "Magdalena Neuner": [99, 84, 74, 84], "Kati Wilhelm": [94, 91, 89, 97], "Kaisa Makarainen": [98, 86, 83, 82], "Laura Dahlmeier": [95, 97, 96, 88], "Tora Berger": [95, 96, 92, 88], "Marte Olsbu Roeiseland": [96, 94, 91, 87],
};
/** From their place among all in the book to a rating: a few stars, many who were good, some just in the points. */
const BOOK = { place: [0, 0.03, 0.1, 0.25, 0.5, 0.75, 1], rating: [96, 94, 90, 84.5, 78, 72, 65] };
/** What a season of theirs was worth: points, podiums and wins, fitted to athletes whose ratings are known. */
const worth = (b: BookLine): number => { const n = b.last - b.first + 1; return 5.2 * Math.log1p(b.points / n) + 1.8 * Math.sqrt(b.podiums / n) + 0.4 * Math.log1p(b.points); };

const past = new Map<string, Past>(), who = new Map<string, Athlete>(), here = new Set(real.map((a) => a.fullName));
const GONE = new Set(["RUS", "BLR"]); // not in the sport now
const measured = new Map(raced.map((r) => [r.fullName, r])), USUAL = { M: { prone: 75, stand: 74 }, W: { prone: 71, stand: 71 } };
const ENOUGH = 4; // races that say what somebody was good at
/** `rating`: how good they are overall, whatever their sides; without it that follows from them. Somebody real of about that strength lends the rhythm of their shots. */
function add(fullName: string, nation: string, gender: Gender, about: Past, to: Skills, rating?: number): void {
  if (here.has(fullName) || who.has(fullName) || GONE.has(nation)) return;
  const level = rating ?? 0.7 * to[0] + 0.15 * (to[1] + to[2]), near = sortBy(real.filter((a) => a.gender === gender), (a) => Math.abs(a.overall_rating - level) + Math.abs(a.ski_rating - a.shoot_accuracy_rating) / 6).slice(0, 8), from = near[Math.floor(hash(fullName) * near.length)];
  const base = { ...from, fullName, nation, age: null } as Parameters<typeof shiftRatings>[0];
  const by = (off: number): Athlete => shiftRatings(base, { ski: to[0] + off - from.ski_rating, prone: to[1] + off - from.prone_rating, stand: to[2] + off - from.stand_rating }, to[3] - from.shoot_speed_rating) as Athlete;
  let a = by(0);
  if (about.legend) a = { ...a, overall_rating: rating! };
  else if (rating) for (let i = 0, off = 0; i < 3; i++) a = by(off += rating - a.overall_rating);
  who.set(fullName, a);
  past.set(fullName, about);
}
const speedOf = (fullName: string, level: number) => clamp(level - 2 + 16 * (hash(`${fullName} speed`) - 0.5), 30, 97);
/** What somebody from the book was good at: as measured, or evenly, give or take. */
function sidesOf(b: BookLine, rating: number): Skills {
  const m = measured.get(b.fullName), g = b.gender as Gender, lean = 8 * (hash(`${b.fullName} lean`) - 0.5);
  if (!m || m.races < ENOUGH) return [rating + lean / 2, rating - lean, rating - lean, speedOf(b.fullName, rating)];
  return [rating + clamp(m.ski - rating, -8, 8), rating + m.prone - USUAL[g].prone, rating + m.stand - USUAL[g].stand, speedOf(b.fullName, rating)];
}
const RATED: Record<string, number> = { "Johannes Thingnes Boe": 99, "Martin Fourcade": 99, "Ole Einar Bjoerndalen": 98, "Magdalena Neuner": 98, "Laura Dahlmeier": 98, "Tora Berger": 98 };
for (const g of ["M", "W"] as Gender[]) {
  const book = sortBy((realBook as BookLine[]).filter((b) => b.gender === g && !here.has(b.fullName) && !GONE.has(b.nation)), (b) => -worth(b));
  book.forEach((b, i) => {
    const legend = LEGENDS[b.fullName], rating = legend ? RATED[b.fullName] ?? 97 : interpolate(BOOK.place, BOOK.rating, i / (book.length - 1));
    add(b.fullName, b.nation, g, { first: b.first, last: b.last, legend: !!legend }, legend ?? sidesOf(b, rating), rating);
  });
}
for (const { fullName, nation, gender, first, last, ski, prone, stand } of raced) add(fullName, nation, gender as Gender, { first, last, legend: false }, [ski, prone, stand, speedOf(fullName, (ski + prone + stand) / 3)]);

export const retired: readonly Athlete[] = [...who.values()];
export const retiredByName = (name: string): Athlete | undefined => who.get(name);
export const pastOf = (name: string): Past | undefined => past.get(name);
export const isLegend = (name: string): boolean => !!past.get(name)?.legend;
/** When they raced, as far as the book knows. */
export function yearsOf(name: string): string {
  const { first, last } = past.get(name)!;
  return first === 2005 ? `Until ${last}` : first === last ? `${last}` : `${first}\u2013${last}`;
}
