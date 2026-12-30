// The top of an athlete's page: they ski past the stands of a place at home, filmed from beside them.
import type { Athlete } from "../core/types.ts";
import { hash } from "../core/util.ts";
import { homeOf, venues } from "../race/venues.ts";
import { placeFor, tableau } from "./tableau.ts";
import type { Html } from "./html.ts";
import { racer, strokesOf } from "./skier.ts";

const SPEED = 6.2;
/** `bib`: the last number they wore, and its colour. */
export function athleteView(a: Athlete, bib: number, color?: string): Html | false {
  const home = homeOf(a.nation), all = home.length ? home : venues.filter((v) => v.path), { venue_id: id } = all[Math.floor(hash(`${a.fullName} home`) * all.length)];
  return tableau("athlete_view", `${a.fullName} ${id}`, placeFor(id, "SP", a.gender, `page ${id}`, a.nation, home.length > 0), (course, t, shape) => {
    const { long, side } = course, from = long - 118, run = 112, s = from + (SPEED * t + 20) % run, me = course.at(s, 0), wide = Math.min(1, 3.4 / shape);
    // From the open side, so that the crowd is behind them; it falls back a little and catches up again
    const along = 5 + 0.7 * Math.sin(0.17 * t), at = (ds: number, x: number, y: number): [number, number, number] => { const { p } = course.at(s + ds, x); return [p[0], p[1] + y, p[2]]; };
    return { camera: { eye: at(along, side * 2.7, 1.45), to: at(0, 0, 0.8), zoom: 32 * Math.sqrt(wide) }, mid: me.p, loud: 0.5, actors: [{ ...racer({ who: a.fullName, name: a.fullName, nation: a.nation, number: bib, woman: a.gender === "W" }, me, t * strokesOf(SPEED, 0), SPEED, { effort: 0.55 }), bib: color }] };
  });
}
