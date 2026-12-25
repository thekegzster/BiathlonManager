// Coaching on the course. At the start of every lap, and when something happens on the way,
// each athlete of the player has a few choices that come from who is around them: a group to
// stay with, someone to catch or to wait for, or their own pace. Every choice shows what it
// does to speed, legs and aim.
import { clamp, count, last, ordinal, round, sortBy, sum, surname } from "../core/util.ts";
import { DRAFT, FOLLOW, GROUP_GAP, MOST_SAVED, PUSH_AIM, PUSH_DRAIN, STRAIN } from "./follow.ts";
import { type Call, livePlaces, type Story } from "./live.ts";
import { type Effect, GAMBLES, LAP_PARTS, LEGS_USED, type Race, type RaceEvent, TACTICS } from "./simulate.ts";

type Events = readonly RaceEvent[];
const CATCH_RANGE = 40; // nobody chases further than this
const WAIT_RANGE = 15;
const BESIDE = 6; // against the clock: close enough on the course to ski together
const MAX_OPTIONS = 6;

/** Someone to compare with; `ahead` in seconds, negative when they are behind. */
export interface Other {
  id: string;
  name: string;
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
  return sortBy(all.filter((x) => x.id !== me).map((x) => ({ id: x.id, name: relay ? x.id : surname(x.fullName), nation: nations.get(x.id)!, ahead: own.time - x.time })), (x) => -x.ahead);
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

/** A choice, with what it is expected to do. */
export interface SkiOption extends Effect {
  /** "hold" is what athletes do by themselves. */
  id: string;
  label: string;
  note: string;
  tactic: string;
  target: string;
  /** It can also go wrong. */
  risky: boolean;
}

/** The choices at a call, up to six. `spare`: see athleteFeeling(). */
export function skiOptions(events: Events, name: string, t: number, firstWins: boolean, kind: Call["kind"] = "pace", target = "", spare = 0): SkiOption[] {
  const ahead = events.filter((e) => e.fullName === name && e.checkpointType !== "SHOOT" && e.tEnd > t);
  const ski = ahead.filter((e) => e.lap === ahead[0].lap && e.startOffset === ahead[0].startOffset), seconds = sum(ski.map((e) => e.segmentSeconds));
  const { lap, laps } = ski[0], isLast = lap === laps, around = othersAround(events, name, t, true);
  const gap = (s: number) => `${Math.max(1, round(Math.abs(s)))} s`;

  const option = (id: string, label: string, tactic: string, note = ""): SkiOption => {
    const { speed, drain, aim } = TACTICS[tactic], by = tactic === "Calm" ? ski.length : 1;
    return { id, label, note, tactic, target: "", risky: tactic in GAMBLES, speed: speed / by, drain: drain / by, aim };
  };
  const follow = (id: string, tactic: string, who: Other, label = `${tactic} ${who.name}`): SkiOption => {
    const faster = paceGap(events, name, who.id, t), { low, high } = FOLLOW[tactic], speed = clamp(who.ahead / seconds + faster, low, high);
    return {
      id, label, note: Math.abs(who.ahead) > GROUP_GAP ? gap(who.ahead) : "", tactic, target: who.id, risky: false, speed,
      drain: Math.max(MOST_SAVED, PUSH_DRAIN * speed + DRAFT * (tactic === "Catch" ? 0.3 : 1)),
      aim: PUSH_AIM * clamp(faster, low, high), // once they are together
    };
  };
  const save = option("ease", "Save legs", "Save"), own = option("own", "Own pace", "Steady"), push = option("go", "Push", "Push");
  const tank = option("all", "Empty the tank", "All out"), calm = isLast ? null : option("calm", "Ease into the range", "Calm");
  const asHold = (x: SkiOption): SkiOption => ({ ...x, id: "hold" });
  /** Legs to spare at the end of the lap. */
  const leftAfter = (x: SkiOption) => spare - x.drain * LEGS_USED / laps * ski.length / LAP_PARTS;
  const list = (...from: (SkiOption | null | undefined)[]) => from.filter((x) => x != null);

  const front = around.filter((x) => x.ahead >= 0), group = front.filter((x) => x.ahead <= GROUP_GAP); // farthest first
  const size = count(around, (x) => Math.abs(x.ahead) <= GROUP_GAP), behind = around.find((x) => x.ahead < 0 && x.ahead >= -WAIT_RANGE);

  // The one they follow or chase is too fast for them
  if (kind === "strain" || kind === "chase") {
    const who = around.find((x) => x.id === target), chasing = kind === "chase";
    let hang = who && follow("hang", chasing ? "Catch" : "Hang on", who, chasing ? "Keep chasing" : `Hang on to ${who.name}`), off = option("off", "Back off", "Steady");
    if (!hang || leftAfter(hang) < 0) off = asHold(off);
    else hang = asHold(hang);
    return list(hang, off, behind && follow("wait", "Wait for", behind), save);
  }
  // Somebody faster comes past
  if (kind === "caught") {
    const who = around.find((x) => x.id === target);
    return list(who && follow("go", "Stay with", who, `Go with ${who.name}`), option("hold", "Let them go", "Steady"), option("push", "Push", "Push"), save);
  }

  if (!firstWins) {
    // Against the clock: the podium if it is close, otherwise the next one up. Someone who
    // happens to be right there on the course can be a help.
    const better = othersAround(events, name, t, false).map((x) => x.ahead).filter((x) => x > 0).reverse(), place = better.length + 1;
    const aimAt = place > 3 && better[place - 4] <= 15 ? 3 : place - 1, to = better[place - aimAt - 1];
    const go = aimAt >= 1 && to <= CATCH_RANGE ? option("go", `Go for ${ordinal(aimAt)}`, "Push", gap(to)) : push;
    const near = sortBy(around.filter((x) => Math.abs(x.ahead) <= BESIDE && paceGap(events, name, x.id, t) > -0.01), (x) => Math.abs(x.ahead))[0];
    return list(kind === "moment" ? null : save, calm, asHold(own), near && follow("with", "Stay with", near), go, isLast ? tank : null);
  }

  const wait = behind && follow("wait", "Wait for", behind, behind.ahead >= -GROUP_GAP ? `Let ${behind.name} lead` : `Wait for ${behind.name}`);
  const chased = front.filter((x) => x.ahead > GROUP_GAP && x.ahead <= CATCH_RANGE), next = last(chased), reach = FOLLOW["Catch"].high; // nearest last
  const chase = (id: string, who: Other) => follow(id, "Catch", who, who.ahead / seconds > reach ? `Close in on ${who.name}` : undefined);
  const catching = next && chase("go", next);
  // The group beyond that one, if it can be reached
  const far = next && last(chased.filter((x) => x.ahead > next.ahead + GROUP_GAP && x.ahead / seconds <= reach)), beyond = far && chase("far", far);
  const nearest = last(group);

  if (kind === "moment") {
    return list(
      option("hold", "Settle for the place", "Settle for the place"),
      size > 0 ? option("sprint", "Wait for the sprint", "Wait for the sprint") : null,
      nearest ? follow("with", "Stay with", nearest) : wait,
      size > 0 ? option("now", "Go now", "Go now") : option("push", "Push", "Push"),
      catching, size === 0 ? tank : null,
    ).slice(0, MAX_OPTIONS);
  }

  const attack = option("attack", "Attack", "Attack");
  if (!around.length) {
    const together = t <= 1 && events.every((e) => e.checkpointIndex > 1 || e.startOffset === 0);
    return together ? list(save, calm, option("hold", "Stay in group", "Sit in"), own, push, attack) : list(save, calm, asHold(own), push);
  }

  let hold = asHold(own), stay: SkiOption | null = null, best: SkiOption | null = null;
  if (nearest) {
    stay = follow("with", "Stay with", nearest, size > 1 ? "Stay in group" : `Stay with ${nearest.name}`);
    // By themselves they only go along if it suits them
    if (leftAfter(stay) > -0.03 && Math.abs(paceGap(events, name, nearest.id, t)) < STRAIN) [hold, stay] = [asHold(stay), own];
    // The strongest of the group may go away with it
    const pace = group.map((x) => paceGap(events, name, x.id, t)), lead = group[pace.some((p) => p !== 0) ? pace.indexOf(Math.max(...pace)) : 0];
    if (lead.id !== nearest.id) best = follow("best", "Stay with", lead);
  }
  let out = list(save, calm, nearest ? null : wait, hold, stay, best, catching, beyond, !catching && size === 0 ? push : null, size > 0 ? attack : null, isLast && size === 0 ? tank : null);
  // Too many: leave out what matters least
  for (const id of ["far", "own", "calm"]) if (out.length > MAX_OPTIONS) out = out.filter((x) => x.id !== id);
  return out.slice(0, MAX_OPTIONS);
}

/** For the live feed, at the end of the lap an order was for. */
export function moveStory({ events, engine }: Race, nation: string): Story[] {
  return (engine.moves ?? []).flatMap(({ name, tactic, target, k, worked }): Story[] => {
    const at = events.filter((e) => e.checkpointIndex === k && !e.lapped), mine = at.find((e) => e.fullName === name), them = at.find((e) => e.id === target);
    if (!mine) return [];
    const line = (text: string, tone: Story["tone"]): Story[] => [{ t: mine.tEnd, id: mine.id, nation, name, text, tone, own: true }];
    if (tactic === "Attack") return worked ? line("The attack sticks", "good") : line("The attack comes to nothing", "bad");
    if (!them) return [];
    const who = mine.leg === undefined ? surname(target) : target, lost = mine.tEnd - them.tEnd, together = lost <= GROUP_GAP;
    if (tactic === "Catch") return together ? line(`Catches ${who}`, "good") : line(`Still ${round(lost)} s behind ${who}`, "bad");
    if (tactic === "Stay with" || tactic === "Hang on") {
      if (!together) return line(`Can't hold on to ${who}`, "bad");
      return tactic === "Hang on" ? line(`Hangs on to ${who}`, "good") : [];
    }
    return Math.abs(lost) <= GROUP_GAP ? line(`Skis with ${who}`, "") : [];
  });
}

const AIM_WORDS = ["Wild", "Shaky", "Normal", "Good", "Sharp"];
/** How steady the aim will be against their normal shooting. `aim`: extra misses, as a share. */
export const aimWord = (aim: number): string => AIM_WORDS[count([-0.05, -0.01, 0.03, 0.2], (l) => aim < l)];
