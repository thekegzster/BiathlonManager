// Works out the races of races.R again and compares everything:
//   deno run -A game/tools/compare/races.ts <files>
import { moveStory, othersAround, paceGap, skiOptions } from "../../src/race/coaching.ts";
import * as live from "../../src/race/live.ts";
import { computeResults } from "../../src/race/results.ts";
import { athleteFeeling, buildRace, type Engine, legsAt, orderAthlete, type Race, zeroShots } from "../../src/race/simulate.ts";
import { difference, total } from "./compare.ts";

// deno-lint-ignore no-explicit-any
type Any = any;
const list = (x: Any): Any[] => Array.isArray(x) ? x : x === undefined || x === null ? [] : [x];
/** Column by column (as R stores athletes) to line by line. */
const lines = (d: Any): Any[] => list(d.fullName).map((fullName: string, i: number) => ({ fullName, nation: list(d.nation)[i], gender: list(d.gender)[i] }));

function readEngine(r: Any): Engine {
  return {
    wind: r.wind, snow: r.snow && list(r.snow).length ? r.snow : null, firstWins: r.first_wins, offsets: r.offsets,
    draws: r.draws.map((d: Any) => ({
      raceType: d.race_type, laps: d.laps, legsOver: d.legs_over, athletes: lines(d.athletes), lapSec: d.lap_sec, legsUsed: list(d.legs_used), mine: list(d.mine),
      stages: d.stages.map((s: Any) => ({ pHit: list(s.p_hit), times: s.times, luck: s.luck, angle: s.angle, scale: s.scale })),
      orders: { ...d.orders, clickX: d.orders.click_x, clickY: d.orders.click_y },
      sightX: d.sight_x, sightY: d.sight_y, zeroLuck: d.zero_luck, zeroTurn: d.zero_turn, luck: d.luck,
    })),
  };
}

let failed = 0;
for (const file of Deno.args) {
  const r = JSON.parse(Deno.readTextFileSync(file)), problems: string[] = [];
  const check = (what: string, there: Any, here: Any) => { const d = difference(there, here, what); if (d) problems.push(d); };
  const { type, nation } = r, pursuit = type === "PU";
  let race: Race = buildRace(readEngine(r.engine));

  r.steps.forEach((s: Any, step: number) => {
    if (step > 0) {
      const { name, now, order } = r.orders[step - 1];
      race = orderAthlete(race, name, { tactic: order.tactic, target: order.target ?? undefined, shoot: order.shoot, clickX: order.click_x, clickY: order.click_y }, now);
    }
    const { events, engine } = race, at = (what: string) => `step ${step} ${what}`;
    check(at("events"), s.events, events);
    if (!s.results) return;
    const own = nation as string, wins = engine.firstWins, shoots = live.shootings(events, wins), leaders = live.leadersShooting(shoots, own, wins), runs = live.finishRuns(events, own, wins);
    const byKey = (x: Any[]) => [...x].sort((a, b) => a.key < b.key ? -1 : 1), byTime = (x: Any[]) => [...x].sort((a, b) => a.from - b.from || a.to - b.to);
    check(at("results"), s.results, computeResults(race, type, pursuit));
    check(at("calls"), byKey(list(s.calls)), byKey(live.coachCalls(race, own)));
    const story = (x: Any[]) => [...x].sort((a, b) => a.t - b.t || (a.name < b.name ? -1 : 1));
    // Since the move the feed tells more in races against the clock
    if (wins) check(at("story"), story(list(s.story)), story(live.raceStory(events, own, list(s.rivals), wins)));
    check(at("told"), s.told, moveStory(race, own));
    check(at("mats"), s.mats, shoots.map((x) => x.mat));
    check(at("leaders"), byTime(list(s.leaders)), byTime(leaders));
    // In R everyone came to the line at the same speed by mistake
    check(at("runs"), s.runs.map(({ speed: _, ...run }: Any) => run), runs);
    check(at("names"), s.names, [...new Set(events.map((e) => e.checkpointIndex))].sort((a, b) => a - b).map((k) => live.checkpointName(events, k)));
    for (const z of list(s.zero)) check(at(`zero ${z.name}`), { x: z.x, y: z.y, hits: z.hits }, zeroShots(engine, z.name));

    for (const m of s.at) {
      const t = m.t as number, here = (what: string) => `${at(what)} (t = ${t.toFixed(0)})`, places = live.livePlaces(events, t), focus = live.focusCheckpoint(events, own, wins, t);
      check(here("live"), m.live, places);
      const byName = (x: Any[]) => [...x].sort((a, b) => a.fullName < b.fullName ? -1 : 1);
      check(here("latest"), byName(list(m.latest)), byName(live.latestPlaces(events, [...new Set(events.filter((e) => e.nation === own).map((e) => e.fullName))], t)));
      check(here("focus"), m.focus, focus);
      check(here("board"), m.board, live.leaderboardAt(events, focus.k, t).map((b) => ({ id: b.id, label: b.label, raceTime: b.raceTime, missesCp: b.misses, missesTotal: b.total })));
      check(here("speed"), m.speed, live.autoSpeed(events, shoots, own, leaders, t));
      check(here("watch"), m.watch, live.autoSpeed(events, shoots, own, leaders, t, runs));
      check(here("course"), m.course, live.coursePositions(events, t));
      check(here("follow"), m.follow, live.rivalsToFollow(events, own, list(s.rivals), wins, t));
      const range = live.rangeNow(shoots, t);
      check(here("range"), m.range, range.map((x) => ({ fullName: x.shoot.fullName, fired: x.fired, place: x.place })));
      const words: Any = { hit: "TRUE", miss: "FALSE" };
      check(here("targets"), m.targets, range.map((x) => live.targetStates(x.shoot, t).map((w) => words[w] ?? w)));
      check(here("finish"), m.finish, live.finishBoard(events, t, own));
      check(here("legs"), m.legs, Object.fromEntries(legsAt(events, t)));
      check(here("status"), byName(m.status), byName(live.statusAt(race, t)));
      if (m.margin) check(here("margin"), m.margin, list(s.rivals).map((x: string) => { const y = live.lapMargin(events, places, x, t); return Number.isFinite(y) ? y : -1; }));
      for (const o of list(m.own)) {
        const feels = athleteFeeling(race, o.name, t), who = (what: string) => here(`${what} ${o.name}`);
        // Since the move the legs have a target, and the words follow it
        check(who("feels"), [o.feels.legs, o.feels.spare], [feels.legs, feels.spare]);
        check(who("around"), o.around, othersAround(events, o.name, t, wins));
        check(who("gap"), o.gap, paceGap(events, o.name, o.who, t));
        (["pace", "moment", "caught", "strain", "chase"] as const).forEach((kind, i) => check(who(`options ${kind}`), o.options[i], skiOptions(events, o.name, t, wins, kind, o.who, feels.spare)));
      }
    }
  });
  console.log(`${problems.length ? "FAIL" : "ok  "} ${file.split(/[\\/]/).pop()} (${r.orders.length} orders)`);
  for (const p of problems.slice(0, 6)) console.log("     ", p);
  failed += problems.length ? 1 : 0;
}
console.log(`${total()} values compared`);
if (failed) Deno.exit(1);
