// Juniors choose, too. The best ones have something else they could do: ski without a rifle, study,
// or race for somebody else. Whoever is visited, listened to and given a tryout is more likely to
// say yes when the season is over. A promise helps the most, and has to be kept.
import { chance, pickOne, shuffle, uniform } from "../core/rng.ts";
import { clamp, groupBy, sortBy } from "../core/util.ts";
import type { Career, Keen, Prospect } from "./types.ts";

export type Other = "ski" | "school" | "abroad";
export const OTHERS: Record<Other, { label: string; gone: string }> = {
  ski: { label: "Thinks about cross-country", gone: "Chose cross-country skiing" }, school: { label: "Thinks about school", gone: "Chose school" }, abroad: { label: "Another country has called", gone: "Will race for another country" },
};
type Worth = "good" | "fine" | "bad";
interface Worry { about: Other | null; text: string; answers: [label: string, reply: string, worth: Worth][] }
const WORRIES: Record<string, Worry> = {
  legs: { about: "ski", text: "My ski coach says I'm wasting my legs on a rifle.", answers: [["You like both. Why choose?", "That's what I keep thinking, too.", "good"], ["Train with us for a day", "Maybe. I'd have to ask first.", "fine"], ["Skiing alone is boring", "It isn't. Not to me.", "bad"]] },
  gear: { about: "ski", text: "The cross-country team has offered me three pairs of skis.", answers: [["We offer you our time", "Nobody has said that before.", "good"], ["You can have skis from us", "So it's the same everywhere.", "fine"], ["Skis don't make you fast", "Easy to say if you have forty pairs.", "bad"]] },
  exams: { about: "school", text: "I have exams in spring. My parents are nervous about this.", answers: [["We'll plan around them", "Can you tell them that? In those words?", "good"], ["Others have done both", "I hope I can, too.", "fine"], ["Exams can wait", "My mother just left the room.", "bad"]] },
  degree: { about: "school", text: "What do I do if it doesn't work out? I'd have nothing.", answers: [["Finish school. We'll wait for you", "You would? Then I'd like to try.", "good"], ["Nobody can promise that", "At least that's honest.", "fine"], ["Don't think about failing", "I think about it every day.", "bad"]] },
  call: { about: "abroad", text: "Another country has called. They'd let me race next winter.", answers: [["Here your family can watch you", "My grandfather would like that.", "good"], ["Wait until spring", "All right. But not longer.", "fine"], ["You'd be nobody there", "And who am I here?", "bad"]] },
  faith: { about: "abroad", text: "They have watched me five times. Where were you?", answers: [["Too late. I'm sorry", "Thanks for saying it.", "good"], ["We're here now", "Yes. Now.", "fine"], ["We have many to watch", "Then you won't miss me.", "bad"]] },
  enough: { about: null, text: "Do you really think I'm good enough?", answers: [["Not yet. Let's find out together", "I like that better than a yes.", "good"], ["We wouldn't be here otherwise", "I suppose that's true.", "fine"], ["You'd have to improve fast", "I see.", "bad"]] },
  home: { about: null, text: "I've never been away from home for long.", answers: [["You'll come home between camps", "That would help a lot.", "good"], ["You get used to it", "Do you?", "fine"], ["That's part of the job", "Then maybe it isn't my job.", "bad"]] },
  shots: { about: null, text: "I missed four on Sunday. Did you see that?", answers: [["I saw how you skied after it", "I was so angry. It helped.", "good"], ["Everybody has days like that", "I have a lot of them.", "fine"], ["We can't use four misses", "No. I know.", "bad"]] },
};
const GAIN: Record<Worth, [number, number]> = { good: [22, 30], fine: [10, 16], bad: [-6, 2] };
export const PROMISE = "You'll race the World Cup by week 8", PROMISE_WEEK = 8;
const PROMISE_GAIN = 34, TRYOUT_GAIN = 10, TALK_GAIN = 14;
const WANTED = 0.3, HAS_OTHER = 0.8; // the best share of the juniors, and how many of them could do something else
const COOLS = 1.2; // a week, for those with something else to do

export const LEVELS: [word: string, from: number, tone: string][] = [["Not keen", 0, "bad"], ["Unsure", 32, "low"], ["Interested", 52, "fine"], ["Keen", 72, "good"]];
export const keenLevel = (k: Keen) => LEVELS.findLast(([, from]) => k.value >= from)!;

/** For those who are new: what they think of the team, and what else they could do. */
export function setKeen(st: Career, prospects: Prospect[]): void {
  const { keen } = st.scouting;
  for (const own of groupBy(prospects, (p) => p.gender).values()) {
    const rank = new Map(sortBy(own, (p) => -(p.potential + p.overall_rating / 3)).map((p, i) => [p.fullName, i / own.length]));
    for (const p of own) {
      if (keen[p.fullName]) continue;
      const other = rank.get(p.fullName)! < WANTED && chance(HAS_OTHER) ? pickOne<Other>(["ski", "school", "abroad"], [4, 4, 3]) : null;
      keen[p.fullName] = { value: other ? uniform(18, 46) : uniform(66, 96), other };
    }
  }
}
const lift = (st: Career, name: string, by: number): void => {
  const k = st.scouting.keen[name];
  if (k) k.value = clamp(k.value + by, 0, 100);
};
/** Every week. */
export function coolDown(st: Career): void {
  for (const k of Object.values(st.scouting.keen)) if (k.other && !k.promised) k.value = Math.max(8, k.value - COOLS);
}
export const talkedAtFinish = (st: Career, name: string): void => lift(st, name, TALK_GAIN);
export const triedOut = (st: Career, name: string): void => lift(st, name, TRYOUT_GAIN);

// ---- At their home -----------------------------------------------------------

export const canVisit = (st: Career, name: string): boolean => {
  const s = st.scouting, k = s.keen[name];
  return !!k && s.trips > 0 && !st.offseason?.team && !(k.visited?.season === st.season && k.visited.week === st.week) && (!k.talk || !!k.talk.reply);
};
/** Costs a trip. Then it's the player's turn to say something. */
export function visitHome(st: Career, name: string): void {
  const s = st.scouting, k = s.keen[name];
  if (!canVisit(st, name)) return;
  s.trips--;
  k.visited = { season: st.season, week: st.week };
  const fits = Object.keys(WORRIES).filter((id) => WORRIES[id].about === k.other), fresh = (ids: string[]) => ids.filter((id) => !k.heard?.includes(id)), about = fresh(fits), left = about.length ? about : fresh(Object.keys(WORRIES).filter((id) => !WORRIES[id].about)), worry = pickOne(left.length ? left : fits);
  k.heard = [...k.heard ?? [], worry];
  k.talk = { worry, order: shuffle([0, 1, 2]) };
}
export const talkOf = (k: Keen): { text: string; answers: { id: number; label: string }[]; promise: boolean } | null => {
  const w = k.talk && WORRIES[k.talk.worry];
  return w ? { text: w.text, answers: k.talk!.order.map((id) => ({ id, label: w.answers[id][0] })), promise: !k.promised } : null;
};
/** `id`: one of the answers, or -1 for the promise. */
export function sayAtHome(st: Career, name: string, id: number): void {
  const k = st.scouting.keen[name], w = k?.talk && WORRIES[k.talk.worry];
  if (!w || k.talk!.reply || !(id === -1 ? !k.promised : w.answers[id])) return;
  if (id === -1) {
    k.promised = true;
    k.talk!.reply = "The World Cup? I'll hold you to that.";
    return lift(st, name, PROMISE_GAIN);
  }
  const [, reply, worth] = w.answers[id];
  k.talk!.reply = reply;
  lift(st, name, uniform(...GAIN[worth]));
}
/** A scout who goes there without the player. */
export function sendScout(st: Career, name: string): void {
  if (!canVisit(st, name)) return;
  st.scouting.trips--;
  st.scouting.keen[name].visited = { season: st.season, week: st.week };
  lift(st, name, uniform(8, 20));
}

// ---- When the season is over -------------------------------------------------

/** They answer once, when they are asked to join. */
export function askToJoin(st: Career, name: string): boolean {
  const k = st.scouting.keen[name];
  if (!k) return true;
  k.answer ??= !k.other || chance(clamp((k.value - 12) / 60, 0.08, 1)) ? "yes" : "no";
  return k.answer === "yes";
}
