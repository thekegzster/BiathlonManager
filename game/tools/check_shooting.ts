// Lets players that react like people shoot and sprint at every level, and compares them with what
// the athletes do alone. With --set it looks for the sway at which they hit almost as often.
//   deno run -A tools/check_shooting.ts [--set] [level]
import { athletes } from "../src/core/data.ts";
import { normal, setSeed } from "../src/core/rng.ts";
import { mean, sum } from "../src/core/util.ts";
import { aloneShot, ARROW, arrowsFor, bullet, canLunge, gained, glide, goAll, inGusts, isHit, type Level, LEVEL_KEYS, LEVELS, newSprint, offAt, type Point, SPRINT_SEC, stroke, strokeAt, strokeZones, swayAt, takeRifle } from "../src/race/aiming.ts";
import { orderAthlete, ownSights, runRace, type ShotPlan, shotPlan, zeroClicks } from "../src/race/simulate.ts";

/** Seconds until they react, how fast they correct, how much their hand shakes, how close is good enough. */
const HANDS: Record<Level, { delay: number; pull: number; shake: number; calm: number }> = {
  beginner: { delay: 0.34, pull: 2.6, shake: 0.5, calm: 0.42 }, amateur: { delay: 0.28, pull: 3.6, shake: 0.38, calm: 0.34 },
  advanced: { delay: 0.23, pull: 4.8, shake: 0.28, calm: 0.28 }, professional: { delay: 0.19, pull: 6, shake: 0.2, calm: 0.22 },
};
const DT = 1 / 60;
const ONLY = Deno.args.find((a) => a in LEVELS) as Level | undefined, SHOWN = ONLY ? [ONLY] : LEVEL_KEYS;

/** `every`: seconds between shots, looking right or not. */
function shootFive(plan: ShotPlan, level: Level, every?: number, into?: number): { hits: number; seconds: number } {
  const rifle = takeRifle(plan, LEVELS[level]), hand = HANDS[level], hold: Point = { x: 0, y: 0 }, seen: Point[] = [];
  // `into`: how much of what pushes the shots they aim against; usually what the arrows say
  let t = 0, since = 0, hits = 0, shot = 0;
  while (shot < 5) {
    t += DT; since += DT;
    const s = swayAt(rifle, t, since), at = { x: hold.x + s.x, y: hold.y + s.y }, blows = plan.blows(plan.event.tStart + 12 + t);
    const push = offAt(plan, LEVELS[level], blows).x, lean = into === undefined ? ARROW * arrowsFor(push) : into * push;
    seen.push({ x: at.x + lean, y: at.y });
    const saw = seen[Math.max(0, seen.length - 1 - Math.round(hand.delay / DT))];
    hold.x += (-saw.x * hand.pull + normal(0, hand.shake) * 4 * rifle.size) * DT;
    hold.y += (-saw.y * hand.pull + normal(0, hand.shake) * 4 * rifle.size) * DT;
    // They fire when it looks right, and get impatient
    const good = rifle.size * (hand.calm * 4) * (0.4 + 0.45 * since / rifle.rhythm);
    if (every ? since >= every : since > Math.max(0.9, 0.75 * rifle.rhythm) && Math.hypot(saw.x, saw.y) < good) {
      if (isHit(bullet(rifle, shot, at, blows))) hits++;
      shot++;
      since = 0;
    }
  }
  return { hits, seconds: t };
}

function plans(n: number, order: string | null): ShotPlan[] {
  const out: ShotPlan[] = [];
  for (let i = 0; out.length < n; i++) {
    const gender = i % 2 ? "M" : "W", nation = ["NOR", "FRA", "EST", "USA", "CZE", "BUL", "LTU"][i % 7], field = athletes.filter((a) => a.gender === gender && a.nation === nation);
    let race = runRace(field, "IN", field.map((a, j) => ({ fullName: a.fullName, nation: a.nation, order: j + 1 })) as never, { coached: nation });
    for (const a of field) {
      // Zeroed on their own, or about as well by the player
      race = orderAthlete(race, a.fullName, zeroClicks(race.engine, a.fullName), 0);
      for (let lap = 1; lap <= 4; lap++) {
        const e = race.events.find((e) => e.fullName === a.fullName && e.lap === lap)!;
        if (order) race = orderAthlete(race, a.fullName, { tactic: order }, e.tStart + 0.01);
        // The sights stay as they were before the start
        const p = shotPlan(ownSights(race, a.fullName, undefined, lap), a.fullName, e.tStart)!;
        out.push(inGusts(p, mean(Array.from({ length: 24 }, (_, i) => p.blows(p.event.tStart - 40 * i / 23)))));
      }
    }
  }
  return out;
}
const rate = (all: ShotPlan[], level: Level) => mean(all.map((p) => shootFive(p, level).hits)) / 5;
const alone = (all: ShotPlan[]) => mean(all.map((p) => sum(p.luck.slice(0, 5).map((_, i) => isHit(aloneShot({ ...p, ...p.alone }, i)) ? 1 : 0)))) / 5;
const percent = (x: number) => `${(100 * x).toFixed(1)}%`;

setSeed(7);
const usual = plans(1400, null), aim = alone(usual);
if (Deno.args.includes("--set")) {
  for (const level of SHOWN) {
    let low = 0.1, high = 5;
    for (let i = 0; i < 9; i++) {
      LEVELS[level].sway = Math.sqrt(low * high);
      if (rate(usual, level) > aim) low = LEVELS[level].sway; else high = LEVELS[level].sway;
    }
    console.log(level, "sway", Math.sqrt(low * high).toFixed(2));
    LEVELS[level].sway = Math.sqrt(low * high);
  }
}
const sorted = [...usual].sort((a, b) => a.pMiss - b.pMiss), third = Math.floor(sorted.length / 3), groups = { good: sorted.slice(0, third), middle: sorted.slice(third, 2 * third), weak: sorted.slice(2 * third) };
const hard = plans(700, "Push"), easy = plans(700, "Save");
const line = (name: string, f: (all: ShotPlan[]) => number) => console.log(name.padEnd(14), "all", percent(f(usual)), " good", percent(f(groups.good)), " middle", percent(f(groups.middle)), " weak", percent(f(groups.weak)), " pushed", percent(f(hard)), " saved", percent(f(easy)));
line("alone", alone);
for (const level of SHOWN) {
  line(level, (all) => rate(all, level));
  // The wrong hands: what a level is like for others
  console.log("   ", LEVEL_KEYS.map((hands) => { const own = HANDS[level]; HANDS[level] = HANDS[hands]; const r = rate(usual.slice(0, 500), level); HANDS[level] = own; return `${hands} hands ${percent(r)}`; }).join("  "), " five shots in", mean(usual.slice(0, 300).map((p) => shootFive(p, level).seconds)).toFixed(1), "s, athletes", mean(usual.slice(0, 300).map((p) => sum(p.times.slice(1, 5)) * 1.25)).toFixed(1), "s");
}

// In every wind they should hit about as often as the athletes do
for (const level of SHOWN) console.log("by wind".padEnd(14), level.padEnd(13), [0, 0.2, 0.4, 0.6, 0.8].map((from) => { const all = usual.filter((p) => Math.abs(p.wind) >= from && Math.abs(p.wind) < from + 0.2 + (from === 0.8 ? 1 : 0)); return `from ${from}: ${percent(rate(all, level))} alone ${percent(alone(all))}`; }).join("  "));

// Aiming to the other side of where the wind and the sights push the shots
for (const level of SHOWN) console.log("aim into it".padEnd(14), level.padEnd(13), [["not at all", 0], ["half", 0.5], ["mostly", 0.8], ["exactly", 1]].map(([word, x]) => `${word} ${percent(mean(usual.map((p) => shootFive(p, level, undefined, +x).hits)) / 5)}`).join("  "));

// What shooting speed is worth to a player in a hurry
for (const [name, from, to] of [["slow (up to 55)", 0, 55], ["usual (65-78)", 65, 78], ["fast (from 90)", 90, 100]] as const) {
  // As accurate as each other, so that only the speed differs
  const all = usual.filter((p) => p.quick >= from && p.quick <= to).slice(0, 300).map((p) => ({ ...p, pMiss: 0.18 }));
  for (const level of SHOWN) console.log(name.padEnd(16), level.padEnd(13), "hits with a shot every", [1.4, 2, 3, 4.5, 6].map((s) => `${s} s: ${percent(mean(all.map((p) => shootFive(p, level, s).hits)) / 5)}`).join("  "), " in their own time", percent(rate(all, level)), "in", mean(all.map((p) => shootFive(p, level).seconds)).toFixed(1), "s");
}

// ---- The sprint --------------------------------------------------------------

const timing: Record<Level, number> = { beginner: 0.11, amateur: 0.085, advanced: 0.06, professional: 0.042 };
/** `brave`: share of strokes they try to make powerful. `kick`: seconds before the line. */
function race(level: Level, legs: number, brave: number, kick: number, sheltered = false): number {
  const s = newSprint(SPRINT_SEC, legs, LEVELS[level]), lungeAt = 0.3 + normal(0, 1.6 * timing[level]);
  let side: "left" | "right" = "left", goal = 1;
  while (!glide(s, DT)) {
    if (!s.kicked && s.left <= kick) goAll(s);
    if (s.left <= lungeAt && canLunge(s)) goAll(s);
    if (strokeAt(s) < goal || s.lunge !== null) continue;
    stroke(s, side, sheltered && !s.kicked);
    side = side === "left" ? "right" : "left";
    const z = strokeZones(s), fast = s.power > 0.1 && Math.random() < brave;
    goal = (fast ? (z.fast + z.steady) / 2 : (z.steady + z.late) / 2) + normal(0, timing[level]);
  }
  return gained(s);
}
for (const level of LEVEL_KEYS) {
  const show = (legs: number, brave: number, kick: number, sheltered = false) => mean(Array.from({ length: 300 }, () => race(level, legs, brave, kick, sheltered))).toFixed(2).padStart(5);
  console.log("sprint", level.padEnd(13), "seconds gained: no kick", show(0.35, 0.2, 0), ...[4, 7, 10, 14, 20].map((k) => ` kick at ${k}: ${show(0.35, 0.2, k)}`), " all power", show(0.35, 1, 8), " empty legs", show(0.05, 0.2, 7), " fresh legs", show(0.7, 0.2, 10), " sheltered", show(0.35, 0.2, 10, true));
}
