// Popular first names and surnames of every nation, for juniors and coaches. Mostly from
// github.com/sigpwned/popular-names-by-country-dataset (CC0).
import type { Gender } from "../core/types.ts";
import { pickOne } from "../core/rng.ts";
import { surname } from "../core/util.ts";
import namesJson from "../../data/names.json" with { type: "json" };

type Names = { nation: string; M: string[]; W: string[]; last_M: string[]; last_W: string[] };
const byNation = new Map((namesJson as Names[]).map((n) => [n.nation, n]));
export const hasNames = (nation: string): boolean => byNation.has(nation);
export const firstName = (name: string): string => name.split(" ")[0];

/**
 * A new name from the popular names of a nation. Never the name of someone in `taken`. If
 * possible, nobody in `team` (their countrymen) has the same first name or a surname that starts
 * the same, so they are easy to tell apart.
 */
export function juniorName(nation: string, gender: Gender, taken: Set<string>, team: string[] = []): string {
  const names = byNation.get(nation)!, firsts = names[gender], lasts = names[`last_${gender}`], start = (n: string) => surname(n).slice(0, 5);
  const usedFirst = new Set(team.map(firstName)), usedLast = new Set(team.map(start));
  let lowest = 4, found: string[] = [];
  for (const f of firsts) {
    for (const l of lasts) {
      const name = `${f} ${l}`, shared = (usedFirst.has(f) ? 1 : 0) + (usedLast.has(start(l)) ? 2 : 0);
      if (shared > lowest || taken.has(name)) continue;
      if (shared < lowest) [lowest, found] = [shared, []];
      found.push(name);
    }
  }
  return found.length ? pickOne(found) : `${pickOne(firsts)} ${pickOne(lasts)}-${pickOne(lasts)}`;
}
