// The record book: careers of everyone since 2005, from the real results and the seasons played in
// this career. Wins, podiums and points are those of individual World Cup races, medals those of
// championships, relays included.
import { athletes as real } from "../core/data.ts";
import { groupBy, last, sortBy, sum } from "../core/util.ts";
import realBook from "../../data/book.json" with { type: "json" };
import { pointsFor, racesOf, seasonMedals, soloOf } from "./standings.ts";
import type { BookLine, Career, NewRecord } from "./types.ts";

export type RecordKind = NewRecord["what"];
export const RECORDS: Record<RecordKind, string> = { wins: "Wins", podiums: "Podiums", medals: "Medals", points: "Points" };
export const RECORD_KINDS = Object.keys(RECORDS) as RecordKind[];
export const BOOK_START = 2005;
export type BookEntry = BookLine & { medals: number; active: boolean };
const TOTALS = ["wins", "podiums", "gold", "silver", "bronze", "points"] as const;

/** `more` is the later one, with one line per athlete like `book`. */
function addBooks(book: BookLine[], more: BookLine[]): BookLine[] {
  const lines = new Map(book.map((b) => [b.fullName + b.gender, b]));
  for (const m of more) {
    const old = lines.get(m.fullName + m.gender), sums = old ? Object.fromEntries(TOTALS.map((t) => [t, old[t] + m[t]])) : {};
    lines.set(m.fullName + m.gender, old ? { ...old, nation: m.nation, first: Math.min(old.first, m.first), last: Math.max(old.last, m.last), ...sums } : m);
  }
  return [...lines.values()];
}

/** Everyone's career before the running season. */
function pastBook(st: Career): BookLine[] {
  if (!st.careers.length) return realBook as BookLine[];
  // The careers don't say who ran with the men or the women; juniors who came and went are in the results
  const genders = new Map<string, string>();
  for (const s of Object.values(st.past_seasons)) for (const r of racesOf(s.history)) for (const x of soloOf(r.results)) genders.set(x.fullName, r.gender);
  for (const a of [...st.world.athletes, ...real]) genders.set(a.fullName, a.gender);
  const mine = [...groupBy(sortBy(st.careers, (s) => s.season), (s) => s.fullName)].flatMap(([fullName, own]): BookLine[] => {
    const gender = genders.get(fullName), total = (column: string) => sum(own.map((s) => s[column] ?? 0));
    return gender ? [{
      fullName, gender, nation: last(own)!.nation, first: own[0].season, last: last(own)!.season, wins: total("wc_wins"), podiums: total("wc_podiums"),
      gold: total("gold"), silver: total("silver"), bronze: total("bronze"), points: total("wc_points"),
    }] : [];
  });
  return addBooks(realBook as BookLine[], mine);
}

/** The running season so far. */
function seasonBook(st: Career): BookLine[] {
  const lines = new Map<string, BookLine>(), genders = new Map(st.world.athletes.map((a) => [a.fullName, a.gender as string]));
  const line = (fullName: string, gender: string, nation: string) => {
    const key = fullName + gender, found = lines.get(key) ?? { fullName, gender, nation, first: st.season, last: st.season, wins: 0, podiums: 0, gold: 0, silver: 0, bronze: 0, points: 0 };
    lines.set(key, found);
    return found;
  };
  for (const race of racesOf(st.history).filter((r) => r.series === "World Cup")) {
    for (const r of soloOf(race.results)) {
      const l = line(r.fullName, race.gender, r.nation);
      l.points += pointsFor(r.rank);
      if (r.rank === 1) l.wins++;
      if (r.rank <= 3) l.podiums++;
    }
  }
  for (const m of seasonMedals(st)) line(m.fullName, genders.get(m.fullName) ?? m.gender, m.nation)[(["gold", "silver", "bronze"] as const)[m.rank - 1]]++;
  return [...lines.values()];
}

// The past changes only once a year, so it is kept until then
let kept: { key: string; book: BookLine[] } | null = null;
export function recordBook(st: Career): BookEntry[] {
  const key = [st.meta.save_name, st.meta.created_at, st.season, st.careers.length].join("|");
  if (kept?.key !== key) kept = { key, book: pastBook(st) };
  // Once the season is over it belongs to the past
  const book = st.careers.some((s) => s.season === st.season) ? kept.book : addBooks(kept.book, seasonBook(st)), here = new Set(st.world.athletes.map((a) => a.fullName));
  return book.map((b) => ({ ...b, medals: b.gold + b.silver + b.bronze, active: here.has(b.fullName) }));
}

/** The best of the book. */
export function recordList(book: BookEntry[], what: RecordKind, gender: string, nation: string | null = null, n = 10): (BookEntry & { value: number; place: number })[] {
  const rows = book.filter((b) => b.gender === gender && b[what] > 0 && (nation === null || b.nation === nation));
  const order = what === "medals" ? sortBy(rows, (b) => -b.medals, (b) => -b.gold, (b) => -b.silver) : sortBy(rows, (b) => -b[what], (b) => -b.wins, (b) => -b.podiums);
  return order.slice(0, n).map((b) => ({ ...b, value: b[what], place: order.findIndex((x) => x[what] === b[what]) + 1 }));
}

// ---- New records -------------------------------------------------------------

/**
 * Records broken since `before`: in the whole world, and in the player's nation. The nation's
 * records are only of interest for its first times and once they are worth something; points change
 * every week, so they only count for the world.
 */
function brokenRecords(before: BookEntry[], after: BookEntry[], nation: string): Omit<NewRecord, "season" | "week">[] {
  const found: Omit<NewRecord, "season" | "week">[] = [];
  for (const g of ["M", "W"]) {
    for (const what of RECORD_KINDS) {
      for (const own of [false, true]) {
        if (own && what === "points") continue;
        const among = (book: BookEntry[]) => book.filter((b) => b.gender === g && (!own || b.nation === nation)), most = (rows: BookEntry[]) => rows.reduce((m, b) => Math.max(m, b[what]), 0);
        const was = among(before), now = among(after), old = most(was), value = most(now);
        if (value <= old || (!own && old === 0)) continue;
        const who = now.find((b) => b[what] === value)!, holders = old > 0 ? was.filter((b) => b[what] === old) : [];
        // They only make their own record better
        if (holders.length === 1 && holders[0].fullName === who.fullName) continue;
        if (own && found.some((r) => r.name === who.fullName && r.what === what)) continue;
        found.push({ name: who.fullName, nation: who.nation, gender: g, what, value, world: !own, old: holders[0]?.fullName ?? null });
      }
    }
  }
  return found;
}
export function recordText(r: NewRecord): string {
  const one = { wins: "World Cup win", podiums: "World Cup podium", medals: "championship medal", points: "World Cup points" }[r.what], group = r.gender === "M" ? "men" : "women";
  if (!r.old) return `First ${one} of the ${r.nation} ${group} since ${BOOK_START}`;
  return `${r.world ? "More" : "Most"} ${one}${r.what === "points" ? "" : "s"}${r.world ? ` than any of the ${group} before` : ` of the ${r.nation} ${group}`}: ${r.value}`;
}
/** Notes the records a race broke. `before`: the book from before it. */
export function noteRecords(st: Career, before: BookEntry[]): void {
  st.records.push(...brokenRecords(before, recordBook(st), st.nation).map((r) => ({ ...r, season: st.season, week: st.week })));
}

// ---- Hall of fame ------------------------------------------------------------

/** Careers good enough, once they are over. Whoever won something for the player gets in more easily. */
export function hallOfFame(st: Career, book = recordBook(st)): (BookEntry & { own: boolean })[] {
  const mine = new Set(st.record.flatMap((r) => r.athletes.filter((a) => a.podiums > 0).map((a) => a.fullName)));
  const famous = (b: BookEntry) => b.wins >= 10 || b.gold >= 5 || (b.wins >= 5 && b.medals >= 5);
  const rows = book.map((b) => ({ ...b, own: mine.has(b.fullName) })).filter((b) => !b.active && (famous(b) || (b.own && (b.wins >= 1 || b.gold >= 1 || b.medals >= 3))));
  return sortBy(rows, (b) => b.own ? 0 : 1, (b) => -(b.wins * 2 + b.gold * 3 + b.medals + b.podiums / 4));
}
