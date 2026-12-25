// Coaching on the course: stick with somebody, wait for somebody, or ski their own race. The
// choices are the people around the athlete. It is only asked when that has changed; until then
// they go on with what the coach said last.
import { clamp, count, last, round, sortBy, sum, surname } from "../core/util.ts";
import { DRAFT, FOLLOW, GROUP_GAP, MOST_SAVED, PUSH_DRAIN, STRAIN } from "./follow.ts";
import { type Call, livePlaces, type Story } from "./live.ts";
import { LAP_PARTS, LEGS_USED, type Race, type RaceEvent, TACTICS } from "./simulate.ts";

type Events = readonly RaceEvent[];
const CATCH_RANGE = 40; // nobody chases further than this
const WAIT_RANGE = 15;
const CLOCK_RANGE = 5; // to the next one up, against the clock
const BESIDE = 6; // against the clock: close enough on the course to ski together

/** Someone to compare with; `ahead` in seconds, negative when they are behind. */
export interface Other {
  id: string;
  name: string;
  fullName: string;
  nation: string;
  ahead: number;
}

/**
 * Everyone the coach can compare this athlete with, those furthest ahead first. On the course if
 * the first across the line wins, otherwise by the times at the last checkpoint they passed.
 */
export function othersAround(events: Events, name: string, t: number, firstWins: boolean): Other[] {
  const mine = events.filter((e) => e.fullName === name && e.tStart <= t), me = last(mine)?.id, relay = last(mine)?.leg !== undefined;
  if (me === undefined) return [];
  let all: { id: string; fullName: string; time: number }[];
  if (firstWins) all = livePlaces(events, t).map((p) => ({ ...p, time: p.gap }));
  else {
    const k = mine.reduce((k, e) => e.tEnd <= t ? Math.max(k, e.checkpointIndex) : k, 0);
    all = events.filter((e) => e.checkpointIndex === k && e.tEnd <= t).map((e) => ({ id: e.id, fullName: e.fullName, time: e.raceTime }));
  }
  const own = all.find((x) => x.id === me);
  if (!own) return [];
  const nations = new Map(events.map((e) => [e.id, e.nation]));
  return sortBy(all.filter((x) => x.id !== me).map((x) => ({ id: x.id, name: relay ? x.id : surname(x.fullName), fullName: x.fullName, nation: nations.get(x.id)!, ahead: own.time - x.time })), (x) => -x.ahead);
}

/**
 * How much faster than this athlete's own pace the other one was, on the last lap both have done
 * so far (share). Only what everyone has seen; 0 before that.
 */
export function paceGap(events: Events, name: string, id: string, t: number): number {
  const ski = events.filter((e) => e.checkpointType !== "SHOOT" && e.tEnd <= t), them = new Map(ski.filter((e) => e.id === id).map((e) => [e.checkpointIndex, e.segmentSeconds]));
  let mine = ski.filter((e) => e.fullName === name);
  const start = Math.max(...mine.map((e) => e.startOffset)); // their latest turn
  mine = mine.filter((e) => e.startOffset === start && them.has(e.checkpointIndex)).slice(-LAP_PARTS);
  if (!mine.length) return 0;
  return sum(mine.map((e) => e.segmentSeconds * (1 + e.effort!))) / sum(mine.map((e) => them.get(e.checkpointIndex)!)) - 1;
}

/** Somebody to ski with, or their own race. Says who it is and what the athlete thinks, never what it costs. */
export interface Choice {
  id: string;
  label: string;
  tactic: string;
  target: string;
  who: Other | null;
  /** Where the other one is and how they ski. */
  seen: string;
  /** What the athlete says about it. */
  said: string;
  /** What they do by themselves. */
  usual: boolean;
}
export interface Situation {
  choices: Choice[];
  /** Who is around, in a word: as long as that stays the same there is nothing new to decide. */
  scene: string;
}

const SAID = {
  slow: ["I can go faster than that", "Bit slow for me", "That won't get me anywhere"],
  fine: ["I can go with that", "Good speed for me", "That suits me"],
  hard: ["That'll hurt, but I'll try", "I could hang on for a while", "It's a risk"],
  much: ["Too fast for me", "I'd blow up", "My legs won't take that"],
  rest: ["I could use the rest", "Let somebody else do the work", "Good, I need a breather"],
  lose: ["I don't want to sit up now", "I'd rather keep going", "Do we have time for that?"],
  company: ["Easier with two", "We could work together", "Fine by me"],
  strong: ["I've got plenty left", "Let me go", "I feel good, I'll use it"],
  even: ["I know my speed", "I'll find my rhythm", "No stress"],
  tired: ["I need to look after my legs", "Let me recover a bit", "I'll take it easy for now"],
};
const PACE = ["fading", "a bit slower", "same speed", "skiing strongly", "flying"];
const TIRED = -0.05, FRESH = 0.1;
/** Their own race: they look after their legs, and use what is left in the second half. */
export const ownPace = (spare: number, lap: number, laps: number): string => spare < TIRED ? "Save" : spare > FRESH && lap > laps / 2 ? "Push" : "Steady";

/** Who the coach can send them with. `spare`: see athleteFeeling(). */
export function situation(events: Events, name: string, t: number, firstWins: boolean, kind: Call["kind"] = "pace", target = "", spare = 0): Situation {
  const coming = events.filter((e) => e.fullName === name && e.checkpointType !== "SHOOT" && e.tEnd > t);
  const ski = coming.filter((e) => e.lap === coming[0].lap && e.startOffset === coming[0].startOffset), seconds = sum(ski.map((e) => e.segmentSeconds));
  const { lap, laps } = ski[0], around = othersAround(events, name, t, true);
  // They don't always judge it right
  const turn = (about: string) => sum([...name, ...about].map((c, i) => c.codePointAt(0)! * (i % 7 + 1))) + lap;
  const say = (what: keyof typeof SAID, about: string) => SAID[what][turn(about) % 3];
  /** Legs to spare after the rest of this lap. */
  const leftAfter = (drain: number) => spare - drain * LEGS_USED / laps * ski.length / LAP_PARTS;
  const judge = (drain: number, about: string): keyof typeof SAID => { const left = leftAfter(drain) + (turn(about) % 7 - 3) / 100; return left < -0.12 ? "much" : left < 0 ? "hard" : "fine"; };
  const faster = (who: Other) => paceGap(events, name, who.id, t);

  /** Nobody needs to be told to go past somebody slower. */
  const worth = (who: Other | undefined, by = 0.002): who is Other => !!who && faster(who) >= by;

  const seen = (who: Other): string => {
    const { ahead } = who, pace = faster(who), where = ahead > 12 ? "Up ahead" : ahead > GROUP_GAP ? "Just ahead" : ahead >= -GROUP_GAP ? "Right here" : "Just behind";
    return pace === 0 ? where : `${where}, ${PACE[count([-0.02, -0.006, 0.006, STRAIN], (l) => pace > l)]}`;
  };
  const drainOf = (tactic: string, who: Other) => {
    const { low, high } = FOLLOW[tactic], speed = clamp(who.ahead / seconds + faster(who), low, high);
    return Math.max(MOST_SAVED, PUSH_DRAIN * speed + DRAFT * (tactic === "Catch" ? 0.3 : 1));
  };
  const follow = (verb: string, tactic: string, who: Other): Choice => {
    const said = tactic === "Wait for" ? spare < 0 ? "rest" : who.ahead < -8 && spare > FRESH ? "lose" : "company" : faster(who) < -0.01 ? "slow" : judge(drainOf(tactic, who), who.id);
    return { id: `${tactic} ${who.id}`, label: `${verb} ${who.name}`, tactic, target: who.id, who, seen: seen(who), said: say(said, who.id), usual: false };
  };
  const pace = ownPace(spare, lap, laps), own: Choice = { id: "own", label: "Ski your own race", tactic: pace, target: "", who: null, seen: "", said: say(pace === "Save" ? "tired" : pace === "Push" ? "strong" : "even", ""), usual: false };
  if (firstWins && !around.length && t <= 1 && events.every((e) => e.checkpointIndex > 1 || e.startOffset === 0)) own.tactic = "Sit in"; // the start of a mass start
  /** From the back to the front, as they ski; `usual` is their own choice. */
  const all = (scene: string, usual: Choice | null | undefined, ...from: (Choice | null | undefined | false)[]): Situation => (
    { scene, choices: sortBy(from.filter((x) => !!x), (x) => x.who?.ahead ?? 0).map((x) => ({ ...x, usual: x === (usual || own) })) }
  );

  const front = around.filter((x) => x.ahead >= 0 && worth(x)), group = front.filter((x) => x.ahead <= GROUP_GAP), nearest = last(group); // farthest first
  const next = last(front.filter((x) => x.ahead > GROUP_GAP && x.ahead <= CATCH_RANGE)), behind = around.find((x) => x.ahead < 0 && x.ahead >= -WAIT_RANGE && worth(x, spare < 0 ? -0.02 : 0.002));
  const wait = behind && follow(behind.ahead >= -GROUP_GAP ? "Let" : "Wait for", "Wait for", behind);
  if (wait && behind.ahead >= -GROUP_GAP) wait.label += " lead";

  if (kind === "strain" || kind === "chase" || kind === "caught") {
    const who = around.find((x) => x.id === target), going = who && (kind === "chase" ? follow("Keep chasing", "Catch", who) : kind === "caught" ? worth(who) && follow("Go with", "Stay with", who) : follow("Hang on to", "Hang on", who));
    const can = going && leftAfter(drainOf(going.tactic, who!)) >= 0;
    return all(kind, kind !== "caught" && can ? going : own, going, own, behind?.id !== target && wait);
  }

  if (!firstWins) {
    if (kind === "moment") {
      // Against the clock: the next one up, if it is close
      const better = last(othersAround(events, name, t, false).filter((x) => x.ahead > 0)), close = better && better.ahead <= CLOCK_RANGE;
      const go: Choice | false = !!close && { id: "clock", label: `Go for ${better.name}`, tactic: "Push", target: "", who: better, seen: better.ahead < 4 ? "A breath ahead on the clock" : "Ahead on the clock", said: say(judge(TACTICS["Push"].drain, better.id), better.id), usual: false };
      return all("clock", own, go, own);
    }
    // Someone who happens to be right there can be a help
    const near = sortBy(around.filter((x) => Math.abs(x.ahead) <= BESIDE && faster(x) > -0.01), (x) => Math.abs(x.ahead))[0];
    return all(near ? "beside" : "alone", own, near && follow("Stick with", "Stay with", near), own);
  }

  if (kind === "moment") {
    if (coming[0].leg !== undefined && events.some((e) => e.leg! > coming[0].leg!)) return all("handover", own, own);
    if (!count(around, (x) => Math.abs(x.ahead) <= GROUP_GAP)) return all("end", own, next && follow("Go after", "Catch", next), own, wait);
    const act = (id: string, label: string, tactic: string, said: string): Choice => ({ id, label, tactic, target: "", who: null, seen: "", said, usual: false }), fresh = spare > -0.05;
    return {
      scene: "end", choices: [
        { ...act("wait", "Wait for the sprint", "Wait for the sprint", fresh ? "I'll be quick at the end" : "I hope I've got a sprint left"), usual: true },
        act("own", "Ski your own race", "Settle for the place", "I'll bring it home"),
        act("now", "Go now", "Go now", fresh ? "Now or never" : "I'm not sure I've got it"),
      ],
    };
  }

  // With several there: the strongest one, and somebody easier to follow
  const lead = sortBy(group, (x) => -faster(x))[0], easier = lead && nearest && lead.id !== nearest.id && faster(lead) > STRAIN && faster(nearest) < faster(lead) - 0.006 ? nearest : null;
  const first = lead && follow("Stick with", "Stay with", lead), second = easier && follow("Stick with", "Stay with", easier), chase = next && follow("Go after", "Catch", next);
  // By themselves they only go along if it suits them
  const suits = [first, second].find((x) => x && leftAfter(drainOf("Stay with", x.who!)) > -0.03 && Math.abs(faster(x.who!)) < STRAIN);
  return all(first ? "group" : chase || wait ? "near" : "alone", suits, !first && wait, own, first, second, chase);
}

/** What the coach said last, and what it looked like then. */
export interface Standing {
  target: string;
  label: string;
  scene: string;
}
/** Whether there is something to decide, or they just go on. */
export function worthAsking(call: Call, now: Situation, before: Standing | undefined, near: boolean): boolean {
  if (now.choices.length < 2) return false;
  if (call.kind === "moment") return call.note !== "" || now.choices.some((x) => x.id === "now") || now.scene === "clock";
  if (call.kind !== "pace") return true;
  // Whoever they were with is gone, or somebody new is around
  return before?.target ? !near : now.scene !== (before?.scene ?? "alone");
}
/** Still close enough to go on with. */
export const stillWith = (events: Events, name: string, target: string, t: number): boolean => othersAround(events, name, t, true).some((x) => x.id === target && Math.abs(x.ahead) <= 2 * GROUP_GAP);

/** For the live feed, at the end of the lap an order was for. */
export function moveStory({ events, engine }: Race, nation: string): Story[] {
  return (engine.moves ?? []).flatMap(({ name, tactic, target, k, worked, wind }): Story[] => {
    const fresh = events.find((e) => e.fullName === name && e.checkpointIndex === wind);
    const found: Story[] = fresh ? [{ t: fresh.tEnd, id: fresh.id, nation, name, text: "Finds a second wind", tone: "good", own: true }] : [];
    const at = events.filter((e) => e.checkpointIndex === k && !e.lapped), mine = at.find((e) => e.fullName === name), them = at.find((e) => e.id === target);
    if (!mine) return found;
    const line = (text: string, tone: Story["tone"]): Story[] => [...found, { t: mine.tEnd, id: mine.id, nation, name, text, tone, own: true }];
    if (tactic === "Go now") return worked ? line("The attack sticks", "good") : line("The attack comes to nothing", "bad");
    if (!them) return found;
    const who = mine.leg === undefined ? surname(target) : target, lost = mine.tEnd - them.tEnd, together = lost <= GROUP_GAP;
    if (tactic === "Catch") return together ? line(`Catches ${who}`, "good") : line(`Still ${round(lost)} s behind ${who}`, "bad");
    if (tactic === "Stay with" || tactic === "Hang on") {
      if (!together) return line(`Can't hold on to ${who}`, "bad");
      return tactic === "Hang on" ? line(`Hangs on to ${who}`, "good") : found;
    }
    return Math.abs(lost) <= GROUP_GAP ? line(`Skis with ${who}`, "") : found;
  });
}

const AIM_WORDS = ["Wild", "Shaky", "Normal", "Good", "Sharp"];
/** How steady the aim will be against their normal shooting. `aim`: extra misses, as a share. */
export const aimWord = (aim: number): string => AIM_WORDS[count([-0.05, -0.01, 0.03, 0.2], (l) => aim < l)];
