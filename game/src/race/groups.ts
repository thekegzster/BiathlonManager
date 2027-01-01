// Skiing together. Whoever is close to somebody else sits in behind them: it takes less out of the
// legs, and carries them along with a pace they could not ski alone. The strongest set the pace of
// a group, and save something as long as nobody has to attack. Whoever can't follow drops back to
// the next ones. One quarter of the lap at a time, from the front of the race to the back.
import { clamp, mean, sortBy } from "../core/util.ts";
import { punch } from "./legs.ts";

/** `given`: exactly as fast as told. `easy`: never faster than they want to. `attack`: away from the others. */
export type Way = "given" | "easy" | "group" | "attack";
export interface Skier {
  start: number;
  /** Seconds for this part of the lap alone: at the pace they want to ski, and at their usual one. */
  pace: number;
  usual: number;
  legs: number;
  way: Way;
  /** Told to hold: they stay with the others, let go before it gets too much, and leave the work and the attacks at the front of the race to them. */
  careful?: boolean;
  /** On an attack already. */
  away?: boolean;
  /** From 0 to 1: how the day goes for them right now, and whether they try something. */
  luck: number;
  nerve: number;
}
export interface Stretch {
  climb: boolean;
  /** Laps to go after this one, and whether it ends at the line. */
  left: number;
  home: boolean;
  first: boolean;
}
export interface Run {
  seconds: number;
  /** Right behind somebody. */
  sheltered: boolean;
  attacked: boolean;
}

const SPACE = 0.42; // seconds from one to the next in a group
const LINK = 3; // so close at the start of a stretch they ski together
const FRONT = 8; // so many at the front have a say in the pace
const HOLD = 0.034, HILL = 0.72, FLAT = 1.1; // how much faster than alone somebody can go behind others
const EASE = { first: 0.015, usual: 0.019, late: 0.005, alone: 0.007 }; // nobody wants to do all the work, until it counts; and nobody in front alone in the wind
const CHASE = { from: 28, by: 0.012, legs: 0.3, lap: 0.12 }; // seconds to the next ones ahead that are worth a chase, how much faster it is, and the legs it takes
const EASY = 0.008; // behind others the same effort goes that much further
const CAREFUL = 0.7; // so much of what they could hold
const PASS = 3; // a group that would be so much faster goes past the others
const ATTACK = { own: 0.02, from: 0.012, more: 0.012, late: 0.09, before: 0.03, early: 0.006, hill: 2.2 }; // how much faster, and how often: on the last lap, on the one before, earlier
const MANY = 3; // whoever holds goes along once so many are away
const ANSWER = 0.45; // legs somebody needs to go along at once
const KICK = 0.022; // what good legs are worth on the way to the line
const HANG_ON = 0.65, CAUGHT = 0.022; // against the clock: how often somebody goes along with whoever catches them, and how much faster

interface Group { ends: number[]; head: number; tail: number; away: boolean; alone: boolean }

export function skiTogether(field: readonly Skier[], s: Stretch): Run[] {
  const out: Run[] = field.map((x) => ({ seconds: x.pace, sheltered: false, attacked: false })), groups: Group[] = [];
  const reach = field.map((x) => x.way === "easy" ? x.pace * (1 - EASY) : Math.min(x.pace, x.usual * (1 - HOLD * (x.careful ? CAREFUL : 1) * (s.climb ? HILL : FLAT) * punch(x.legs) * (0.5 + x.luck))));
  const soonest = (i: number) => field[i].start + reach[i], alone = (i: number) => field[i].start + field[i].pace;
  const place = (i: number, end: number, sheltered: boolean, attacked = false) => { out[i] = { seconds: end - field[i].start, sheltered, attacked }; };
  const add = (ends: number[], away = false) => { groups.push({ ends, head: ends[0], tail: ends[ends.length - 1], away, alone: ends.length < 2 }); groups.sort((a, b) => a.tail - b.tail); };
  let rest = sortBy(field.map((_, i) => i), (i) => field[i].start, (i) => i);

  for (const i of rest) if (field[i].way === "given") add([alone(i)], !!field[i].away);
  rest = rest.filter((i) => field[i].way !== "given");
  while (rest.length) {
    // Those who come into this stretch together
    const here = [rest[0]];
    for (const i of rest.slice(1)) if (field[i].start - field[here[here.length - 1]].start <= LINK) here.push(i); else break;
    const near = field.filter((x) => x.start < field[here[0]].start).length < FRONT; // at the front of the race
    const front = here.slice(0, FRONT).filter((i) => field[i].way === "group" || field[i].way === "attack"), pull = front.filter((i) => !(near && field[i].careful)), by = sortBy(pull.length ? pull : front.length ? front : here.slice(0, FRONT), alone);
    const holding = !pull.length && front.length > 0;
    const leaders = by.slice(0, Math.max(1, Math.round(by.length / 3))), usual = mean(leaders.map((i) => field[i].pace));
    // With nobody close ahead there is no hurry: they look at each other
    const ahead = field[here[0]].start - Math.max(-Infinity, ...field.map((x) => x.start < field[here[0]].start - LINK ? x.start : -Infinity)), chases = !holding && ahead < CHASE.from && !s.home && mean(leaders.map((i) => field[i].legs)) > CHASE.legs + CHASE.lap * s.left;
    const ease = s.home ? 0 : chases ? -CHASE.by : s.left && by.length < 3 ? EASE.alone : s.left === 0 ? EASE.late : s.first ? EASE.first : EASE.usual, time = mean(leaders.map(alone)) + ease * usual;

    // Somebody has had enough of it
    const away = new Set<number>();
    const attack = (i: number, boost: number) => {
      const end = Math.max(Math.min(alone(i), time - boost * usual), soonest(i)), with_ = [end];
      place(i, end, false, true);
      away.add(i);
      for (const j of sortBy(here, (j) => field[j].careful ? 1 : 0)) {
        if (away.has(j) || field[j].way !== "group" || (field[j].careful && with_.length < MANY) || field[j].legs < ANSWER * (s.left ? 1 : 0.7) || field[j].luck < 0.35) continue;
        const at = with_[with_.length - 1] + SPACE;
        if (soonest(j) > at) continue;
        place(j, at, true);
        away.add(j);
        with_.push(at);
      }
      add(with_, true);
    };
    for (const i of here) if (field[i].way === "attack") {
      // Up to those ahead, or away from those they are with
      const g = s.home ? undefined : groups.find((g) => !g.away && soonest(i) <= g.tail + SPACE && field[i].start > g.head - field[i].usual + 1 && g.tail < time - LINK);
      if (g) { g.ends.push(g.tail += SPACE); g.alone = false; place(i, g.tail, true); away.add(i); }
      else attack(i, ATTACK.own);
    }
    if (!s.home && !away.size && by.length > 2) {
      const often = (s.left === 0 ? ATTACK.late : s.left === 1 ? ATTACK.before : ATTACK.early) * (s.climb ? ATTACK.hill : 1);
      const bold = leaders.concat(by.slice(leaders.length, leaders.length + 1)).find((i) => field[i].way === "group" && !field[i].careful && field[i].legs > 0.3 && field[i].nerve < often * (0.5 + field[i].legs));
      if (bold !== undefined) attack(bold, ATTACK.from + ATTACK.more * field[bold].luck);
    }

    // Close enough to those ahead: they sit in there, unless they are so much faster that they go past
    const mine = here.filter((i) => !away.has(i)), left: number[] = [];
    for (const i of mine) {
      const g = s.home ? undefined : groups.find((g) => !g.away && soonest(i) <= g.tail + SPACE && Math.min(alone(i), time + LINK) >= g.head - (g.alone ? 0.5 : PASS));
      if (!g) { left.push(i); continue; }
      g.ends.push(g.tail += SPACE);
      g.alone = false;
      place(i, g.tail, true);
    }
    const taken: number[] = [], ends: number[] = [];
    if (s.home) for (const i of left) {
      // To the line everybody gives what is left; company still helps those who are a little slower
      const own = field[i].start + field[i].pace * (1 - KICK * punch(field[i].legs) * (0.35 + 0.65 * field[i].luck)), end = own > time && soonest(i) <= time + LINK ? own - 0.45 * (own - time) : own;
      place(i, end, false);
      taken.push(i);
      ends.push(end);
    } else {
      // Nobody keeps their spot for long
      const order = sortBy(left.map((i, k) => ({ i, k: k + 3 * (field[i].luck - 0.5) + (field[i].way === "easy" ? 3 : field[i].careful ? near ? 1.5 : 0.5 : 0) })), (x) => x.k).map((x) => x.i);
      const fast = left.length === mine.length ? time : left.length ? Math.max(time, Math.min(...left.map(alone))) : 0;
      for (const i of order) {
        const at = fast + ends.length * SPACE;
        if (soonest(i) > at + 0.2) continue;
        place(i, Math.max(at, soonest(i)), ends.length > 0);
        taken.push(i);
        ends.push(at);
      }
      // Too fast for all of them: the best one goes first
      if (left.length && !taken.length) {
        const i = sortBy(left, alone)[0];
        place(i, alone(i), false);
        taken.push(i);
        ends.push(alone(i));
      }
    }
    if (ends.length) add(ends.sort((a, b) => a - b));
    const gone = new Set([...taken, ...mine.filter((i) => !left.includes(i)), ...away]);
    rest = rest.filter((i) => !gone.has(i));
  }
  return s.home ? out : passed(field, out, soonest);
}
/** Whoever is overtaken goes along if they can. */
function passed(field: readonly Skier[], out: Run[], soonest: (i: number) => number): Run[] {
  const end = (i: number) => field[i].start + out[i].seconds, order = sortBy(field.map((_, i) => i), end);
  for (const i of order) {
    if (field[i].way !== "group" || out[i].sheltered || out[i].attacked) continue;
    const them = order.filter((j) => j !== i && end(j) < end(i) - SPACE && field[j].start > field[i].start - 1 && soonest(i) <= end(j) + SPACE);
    if (them.length) out[i] = { ...out[i], seconds: Math.min(...them.map(end)) + SPACE - field[i].start, sheltered: true };
  }
  return out;
}

/** Against the clock everybody is alone, until somebody faster comes from behind: some go along with them for a while. */
export function skiAlone(field: readonly Skier[]): Run[] {
  const out: Run[] = field.map((x) => ({ seconds: x.pace, sheltered: false, attacked: x.way === "attack" }));
  field.forEach((x, i) => {
    if (x.way !== "group" || x.nerve > HANG_ON) return;
    const own = x.start + x.pace, soonest = x.start + Math.min(x.pace, x.usual * (1 - CAUGHT * punch(x.legs) * (0.5 + x.luck)));
    let best = own;
    for (const y of field) {
      const there = y.start + y.pace + 0.8;
      // Just caught, or caught on the way
      if (y !== x && y.start > x.start - 2 && y.pace < x.pace && there < best && there >= soonest) best = there;
    }
    if (best < own) out[i] = { seconds: clamp(best - x.start, 1, x.pace), sheltered: true, attacked: false };
  });
  return out;
}
