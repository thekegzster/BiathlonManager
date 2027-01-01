// Race simulation.
//
// A race is made in two steps. First everything left to chance is drawn: speeds, shot times
// and one random number per shot. Then the checkpoints are worked out from those draws and
// from the orders each athlete skis and shoots by. So when the player changes an order
// halfway, the race can be worked out again with everything that has already happened
// staying exactly as it was.
import type { Athlete, Gender, RaceType, Starter, Stance } from "../core/types.ts";
import { normal, pickOne, random, uniform } from "../core/rng.ts";
import { clamp, count, groupBy, last, round, sortBy, sum } from "../core/util.ts";
import { FORMATS, isMassStart, isTeamRace, RANGE_AT, type RaceFormat, relayLegs, SMX_TURNS } from "./formats.ts";
import { breathless, drainOf, followPlan, FOLLOW, STRAIN } from "./follow.ts";
import { type Run, skiAlone, type Skier, skiTogether, type Way } from "./groups.ts";
import { type ClimbResult, DROP_SEC } from "./climb.ts";
import { pullLapped } from "./lapping.ts";
import { GAMBLES, heavyLegs, legsAt, moveChance, punch } from "./legs.ts";
import { ANCHOR, atStake, EARLIER, nervesOf, PLAIN_RACE, realExperience, type Stakes } from "./nerves.ts";
import { aimOn, drainOn, LEGS_TAKEN, SOFT_SLOW, speedOn, type Terrain } from "./terrain.ts";
import { drawTangle, drawTroubles, happens, type Mishap, ONE_POLE, type PoleChoice, poleChoice, settled, type Trouble } from "./trouble.ts";
import { drawWeather, snowAt, snowSlow, type Weather, weatherLine } from "./weather.ts";
import { gustAt, windAt } from "./wind.ts";

export const RANGE_EXIT_SEC = 5; // time to leave the range after the last shot
export const RELOAD_SEC = 6; // extra time per hand-loaded relay spare
export const MIN_SHOT_SEC = 0.8; // nobody shoots faster than this
export const FALLBACK_SHOT_SEC = 2.5; // shot time when an athlete has no shooting data...
export const FIRST_SHOT_SEC = 14; // ...and until the first one, with getting ready
const FIRST_LEAST = 9.6, FIRST_QUICK = 11; // getting down and ready takes at least so long; quicker times than the second are squeezed in between
const FIRST_USUAL = { prone: 17.7, stand: 14.5 }; // what it takes most to get ready...
const FIRST_SPREAD = 0.84; // ...and how much of the difference between athletes and days is left

/** What an athlete needs for a shot, with nobody faster than people can be. */
export function shotSeconds(shot: number, seconds: number): number {
  if (shot > 0) return Math.max(seconds, MIN_SHOT_SEC);
  const room = FIRST_QUICK - FIRST_LEAST;
  return seconds >= FIRST_QUICK ? seconds : FIRST_LEAST + room * Math.exp((seconds - FIRST_QUICK) / room);
}

// How much ski speed changes from race to race. Each athlete's own spread is scaled down,
// then capped: a few have extreme spreads from only a handful of races.
const RACE_DAY_SCALE = 0.68;
const RACE_DAY_MAX_SD = 0.51; // km/h

// ---- Orders ------------------------------------------------------------------

/** Split times come after each quarter of a lap; the last is the range or the finish. */
export const LAP_PARTS = 4;

/** Change in ski speed (share), in how fast the legs are used up (share) and in misses at the next shooting (share). */
export interface Effect {
  speed: number;
  drain: number;
  aim: number;
}
const effect = (speed: number, drain: number, aim: number): Effect => ({ speed, drain, aim });

/** Ways to ski a lap. */
export const TACTICS: Record<string, Effect> = {
  "Save": effect(-0.009, -0.5, -0.15),
  "Steady": effect(0, 0, 0),
  "Push": effect(0.015, 0.4, 0.32),
  // In a group
  "Sit in": effect(-0.002, -0.6, -0.08),
  // Close to a medal, halfway round the last lap
  "Go now": effect(0.03, 1.4, 0),
  "Wait for the sprint": effect(0.022, 1.4, 0),
  "Settle for the place": effect(0, 0, 0),
};
/** What a way to ski means on this course. */
const effectOf = (tactic: string, course: Terrain | undefined): Effect => {
  const { speed, drain, aim } = TACTICS[tactic];
  return effect(speedOn(course, speed), drainOn(course, drain), aimOn(course, aim));
};
const SECOND_WIND = { from: 0.6, chance: 0.22, cost: 0.1 };
const LAST_PART_ONLY = ["Wait for the sprint"];

/** Shooting styles. */
export const STYLES = { Careful: -1, Normal: 0, Fast: 1 } as const;
// Their effect, in this order
const STYLE_MISSES = [0.8, 1, 1.27];
const STYLE_TIME = [1.15, 1, 0.87];

export const LEGS_USED = 0.65; // share of the legs a steady race takes...
const LEGS_SD = 0.085; // ...which differs per athlete and day...
const LEGS_COST = 4; // ...and costs so many percent of the time on skis
const LEGS_LOW = 0.3; // below this, they shake on the range
const LEGS_KEEP = 0.2; // a good race ends with about this much
/** How much each quarter of the lap still counts on the mat. */
const BREATH = [0.1, 0.2, 0.3, 0.4];
const HEAVY_AIM = 0.5; // extra misses with nothing left
// Athletes who go twice (single mixed relay)
const TURN_LAPS = 3.5; // laps that take as much out of the legs as a whole race
const TURN_RECOVER = 0.5; // share of the used legs that comes back while the other one skis

// ---- Wind and sights ---------------------------------------------------------

/** Usual wind of a day, and how often, by how sheltered the place is. */
export const WIND_STEPS = [0, 0.25, 0.5, 0.75];
const SHELTERED = [0.5, 0.39, 0.1, 0.01], OPEN = [0.1, 0.35, 0.37, 0.18];
/** `open`: from 0 to 1. */
export const windOdds = (open: number): number[] => SHELTERED.map((p, i) => p + (OPEN[i] - p) * open);
const WIND_MEAN = 0.315; // usual strength; at this, athletes shoot as well as their data says
const WIND_MISSES = 0.9; // extra misses per unit of strength...
const STYLE_WIND = [0.8, 1, 1.3]; // ...times this, by shooting style

// Where bullets land, for the player's athletes: distances in target radii. Their sights are
// a little off on the day and the wind pushes the shots sideways.
const SIGHT_SD = 0.36;
const SIGHT_DRIFT = 0.07; // how much the aim wanders from one shooting to the next...
const SIGHT_WALK = 0.15; // ...and to the side, from where it was: where the last shots went says something about the next
/** With the player at the rifle, the wind and the sights push the bullets further to the side. */
export const OWN_DRIFT = 2.2;
export const WIND_DRIFT = 0.6;
/** One click of the sights against the wind, in wind strength. */
export const WIND_CLICK = 0.2;
export const CLICK = 0.2; // one click on the sights
const STANCE_SCALE: Record<Stance, number> = { prone: 1, stand: 0.6 }; // the standing target is bigger
const COACHED_MISSES = 0.65; // makes up for the wind and for sights that are not quite right

// When the player shoots, athletes look after the sights: they click away most of the wind, and what was wrong last time
const SELF_WIND = 0.45;
const SELF_SIGHT = 0.45;
const SELF_MISSES = 0.84;

/** Wind for a whole race: from -1 (hard to the left) to 1 (hard to the right). `usual`: its usual strength at every step. */
function drawWind(usual: number[]): number[] {
  let gust = 0;
  return Array.from({ length: 900 }, (_, i) => {
    gust = 0.93 * gust + normal(0, 0.12);
    // A calm day stays calm
    return clamp(usual[i] + gust * (0.45 + Math.abs(usual[i])), -1, 1);
  });
}

// ---- Drawing a field ---------------------------------------------------------

export type Person = { fullName: string; nation: string; gender: Gender };

/** What the athletes do; [athlete][part of the lap], for the last three [athlete][shooting]. */
export interface Orders {
  speed: number[][];
  drain: number[][];
  aim: number[][];
  shoot: number[][];
  clickX: number[][];
  clickY: number[][];
  /** 1 where the player has fixed how fast it goes, whoever is around. */
  given: number[][];
  /** How far the sights are set from the wind they zeroed in, and the seconds it took on the mat. */
  turn: number[][];
  fuss: number[][];
  /** Shootings the player did, where there are any. */
  own?: (OwnShots | null)[][];
  /** Shootings of the player's athletes that they do like everybody else, sights and wind included. */
  alone?: boolean[][];
  /** 1 for shootings the player does, or left to them at the mat: the athlete clicks the sights. */
  self?: number[][];
}
/** What the player shot: seconds for each shot, and where the bullets landed in target radii. */
export interface OwnShots {
  times: number[];
  x: number[];
  y: number[];
}
interface Stage {
  /** Chance to hit, and shooting speed (rating), by athlete. */
  pHit: number[];
  quick: number[];
  /** By athlete and shot, spare rounds included. */
  times: number[][];
  luck: number[][];
  angle: number[][];
  scale: number;
}
/** Everything left to chance for a field (in relays: for one leg). Rows are athletes. */
export interface Draw {
  raceType: RaceType;
  laps: number;
  /** Laps over which legsUsed is spent. */
  legsOver: number;
  athletes: Person[];
  lapSec: number[][];
  legsUsed: number[];
  stages: Stage[];
  orders: Orders;
  /** Whose orders come from the player. */
  mine: boolean[];
  /** Overall ratings: what everyone expects of them. */
  rating: number[];
  sightX: number[][];
  sightY: number[][];
  luck: number[][];
  /** By athlete and part of the lap: how it goes for them there, and whether they try something. */
  day: number[][];
  nerve: number[][];
  /** By athlete: how good their day is, from -5 to 5; a point is about one percent of the time on skis. */
  form: number[];
}

/** An order that was given, for the live feed and for calls that follow from it. */
export interface Move {
  name: string;
  tactic: string;
  target: string;
  label: string;
  /** Checkpoint at the end of the lap it is for. */
  k: number;
  worked: boolean;
  /** Checkpoint from which the pace is too much for them. */
  strain: number | null;
  /** The checkpoint at which they find a second wind. */
  wind: number | null;
}

/** All a race is made from; it stays with the race for order(). */
export interface Engine {
  /** One per relay leg, otherwise a single one. */
  draws: (Draw | null)[];
  wind: number[];
  snow?: number[] | null;
  /** The wind the sights were zeroed in. */
  zero: number;
  /** What the forecast says, at every step. */
  forecast: { wind: number[]; snow: number[]; sure: boolean };
  firstWins: boolean;
  course?: Terrain;
  stakes: Stakes;
  /** What goes wrong, and for whom. */
  troubles?: Trouble[];
  /** How much the athletes have been through, 0-1. */
  experience: (name: string) => number;
  /** Start times; not in relays. */
  offsets?: number[];
  moves?: Move[];
  /** Parts of a lap that were over or under way when an order was given: they stay as they were, whoever is around by now. */
  kept?: Record<string, Kept>;
  /** Start numbers, by athlete or by nation in relays. */
  bibs?: Record<string, number>;
  /** Climbs the player skied. */
  climbs?: { name: string; t: number; result: ClimbResult }[];
}

const ATTACK_DRAIN = 0.3; // away from a group the wind is hard enough on the legs
interface Kept {
  seconds: number;
  cost: { drain: number; aim: number };
  attacked: boolean;
}
const keptAs = (name: string, leg: number, part: number) => `${name}|${leg}|${part}`;

/** An athlete between two checkpoints. */
export interface RaceEvent extends Person {
  /** Athlete, or nation in relays. */
  id: string;
  /** Runs on over the whole relay. */
  checkpointIndex: number;
  checkpointType: "SPLIT" | "LAP" | "SHOOT";
  checkpointLabel: string;
  segmentSeconds: number;
  tStart: number;
  tEnd: number;
  startOffset: number;
  /** The time that decides the ranking. */
  raceTime: number;
  isFinish: boolean;
  /** Caught by the leader here, and out of the race. */
  lapped: boolean;
  leg?: number;
  lap: number;
  laps: number;
  part: number;
  legsFrom: number;
  legs: number;
  /** Out on the course: the speed order. */
  effort: number | null;
  /** The seconds it would have taken without anybody around, and with nothing going wrong. */
  alone: number | null;
  /** What it cost them: legs and breath. */
  cost: { drain: number; aim: number } | null;
  /** Away from the others. */
  attacked: boolean;
  /** The rest only at a shooting. `aim`: extra misses from the way they skied and from heavy legs. */
  aim: number | null;
  /** The part of `aim` that comes from the occasion; negative for a cool head. */
  nerves: number | null;
  misses: number | null;
  shotTimes: number[] | null;
  shotHits: boolean[] | null;
  /** Where the bullets landed, in target radii; only in races with athletes of the player. */
  shotX: number[] | null;
  shotY: number[] | null;
  /** Something went wrong. */
  mishap?: Mishap;
}
export interface Race {
  events: RaceEvent[];
  engine: Engine;
}

const table = (rows: number, columns: number, value: (row: number, column: number) => number): number[][] =>
  Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => value(i, j)));

/** From the start to the range it is less than a lap, and from there to the finish as much more. */
const wayOf = (lap: number, laps: number, starts = true, ends = true): number => 1 - (starts && lap === 0 ? 1 - RANGE_AT : 0) + (ends && lap === laps - 1 ? 1 - RANGE_AT : 0);

/** How athletes ski a lap when nobody tells them. */
function ownPace(used: number, last: boolean): keyof typeof TACTICS {
  // The last lap is pushed by those who feel they have the legs for it
  if (last) return normal(used, LEGS_SD / 2) < LEGS_USED - 0.04 ? "Push" : "Steady";
  return pickOne(["Save", "Steady", "Push"], [0.1, 0.85, 0.05]);
}
const ownStyle = () => pickOne([-1, 0, 1], [0.2, 0.6, 0.2]);

/**
 * What athletes choose without the player: mostly steady, often a push at the end. On average
 * this is worth as much as skiing steady and shooting normally.
 */
function autoOrders(legsUsed: number[], mine: boolean[], laps: number, shoots: number, course?: Terrain): Orders {
  const n = legsUsed.length;
  const pace = legsUsed.map((used, i) => Array.from({ length: laps }, (_, lap) => mine[i] ? "Steady" : ownPace(used, lap === laps - 1)));
  const order = (what: keyof Effect) => table(n, laps * LAP_PARTS, (i, at) => effectOf(pace[i][Math.floor(at / LAP_PARTS)], course)[what]);
  const none = () => table(n, shoots, () => 0);
  return {
    speed: order("speed"), drain: order("drain"), aim: order("aim"), given: table(n, laps * LAP_PARTS, () => 0),
    shoot: table(n, shoots, (i) => mine[i] ? 0 : ownStyle()), clickX: none(), clickY: none(), turn: none(), fuss: none(),
  };
}

/**
 * Everything left to chance for these athletes. Athletes of the `coached` nation wait for the
 * player's orders; the others follow their own.
 */
export function drawField(all: Map<string, Athlete>, raceType: RaceType, names: string[], coached = "", course?: Terrain, format: RaceFormat = FORMATS[raceType]): Draw | null {
  const field = names.map((n) => all.get(n)).filter((a) => a !== undefined), n = field.length;
  if (n === 0) return null;
  const mine = field.map((a) => a.nation === coached), shots = 5 + format.spares;

  const tired = field.map(() => Math.max(0.4, normal(LEGS_USED, LEGS_SD))), legsUsed = tired.map((x) => (course ? LEGS_TAKEN[course.hills] : 1) * x);
  // One race-day speed per athlete, then lap-to-lap variation
  const speed = field.map((a) => Math.max(0.1, normal(a.skiSpeedKPH, Math.min(a.sdSkiSpeedKPH * RACE_DAY_SCALE, RACE_DAY_MAX_SD))));
  const form = field.map((a, i) => clamp(Math.round(100 * (speed[i] / a.skiSpeedKPH - 1) - LEGS_COST * (tired[i] - LEGS_USED)), -5, 5));

  const shotTime = (a: Athlete, stance: Stance, shot: number) => {
    const k = Math.min(shot, 4), usual = a[`${stance}_shots`][k], sd = a[`${stance}_shots_sd`][k];
    if (!(usual !== null && sd > 0)) return shot === 0 ? FIRST_SHOT_SEC : FALLBACK_SHOT_SEC;
    let time = normal(usual + (shot > 4 ? RELOAD_SEC : 0), sd);
    if (shot === 0) time = FIRST_USUAL[stance] + FIRST_SPREAD * (time - FIRST_USUAL[stance]);
    return time < MIN_SHOT_SEC ? MIN_SHOT_SEC + uniform(0, 0.6) : time; // the quickest ones differ a little too
  };
  const sights = () => mine.map((own) => {
    const off = normal(0, SIGHT_SD);
    return format.shoots.map(() => own ? off + normal(0, SIGHT_DRIFT) : 0);
  });
  const sideways = () => mine.map((own) => {
    let off = normal(0, SIGHT_SD);
    return format.shoots.map((_, k) => own ? off += k ? normal(0, SIGHT_WALK) : 0 : 0);
  });

  return {
    raceType, laps: format.laps, legsOver: format.laps, legsUsed, mine, rating: field.map((a) => a.overall_rating),
    athletes: field.map(({ fullName, nation, gender }) => ({ fullName, nation, gender })),
    lapSec: table(n, format.laps, (i, lap) => wayOf(lap, format.laps, raceType !== "SMX", raceType !== "SMX") * format.skiKm[field[i].gender] / Math.max(0.1, normal(speed[i], 0.5)) * 3600),
    stages: format.shoots.map((stance) => ({
      pHit: field.map((a) => a[stance] ?? 0), quick: field.map((a) => a.shoot_speed_rating),
      times: table(n, shots, (i, shot) => shotTime(field[i], stance, shot)),
      luck: table(n, shots, random),
      angle: table(n, shots, () => uniform(0, 2 * Math.PI)),
      scale: STANCE_SCALE[stance],
    })),
    orders: autoOrders(legsUsed, mine, format.laps, format.shoots.length, course),
    sightX: sideways(), sightY: sights(),
    form, luck: table(n, format.laps, random), day: table(n, format.laps * LAP_PARTS, random), nerve: table(n, format.laps * LAP_PARTS, random),
  };
}

/**
 * The four turns of a single mixed relay: each athlete is drawn once for the whole day, then
 * their laps and shootings are split over their two turns.
 */
function drawTurns(all: Map<string, Athlete>, raceType: RaceType, roster: Starter[], coached: string, course?: Terrain): (Draw | null)[] {
  const whole = [1, 2].map((who) => {
    const format = FORMATS[raceType];
    return drawField(all, raceType, roster.filter((s) => s.leg === who).map((s) => s.fullName), coached, course,
      { ...format, laps: SMX_TURNS[who - 1] + SMX_TURNS[who + 1], shoots: [...format.shoots, ...format.shoots] });
  });
  return SMX_TURNS.map((laps, turn) => {
    const draw = whole[turn % 2], second = turn > 1;
    if (!draw) return null;
    const from = second ? SMX_TURNS[turn - 2] : 0, shot = second ? 2 : 0;
    const byLap = (rows: number[][]) => rows.map((r) => r.slice(from, from + laps));
    const byPart = (rows: number[][]) => rows.map((r) => r.slice(from * LAP_PARTS, (from + laps) * LAP_PARTS));
    const byShoot = (rows: number[][]) => rows.map((r) => r.slice(shot, shot + 2));
    const o = draw.orders;
    return {
      ...draw, laps, legsOver: TURN_LAPS, stages: draw.stages.slice(shot, shot + 2), lapSec: byLap(draw.lapSec).map((own) => own.map((sec, lap) => sec * wayOf(lap, laps, turn === 0, turn === SMX_TURNS.length - 1))), luck: byLap(draw.luck), day: byPart(draw.day), nerve: byPart(draw.nerve),
      sightX: byShoot(draw.sightX), sightY: byShoot(draw.sightY),
      orders: { speed: byPart(o.speed), drain: byPart(o.drain), aim: byPart(o.aim), given: byPart(o.given), shoot: byShoot(o.shoot), clickX: byShoot(o.clickX), clickY: byShoot(o.clickY), turn: byShoot(o.turn), fuss: byShoot(o.fuss) },
    };
  });
}

// ---- Working out a race ------------------------------------------------------

const heavy = (legs: number) => Math.max(0, LEGS_LOW - legs) / LEGS_LOW;
/** Extra misses from the way they skied this lap; `events`: their own. */
const breathOf = (events: readonly RaceEvent[], lap: number) => sum(events.map((e) => e.cost && e.lap === lap ? BREATH[e.part - 1] * e.cost.aim : 0));
const turnOf = (events: readonly RaceEvent[], name: string, leg: number | undefined) => events.filter((e) => e.fullName === name && e.leg === leg);

/** Extra misses per level of snow: flakes in front of the target and on the sights. The same for everybody. */
const SNOW_MISSES = 0.07;

/** Shots scatter round the middle just so much that the share `pMiss` misses the target. */
export const spread = (luck: number, pMiss: number) => Math.sqrt(Math.log(1 - luck) / Math.log(clamp(pMiss, 0.01, 0.95)));

/** `byHand`: for a shooting the player does. The chance to miss, and where the middle of the group is, at shooting `k` of athlete `i`. `order`: extra misses from the way they skied. */
function conditions(draw: Draw, engine: Engine, i: number, k: number, clock: number, legs: number, order: number, nerves: number, byHand = false, player = false) {
  const { orders } = draw, stage = draw.stages[k], mine = draw.mine[i] && !orders.alone?.[i][k], self = mine && !!orders.self?.[i][k], style = orders.shoot[i][k] + 1, now = windAt(engine.wind, clock), rest = self && k && !player ? SELF_SIGHT : 1, alike = self && !byHand;
  const zeroed = engine.zero + orders.turn[i][k], aim = (1 + order) * (1 + HEAVY_AIM * heavy(legs)) * (1 + nerves);
  return {
    aim, style, now, zeroed,
    pMiss: (1 - stage.pHit[i]) * STYLE_MISSES[style] * (1 + WIND_MISSES * (Math.abs(now) - WIND_MEAN) * STYLE_WIND[style]) * (1 + SNOW_MISSES * snowAt(engine, clock)) * aim * (alike ? SELF_MISSES : mine ? COACHED_MISSES : 1),
    offX: stage.scale * (rest * (draw.sightX[i][k] + CLICK * orders.clickX[i][k]) + (mine ? (alike ? SELF_WIND : 1) * WIND_DRIFT * (now - zeroed) : 0)),
    offY: stage.scale * rest * (draw.sightY[i][k] + CLICK * orders.clickY[i][k]),
  };
}

/**
 * One event per athlete and checkpoint. `offsets`: start times; `legs`: what is left in everyone's legs at the start;
 * `last`: whether the race ends with this field, or another relay leg follows.
 */
function buildField(draw: Draw, offsets: number[], engine: Engine, fresh?: number[], last = true, turn = 0): RaceEvent[] {
  const format = FORMATS[draw.raceType], { orders } = draw, team = isTeamRace(draw.raceType), coached = draw.mine.includes(true), slow = snowSlow(draw.raceType);
  const km = format.skiKm[draw.athletes[0].gender], { stakes } = engine;
  const stages = draw.stages.length, better = expectations(engine), troubles = groupBy(engine.troubles?.filter((x) => x.turn === turn) ?? [], (x) => x.name);

  const all = draw.athletes.map((person, i) => {
    const events: RaceEvent[] = [], big = stakes.event + (person.nation === stakes.host ? stakes.home : 0), occasion = big + (team && last ? ANCHOR : 0), experience = engine.experience(person.fullName);
    const startOffset = offsets[i];
    let clock = startOffset, legs = fresh ? fresh[i] : 1, index = 0, shaken = 0; // extra misses after a lap with one pole
    const trouble = troubles.get(person.fullName) ?? [];

    const checkpoint = (type: RaceEvent["checkpointType"], label: string, seconds: number, lap: number, part: number, before: number, more: Partial<RaceEvent>) => {
      const tStart = clock;
      clock += seconds;
      events.push({
        ...person, id: team ? person.nation : person.fullName, checkpointIndex: ++index, checkpointType: type, checkpointLabel: label,
        segmentSeconds: seconds, tStart, tEnd: clock, startOffset, raceTime: clock - (engine.firstWins ? 0 : startOffset), isFinish: false, lapped: false,
        lap, laps: draw.laps, part, legsFrom: before, legs, effort: null, alone: null, cost: null, attacked: false, aim: null, nerves: null, misses: null, shotTimes: null, shotHits: null, shotX: null, shotY: null, ...more,
      });
    };

    const shoot = (k: number, order: number, pressure: number) => {
      const nerves = nervesOf(person.fullName, experience, pressure);
      const stage = draw.stages[k], { aim, style, pMiss, offX, offY } = conditions(draw, engine, i, k, clock, legs, order, nerves), own = orders.own?.[i]?.[k];
      const times: number[] = [], hits: boolean[] = [], xs: number[] = [], ys: number[] = [], dropped = own ? undefined : trouble.find((x) => x.kind === "round" && x.lap === k + 1);
      let misses = 5;
      // Relay spares are only used while targets are still standing
      for (let shot = 0; shot < 5 + format.spares && (shot < 5 || misses > 0); shot++) {
        const far = spread(stage.luck[i][shot], pMiss);
        const x = own ? own.x[shot] : far * Math.cos(stage.angle[i][shot]) + offX, y = own ? own.y[shot] : far * Math.sin(stage.angle[i][shot]) + offY, hit = x * x + y * y < 1;
        if (hit) misses--;
        times.push(own ? Math.max(own.times[shot], MIN_SHOT_SEC) : shotSeconds(shot, stage.times[i][shot] * STYLE_TIME[style]) + (shot ? 0 : orders.fuss[i][k]) + (dropped?.shot === shot ? dropped.seconds : 0));
        hits.push(hit);
        xs.push(x);
        ys.push(y);
      }
      return { seconds: sum(times) + RANGE_EXIT_SEC + format.penalty * misses, aim: aim - 1, nerves, misses, shotTimes: times, shotHits: hits, shotX: coached ? xs : null, shotY: coached ? ys : null,
        ...dropped && { mishap: { kind: dropped.kind, other: "", down: false, seconds: dropped.seconds, t: clock + sum(times.slice(0, dropped.shot)) + 1 } } };
    };

    let onePole = false;
    /** On the way into a part of the lap: what they are up to, and how fast they would be alone. */
    const plan = (lap: number, part: number) => {
      if (part === 1) [onePole, shaken] = [false, 0];
      const at = LAP_PARTS * (lap - 1) + part - 1, before = legs, effort = orders.speed[i][at], kept = engine.kept?.[keptAs(person.fullName, turn, at)], given = !!orders.given[i][at];
      const x = trouble.find((x) => x.lap === lap && x.part === part && happens(x, effort)), choice = x?.kind === "pole" ? poleChoice(x) : undefined, without = onePole ? 1 : choice === "on" ? 1 - x!.at : 0;
      onePole ||= choice === "on";
      shaken += BREATH[part - 1] * ONE_POLE.aim * without;
      const share = draw.legsUsed[i] / (LAP_PARTS * draw.legsOver), after = (drain: number) => clamp(before - share * (1 + drain + ONE_POLE.drain * without), 0, 1);
      const alone = (1 - ONE_POLE.speed * without) * (1 - heavyLegs((before + after(orders.drain[i][at])) / 2, part === engine.course?.climb.part)) * (1 - slow * snowAt(engine, clock)) * (engine.course?.soft ? 1 - SOFT_SLOW * Math.min(1.5, clock / 3600) : 1);
      const usual = draw.lapSec[i][lap - 1] / LAP_PARTS / alone, pace = usual / (1 + effort), own = draw.mine[i] && !orders.alone?.[i][Math.min(lap, stages) - 1];
      const way: Way = kept || given || without ? "given" : own && effort > 0.01 ? "attack" : own && effort < 0 ? "easy" : "group";
      const go = ({ seconds: usual, sheltered, attacked }: Run) => {
        // Alone it costs what the order says. With others it depends on how fast that is for them, and on who is in the wind
        const speed = pace * (1 + effort) / usual - 1, with_ = way !== "given" && (sheltered || Math.abs(usual - pace) > 0.01), drain = with_ ? drainOf(speed, sheltered) : orders.drain[i][at];
        const cost = kept ? kept.cost : with_ && !(attacked && own) ? { drain: drainOn(engine.course, drain), aim: aimOn(engine.course, breathless(speed, sheltered)) } : { drain: way === "attack" && engine.firstWins ? ATTACK_DRAIN * drain : drain, aim: orders.aim[i][at] };
        legs = after(cost.drain);
        const lost = x && choice !== "on" ? x.seconds : 0, more: Partial<RaceEvent> = { effort, alone: pace, cost, attacked, ...x && { mishap: { kind: x.kind, other: x.other, down: x.down, t: x.came ?? clock + x.at * usual, seconds: lost, choice } } };
        if (part < LAP_PARTS) checkpoint("SPLIT", `${round(km * (lap - 1 + part / LAP_PARTS), 1)} km`, usual + lost, lap, part, before, more);
        else checkpoint("LAP", `Lap ${lap}`, usual + lost, lap, part, before, more);
      };
      return { go, skier: { start: clock, pace: kept?.seconds ?? pace, usual, legs: before, way, careful: own, away: !!kept?.attacked, luck: draw.day[i][at], nerve: draw.nerve[i][at] } satisfies Skier };
    };
    const range = (lap: number, pressure: number) => {
      const { seconds, ...shots } = shoot(lap - 1, breathOf(events, lap) + shaken, pressure);
      checkpoint("SHOOT", `Shoot ${lap} (${format.shoots[lap - 1]})`, seconds, lap, LAP_PARTS, legs, shots);
    };
    const here = () => ({ at: clock, time: clock - (engine.firstWins ? 0 : startOffset), rating: better.get(team ? person.nation : person.fullName)! });
    return { plan, range, here, events, big, occasion };
  });
  /** A quarter of the lap at a time: how fast it goes depends on who is around. */
  const ski = (lap: number) => {
    for (let part = 1; part <= LAP_PARTS; part++) {
      const plans = all.map((a) => a.plan(lap, part)), field = plans.map((p) => p.skier);
      const runs = engine.firstWins ? skiTogether(field, { climb: part === engine.course?.climb.part, left: last ? draw.laps - lap : 2, home: last && lap === draw.laps && part === LAP_PARTS, first: lap === 1 && turn === 0 }) : skiAlone(field);
      plans.forEach((p, i) => p.go(runs[i]));
    }
  };

  // One shooting after the other: what is at stake there depends on who came before
  for (let lap = 1; lap <= stages; lap++) {
    ski(lap);
    // In a normal race it only shows at the very end what it is about; in a big one all the way, once they have settled in
    const final = last && lap === stages, here = all.map((a) => a.here());
    all.forEach((a, i) => {
      const weight = stakes.lead * (final ? 1 : a.big > 0 && lap > 1 ? EARLIER : 0), stake = weight && atStake(here[i], here, engine.firstWins);
      a.range(lap, stake && a.occasion + weight * stake);
    });
  }
  for (let lap = stages + 1; lap <= draw.laps; lap++) ski(lap);
  return all.flatMap(({ events }) => {
    events[events.length - 1].isFinish = true;
    return events;
  });
}
/** How strong everybody is, relay teams all legs together. */
function expectations({ draws }: Engine): Map<string, number> {
  const out = new Map<string, number>();
  for (const draw of draws) draw?.athletes.forEach((a, i) => { const id = isTeamRace(draw.raceType) ? a.nation : a.fullName; out.set(id, (out.get(id) ?? 0) + draw.rating[i]); });
  return out;
}

/** Legs at the start of the next turn, for athletes with this much left after their last. */
const BREAK_BETWEEN = (left: number) => 1 - (1 - left) * (1 - TURN_RECOVER);

/** Works out all events of a race. */
export function buildRace(engine: Engine): Race {
  const first = engine.draws[0];
  if (!first) return { events: [], engine };
  let events: RaceEvent[] = [];
  if (!isTeamRace(first.raceType)) {
    events = buildField(first, engine.offsets!, engine);
  } else {
    // Each leg starts when the nation's previous one ends
    const handover = new Map<string, number>(), tired = new Map<string, number>();
    let passed = 0;
    engine.draws.forEach((draw, i) => {
      if (!draw) return;
      const leg = buildField(draw, draw.athletes.map((a) => handover.get(a.nation) ?? 0), engine, draw.athletes.map((a) => BREAK_BETWEEN(tired.get(a.fullName) ?? 1)), i === engine.draws.length - 1, i);
      let highest = passed;
      for (const e of leg) {
        if (e.isFinish) {
          handover.set(e.nation, e.tEnd);
          tired.set(e.fullName, e.legs);
        }
        e.leg = i + 1;
        e.checkpointIndex += passed; // the numbers run on over the whole relay
        e.checkpointLabel = `L${e.leg} ${e.checkpointLabel}`;
        highest = Math.max(highest, e.checkpointIndex);
        events.push(e);
      }
      passed = highest;
    });
  }
  return { events: engine.firstWins ? pullLapped(events) : events, engine };
}
/** The race with everything that goes wrong in it. */
function firstRace(plain: Engine): Race {
  const troubles = drawTroubles(plain.draws, plain.course), race = buildRace({ ...plain, troubles });
  // Everybody is still together
  const pack = plain.firstWins && plain.draws[0]?.raceType !== "PU" ? drawTangle(race.events, troubles) : [];
  return pack.length ? buildRace({ ...plain, troubles: [...troubles, ...pack] }) : race;
}

export interface SeedLine {
  fullName: string;
  rank: number;
  race_seconds: number;
}

/**
 * Runs any race. `seed`: a sprint gives a pursuit its staggered start; without it a pursuit is
 * run as an interval start. `coached`: the nation that gets its orders from the player.
 */
export function runRace(field: readonly Athlete[], raceType: RaceType, roster: Starter[], options: { seed?: SeedLine[] | null; coached?: string; weather?: Weather | null; course?: Terrain; stakes?: Stakes; experience?: (name: string) => number; format?: RaceFormat } = {}): Race {
  const { seed, coached = "", course, stakes = PLAIN_RACE, experience = realExperience } = options, weather = options.weather ?? drawWeather(course), all = new Map(field.map((a) => [a.fullName, a]));
  const sky = (n: number) => {
    const line = (values: number[]) => weatherLine(values, n, raceType), { says } = weather;
    return { wind: drawWind(line(weather.wind)), snow: line(weather.snow), zero: weather.before ?? says.wind[0], forecast: { wind: line(says.wind), snow: line(says.snow), sure: says.sure } };
  };
  if (isTeamRace(raceType)) {
    const legs = sum(relayLegs(raceType).map(([, n]) => n)), teams = groupBy(roster, (s) => s.nation);
    const starters = sortBy(roster.filter((s) => teams.get(s.nation)!.length === legs), (s) => s.team_order, (s) => s.leg);
    const draws = raceType === "SMX"
      ? drawTurns(all, raceType, starters, coached, course)
      : Array.from({ length: legs }, (_, i) => drawField(all, raceType, starters.filter((s) => s.leg === i + 1).map((s) => s.fullName), coached, course));
    return firstRace({ draws, firstWins: true, course, stakes, experience, ...sky(0), bibs: Object.fromEntries(starters.map((s) => [s.nation, s.team_order!])) });
  }

  const names = sortBy(roster, (s) => s.order).map((s) => s.fullName).filter((n) => all.has(n));
  let offsets = names.map((_, i) => i * 30);
  if (raceType === "PU" && seed) {
    const best = Math.min(...seed.map((s) => s.race_seconds)), times = new Map(seed.map((s) => [s.fullName, s.race_seconds]));
    offsets = names.map((n) => times.get(n)! - best);
  } else if (isMassStart(raceType)) offsets = names.map(() => 0);
  return firstRace({
    bibs: Object.fromEntries(roster.map((s) => [s.fullName, s.order])),
    course, stakes, experience, draws: [drawField(all, raceType, names, coached, course, options.format)], ...sky(names.length),
    firstWins: isMassStart(raceType) || (raceType === "PU" && !!seed), offsets,
  });
}

// ---- Giving orders -----------------------------------------------------------

export interface Order {
  /** A name from TACTICS or FOLLOW, for the rest of the lap; FOLLOW also needs a `target` (athlete, or nation in relays). */
  tactic?: string;
  target?: string;
  label?: string;
  /** Shooting style, at the next shooting. */
  shoot?: number;
  /** Clicks on the sights, from the next shooting on. */
  clickX?: number;
  clickY?: number;
  /** The sights against the wind, from the next shooting on, and the seconds it takes. */
  turn?: number;
  fuss?: number;
  /** The next shooting, as the player shot it. */
  own?: OwnShots;
  /** With a broken pole. */
  pole?: PoleChoice;
  /** Seconds the player gained in the sprint to the line. */
  gain?: number;
  /** What the player did on the climb, in the part of the lap that is on now. */
  climb?: { result: ClimbResult; seconds: number; dropped: string[] };
}

/** Seconds of a part of the lap without what went wrong in it. */
const usualOf = (e: RaceEvent) => e.segmentSeconds - (e.mishap?.seconds ?? 0);
/** This part of the lap takes exactly so long, whoever is around; `cost`: what it takes out of them. */
function keep(engine: Engine, e: RaceEvent, seconds = usualOf(e), cost = e.cost!): void {
  engine.kept![keptAs(e.fullName, (e.leg ?? 1) - 1, LAP_PARTS * (e.lap - 1) + e.part - 1)] = { seconds, cost, attacked: e.attacked };
}

/** What an order means for each remaining part of a lap; `need` is the speed it would take. */
export interface PlanPart extends Effect {
  part: number;
  need: number;
}

/** Nothing changes in the way they ski this part of the lap. Worked out once more, with the others already on their way, it would take them to the front. */
function goesOn({ engine }: Race, e: RaceEvent, { tactic, pole }: Order): boolean {
  const draw = engine.draws[(e.leg ?? 1) - 1]!, i = draw.athletes.findIndex((a) => a.fullName === e.fullName), at = LAP_PARTS * (e.lap - 1) + e.part - 1;
  return !pole && (tactic === undefined || (tactic === "Steady" && !draw.orders.given[i][at] && !draw.orders.speed[i][at]));
}
/** Gives an athlete orders at race time `now` and works the race out again. */
export function orderAthlete(race: Race, name: string, given: Order, now: number, chain = true): Race {
  const { events } = race, engine: Engine = { ...race.engine, draws: [...race.engine.draws], troubles: settled(race.engine.troubles ?? [], events, now), kept: { ...race.engine.kept } };
  // The others notice when they get to the next split, except for those dropped on the climb
  for (const e of events) {
    if (!e.cost || e.tStart > now || e.lapped || (e.fullName === name && e.tEnd > now && !goesOn(race, e, given))) continue;
    const dropped = e.tEnd > now && given.climb?.dropped.includes(e.fullName);
    if (dropped || !engine.kept![keptAs(e.fullName, (e.leg ?? 1) - 1, LAP_PARTS * (e.lap - 1) + e.part - 1)]) keep(engine, e, usualOf(e) + (dropped ? DROP_SEC : 0));
  }
  if (given.pole) engine.troubles = engine.troubles!.map((x) => x.name === name && x.kind === "pole" && x.came ? { ...x, choice: given.pole } : x);
  let { tactic, shoot, own, fuss } = given;
  engine.draws.forEach((old, leg) => {
    const i = old ? old.athletes.findIndex((a) => a.fullName === name) : -1;
    if (!old || i < 0) return;
    const draw: Draw = { ...old, orders: { ...old.orders } };
    engine.draws[leg] = draw;
    // Only this athlete's row changes; the race before the order keeps its own
    const change = (what: Exclude<keyof Orders, "own" | "alone" | "self">, edit: (row: number[]) => void) => {
      const rows = [...draw.orders[what]];
      edit(rows[i] = [...rows[i]]);
      draw.orders[what] = rows;
    };
    const course = events.filter((e) => e.fullName === name && (e.leg === undefined || e.leg === leg + 1));
    const range = course.filter((e) => e.checkpointType === "SHOOT"), ski = course.filter((e) => e.checkpointType !== "SHOOT");

    const k = range.findIndex((e) => e.tStart >= now);
    if (k >= 0) {
      if (shoot !== undefined) change("shoot", (row) => { row[k] = shoot!; });
      for (const what of ["clickX", "clickY", "turn"] as const) {
        const by = given[what];
        if (by) change(what, (row) => { for (let j = k; j < range.length; j++) row[j] += by; });
      }
      if (own) {
        const rows = draw.orders.own ? [...draw.orders.own] : draw.athletes.map(() => range.map(() => null));
        rows[i] = range.map((_, j) => j === k ? own! : rows[i][j] ?? null);
        draw.orders.own = rows;
        own = undefined;
      }
      if (fuss) change("fuss", (row) => { row[k] += fuss!; });
      shoot = fuss = undefined; // clicks stay on the rifle, the rest is for this turn only
    }

    const home = ski.length - 1;
    if (given.gain && ski[home]?.isFinish && ski[home].tEnd > now) {
      keep(engine, ski[home], usualOf(ski[home]) - given.gain);
    }

    const part = ski.findIndex((e) => e.tEnd > now);
    if (given.climb && part >= 0) {
      const { result, seconds } = given.climb, { drain, aim } = ski[part].cost!;
      keep(engine, ski[part], usualOf(ski[part]) - result.gain, { aim: aim + result.aim / BREATH[part % LAP_PARTS], drain: drain + result.legs * LAP_PARTS * draw.legsOver / draw.legsUsed[i] });
      engine.climbs = [...engine.climbs ?? [], { name, t: now + seconds, result }];
    }
    if (tactic === undefined || part < 0) return;
    const lap = ski[part].lap;
    let rest = Array.from({ length: LAP_PARTS * lap - part }, (_, j) => part + j);
    let plan: PlanPart[];
    let wind = false;
    if (tactic in FOLLOW) {
      plan = followPlan(events, ski, rest, tactic, given.target ?? "", now, punch(legsAt(events, now).get(name)!)).map((p) => ({ ...p, drain: drainOn(engine.course, p.drain), aim: aimOn(engine.course, p.aim) }));
      // Going with somebody too fast costs a lot, but now and then the legs come back
      const hard = sum(plan.map((p) => p.drain)) / plan.length > SECOND_WIND.from;
      wind = hard && (draw.luck[i][lap - 1] * (7 + part)) % 1 < SECOND_WIND.chance;
      if (wind) plan = plan.map((p) => ({ ...p, drain: p.drain * SECOND_WIND.cost, aim: p.aim * SECOND_WIND.cost }));
    }
    else {
      if (LAST_PART_ONLY.includes(tactic)) rest = rest.slice(-1);
      plan = rest.map((p) => ({ part: p, ...effectOf(tactic!, engine.course), need: 0 }));
    }
    const gamble = GAMBLES[tactic];
    let worked = true;
    if (gamble) {
      worked = 1 - draw.luck[i][lap - 1] <= moveChance(events, name, tactic, now);
      if (!worked) plan = plan.map((p) => ({ ...p, speed: gamble.fail }));
    }
    const at = plan[0].part, e = ski[at], done = at === part ? clamp((now - e.tStart) / e.segmentSeconds, 0, 1) : 0, told = tactic in FOLLOW || !!gamble, free = !draw.orders.given[i][at] && !draw.orders.speed[i][at];
    for (const what of ["speed", "drain", "aim"] as const) change(what, (row) => { for (const p of plan) row[p.part] = p[what]; });
    // Whom to go with is their own business again, unless they have been told
    change("given", (row) => { for (const p of plan) row[p.part] = told ? 1 : 0; });
    if (done > 0 && !(tactic === "Steady" && free)) {
      // In the middle of it: what they have skied stays, and from here they go faster or slower
      const usual = usualOf(e), wish = e.alone! * (1 + e.effort!) / (1 + plan[0].speed), rest = told ? wish : plan[0].speed > 0 ? Math.min(wish, usual * (1 - plan[0].speed)) : plan[0].speed < 0 ? Math.max(wish, usual) : wish, was = e.cost!;
      keep(engine, e, done * usual + (1 - done) * rest, { drain: done * was.drain + (1 - done) * plan[0].drain, aim: done * was.aim + (1 - done) * plan[0].aim });
    }
    // How it went shows at the end of the lap; if the pace is too much for them, a call follows
    // after the first split. One a lap.
    const end = ski[part].checkpointIndex + LAP_PARTS - ski[part].part;
    const hurts = !wind && (tactic === "Stay with" || tactic === "Catch") && plan.slice(1).some((p) => p.need > STRAIN);
    engine.moves = [...(engine.moves ?? []).filter((m) => !(m.name === name && m.k === end)), {
      name, tactic, target: given.target ?? "", label: given.label ?? tactic, k: end, worked, strain: hurts ? ski[part].checkpointIndex : null, wind: wind ? ski[part].checkpointIndex : null,
    }];
    tactic = undefined;
  });

  let next = buildRace(engine);
  // Teammates who follow this one go along with the new pace
  if (chain && engine.moves) {
    const me = next.events.find((e) => e.fullName === name)?.id;
    const still = (m: Move) => next.events.some((e) => e.fullName === m.name && e.checkpointIndex === m.k && e.tEnd > now);
    for (const m of engine.moves.filter((m) => m.target === me && m.name !== name && m.tactic in FOLLOW && still(m))) {
      next = orderAthlete(next, m.name, { tactic: m.tactic, target: m.target, label: m.label }, now, false);
    }
  }
  return next;
}

/** The player shoots at this shooting: the athlete has clicked away most of the wind, and what was wrong last time. */
export function ownSights(race: Race, name: string, leg: number | undefined, lap: number): Race {
  const at = (leg ?? 1) - 1, draws = race.engine.draws.map((draw, turn) => !draw || turn !== at ? draw : {
    ...draw, orders: { ...draw.orders, self: draw.athletes.map((a, i) => draw.stages.map((_, k) => a.fullName === name && k === lap - 1 ? 1 : draw.orders.self?.[i][k] ?? 0)) },
  });
  return buildRace({ ...race.engine, draws });
}

/**
 * From the next lap and the next shooting on, an athlete of the player goes their own way like all
 * the others (`alone`), or listens to the player again.
 */
export function leaveAlone(race: Race, name: string, alone: boolean, now: number): Race {
  const at = race.engine.draws.map((d) => d ? d.athletes.findIndex((a) => a.fullName === name) : -1), last = at.findLastIndex((i) => i >= 0);
  const draws = race.engine.draws.map((draw, leg) => {
    const i = at[leg];
    if (!draw || i < 0) return draw;
    const course = race.events.filter((e) => e.fullName === name && (e.leg === undefined || e.leg === leg + 1)), o = draw.orders;
    const laps = new Set(course.filter((e) => e.checkpointType !== "SHOOT" && e.part === 1 && e.tStart >= now).map((e) => e.lap - 1));
    const shots = course.filter((e) => e.checkpointType === "SHOOT").map((e) => e.tStart >= now);
    const edit = <T>(rows: T[][], value: (old: T, j: number) => T) => rows.map((row, x) => x === i ? row.map(value) : row);
    const pace = Array.from({ length: draw.laps }, (_, lap) => effectOf(alone ? ownPace(draw.legsUsed[i], leg === last && lap === draw.laps - 1) : "Steady", race.engine.course));
    const ski = (what: keyof Effect) => edit(o[what], (old, j) => { const lap = Math.floor(j / LAP_PARTS); return laps.has(lap) ? pace[lap][what] : old; });
    // They set their own sights, and the rifle stays like that
    const clicks = (old: number[][], sight: number[][]) => alone ? edit(old, (c, k) => shots[k] ? -sight[i][k] / CLICK : c) : old;
    return {
      ...draw, orders: {
        ...o, speed: ski("speed"), drain: ski("drain"), aim: ski("aim"), shoot: edit(o.shoot, (old, k) => !shots[k] ? old : alone ? ownStyle() : 0),
        clickX: clicks(o.clickX, draw.sightX), clickY: clicks(o.clickY, draw.sightY), given: edit(o.given, (old, j) => laps.has(Math.floor(j / LAP_PARTS)) ? 0 : old), alone: edit(o.alone ?? table(draw.athletes.length, shots.length, () => 0).map((r) => r.map(Boolean)), (old, k) => shots[k] ? alone : old),
      },
    };
  });
  return buildRace({ ...race.engine, draws });
}

/** A shooting the player can do: how hard it is, and what the athlete would do alone. */
export interface ShotPlan {
  event: RaceEvent;
  prone: boolean;
  pMiss: number;
  /** Where bullets land when the aim is right, in target radii: sights and wind. */
  offX: number;
  offY: number;
  wind: number;
  /** The wind the sights are set for, and how far a wind of 1 blows the bullets. */
  zeroed: number;
  drift: number;
  /** How hard they skied to get here: 0 is a steady race, from -1 (fresh) to 2 (empty). */
  strain: number;
  /** Rating for shooting speed. */
  quick: number;
  spares: number;
  /** With the player at the rifle: the part of `offX` that the sights are to blame for, and not the wind. */
  sight?: number;
  /** The wind at any time of the race, with its gusts. */
  blows: (t: number) => number;
  /** What the athlete makes of it without the player: they look after their sights and the wind themselves. */
  alone: { pMiss: number; offX: number; offY: number };
  /** Seconds for the clicks on the sights before the first shot. */
  fuss: number;
  /** For each shot of the athlete alone. */
  times: number[];
  luck: number[];
  angle: number[];
}
/** `player`: with the player at the rifle, and not the athlete. */
export function shotPlan({ events, engine }: Race, name: string, now: number, player = true): ShotPlan | null {
  const event = events.find((e) => e.fullName === name && e.checkpointType === "SHOOT" && e.tStart >= now - 1e-6);
  if (!event) return null;
  const draw = engine.draws[(event.leg ?? 1) - 1]!, i = draw.athletes.findIndex((a) => a.fullName === name), k = event.lap - 1, stage = draw.stages[k];
  const { pMiss, offX, offY, style, now: wind, zeroed, aim } = conditions(draw, engine, i, k, event.tStart, event.legs, breathOf(turnOf(events, name, event.leg), event.lap), event.nerves!, true, player), strain = clamp(3 * (aim - 1), -1, 2);
  const more = player ? OWN_DRIFT : 1, left = conditions(draw, engine, i, k, event.tStart, event.legs, breathOf(turnOf(events, name, event.leg), event.lap), event.nerves!);
  return {
    event, prone: FORMATS[draw.raceType].shoots[k] === "prone", pMiss: clamp(pMiss, 0.01, 0.95), offX: more * offX, offY: more * offY, wind, zeroed, drift: more * stage.scale * WIND_DRIFT, ...player && { sight: more * (offX - stage.scale * WIND_DRIFT * (wind - zeroed)) }, blows: (t) => gustAt(engine.wind, t),
    alone: { pMiss: clamp(left.pMiss, 0.01, 0.95), offX: left.offX, offY: left.offY }, strain, fuss: draw.orders.fuss[i][k], quick: stage.quick[i], spares: FORMATS[draw.raceType].spares,
    times: stage.times[i].map((t, shot) => shotSeconds(shot, t * STYLE_TIME[style])), luck: stage.luck[i], angle: stage.angle[i],
  };
}

/** Clicks of the sights in one push up, which goes as far as one to the side. */
export const PUSH_UP = WIND_CLICK * WIND_DRIFT / CLICK;
const CLICKS_ALONE = 0.6; // how far off they are when they zero on their own, in clicks
/** What is clicked on a rifle before the start, by somebody who gets it right to within `off` clicks. */
export function zeroClicks(engine: Engine, name: string, off = CLICKS_ALONE): { clickX: number; clickY: number } {
  const draw = engine.draws.find((d) => d?.athletes.some((a) => a.fullName === name))!, i = draw.athletes.findIndex((a) => a.fullName === name);
  const click = (sight: number[][], done: number[][]) => -sight[i][0] / CLICK - done[i][0] + normal(0, off);
  return { clickX: click(draw.sightX, draw.orders.clickX), clickY: click(draw.sightY, draw.orders.clickY) };
}

// ---- Legs --------------------------------------------------------------------

/**
 * How the aim is at race time `t` (extra misses, as a share), from what they have skied so far: it
 * builds up over the lap, and what was left of the lap before fades. Null without a shooting ahead in this turn.
 */
export function aimNow({ events }: Race, name: string, t: number): number | null {
  const shot = events.find((e) => e.fullName === name && e.checkpointType === "SHOOT" && e.tEnd > t);
  if (!shot || shot.startOffset > t) return null;
  if (shot.tStart <= t) return shot.aim;
  const { lap } = shot, own = turnOf(events, name, shot.leg), here = own.filter((e) => e.lap === lap && e.checkpointType !== "SHOOT"), skied = here.map((e) => clamp((t - e.tStart) / e.segmentSeconds, 0, 1));
  const breath = sum(here.map((e, p) => skied[p] * BREATH[p] * e.cost!.aim)), before = lap > 1 ? breathOf(own, lap - 1) * Math.max(0, 1 - sum(skied) / 2) : 0;
  // The heart goes up on the way in
  return (1 + breath + before) * (1 + HEAVY_AIM * heavy(legsAt(events, t).get(name)!)) * (1 + shot.nerves! * (last(skied) ?? 0)) - 1;
}

/** How good the day of an athlete is, see Draw.form. */
export const formToday = ({ engine }: Race, name: string): number => { for (const d of engine.draws) { const i = d?.athletes.findIndex((a) => a.fullName === name) ?? -1; if (i >= 0) return d!.form[i] || 0; } return 0; };

/** How the occasion gets to an athlete who is on the way to the range, or on it: extra misses as a share. */
export function nervesNow({ events }: Race, name: string, t: number): number {
  const at = events.findIndex((e) => e.fullName === name && e.tStart <= t && e.tEnd > t), e = events[at], next = events[at + 1];
  if (!e) return 0;
  return e.nerves ?? (e.part === LAP_PARTS && next?.fullName === name && next.nerves || 0);
}

export interface Feeling {
  legs: number;
  /** Where the legs should be now: an even line from the start of this turn to what a good race ends with. */
  target: number;
  /** Legs left at the finish after a steady race from here, on top of what a good race ends with. */
  spare: number;
}

/** An athlete's legs now, and where they should be. */
export function athleteFeeling(race: Race, name: string, t: number): Feeling {
  const ski = race.events.filter((e) => e.fullName === name && e.checkpointType !== "SHOOT");
  const now = Math.max(0, ski.findLastIndex((e) => e.tStart <= t)); // on the range: the lap before it
  const turn = ski.map((e) => e.leg ?? 1), draw = race.engine.draws[turn[now] - 1]!, i = draw.athletes.findIndex((a) => a.fullName === name);
  const spend = (parts: number) => draw.legsUsed[i] * parts / (LAP_PARTS * draw.legsOver);
  const legs = legsAt(race.events, t).get(name)!;
  // Quarter laps of this turn, so far and in all, and of the turns that follow
  const here = ski.filter((_, j) => turn[j] === turn[now]), later = [...new Set(turn.slice(now).filter((x) => x !== turn[now]))].map((x) => count(turn, (y) => y === x));
  const skied = sum(here.map((e) => clamp((t - e.tStart) / e.segmentSeconds, 0, 1)));
  /** Legs at the finish with this much left after the turn, at `use` for every quarter lap. */
  const atFinish = (after: number, use: number) => later.reduce((l, parts) => BREAK_BETWEEN(l) - use * parts, after);
  const left = atFinish(legs - spend(here.length - skied), spend(1));
  // The even use that ends with LEGS_KEEP; the same for everyone who starts equally fresh
  const start = here[0].legsFrom, unused = atFinish(start, 0), use = Math.max(0, unused - LEGS_KEEP) / (unused - atFinish(start - here.length, 1));
  return { legs, target: start - use * skied, spare: left - LEGS_KEEP };
}
