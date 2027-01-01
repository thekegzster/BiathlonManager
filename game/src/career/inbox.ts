// News that waits at the top of HQ until the player has seen it. It is plain data, so it is saved
// with the career.
import { sortBy } from "../core/util.ts";
import { skierWaits } from "./recruits.ts";
import type { Career, Mail, News } from "./types.ts";

const MAX_MAIL = 8, KEEP_WEEKS = 3;

export function tell(st: Career, news: News): void {
  st.inbox = [...st.inbox, { ...news, id: Math.max(0, ...st.inbox.map((m) => m.id)) + 1, week: st.week }].slice(-MAX_MAIL);
}
/** What comes first: offers, then people, then the rest. */
const ORDER: News["kind"][] = ["skier", "spot", "host", "made", "word", "hurt"];
/** What is still worth reading, the latest first among equals. */
export const mail = (st: Career): Mail[] =>
  sortBy(st.inbox.filter((m) => m.kind === "skier" ? skierWaits(st) && st.scouting.skier!.athlete.fullName === m.who : m.week > st.week - KEEP_WEEKS), (m) => ORDER.includes(m.kind) ? ORDER.indexOf(m.kind) : ORDER.length, (m) => -m.id);
/** Seen: one of them, or all. */
export function acknowledge(st: Career, id: number | null): void {
  st.inbox = id === null ? [] : st.inbox.filter((m) => m.id !== id);
}
