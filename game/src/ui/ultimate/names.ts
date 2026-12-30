// Names on the cards: the surname, and what it takes to tell somebody from others who share it.
import { athletes } from "../../core/data.ts";
import { surname } from "../../core/util.ts";
import { retired } from "../../ultimate/retired.ts";
import type { Ultimate } from "../../ultimate/types.ts";

const known = new Map<string, string[]>();
for (const { fullName } of [...athletes, ...retired]) known.set(surname(fullName), [...known.get(surname(fullName)) ?? [], fullName]);
/** "Perrot", "S. Abe", or "Vita Semerenko" when the first letter is the same, too. */
export function shortName(st: Ultimate, name: string): string {
  const last = surname(name), same = [...known.get(last) ?? [], ...st.made.map((a) => a.fullName).filter((n) => surname(n) === last)].filter((n) => n !== name);
  return !same.length ? last : same.every((n) => n[0] !== name[0]) ? `${name[0]}. ${last}` : `${name.split(" ")[0]} ${last}`;
}
