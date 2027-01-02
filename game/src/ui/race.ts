// The live race: the clock, the map, the coaching calls, the standings and the results.
import { PLAIN, SOFT_SLOW } from "../race/terrain.ts";
import { raceKey } from "../career/calendar.ts";
import { asItStands, onCourseFor, type Stands } from "../career/as_it_stands.ts";
import { chaseLines, liveTable, stakes } from "../career/chase.ts";
import { recordRace } from "../career/career_race.ts";
import { lastTimers } from "../career/farewell.ts";
import { coachClicks, jobCoach, runsJob } from "../career/coach_jobs.ts";
import { storeSummerRace } from "../career/summer.ts";
import { countryName } from "../core/data.ts";
import type { Gender, RaceType } from "../core/types.ts";
import { clamp, formatHMS, formatMS, formatTenths, groupBy, ordinal, range, round, sortBy, sum, surname, unique } from "../core/util.ts";
import { aimWord, type Choice, othersAround, type Situation, situation, stillWith, worthAsking } from "../race/coaching.ts";
import { type BigMoment, nextMoment } from "../race/big_moments.ts";
import { briefing } from "../race/briefing.ts";
import { CLIMB_ON_MAP } from "../race/climb.ts";
import { FORMATS, raceTitle } from "../race/formats.ts";
import { type Call, CALL_LEAD, aimedAt, autoSpeed, checkpointName, coursePositions, type FinishBoard, finishBoard, focusCheckpoint, hangTime, lapMargin, latestPlaces, leaderboardAt, livePlaces, MATS, nextStop, type OnRange, type Place, rangeNow, rivalsToFollow, RANGE_AT, statusAt, targetStates } from "../race/live.ts";
import { lappedBy } from "../race/lapping.ts";
import { legsWord } from "../race/legs.ts";
import { computeResults, type Result, type SoloResult, spares, sprintTop60 } from "../race/results.ts";
import { aimNow, athleteFeeling, CLICK, formToday, LAP_PARTS, leaveAlone, nervesNow, type Order, orderAthlete, OWN_DRIFT, ownSights, PUSH_UP, type RaceEvent, shotPlan, STYLES, WIND_CLICK, zeroClicks } from "../race/simulate.ts";
import { aheadAt, type Goal, type Pace as Chased, paceFor, usualGoal } from "../race/pace.ts";
import { pursuitRoster } from "../race/startlists.ts";
import { coursePath, venue } from "../race/venues.ts";
import { snowAt, snowSlow, snowWord } from "../race/weather.ts";
import { shownWind, WIND_STEP, windAt, windBetween, windLevel } from "../race/wind.ts";
import { addScreen, afterRender, app, career, dialog, go, notify, on, press, render } from "./app.ts";
import { athletePanel } from "./athlete.ts";
import { LEVELS, offAt, sigma } from "../race/aiming.ts";
import { normal } from "../core/rng.ts";
import { downAt } from "./trackside/paths.ts";
import { courseOf } from "./trackside/course.ts";
import { briefingScreen } from "./briefing.ts";
import { climbYourself, hillOf } from "./climb_scene.ts";
import { cls, type Html, html } from "./html.ts";
import { farewellCard } from "./farewell.ts";
import { button, DOTS, fitName, flag, headshot, nervesStyle, nervesWord, snowSign, spareRounds, sparesLeft, table, target, windFlag } from "./parts.ts";
import { atHome, bibs, chasesHere, type Clicks, crowded, derived, findAthlete, firstWins, globeFoe, hostCountry, stakeHere, inSummer, isPursuit, isQuick, isTeam, newRace, racing, rivalHere, now, startRace, PACE_WORDS, type Pace } from "./race_state.ts";
import { finishOf } from "./practice.ts";
import { noteCareerShots, noteShots } from "./record.ts";
import { type About, CLICK_TAKES, shootYourself } from "./range_scene.ts";
import { atTheScope } from "./scope_scene.ts";
import { peekDot } from "./peek.ts";
import { closeTeams, resultsScreen } from "./results.ts";
import { courseMap, finishScreen, rangeScreen, TICK_MS, updateLine, updateMap } from "./scenes.ts";
import { duel } from "./rivals.ts";
import { settings, settingsButton } from "./settings.ts";
import { flagFile } from "./theme.ts";
import { quick, setupTab } from "./setup.ts";
import { groupAt, paper, SHEET, sightPad, WAYS, type Way } from "./sight_pad.ts";
import { zeroYourself } from "./zero_scene.ts";
import { zeroMat, zeroView } from "./zero_view.ts";
import { play } from "./sound.ts";
import { sprintYourself } from "./sprint_scene.ts";
import { stageOpen } from "./stage.ts";
import { aheadOf, chasedBy, filmClock, filmGlimpse, inPicture, type Photo, photoOn, photoTold, type Scene, seenPlace, type StagePlace, stopFilm, tagPlace, tracksideWorks, updateTrackside } from "./trackside/view.ts";
import { flowers, replay } from "./replay.ts";
import { dayHere, placeHere } from "./places.ts";
import { decides } from "../race/deciding.ts";
import { type TurningPoint, turningPoint } from "../race/turning_point.ts";
import { crowdShots, crowdWatches, type HomeRace } from "../race/home_crowd.ts";

const events = () => now.race!.events;
const isOver = () => now.time >= derived().end;
const isProne = (e: { checkpointLabel: string }) => e.checkpointLabel.includes("prone");

// ---- Playback ----------------------------------------------------------------

setInterval(() => {
  if (!now.running || !now.race || stageOpen()) return;
  // The race waits until they are on the mat, or until the camera at the line has told two of them apart
  if (coming?.isConnected) return;
  if (photoOn()) {
    // What the standings have kept back
    const out = !levelNow();
    if (out !== told) render();
    told = out;
    return;
  }
  stopComing();
  const d = derived(), big = now.moments?.at;
  const last = d.end + (!big && !now.over && tracksideWorks() && d.ownEnd > d.end - GLIDE_SEC ? GLIDE_SEC : 0);
  let stop = last;
  if (big) {
    now.pace = 1;
    stop = overAt(big);
  } else if (now.time >= d.end - 0.01) now.pace = 1;
  else if (now.speed === "auto") {
    const auto = autoSpeed(d.watched.events, d.watched.shoots, now.nation, d.slowFor, now.time, now.over === "finish" ? d.runs : undefined, !now.over && FORMATS[now.race.engine.draws[0]!.raceType].penalty <= 30);
    // They all go one after the other in a pursuit: worth seeing
    const starts = now.follow ? 0 : startsUntil();
    now.pace = now.time < starts ? Math.min(START_PACE, auto.speed) : auto.speed;
    stop = Math.min(stop, auto.until, now.time < starts ? starts : Infinity);
  } else now.pace = now.speed;
  // Nobody has to wait for the last ones home once everybody they care about is in
  if (!big && now.speed !== 1 && now.over !== "finish" && d.ownEnd > 0 && now.time >= d.ownEnd + 1 && now.time < d.end - 0.01) {
    if (homeAt?.race !== now.race) homeAt = { race: now.race, at: performance.now(), pace: 0 };
    // First they are seen to cross the line
    if (!homeAt.pace && (lineClock() >= d.ownEnd + 1 || performance.now() - homeAt.at > 1000 * SEEN_SEC)) homeAt.pace = Math.max(15, (d.end - now.time) / HOME_SEC);
    now.pace = homeAt.pace || 4;
    stop = last;
  }
  // Almost together over the line, or somebody's last metres: that is seen as it is
  const tight = photoDue(), [slow, until] = sortBy([...tight && now.time < tight.at + 0.9 ? [[tight.at - PHOTO_FROM, tight.at + 0.9]] : [], ...lastMetres()], ([from]) => from)[0] ?? [Infinity, 0];
  if (now.speed === "auto" && !big && now.time < until) {
    if (now.time >= slow - 0.01) now.pace = 1;
    else stop = Math.min(stop, slow);
  }
  // Before the player takes the rifle or the scope they are seen coming in and settling on the mat, at their real speed
  const [first] = arriving(), filmFrom = first && seenFrom(first);
  const film = !!first && now.time >= filmFrom - 0.01, key = film ? `${first.fullName} ${first.checkpointIndex}` : "";
  // The player was busy with somebody else when they came in: then it is shown from the beginning
  const late = film && !big && now.time > filmFrom + LATE_SEC && !(filmed?.key === key && filmed.race === now.race!.engine.wind);
  if (film && !late) filmed = { key, race: now.race!.engine.wind };
  if (film) now.pace = 1;
  let then = Math.min(stop, first && !film ? filmFrom : Infinity, now.time + TICK_MS / 1000 * now.pace);
  // The race waits for the player at a coaching call
  // An answer can change who meets on the hill, but nobody goes back down for it
  const open = () => big ? null : nextStop(derived().calls.filter((c) => !now.answered.has(c.key) && (c.kind !== "sprint" || settings.sprint) && (c.kind !== "climb" || (settings.climb && c.at > now.time - 1 && !now.climbed.has(c.slot!)))));
  let due = open();
  while (due && due.at <= then && (due = { ...due, calls: goOn(due.calls, due.at) }) && !due.calls.length) due = open();
  if (due && due.at <= then) {
    then = Math.max(now.time, due.at);
    now.running = false;
    now.calls = due.calls;
    for (const c of due.calls) if (c.slot) now.climbed.add(c.slot);
    play("call");
  }
  if (first && (late || settledAt(first) <= then) && (!due || due.at > settledAt(first))) {
    const shoot = now.taken.has(first.fullName) ? atTheMat : watchTheirs;
    return tracksideWorks() && !(came.key === key && came.race === now.race!.engine.wind) && (late || now.time >= settledAt(first)) ? comeIn(first, key) : shoot(first);
  }
  // The climb or the sprint it is about
  if (big && big.kind !== "shoot" && !now.moments!.played && settings[big.kind] && then >= big.at) {
    now.time = big.at;
    now.moments!.played = true;
    render();
    return (big.kind === "climb" ? upTheHill : toTheLine)(big.name);
  }
  hear(now.time, then);
  now.time = then;
  if (big && then >= stop) onToTheNext();
  else if (now.time >= last) finish();
  render();
}, TICK_MS);
const START_PACE = 2, STARTS_SEEN = 40;
/** Until when the start of a pursuit is on: the 40th has gone, and the last of the player's athletes. */
function startsUntil(): number {
  if (!isPursuit() || now.moments) return 0;
  const starts = sortBy([...new Map(events().map((e) => [e.fullName, e])).values()], (e) => e.startOffset), own = starts.filter((e) => e.nation === now.nation).at(-1);
  return Math.max(starts[Math.min(STARTS_SEEN, starts.length) - 1]?.startOffset ?? 0, own?.startOffset ?? 0) + 5;
}
const HOME_SEC = 5, SEEN_SEC = 12; // for the rest of the field; at most until the last of the player's is seen at the line
let homeAt: { race: unknown; at: number; pace: number } | null = null;
const GLIDE_SEC = 3.6; // of watching the last one let it run after the line

const COMING_SEC = 8, ON_MAT_SEC = 2.4; // of watching them ski in before they are down; and on the mat before the shooting starts
const LATE_SEC = 1.5;
/** Whose arrival is being watched, or was last. */
let filmed: { key: string; race: unknown } | null = null;
/** When they are down on their mat, or stand on it. */
const downOf = (e: RaceEvent): number => {
  const { venue, km } = placeAt(e.tStart), mat = derived().shoots.find((s) => s.fullName === e.fullName && s.startOffset === e.startOffset && s.checkpointIndex === e.checkpointIndex)?.mat;
  return downAt(e, mat ?? MATS, courseOf(venue, km));
};
/** From when they are seen coming to the range. */
const seenFrom = (e: RaceEvent): number => downOf(e) - COMING_SEC;
/** When the player takes over: soon after that, however long their first shot takes. */
const settledAt = (e: RaceEvent) => downOf(e) + ON_MAT_SEC;
/** The shootings the player does or watches next, the first one in front. */
const arriving = (): RaceEvent[] => {
  const scope = now.moments ? 0 : now.scope.size;
  return now.taken.size || scope ? sortBy(events().filter((e) => now.taken.has(e.fullName) ? now.taken.get(e.fullName) === e.checkpointIndex : scope > 0 && now.scope.has(e.fullName) && e.checkpointType === "SHOOT" && !e.lapped && settledAt(e) > now.time && byThemselves(e.fullName)), settledAt) : [];
};
/** Where somebody is seen coming in who did so while the player shot for somebody else, and who that was last. */
let coming: HTMLElement | null = null, came = { key: "", race: null as unknown };
const trackBox = () => document.getElementById(now.over ? "post_view" : "trackside");
function comeIn(e: RaceEvent, key: string): void {
  const down = downOf(e), box = trackBox();
  came = { key, race: now.race!.engine.wind };
  if (!box) return;
  coming = box;
  filmGlimpse(box, sceneAt, { name: e.fullName, from: down - COMING_SEC, turn: down - 1.5, to: settledAt(e) + 0.2, first: "front", second: "mat", held: () => !now.running }, stopComing);
  render();
}
function stopComing(): void {
  if (!coming) return;
  coming = null;
  stopFilm();
}
const PHOTO_GAP = 0.1, PHOTO_FROM = 7; // seconds
let close: { race: unknown; photo: Photo | null } | null = null;
/** Two who come home so close together that only the camera can tell: the player's athletes, or for a place on the podium. */
function photoDue(): Photo | null {
  if (close?.race !== now.race) {
    const ends = Math.max(...events().map((e) => e.checkpointIndex)), home = firstWins() ? sortBy(events().filter((e) => e.isFinish && e.checkpointIndex === ends && !e.lapped), (e) => e.raceTime) : [];
    const pairs = home.slice(1).map((b, i) => ({ a: home[i], b, place: i + 1, own: [home[i], b].some((e) => e.nation === now.nation) })).filter(({ a, b, place, own }) => b.raceTime - a.raceTime <= PHOTO_GAP && (own || place <= 3));
    const [p] = sortBy(pairs, (p) => p.own ? 0 : 1, (p) => p.place);
    close = { race: now.race, photo: p ? { at: p.a.tEnd, gap: p.b.raceTime - p.a.raceTime, race: now.race!.engine.wind, pair: [p.a, p.b].map((e, i) => ({ name: e.fullName, nation: e.nation, place: p.place + i })) } : null };
  }
  return close.photo;
}
/** The two nobody can tell apart yet: until the picture is out they are level everywhere. */
function levelNow(): Photo["pair"] | null {
  const p = photoDue();
  return p && tracksideWorks() && now.pace <= 2 && now.time > p.at - 2 && now.time < p.at + 3 && !photoTold(p.race) ? p.pair : null;
}
let told = true;
/** Who races for the last time in this one, and who waits for them. Whoever can still make it into the next race of the weekend does not. */
let byes: { race: unknown; all: NonNullable<Scene["byes"]> } | null = null;
function lastRaces(): NonNullable<Scene["byes"]> {
  if (!now.career || inSummer() || !now.race) return [];
  if (byes?.race !== now.race) {
    const ends = Math.max(...events().map((e) => e.checkpointIndex)), home = sortBy(events().filter((e) => e.isFinish && e.checkpointIndex === ends && !e.lapped), (e) => e.raceTime), st = career();
    const all = lastTimers(st, now.career, home.map((e) => e.fullName)).flatMap((name) => {
      const e = home.find((x) => x.fullName === name);
      if (!e) return [];
      // Teammates who aren't out there any more, or never were today; the best known ones first
      const busy = new Set(events().filter((x) => x.nation === e.nation && x.tEnd > e.tEnd - 25).map((x) => x.fullName));
      const friends = sortBy(st.world.athletes.filter((a) => a.nation === e.nation && a.fullName !== name && !busy.has(a.fullName)), (a) => a.gender === e.gender ? 0 : 1, (a) => -a.overall_rating).slice(0, 5);
      return [{ name, friends: friends.map((a) => ({ name: a.fullName, nation: a.nation, woman: a.gender === "W" })) }];
    });
    byes = { race: now.race, all };
  }
  return byes.all;
}
const homeOf = (name: string) => events().findLast((e) => e.fullName === name && e.isFinish);
/** From when to when the player's athletes come home for the last time. */
function lastMetres(): [number, number][] {
  return lastRaces().flatMap(({ name }) => { const e = homeOf(name); return e?.nation === now.nation && e.tEnd + 6 > now.time ? [[e.tEnd - 16, e.tEnd + 6] as [number, number]] : []; });
}
/** Their career, once they are seen over the line. */
const goodbye = { name: "", at: 0, race: null as unknown }, GOODBYE_SEC = 9;
function byeCard(): Html | false {
  const all = lastRaces(), t = seenTime(), wind = now.race!.engine.wind, home = all.map(({ name }) => ({ name, e: homeOf(name)! })).filter(({ e }) => t >= e.tEnd + 2.4 && t < e.tEnd + 60);
  const [one] = sortBy(home, ({ e }) => -e.tEnd);
  if (one && (goodbye.name !== one.name || goodbye.race !== wind) && (one.e.nation === now.nation || inPicture() === one.name || performance.now() - goodbye.at > 1000 * GOODBYE_SEC)) Object.assign(goodbye, { name: one.name, at: performance.now(), race: wind });
  if (goodbye.race !== wind || performance.now() - goodbye.at > 1000 * GOODBYE_SEC || photoOn()) return false;
  const rank = now.career!.series === "World Cup" ? results().find((r) => "fullName" in r && r.fullName === goodbye.name)?.rank : undefined, card = farewellCard(career(), goodbye.name, rank);
  return card && html`<div class="watch__bye">${card}</div>`;
}
const homeRace = (): HomeRace => ({ events: events(), shoots: derived().shoots, country: hostCountry(), rating: (name) => findAthlete(name)?.overall_rating ?? 0 });
let called = 0; // when the crowd last reacted
/** The crowd at a shot; one call at a time. */
function react(hit: boolean): void {
  if (performance.now() - called < 700) return;
  called = performance.now();
  play(hit ? "roar" : "groan", placeHere().loud ? 0.85 : 0.6);
}
/** What there is to hear of the player's athletes, from a distance. Shots and the crowd only when the race runs at its real speed. */
function hear(from: number, to: number): void {
  // The home crowd, for whoever watches the range: all of it, or the targets of their own athletes
  const watching = (t: number) => now.over === "range" || (now.over !== "finish" && derived().watched.shoots.some((s) => s.nation === now.nation && s.tStart <= t && t <= s.shootEnd + 0.01));
  const real = now.pace === 1, soon = (at: number, f: () => void) => { const due = performance.now() + 1000 * (at - from); setTimeout(() => { if (performance.now() < due + 300) f(); }, 1000 * (at - from)); };
  if (real) for (const { at, hit } of crowdShots(homeRace(), from, to)) if (watching(at)) soon(at, () => react(hit));
  // Somebody's last way home: they don't stop any more
  if (real && crowded()) for (const { name } of lastRaces()) { const e = homeOf(name); if (e && to > e.tEnd - 26 && from < e.tEnd + 4 && performance.now() - called > 2300) { called = performance.now(); play("roar", 0.4 + 0.5 * clamp(1 - (e.tEnd - to) / 26, 0, 1)); } }
  const mine = events().filter((e) => e.nation === now.nation && e.tEnd > from && e.tStart <= to), ends = Math.max(...events().map((e) => e.checkpointIndex));
  for (const e of mine) {
    if (e.checkpointType === "SHOOT" && real && !now.auto.has(e.fullName)) {
      let at = e.tStart;
      e.shotTimes!.forEach((s, i) => {
        at += s;
        if (at <= from || at > to) return;
        soon(at, () => { play("shot", 0.12); play(e.shotHits![i] ? "hit" : "miss", 0.35); });
      });
    }
  }
  // At the line it rings when they are seen to cross it
  const seen = seenTime(), rung = Math.min(bellsTo, seen);
  bellsTo = seen;
  for (const e of events().filter((e) => e.nation === now.nation && e.isFinish && e.checkpointIndex === ends && e.tEnd > rung && e.tEnd <= seen)) {
    play("bells");
    if (crowded()) play("cheer", events().filter((x) => x.checkpointIndex === ends && x.tEnd <= e.tEnd && x.raceTime < e.raceTime).length < 3 || atHome() ? 0.4 : 0.15);
  }
}
let bellsTo = 0;
/** The mat they shoot from and, where the first across the line wins, who else is there: on the mats next to it, and on each side the one to watch. */
function matOf(own: RaceEvent): Pick<About, "mat"> & Partial<About> {
  const mat = derived().shoots.find((s) => s.fullName === own.fullName && s.checkpointIndex === own.checkpointIndex)!.mat;
  if (!firstWins()) return { mat };
  const foes = foesHere(), here = derived().shoots.filter((s) => s.checkpointIndex === own.checkpointIndex && s.fullName !== own.fullName && (s.nation !== now.nation || now.auto.has(s.fullName)) && s.tStart < own.tStart + 15 && s.shootEnd > own.tStart + 8);
  // Those they race against, or else whoever is closest
  const watch = (side: number) => sortBy(here.filter((s) => Math.sign(s.mat - mat) === side), (s) => Math.abs(s.mat - mat) - (foes.has(s.fullName) || s.nation === now.league?.against ? MATS : 0))[0];
  const next = (side: number) => here.find((s) => s.mat === mat + side);
  return { mat, next: [next(-1), next(1)], beside: [watch(-1), watch(1)] };
}
function atTheMat(e: RaceEvent): void {
  const { fullName: name, tStart: at } = e;
  now.taken.delete(name);
  now.time = Math.max(now.time, settledAt(e));
  now.running = false;
  render();
  const plan = shotPlan(now.race!, name, at)!, race = homeRace(), opened = performance.now();
  shootYourself(plan, { nation: now.nation, place: placeAt(at), home: atHome(), passed: now.time - at, decides: decides(events(), plan.event, firstWins()),
    ...matOf(plan.event), watched: (t) => crowdWatches(race, t, name) === name, others: (from, to) => crowdShots(race, from, to, name).map((s) => s.hit) }, (shots, hits) => {
    if (hits.length) {
      const shot = { name, prone: plan.prone, hits };
      noteShots(settings.level, shot);
      now.byHand.push(shot);
    }
    showShots(plan.event, opened);
    now.race = orderAthlete(now.race!, name, { own: shots }, at);
    now.time = Math.max(now.time, at + sum(shots.times));
    // Teammates who came to the range in the meantime shot on their own
    skipPast();
    now.running = true;
    render();
  });
}
/** They shoot, and not the player. */
const byThemselves = (name: string) => now.auto.has(name) || !settings.shoot;
/** The player stands behind them at the scope. */
function watchTheirs(e: RaceEvent): void {
  const { fullName: name, tStart: at } = e;
  now.time = settledAt(e);
  now.running = false;
  render();
  const plan = shotPlan(now.race!, name, at, false)!, race = homeRace(), opened = performance.now();
  atTheScope(plan, { nation: now.nation, place: placeAt(at), home: atHome(), mat: matOf(plan.event).mat, decides: decides(events(), plan.event, firstWins()),
    watched: (t) => crowdWatches(race, t, name) === name, others: (from, to) => crowdShots(race, from, to, name).map((s) => s.hit) }, now.auto.has(name), (own) => {
    now.race = orderAthlete(now.race!, name, { own }, at);
    showShots(plan.event, opened);
    now.time = Math.max(now.time, at + sum(own.times));
    skipPast();
    now.running = true;
    render();
  });
}
/** The next shooting is the player's; the athlete has looked after the sights. */
function pickUp(e: RaceEvent): void {
  now.race = ownSights(now.race!, e.fullName, e.leg, e.lap);
  now.taken.set(e.fullName, e.checkpointIndex);
}
/** Calls of teammates that would have come in the meantime: they did it on their own. */
function skipPast(): void {
  // All shootings are the player's: those come right after this one
  if (settings.shoot && !now.moments) {
    for (const e of events()) {
      if (e.checkpointType !== "SHOOT" || e.nation !== now.nation || now.auto.has(e.fullName) || now.taken.has(e.fullName) || e.tStart > now.time) continue;
      if (derived().calls.some((c) => c.kind === "shoot" && c.name === e.fullName && !now.answered.has(c.key) && Math.abs(c.at + CALL_LEAD - e.tStart) < 1)) pickUp(e);
    }
  }
  for (const c of derived().calls) if ((c.kind === "shoot" && c.at + CALL_LEAD < now.time) || (c.kind === "sprint" && c.at < now.time)) now.answered.add(c.key);
}
function upTheHill(name: string): void {
  const { time } = now;
  now.running = false;
  climbYourself({ ...hillOf(now.race!, name, time, firstWins(), placeAt(time), chasing(name, time)), home: atHome() }, (climb) => {
    if (climb) {
      now.race = orderAthlete(now.race!, name, { climb }, time);
      now.time = time + climb.seconds;
    }
    skipPast();
    now.running = true;
    render();
  });
}
function toTheLine(name: string): void {
  const { time } = now, e = events().findLast((e) => e.fullName === name && e.isFinish)!;
  now.running = false;
  sprintYourself({ ...finishOf(now.race!, name, time, firstWins(), isTeam(), chasing(name, time)), place: placeAt(time), home: atHome() }, (gain) => {
    if (gain) now.race = orderAthlete(now.race!, name, { gain }, time);
    now.time = e.tEnd - gain;
    for (const c of derived().calls) if (c.kind === "sprint" && c.at < now.time) now.answered.add(c.key);
    now.running = true;
    render();
  });
}

// ---- Only the big moments -----------------------------------------------------

let inMoments = false; // how the race before this one was played
/** The next moment of the race worth being there for, or the results. */
function onToTheNext(): void {
  const { calls } = derived(), ratings = groupBy(now.race!.engine.draws.flatMap((d) => d?.athletes.map((a, i) => ({ id: isTeam() ? a.nation : a.fullName, rating: d.rating[i] })) ?? []), (x) => x.id);
  const next = nextMoment(now.race!, now.nation, firstWins(), calls, (id) => sum((ratings.get(id) ?? []).map((x) => x.rating)), now.time, now.moments!.count);
  if (!next) return finish();
  now.running = false;
  now.time = next.from;
  now.follow = next.name;
  now.moments = { at: next, begun: false, played: false, count: now.moments!.count + 1 };
}
/** When they are done at the range; minutes added to their time are no longer spent there. */
const offRange = (e: RaceEvent): number => { const { penalty } = FORMATS[now.race!.engine.draws[0]!.raceType]; return e.checkpointType === "SHOOT" && penalty > 30 ? e.tEnd - penalty * e.misses! : e.tEnd; };
const UP_AGAIN = 5; // seconds after the last shot, before anyone is in the penalty loop
/** Misses cost minutes here, so nobody goes round the penalty loop. */
const extraMinutes = () => FORMATS[now.race!.engine.draws[0]!.raceType].penalty > 30;
/** Until when it goes on, with what the player has done in it. Nobody has to watch the penalty loops. */
function overAt(m: BigMoment): number {
  // After clean shooting they are seen to cross the timing line
  const e = m.kind !== "climb" && derived().seen.find((e) => e.fullName === m.name && e.checkpointIndex === m.checkpoint);
  return Math.min(derived().end, !e ? m.to : e.misses && !(extraMinutes() && tracksideWorks()) ? e.tStart + sum(e.shotTimes!) + UP_AGAIN : 4 + e.tEnd);
}
/** The athletes race by themselves, and the player is there when it counts. */
export function playMoments(): void {
  startRace();
  for (const name of mine()) now.race = leaveAlone(now.race!, name, true, 0);
  now.moments = { at: null, begun: false, played: false, count: 0 };
  onToTheNext();
  render();
}
function beginMoment(): void {
  const { at, begun } = now.moments!;
  if (!at || begun) return;
  now.moments!.begun = true;
  if (at.kind === "shoot" && settings.shoot) pickUp(events().find((e) => e.fullName === at.name && e.checkpointIndex === at.checkpoint)!);
  now.running = true;
}
/** Where things stand as it begins, as the coach sees it. */
function momentBriefing(rows: TeamRow[]): Html | false {
  const { at, begun, count } = now.moments ?? {};
  if (!at || begun) return false;
  const row = rows.find((r) => r.name === at.name), nerves = nervesNow(now.race!, at.name, now.time), word = nervesWord(nerves), staff = now.career && career().staff, coach = staff ? at.kind === "shoot" ? staff.shooting_coach ?? staff.ski_coach : staff.ski_coach ?? staff.shooting_coach : undefined;
  return briefingScreen(briefing(now.race!, at, firstWins(), now.time, countryName), at, {
    nation: now.nation, gender: findAthlete(at.name)?.gender ?? "M", coach, relay: isTeam(), count: count!, wind: windFlag(wind(), true),
    more: [!!row && row.legs !== null && html`<div class="meters">${legsMeter(row.legs, row.target!)}</div>`, !!word && html`<div class="nerves ${nervesStyle(nerves)}">${word}</div>`],
    go: settings[at.kind] ? { shoot: "Take the rifle", climb: "Take the climb", sprint: "Take the sprint" }[at.kind] : "Watch",
  });
}
on({
  moment_go: beginMoment,
  moment_skip() {
    now.time = Math.min(derived().end, overAt(now.moments!.at!));
    onToTheNext();
  },
});
/** `again`: with the moment that decided it, for those who watched from beside the track. */
function finish(again = true): void {
  stopComing();
  now.running = false;
  inMoments = !!now.moments;
  now.moments = null;
  now.calls = [];
  now.taken.clear();
  now.time = derived().end;
  now.view = "results";
  if (!again) return;
  const point = decided(), after = settings.flowers && honoured() ? ceremony : () => {};
  if (point) replay(point, sceneAt, after);
  else after();
}
const turns = new WeakMap<object, TurningPoint | null>();
/** The moment that decided the race, if there was one that can be shown. */
function decided(): TurningPoint | null {
  const race = now.race!;
  if (!turns.has(race)) turns.set(race, turningPoint(race, firstWins()));
  return tracksideWorks() ? turns.get(race)! : null;
}
function decisive(): void {
  const point = decided();
  if (point) replay(point, sceneAt);
}

/** One of the player's athletes is among the best six, who get flowers. Not in a duel of two clubs. */
const honoured = () => { const all = results(); return tracksideWorks() && all.length > 7 && all.slice(0, 6).some((r) => r.nation === now.nation); };
const ceremony = () => flowers(results(), sceneAt(derived().end), new Set(events().filter((e) => e.gender === "W").map((e) => e.fullName)), now.nation);

on({
  start_pause() {
    if (!now.race || isOver()) return;
    if (now.moments && !now.moments.begun) return beginMoment();
    if (now.calls.length) return carryOn();
    zeroSights();
    now.running = !now.running;
  },
  race_speed({ speed }) { now.speed = speed === "auto" ? "auto" : +speed; },
  skip_to_finish() {
    zeroSights();
    finish(false);
  },
  race_over({ screen }) { now.over = now.over === screen ? null : screen as "range" | "finish"; },
  /** The next one of the player's athletes out there, and then whoever it is about again. */
  watch_next({ by }) {
    const out = [...coursePositions(events(), now.time).filter((p) => p.nation === now.nation).map((p) => p.fullName).sort(), ""], at = out.indexOf(now.follow || inPicture());
    now.follow = out[(at + +by + out.length) % out.length] || out[+by > 0 ? 0 : out.length - 2] || "";
  },
  watch_auto() { now.follow = ""; },
  /** From the live feed: the camera goes to them, or their page opens when they aren't out there any more. A second click lets it go again. */
  watch_athlete({ name }) {
    if (!name) return;
    // In a relay it goes on with whoever is skiing for them now
    const out = coursePositions(events(), now.time), { nation } = findAthlete(name) ?? {}, who = out.find((p) => p.fullName === name) ?? (isTeam() ? out.find((p) => p.nation === nation) : undefined);
    if (!who || !tracksideWorks()) return openPage(name);
    now.follow = now.follow === who.fullName && !now.over ? "" : who.fullName;
    now.over = null;
  },
  race_drawer() { now.drawer = !now.drawer; },
  drawer_tab({ tab }) { now.drawerTab = tab as "startlist" | "athlete"; },
  view_athlete({ name }) { if (name) openPage(name); },
  open_biathlete({ name }) {
    const a = findAthlete(name);
    if (a) app.modal = dialog("Athlete", html`<div class="bm-bio bm-bio--compact">${athletePanel(a, app.career, null, 0)}</div>`, button("Close", "modal_close"));
  },
  range_stage(_, el) { const { value } = el as HTMLSelectElement; now.rangeStage = value === "live" ? "live" : +value; },
  race_checkpoint(_, el) { const { value } = el as HTMLSelectElement; now.checkpoint = value === "live" ? "live" : +value; },
});

// The space bar stops and starts the race; not at a call, where it would answer for the player
document.addEventListener("keydown", (e) => {
  const el = document.activeElement as HTMLElement | null;
  if (e.key !== " " || e.repeat || !racing()) return;
  if (app.modal || stageOpen() || now.calls.length || el?.matches("input, select, textarea")) return;
  e.preventDefault();
  el?.blur(); // the button clicked last would be pressed as well
  press("start_pause");
});

function openPage(name: string): void {
  now.viewer = name;
  now.drawerTab = "athlete";
  now.drawer = true;
}

// ---- Orders ------------------------------------------------------------------

/** An order for the next shooting; what the coach leaves of the wind, the athlete clicks away as well as they can. */
function shootWith(name: string, order: Order): void {
  const e = nextShoot(name);
  if (e) now.race = ownSights(now.race!, name, e.leg, e.lap);
  giveOrder(name, order);
}
function giveOrder(name: string, order: Order): void {
  if (Object.keys(order).length) now.race = orderAthlete(now.race!, name, order, now.time);
}
const nextShoot = (name: string) => events().find((e) => e.fullName === name && e.checkpointType === "SHOOT" && e.tEnd > now.time);
const situationOf = ({ name, kind, target }: Call, time = now.time): Situation => situation(events(), name, time, firstWins(), kind, target, athleteFeeling(now.race!, name, time).spare, rivalHere(name), !!globeFoe(name));
/** The lap they ski, or skied last: until they are seen over the line it is still the one that ends there. */
function lapOf(name: string, t: number): string {
  const ski = events().filter((e) => e.fullName === name && e.checkpointType !== "SHOOT"), next = ski.findIndex((e) => e.tEnd > t), before = ski.at(next < 0 ? -1 : next - 1);
  const e = next < 0 || (next > 0 && before!.isFinish && ski[next].tStart > t) ? before : ski[next];
  return e ? `${e.startOffset} ${e.lap}` : "";
}
/** What they have been told for the lap they are on. */
const orderNow = (name: string, t = now.time) => { const order = now.given.get(name); return order && (order.until === undefined ? order.lap === lapOf(name, t) : t < order.until) ? order : undefined; };
/** An order counts until the end of the lap; `standing` is what they go on with after that. */
function ski({ key, name, kind }: Call, { tactic, target, label }: Choice, scene: string): void {
  giveOrder(name, { tactic, target, label });
  now.standing.set(name, { target, label, scene: kind === "pace" ? scene : target ? "group" : now.standing.get(name)?.scene ?? "alone" });
  now.given.set(name, { label: tactic in { Save: 1, Steady: 1, Push: 1, "Sit in": 1 } ? "" : label, pace: tactic in PACE_WORDS ? tactic as Pace : undefined, lap: lapOf(name, now.time) });
  now.answered.add(key);
}
/** Athletes with nothing new around them go on as told; returns the calls the race has to wait for. */
function goOn(calls: Call[], at: number): Call[] {
  return calls.filter((c) => {
    if (c.kind === "shoot" && settings.shoot) {
      const e = events().find((e) => e.fullName === c.name && e.checkpointType === "SHOOT" && e.tEnd > Math.max(now.time, at));
      if (e) pickUp(e);
      now.answered.add(c.key);
      return false;
    }
    const time = Math.max(now.time, at);
    // Something else came in between, and they have already found one
    if (c.kind === "pole" && !withPole(c.name, time)) { now.answered.add(c.key); return false; }
    if (["shoot", "sprint", "climb", "pole"].includes(c.kind)) return true;
    // Lapped in the meantime: nothing left to decide
    if (!events().some((e) => e.fullName === c.name && e.checkpointType !== "SHOOT" && e.tEnd > time)) { now.answered.add(c.key); return false; }
    const before = now.standing.get(c.name), here = situationOf(c, time), near = !!before?.target && stillWith(events(), c.name, before.target, time);
    // They want their rival, and the coach hasn't said anything yet
    if (worthAsking(c, here, before, near) || (!now.wishes.has(c.name) && here.choices.some((x) => x.rival))) return true;
    now.time = time;
    if (c.kind !== "pace") { now.answered.add(c.key); return false; }
    if (orderNow(c.name, time)?.chosen) { now.answered.add(c.key); return false; } // the player has just set the pace for this lap
    const own = here.choices.find((x) => x.id === "own")!;
    ski(c, near ? { ...own, tactic: "Stay with", target: before!.target, label: before!.label } : own, here.scene);
    return false;
  });
}
/** Where the pole broke, as long as they are still in that part of the lap. */
const withPole = (name: string, t: number) => events().find((e) => e.fullName === name && e.mishap?.kind === "pole" && e.mishap.t <= t && e.tEnd > t);
/** Go on without a word to those who are left. */
function carryOn(): void {
  for (const c of now.calls) {
    if (c.kind === "shoot") shootWith(c.name, {});
    // The pace the player has set for this lap stays
    else if (c.kind !== "sprint" && c.kind !== "climb" && c.kind !== "pole" && !orderNow(c.name)?.chosen) {
      const { choices, scene } = situationOf(c);
      ski(c, choices.find((x) => x.usual)!, scene);
    }
    now.answered.add(c.key);
  }
  now.calls = [];
  now.running = true;
}
/** An athlete does everything themself from here on, or listens again. */
function onTheirOwn(name: string, alone: boolean): void {
  if (!now.race || !mine().includes(name)) return;
  if (alone) now.auto.add(name);
  else now.auto.delete(name);
  for (const m of [now.clicks, now.given, now.standing, now.taken]) m.delete(name);
  now.race = leaveAlone(now.race, name, alone, now.time);
  // Nothing that is over by now is asked about
  const waiting = new Set(now.calls.map((c) => c.key));
  if (!beforeStart()) for (const c of derived().calls) if (c.at <= now.time && !waiting.has(c.key)) now.answered.add(c.key);
  if (!now.calls.some((c) => now.auto.has(c.name))) return;
  now.calls = now.calls.filter((c) => !now.auto.has(c.name));
  if (!now.calls.length) now.running = true;
}
on({
  /** Watch them through the scope at the range, or no longer. */
  athlete_scope({ name }) { if (!now.scope.delete(name)) now.scope.add(name); },
  athlete_auto({ name }) { onTheirOwn(name, !now.auto.has(name)); },
  /** At any time: how hard they go for the rest of the lap. Whoever was on their own listens again. */
  pace_now({ name, pace }) {
    if (now.calls.length || !events().some((e) => e.fullName === name && e.checkpointType !== "SHOOT" && e.tEnd > now.time)) return;
    if (now.auto.has(name)) onTheirOwn(name, false);
    giveOrder(name, { tactic: pace, target: "", label: PACE_WORDS[pace as Pace] });
    now.standing.delete(name);
    now.given.set(name, { label: "", pace: pace as Pace, chosen: true, lap: lapOf(name, now.time) });
  },
  call_skip() { if (now.calls.length) carryOn(); },
  coach_order({ name, choice }) {
    const call = now.calls.find((c) => c.name === name);
    if (!call) return;
    if (call.kind === "shoot") {
      const { time } = now;
      shootWith(name, { shoot: STYLES[choice as keyof typeof STYLES] });
      now.given.set(name, { label: choice === "Normal" ? "" : choice, until: events().find((e) => e.fullName === name && e.tEnd > time && e.checkpointType === "SHOOT")!.tEnd });
      now.answered.add(call.key);
    } else if (call.kind === "pole") {
      const e = withPole(name, now.time);
      if (e) giveOrder(name, { pole: choice as "on" | "stop" });
      if (choice === "on" && e) now.given.set(name, { label: "One pole", lap: `${e.startOffset} ${e.lap}` });
      now.answered.add(call.key);
    } else {
      const { choices, scene } = situationOf(call), picked = choices.find((x) => x.id === choice);
      if (!picked) return;
      if (choices.some((x) => x.rival)) now.wishes.set(name, picked.rival ? "yes" : now.wishes.get(name) ?? "no");
      ski(call, picked, scene);
    }
    now.calls = now.calls.filter((c) => c !== call);
    if (!now.calls.length) now.running = true;
  },
  take_sprint({ name }) {
    if (!now.calls.some((c) => c.name === name)) return;
    for (const c of now.calls) now.answered.add(c.key);
    now.calls = [];
    toTheLine(name);
  },
  take_climb({ name }) {
    if (!now.calls.some((c) => c.name === name)) return;
    for (const c of now.calls) now.answered.add(c.key);
    now.calls = [];
    upTheHill(name);
  },
  /** The sights of an athlete out on the course, on their card. */
  card_sights({ name }) { now.sights = now.sights === name ? "" : name; },
  /** One click for the next shooting and those after it: the shots land further that way. */
  push_shots({ name, way }) {
    const [x, y] = WAYS[way as Way], e = comingShoot(name);
    if (!e || now.auto.has(name)) return;
    const was = clicksFor(name, e), next = { ...was, x: was.x + x, y: was.y + y };
    now.clicks.set(name, next);
    giveOrder(name, { turn: -WIND_CLICK * x, clickY: PUSH_UP * y, fuss: clickSeconds(next) - clickSeconds(was) });
    play("bolt", 0.4);
  },
  zero_rifle({ name }) {
    const team = coached(), i = team.indexOf(name);
    if (!zeroing() || i < 0) return;
    turned = name;
    const plan = shotPlan(now.race!, name, 0);
    if (!plan) { shootForCoach(name); fireOn(); return; }
    zeroYourself(plan, { nation: now.nation, place: placeAt(0), mat: zeroMat(i, team.length) }, (zeroed) => {
      if (zeroed) {
        const { shots, ...clicks } = zeroed;
        // What a coach had set for the wind goes: this is the player's zero now
        now.race = orderAthlete(now.race!, name, { ...clicks, turn: -(now.leaned.get(name) ?? 0) }, 0);
        now.leaned.delete(name);
        now.zeroed.set(name, shots);
        firing.delete(name);
      }
      render();
    });
  },
  /** One push of the shots on the paper, whoever shot them. */
  zero_push({ name, way }) {
    const shots = now.zeroed.get(name), [x, y] = WAYS[way as Way], by = ZERO_PUSH / LEVELS[settings.level].wind / OWN_DRIFT / CLICK;
    if (!zeroing() || !shots || firing.has(name)) return;
    now.race = orderAthlete(now.race!, name, { clickX: x * by, clickY: y * by, turn: -(now.leaned.get(name) ?? 0) }, 0);
    now.leaned.delete(name);
    now.zeroed.set(name, shots.map((p) => ({ x: p.x + ZERO_PUSH * x, y: p.y + ZERO_PUSH * y })));
    play("bolt", 0.4);
  },
  /** Those who aren't zeroed yet shoot, and a coach sets their sights. The player can still push the shots, or do any of them again. */
  zero_coach() {
    if (!zeroing()) return;
    for (const name of coached().filter((n) => !now.zeroed.has(n))) shootForCoach(name);
    fireOn();
  },
});

const ZERO_PUSH = 0.12; // of the circle
const CALM_GROUP = 0.52; // how wide they shoot before the race, next to how they do in it
/** How many shots of the coach's zeroing have been fired. */
const firing = new Map<string, number>();
function fireOn(): void {
  if (!firing.size) return;
  if (!zeroing()) return firing.clear();
  for (const [name, n] of firing) if (n >= 5) firing.delete(name); else firing.set(name, n + 1);
  if (firing.size) { play("shot", 0.35); setTimeout(fireOn, 420); }
  render();
}

/** The next shooting they haven't come to yet, and what has been clicked for it. */
const comingShoot = (name: string) => events().find((e) => e.fullName === name && e.checkpointType === "SHOOT" && e.tStart > now.time && !e.lapped);
function clicksFor(name: string, e: RaceEvent): Clicks {
  const at = `${e.leg ?? 1} ${e.lap}`, was = now.clicks.get(name);
  return was?.at === at ? was : { at, x: 0, y: 0 };
}
const clickSeconds = ({ x, y }: Clicks) => CLICK_TAKES * (Math.abs(x) + Math.abs(y));
/** On the card: where their shots would land in the wind there is, and the arrows to push them. */
function cardSights(name: string): Html | false {
  const e = now.sights === name && comingShoot(name), byPlayer = !byThemselves(name), plan = e && shotPlan(now.race!, name, e.tStart, byPlayer);
  if (!e || !plan) return false;
  const rules = byPlayer ? LEVELS[settings.level] : { wind: 1 }, { low, high } = windBetween(now.race!.engine.wind, now.time - 60, now.time), land = (w: number) => offAt(plan, rules, w), at = land(wind()), took = clickSeconds(clicksFor(name, e));
  return html`<div class="ath-sights">${sightPad(paper(groupAt(at), { band: [land(low).x, land(high).x], y: at.y }), (way) => html`data-do="push_shots" data-name="${name}" data-way="${way}"`)}<div>${windFlag(wind())}<em>${took > 0 && `+${took.toFixed(1)} s`}</em></div></div>`;
}

// ---- Zeroing: five shots each before the start, by the player or on their own ----

const mine = () => unique(now.race!.engine.draws.flatMap((d) => d ? d.athletes.filter((_, i) => d.mine[i]).map((a) => a.fullName) : []));
const coached = () => mine().filter((n) => !now.auto.has(n));
const beforeStart = () => !!now.race && now.time === 0 && !now.running && !now.calls.length && !now.answered.size;
/** Always left to the coaches: in the settings, or on the staff page of a career. */
const coachZeroes = () => !settings.zero || (!!now.career && runsJob(career(), "sights"));
/** The shooting coach of a career sets the sights as well as they can. Without one the athletes do it themselves. */
const zeroCoach = () => now.career ? jobCoach(career(), "sights") : undefined;
/** They shoot, and a coach sets their sights. */
function shootForCoach(name: string): void {
  byCoach(name);
  // As it stands a relay may be over for them before they ever shoot
  const plan = shotPlan(now.race!, name, 0), at = plan ? offAt(plan, LEVELS[settings.level], plan.zeroed) : { x: 0, y: 0 }, wide = CALM_GROUP * sigma(plan?.pMiss ?? 0.2);
  now.zeroed.set(name, range(5).map(() => ({ x: at.x + normal(0, wide), y: at.y + normal(0, wide) })));
  firing.set(name, 0);
}
function byCoach(name: string): void {
  const clicks: { clickX: number; clickY: number; turn?: number } = zeroCoach() ? coachClicks(career(), now.race!.engine, name, forecastFor(name)) : zeroClicks(now.race!.engine, name);
  now.race = orderAthlete(now.race!, name, clicks, 0);
  if (clicks.turn !== undefined) now.leaned.set(name, clicks.turn);
}
function zeroSights(): void {
  if (!beforeStart()) return;
  for (const name of coached()) {
    if (now.zeroed.has(name)) continue;
    if (coachZeroes()) byCoach(name);
    else now.race = orderAthlete(now.race!, name, zeroClicks(now.race!.engine, name), 0);
  }
}
/** The wind that is expected at an athlete's first shooting. */
function forecastFor(name: string): number {
  const e = events().find((e) => e.fullName === name && e.checkpointType === "SHOOT");
  return e ? windAt(now.race!.engine.forecast.wind, e.tStart) : now.race!.engine.zero;
}
const zeroing = () => beforeStart() && !coachZeroes() && coached().length > 0;
/** Who was zeroed last. */
let turned: string | null = null;
function zeroRoom(): Html | false {
  if (!zeroing()) return false;
  return html`<div class="zero-room"><div class="zero-room__top"><span class="call__title">Zeroing</span>${windFlag(now.race!.engine.zero, true)}</div>
  <div class="zero-pads">${coached().map((name) => { const shots = now.zeroed.get(name), fired = firing.get(name), set = !!shots && fired === undefined; return html`<div class="${cls("zero-pad", set && "is-done")}" data-key="${name}"><span class="zero-pad__name">${name}</span>${sightPad(paper((shots ?? []).slice(0, fired), { half: SHEET }), (way) => html`data-do="zero_push" data-name="${name}" data-way="${way}" ${!set && html`disabled`}`)}<button type="button" class="zero-pad__do" data-do="zero_rifle" data-name="${name}" ${fired !== undefined && html`disabled`}>${shots ? "Shoot again" : "Shoot"}</button></div>`; })}</div>
  <div class="zero-room__start">${coached().some((n) => !now.zeroed.has(n)) && html`<button type="button" class="bm-btn" data-do="zero_coach">${now.career && !zeroCoach() ? "Let them zero" : "Let the coach zero"}</button>`}<button type="button" class="bm-btn bm-btn--primary" data-do="start_pause">Start Race \u2192</button></div></div>`;
}

// ---- Coaching calls ----------------------------------------------------------

const percent = (x: number) => `${round(100 * clamp(x, 0, 1))}%`;
/** What is left in the legs. The mark is where they should be by now: above it they can push, below it they should save. */
const legsTrack = (legs: number, need: number) => html`<div class="${cls("meter__track", legs - need < -0.2 || (legs < 0.15 && legs < need) ? "is-low" : legs - need < -0.03 && "is-short")}"><div class="meter__fill" style="width:${percent(legs)}"></div><div class="meter__mark" style="left:${percent(need)}"></div></div>`;
const legsMeter = (legs: number, need: number) => html`<div class="meter meter--legs"><span class="meter__label">Legs</span>${legsTrack(legs, need)}<span class="meter__value">${percent(legs)}</span><span class="meter__target"><span style="left:${clamp(round(100 * need), 14, 86)}%">Target ${percent(need)}</span></span>${legsWord(legs) && html`<span class="meter__word is-${legsWord(legs).toLowerCase()}">${legsWord(legs)}</span>`}</div>`;
/** How steady the aim is by now against their normal shooting (`aim`: extra misses, as a share). */
function aimMeter(aim: number): Html {
  const word = aimWord(aim), fill = clamp(0.7 - aim * (aim < 0 ? 1.5 : 0.8), 0.06, 1);
  return html`<div class="meter meter--aim"><span class="meter__label">Aim</span><div class="${cls("meter__track", word === "Wild" ? "is-low" : word === "Shaky" && "is-short")}"><div class="meter__fill" style="width:${percent(fill)}"></div><div class="meter__mark" style="left:70%"></div></div><span class="meter__value">${word}</span></div>`;
}

const ABLE = { good: "Has the legs", tight: "Hard on the legs", low: "Would empty the legs" }, MOVE = { good: "Has the legs", tight: "Tight on legs", low: "Not enough legs" };
/** Somebody to ski with, as a person. */
function choiceCard({ id, label, who, seen, said, rival, legs }: Choice, name: string): Html {
  const face = headshot(who?.fullName ?? name), nation = who?.nation ?? now.nation;
  return html`<button type="button" class="${cls("pick", !who && "is-self", rival && "is-rival")}" data-do="coach_order" data-name="${name}" data-choice="${id}">
    <span class="pick__face">${face ? html`<img src="${face}" alt="">` : flag(nation, 46)}${face && who && html`<span class="pick__flag">${flag(nation, 12)}</span>`}</span>
    <span class="pick__label">${label}</span><span class="pick__seen">${seen}</span><span class="pick__said">\u201c${said}\u201d</span>${legs && html`<span class="pick__legs is-${legs}">${(id === "now" || id === "wait" ? MOVE : ABLE)[legs]}</span>`}</button>`;
}

/** Where a long name breaks, the "i" stays with its last word. */
function nameWithDot(name: string): Html {
  const at = name.lastIndexOf(" ") + 1;
  return html`${name.slice(0, at)}<span class="call__last">${name.slice(at)}${peekDot(name, !now.career)}</span>`;
}
function coachCall(team: TeamRow[]): Html | false {
  if (!now.calls.length) return false;
  const { kind, title } = now.calls[0], shoot = kind === "shoot", plain = kind === "sprint" || kind === "climb" || kind === "pole", alone = now.calls.length === 1;
  // Whoever wants to go after their rival is the one to hear first
  const people = new Map(shoot || plain ? [] : now.calls.map((c) => [c, situationOf(c).choices])), duel = (c: Call) => people.get(c)?.find((x) => x.rival)?.who?.name;
  const first = Math.max(0, now.calls.findIndex(duel));
  const row = (c: typeof now.calls[number], i: number) => {
    const { name, note } = c, a = team.find((r) => r.name === name)!;
    if (kind === "sprint" || kind === "climb") {
      return html`<div class="call__row" data-key="${c.key}"><div class="call__who"><div class="call__name">${nameWithDot(name)}</div>${note && html`<div class="call__note">${note}</div>`}${nervesTag(a)}</div><div class="call__options"><button type="button" class="call-btn call-btn--own" data-do="take_${kind}" data-name="${name}">Ski it yourself</button></div></div>`;
    }
    if (kind === "pole") {
      return html`<div class="call__row is-shoot" data-key="${c.key}"><div class="call__who"><div class="call__name">${nameWithDot(name)}</div><div class="call__note">${note}</div>${nervesTag(a)}</div><div class="call__options">${[["on", "Ski on with one pole"], ["stop", "Stop for the spare"]].map(([id, label]) => html`<button type="button" class="call-btn" data-do="coach_order" data-name="${name}" data-choice="${id}">${label}</button>`)}</div></div>`;
    }
    if (!shoot) {
      // The people around them, from the back to the front. With several athletes one is open at a time
      return html`<details class="ski-call" data-key="${c.key}" ${!alone && html`name="ski-call"`} ${i === first && html`open`}><summary class="ski-call__top" ${alone && html`tabindex="-1" data-do="stay_open"`}><span class="call__name">${name}${peekDot(name, !now.career)}</span>${note && html`<span class="call__note">${note}</span>`}${duel(c) && html`<span class="call__rival">${duel(c)}</span>`}${nervesTag(a)}${stakeLine(name)}</summary>
        <div class="picks">${people.get(c)!.map((x) => choiceCard(x, name))}</div></details>`;
    }
    return html`<div class="call__row is-shoot" data-key="${c.key}"><div class="call__who"><div class="call__name">${nameWithDot(name)}</div>${note && html`<div class="call__note">${note}</div>`}${nervesTag(a)}</div>
      <div class="call__options">${Object.keys(STYLES).map((s) => html`<button type="button" class="call-btn" data-do="coach_order" data-name="${name}" data-choice="${s}">${s}</button>`)}</div></div>`;
  };
  return html`<div class="${cls("call", !shoot && !plain && "is-ski")}"><div class="call__top"><span class="call__title">${title}</span><a class="call__skip" role="button" tabindex="0" data-do="call_skip">Leave it to them</a></div>${now.calls.map(row)}</div>`;
}
// One answered: the next athlete opens
afterRender(() => { if (!document.querySelector(".ski-call[open]")) document.querySelector(".ski-call")?.setAttribute("open", ""); });
on({ stay_open(_, __, e) { e.preventDefault(); } });
const wind = () => shownWind(windAt(now.race!.engine.wind, now.time));

/** The weather now, what it does to the track, and what the forecast says comes next. */
function skyPanel(t: number): Html {
  const { engine } = now.race!, { forecast, course } = engine, snow = snowAt(engine, t), early = beforeStart(), blows = early ? engine.zero : wind(), slow = snowSlow(now.race_type) * snow + (course?.soft ? SOFT_SLOW * Math.min(1.5, t / 3600) : 0);
  const at = (time: number) => ({ wind: windAt(forecast.wind, time), snow: windAt(forecast.snow, time) }), said = early ? { wind: engine.zero, snow } : at(t), end = derived().end;
  const other = (x: typeof said) => Math.abs(x.wind - said.wind) >= 0.2 || snowWord(x.snow) !== snowWord(said.snow);
  let next = early ? t : t + WIND_STEP;
  while (next < end && !other(at(next))) next += WIND_STEP;
  // By then it has only begun to turn: what it is like a little later
  const then = at(next + 240), minutes = Math.max(1, Math.round((next - t) / 60)), word = windLevel(blows);
  return html`<div class="sky"><div class="sky__now">${windFlag(blows)}<span>${word === "Calm" ? "Hardly any wind" : blows > 0 ? "To the right" : "To the left"}</span></div>
    ${!inSummer() && html`<div class="sky__part"><span class="sky__label">Snow</span>${snowSign(snow) || html`<b>None</b>`}</div>`}
    <div class="sky__part"><span class="sky__label">Track</span><b class="${cls(slow >= 0.012 && "is-slow", slow >= 0.025 && "is-worst")}">${slow >= 0.025 ? "Very slow" : slow >= 0.012 ? "Slow" : slow >= 0.005 ? "A bit slow" : "Fast"}</b></div>
    <div class="sky__part sky__next"><span class="sky__label">Forecast</span>${next < end ? html`<div><b>${next === 0 ? "At the start" : `In ${minutes} min`}</b>${!forecast.sure && html`<em>Uncertain</em>`}${windFlag(then.wind)}${snowSign(then.snow)}</div>` : html`<b>${!isOver() && "Stays like this"}</b>`}</div></div>`;
}

// ---- The player's athletes ---------------------------------------------------

interface TeamRow {
  name: string;
  status: string;
  place: Place | null;
  shooting: boolean;
  where: string;
  shots: string;
  order: string;
  /** How good their day is, -5 to 5. */
  form: number;
  nerves: number;
  legs: number | null;
  target: number | null;
  aim: number | null;
  margin: number;
  /** Seconds until they start; null in races where all go together. */
  startsIn: number | null;
}
/** Place and gap of these athletes: where they are now if the first across the line wins, otherwise at the last checkpoint they passed. */
function placesNow(names: string[], t = now.time): Map<string, Place> {
  const out = new Map(latestPlaces(events(), names, t).map((p) => [p.fullName, p]));
  const on = firstWins() ? livePlaces(events(), t) : []; // whoever has handed over keeps the place they did it in
  for (const p of on) if (names.includes(p.fullName)) out.set(p.fullName, p);
  // Beside the picture the same places as on it
  if (firstWins() && tracksideWorks()) for (const [n, p] of out) { if (!on.includes(p)) continue; const place = tagPlace(isTeam() ? p.id : n); if (place) out.set(n, { ...p, place, gap: place === 1 ? 0 : Math.max(0.1, p.gap) }); }
  const two = levelNow(), both = two ? livePlaces(events(), t).filter((p) => two.some((x) => x.name === p.fullName)) : [];
  if (two && both.length) for (const { name } of two) if (out.has(name)) out.set(name, { ...out.get(name)!, place: two[0].place, gap: Math.min(...both.map((p) => p.gap)) });
  return out;
}
/** Whoever has finished is still on the course until they are seen to cross the line. */
function teamRows(): TeamRow[] {
  const rows = rowsAt(now.time), seen = seenTime();
  if (isTeam() || seen >= now.time) return rows;
  return rows.map((a) => {
    const end = events().find((e) => e.fullName === a.name && e.isFinish)?.tEnd ?? 0;
    return a.status === "Finished" && end > seen ? rowsAt(end - 0.1).find((b) => b.name === a.name)! : a;
  });
}
function rowsAt(t: number): TeamRow[] {
  const team = statusAt(now.race!, t).filter((s) => s.nation === now.nation), ev = events().filter((e) => e.nation === now.nation), front = firstWins() ? livePlaces(events(), t) : [];
  const places = placesNow(team.map((a) => a.fullName), t), laps = Math.max(...ev.map((e) => e.lap)), rounded = (x: number) => round(50 * x) / 50, lap = (e: RaceEvent) => e.lap + +(e.checkpointType === "SHOOT");
  return team.map(({ fullName: name, status }) => {
    const own = ev.filter((e) => e.fullName === name), e = own.find((e) => e.tStart <= t && e.tEnd > t), feel = e && athleteFeeling(now.race!, name, t), shot = own.filter((e) => e.checkpointType === "SHOOT" && offRange(e) <= t);
    const misses = sum(shot.map((e) => e.misses!)), shooting = e?.checkpointType === "SHOOT" && offRange(e) > t, order = orderNow(name, t), aim = aimNow(now.race!, name, t);
    const margin = firstWins() ? lapMargin(events(), front, isTeam() ? now.nation : name, t) : Infinity;
    return {
      name, status, place: places.get(name) ?? null, shooting, where: shooting ? "On the range" : !e ? "" : lap(e) === laps ? "Last lap" : `Lap ${lap(e)} of ${e.laps}`, shots: isTeam() ? `${misses}+${sum(shot.map(spares))}` : shot.map((e) => e.misses).join("+"),
      order: order?.label ?? "", form: formToday(now.race!, name), nerves: nervesNow(now.race!, name, t), legs: feel ? rounded(feel.legs) : null, target: feel ? rounded(feel.target) : null,
      aim: aim === null ? null : rounded(aim),
      // The leader is about to lap them; in steps of five seconds
      startsIn: isTeam() || !own.length ? null : Math.max(0, Math.min(...own.map((e) => e.tStart)) - (isPursuit() ? Math.min(t, lineClock()) : t)),
      margin: margin < 60 ? Math.max(5, 5 * round(margin / 5)) : Infinity,
    };
  });
}
// ---- The standings, live -----------------------------------------------------

/** If the race ended now. */
const chasesNow = () => chasesHere().map((chase) => ({ chase, live: liveTable(chase, new Map([...placesNow(chase.names)].map(([n, p]) => [n, p.place]))) }));
/** What is enough for the globe, for one of the player's athletes. */
const stakeOf = (name: string): string => chasesNow().map(({ chase, live }) => stakes(chase, live, name)).find(Boolean) ?? "";
const stakeLine = (name: string) => { const text = stakeOf(name); return text && html`<div class="stake">${text}</div>`; };
/** In a group race: the four it is about, in the order they are in now. */
function groupPanel(group: string[]): Html {
  const here = livePlaces(events(), now.time), of = (n: string) => here.find((p) => p.id === n), order = sortBy(group, (n) => of(n)?.place ?? 99), front = of(order[0]);
  return html`<div class="group-live">${order.map((n, i) => html`<div class="${cls(n === now.nation && "is-mine")}" data-key="${n}"><i>${i + 1}</i>${flag(n, 20)}<b>${n}</b><span>${i && of(n) && front ? `+${(of(n)!.gap - front.gap).toFixed(1)}` : ""}</span><em>${of(n) ? `+${3 - i}` : ""}</em></div>`)}</div>`;
}
/** In a cup race: the club to beat, and how far away it is. */
const STARTS_NEXT = 8, GONE_SEC = 3; // lines; how long "Go" stays
/** A pursuit: who goes when. The next ones, and all of the player's athletes who still have to. */
function startClock(): Html | false {
  if (!isPursuit() || now.moments) return false;
  const all = sortBy([...new Map(events().map((e) => [e.fullName, e])).values()], (e) => e.startOffset), t = lineClock(), left = all.filter((e) => e.startOffset > t - GONE_SEC);
  if (!left.length) return false;
  const own = left.filter((e) => e.nation === now.nation).slice(0, STARTS_NEXT - 2), others = left.filter((e) => e.nation !== now.nation).slice(0, STARTS_NEXT - own.length), shown = sortBy([...own, ...others], (e) => all.indexOf(e));
  const next = left.find((e) => e.startOffset > t);
  return html`<div class="starts"><div class="starts__top"><b>Pursuit start</b><span>${all.filter((e) => e.startOffset <= t).length} / ${all.length}</span></div>${shown.map((e, i) => {
    const place = all.indexOf(e), wait = e.startOffset - t;
    return html`<div class="${cls("starts__line", e.nation === now.nation && "is-own", e === next && "is-next", wait <= 0 && "is-gone", i > 0 && place > all.indexOf(shown[i - 1]) + 1 && "is-later")}" data-key="${e.fullName}" role="button" tabindex="0" data-do="view_athlete" data-name="${e.fullName}"><span class="starts__bib">${now.race!.engine.bibs?.[e.fullName] ?? place + 1}</span>${flag(e.nation, 13)}<span class="starts__name">${surname(e.fullName)}</span><span class="starts__gap">${place ? `+${formatMS(e.startOffset)}` : "0:00"}</span><b class="starts__in">${wait <= 0 ? "Go" : formatMS(Math.ceil(wait))}</b></div>`;
  })}</div>`;
}
function duelPanel(): Html | false {
  if (now.league?.group) return groupPanel(now.league.group);
  const foe = now.league?.against;
  if (!foe) return false;
  const here = livePlaces(events(), now.time), of = (n: string) => here.find((p) => p.id === n), own = of(now.nation), them = of(foe), gap = own && them ? them.gap - own.gap : null;
  const side = (n: string) => html`<div class="${cls("cup-live__side", n === now.nation && "is-mine")}">${flag(n, 34)}<b>${n}</b><span>${of(n) ? ordinal(of(n)!.place) : ""}</span></div>`;
  return html`<div class="cup-live">${side(now.nation)}<div class="${cls("cup-live__gap", gap !== null && (gap > 0 ? "is-up" : gap < 0 && "is-down"))}">${gap === null ? "v" : html`<b>${Math.abs(gap) < 60 ? `${Math.abs(gap).toFixed(1)} s` : formatMS(Math.abs(gap))}</b><span>${gap >= 0 ? "ahead" : "behind"}</span>`}</div>${side(foe)}</div>`;
}
function chasePanel(): Html | false {
  const all = chasesNow();
  return all.length > 0 && html`<div class="chase">${all.map(({ chase, live }) => html`<section data-key="${chase.title}"><h3><span>${chase.title}</span><i>${chase.line === null ? chase.left === 1 ? "Last race" : `${chase.left} races left` : `Top ${chase.line}`}</i></h3>
    ${chaseLines(chase, live, now.nation).map((s) => html`<div class="${cls("chase__line", s.nation === now.nation && "is-mine", s.rank === 1 && "is-first", s.rank === chase.line && "is-line")}" data-key="${s.fullName}" role="button" tabindex="0" data-do="view_athlete" data-name="${s.fullName}"><span class="chase__place">${s.rank}</span>${flag(s.nation, 12)}<span class="chase__name">${surname(s.fullName)}</span>
      <span class="${cls("chase__up", s.up > 0 ? "is-up" : s.up < 0 && "is-down")}">${s.up !== 0 && `${s.up > 0 ? "\u25b2" : "\u25bc"}${Math.abs(s.up)}`}</span><span class="chase__won">${s.won > 0 && `+${s.won}`}</span><b>${s.points}</b></div>`)}</section>`)}</div>`;
}
/** One line about the season, as it would be if the race ended now; worked out now and then. */
let stood: { race: unknown; at: number; line: Html | false } | null = null;
function seasonLine(): Html | false {
  const about = stakeHere();
  if (!about) return false;
  const at = Math.floor(now.time / (firstWins() ? 2 : 10)) + +isOver();
  if (stood?.race === now.race && stood.at === at) return stood.line;
  let s: Stands | null = null;
  if (firstWins()) s = now.time < 60 ? null : asItStands(about, livePlaces(events(), now.time).map((p) => ({ id: p.id, nation: findAthlete(p.fullName)!.nation, place: p.place })));
  else {
    const { all, sure } = onCourseFor(events(), (n) => findAthlete(n)!.overall_rating, now.time);
    if (about.kind === "people" ? sure.has(about.who) : all.some((p) => p.nation === now.nation && sure.has(p.id))) s = asItStands(about, all);
  }
  const name = (id: string) => about.kind === "people" ? surname(id) : countryName(id), gap = s && Math.abs(s.ahead);
  const points = `${gap} ${gap === 1 ? "point" : "points"}`, top = about.kind === "people" && about.line > 3 && `the top ${about.line}`;
  const line = !!s && html`<div class="season-line" role="status"><span class="season-line__title">${about.spot ? "World Cup spot" : firstWins() || isOver() ? "As it stands" : "On course for"}</span><div><b>${about.kind === "people" && `${surname(s.who)} `}${ordinal(s.place)}</b> in ${s.what}${s.up !== 0 && html`<i class="${s.up > 0 ? "is-up" : "is-down"}">${s.up > 0 ? "\u25b2" : "\u25bc"}${Math.abs(s.up)}</i>`}</div><div class="season-line__gap">${top ? `${points} ${s.place <= about.line ? "inside" : "from"} ${top}` : gap ? `${points} ${s.ahead > 0 ? "ahead of" : "behind"} ${name(s.foe)}` : `Level with ${name(s.foe)}`}</div></div>`;
  stood = { race: now.race, at, line };
  return line;
}
const nervesTag = ({ nerves }: TeamRow) => { const word = nervesWord(nerves); return word && html`<span class="nerves ${nervesStyle(nerves)}"><svg viewBox="0 0 24 22"><path d="M12 21 C3 14 1 10 1 6.5 A5.5 5.5 0 0 1 12 5 A5.5 5.5 0 0 1 23 6.5 C23 10 21 14 12 21 Z"/></svg>${word}</span>`; };
/** How far the rival is ahead or behind, now or at the last checkpoint both have passed. */
function rivalLine(name: string): Html | false {
  const rival = rivalHere(name);
  if (!rival) return false;
  const who = othersAround(events(), name, now.time, firstWins()).find((x) => x.fullName === rival);
  return html`<div class="ath-card__rival">${flag(findAthlete(rival)?.nation, 11)}<span>${surname(rival)}</span>${who && html`<b>${who.ahead >= 0 ? "+" : "\u2212"}${Math.abs(who.ahead) < 60 ? Math.abs(who.ahead).toFixed(1) : formatMS(Math.abs(who.ahead))}</b>`}</div>`;
}
/** Everything is up to the athlete, the shooting too. */
const autoButton = (name: string, style = "ath-auto"): Html => html`<button type="button" class="${cls(style, now.auto.has(name) && "is-on")}" aria-pressed="${String(now.auto.has(name))}" title="They ski and shoot on their own" data-do="athlete_auto" data-name="${name}">Auto</button>`;
/** How they ski; nothing is marked while they go with somebody. */
function paceButtons(name: string, slim = false): Html {
  const order = orderNow(name), pace = now.auto.has(name) ? null : !order ? "Steady" : order.label ? null : order.pace ?? "Steady";
  return html`<div class="${cls("pace-row", slim && "is-slim")}" role="group" aria-label="Pace">${(Object.keys(PACE_WORDS) as Pace[]).map((p) => html`<button type="button" class="${cls("pace-btn", `is-${p.toLowerCase()}`, p === pace && "is-on")}" aria-pressed="${String(p === pace)}" data-do="pace_now" data-name="${name}" data-pace="${p}" ${slim && html`title="${PACE_WORDS[p]}" aria-label="${PACE_WORDS[p]}"`}>${slim ? PACE_WORDS[p][0] : PACE_WORDS[p]}</button>`)}${autoButton(name, "pace-btn is-auto")}</div>`;
}
/** In a relay, on the last lap before a handover: who goes out next, and with whom. */
function nextOut(): { name: string; card: Html } | null {
  const t = now.time, e = isTeam() ? events().find((e) => e.nation === now.nation && e.tStart <= t && e.tEnd > t) : undefined, draw = e && e.lap === e.laps ? now.race!.engine.draws[e.leg!] : null;
  if (!draw) return null;
  const goes = (nation: string) => draw.athletes.find((a) => a.nation === nation)?.fullName ?? "", all = sortBy(livePlaces(events(), t), (p) => seenPlace(p.id) ?? p.place), i = all.findIndex((p) => p.id === now.nation), name = goes(now.nation);
  if (i < 0 || !name) return null;
  const by = (p: Place) => p.gap - all[i].gap, WITH = 5; // seconds
  // The one ahead and the one behind, and one more on each side if they are that close
  const near = all.map((p, k) => ({ p, k })).filter(({ p, k }) => Math.abs(k - i) <= 1 || (Math.abs(k - i) === 2 && Math.abs(by(p)) <= WITH));
  const gap = (p: Place, k: number) => { const x = Math.max(0.1, k < i ? -by(p) : by(p)); return `${k < i ? "+" : "\u2212"}${x < 60 ? x.toFixed(1) : formatMS(x)}`; };
  return { name, card: html`<div class="ath-card next-out" data-key="next ${name}" data-do="view_athlete" data-name="${name}" role="button" tabindex="0"><div class="ath-card__top"><span class="ath-card__name">${fitName(name, 16)}</span>${peekDot(name, !now.career)}<span class="ath-card__gap">Next out</span>${autoButton(name)}</div>
    <div class="next-out__rows">${near.map(({ p, k }) => html`<div class="${cls(k === i && "is-mine", k !== i && Math.abs(by(p)) <= WITH && "is-close")}" data-key="${p.id}" data-do="view_athlete" data-name="${goes(p.id)}"><b>${k + 1}</b>${flag(p.id, 12)}<span>${surname(goes(p.id))}</span><em>${k !== i && gap(p, k)}</em></div>`)}</div></div>` };
}
function yourAthletes(team: TeamRow[]): Html {
  const next = nextOut(), seen = inPicture(), sighted = (name: string) => !now.auto.has(name) && !!comingShoot(name);
  const gap = (p: Place) => p.place === 1 ? "Leader" : `+${formatMS(p.gap)}`, link = (name: string) => html`data-do="view_athlete" data-name="${name}" role="button" tabindex="0" data-key="${name}"`;
  const lines = (status: string, style: string, note: (a: TeamRow) => string) => team.filter((a) => a.status === status && a.name !== next?.name).map((a) => line(a, style, note(a), style === "is-waiting"));
  const ahead = new Set(events().filter((e) => e.nation === now.nation && e.checkpointType === "SHOOT" && e.tStart > now.time).map((e) => e.fullName));
  const scope = (a: TeamRow) => !now.moments && byThemselves(a.name) && ahead.has(a.name) && html`<button type="button" class="ath-scope" title="Watch their shots through the scope" aria-label="Scope" aria-pressed="${String(now.scope.has(a.name))}" data-do="athlete_scope" data-name="${a.name}"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="M10 1.500 V6 M10 14 V18.500 M1.500 10 H6 M14 10 H18.500"/></svg></button>`;
  const line = (a: TeamRow, style: string, note: string, more: boolean) =>
    html`<div class="ath-line ${style}" ${link(a.name)}><span class="ath-line__name">${a.name}</span><span class="ath-line__note">${note}</span>${style === "is-done" && a.place && html`<span class="ath-card__place">#${a.place.place}</span>`}${more && html`${scope(a)}${autoButton(a.name)}`}</div>`;
  return html`<div class="your-athletes-panel">${!inSummer() && !chasesHere().length && seasonLine()}${team.filter((a) => a.status === "On course").map((a) => html`<div class="${cls("ath-card", a.shooting && "is-shooting", (a.name === seen || now.sights === a.name) && "is-open")}" ${link(a.name)}>
      <div class="ath-card__top"><span class="ath-card__name"><span class="just-full">${fitName(a.name, 16)}</span><span class="${cls("just-slim", surname(a.name).length > 8 && "is-long")}">${surname(a.name)}</span></span>${peekDot(a.name, !now.career)}${a.place && html`<span class="ath-card__gap">${gap(a.place)}</span><span class="ath-card__place">#${a.place.place}</span>`}${scope(a)}${a.legs !== null && html`<span class="${cls("ath-card__legs", legsWord(a.legs) && `is-${legsWord(a.legs).toLowerCase()}`)}" title="Legs">${percent(a.legs)}</span>`}${paceButtons(a.name, true)}</div>${Number.isFinite(a.margin) && html`<div class="ath-card__danger">Leader ${a.margin} s behind, about to lap</div>`}<div class="ath-card__more"><div>${nervesTag(a)}${rivalLine(a.name)}${stakeLine(a.name)}
      ${a.legs !== null && html`<div class="meters">${legsMeter(a.legs, a.target!)}${a.aim !== null && aimMeter(a.aim)}</div>`}${paceButtons(a.name)}
      <div class="ath-card__where"><span>${a.where}</span>${a.shots && html`<b>${a.shots}</b>`}<span class="ath-card__form">Condition <b class="${a.form > 0 ? "is-up" : a.form < 0 ? "is-down" : ""}">${a.form > 0 ? "+" : a.form < 0 ? "\u2212" : ""}${Math.abs(a.form)}</b></span></div>${(a.order || sighted(a.name)) && html`<div class="ath-card__where">${a.order && html`<span class="ath-card__order">${a.order}</span>`}${sighted(a.name) && html`<button type="button" class="ath-sights__open" aria-expanded="${String(now.sights === a.name)}" data-do="card_sights" data-name="${a.name}">Sights</button>`}</div>`}${cardSights(a.name)}</div></div></div>`)}
    ${next?.card}${lines("Resting", "is-waiting", () => "Resting")}${lines("Lapped", "is-out", () => "Lapped")}${lines("Not started", "is-waiting", (a) => a.startsIn === null ? "Not started" : `Starts in ${formatMS(a.startsIn)}`)}${lines("Finished", "is-done", (a) => a.place ? gap(a.place) : "")}</div>`;
}

// ---- Range -------------------------------------------------------------------

/** The player's athletes: big targets with every bullet, and the place they are heading for. */
const shotKey = (s: Pick<RaceEvent, "fullName" | "checkpointIndex">) => `${s.fullName} ${s.checkpointIndex}`;
/** Shootings the player has just done or watched, and until when they are at least shown: the race can be far on by then. */
const justShot = new Map<string, number>(), SHOTS_SEEN = 6000;
function showShots(e: RaceEvent, opened: number): void {
  const t = performance.now();
  // Those of a teammate who shot right before were hidden behind this one
  for (const [key, until] of justShot) if (until > opened) justShot.set(key, t + SHOTS_SEEN); else justShot.delete(key);
  justShot.set(shotKey(e), t + SHOTS_SEEN);
  now.shownShots.delete(shotKey(e));
}
const stillShown = (s: RaceEvent) => s.nation === now.nation && (justShot.get(shotKey(s)) ?? 0) > performance.now();
function ownRange(onRange: OnRange[]): Html | false {
  const active = derived().shoots.some((s) => stillShown(s) && !onRange.some((a) => a.shoot === s)) ? rangeNow(derived().shoots, now.time, (s) => stillShown(s) ? Infinity : hangTime(now.pace)) : onRange;
  // Once it is gone it doesn't come back, also when the race goes faster
  for (const s of derived().shoots) if (s.nation === now.nation && s.shootEnd < now.time && !active.some((a) => a.shoot === s)) now.shownShots.add(shotKey(s));
  // Nothing in front of whoever is about to shoot for the player
  const soon = new Set(arriving().map(shotKey));
  const own = sortBy(active.filter((a) => a.shoot.nation === now.nation && !soon.has(shotKey(a.shoot)) && !now.shownShots.has(shotKey(a.shoot))), (a) => a.shoot.tStart);
  return own.length > 0 && html`<div class="${cls("big-ranges", own.length > 1 && "is-shared", own.length > 3 && "is-many")}">${own.map(({ shoot: s, fired, place }) => {
    const times = s.shotTimes!, hits = s.shotHits!, at = aimedAt(hits), all = fired === times.length, seconds = (i: number) => html`<span class="shot-time">${i < fired && html`${times[i].toFixed(1)}<span class="unit">sec</span>`}</span>`;
    // The whole shooting, from the mat to the last shot
    const total = html`<div class="shot-total">${all && `${sum(times.map((x) => round(x, 1))).toFixed(1)} sec`}</div>`;
    return html`<div class="big-range" data-key="${s.fullName} ${s.checkpointIndex}"><div class="big-range__top"><span class="big-range__name">${s.fullName}</span><span class="big-range__stance">${isProne(s) ? "Prone" : "Standing"}</span><span class="big-range__place">${ordinal(place)}</span></div>
      <div class="big-range__targets">${range(5).map((i) => {
        const here = range(fired).filter((k) => at[k] === i), hit = here.length ? here.some((k) => hits[k]) : null, pick = <T>(xs: T[]) => here.map((k) => xs[k]);
        return html`${seconds(i)}${target(hit, pick(s.shotX!), pick(s.shotY!), pick(hits), isProne(s), "", hit === false && (times.length === 5 || all))}`;
      })}${!isTeam() && total}</div>
      ${isTeam() && html`<div class="big-range__spares">${spareRounds(sparesLeft(fired))}${range(Math.max(0, fired - 5), 5).map(seconds)}${total}</div>`}</div>`;
  })}</div>`;
}
/** A small list: the leading rivals, or in interval starts everyone who is shooting. */
function rangeFeed(active: OnRange[], rivals: string[]): Html | false {
  const wins = firstWins(), shown = sortBy(wins ? sortBy(active.filter((a) => rivals.includes(a.shoot.id)), (a) => a.place).slice(0, 6) : active, (a) => a.shoot.tStart), stage = (a: OnRange) => derived().shoots.filter((s) => s.fullName === a.shoot.fullName && s.startOffset === a.shoot.startOffset).findIndex((s) => s === a.shoot) + 1;
  return shown.length > 0 && html`<div class="${cls("rival-range", !wins && "is-compact")}">${shown.map((a) => {
    const { fullName, nation } = a.shoot, prone = isProne(a.shoot);
    return html`<div class="${cls("range-row", nation === now.nation && "highlight")}" data-key="${fullName}"><div class="range-row-top"><div class="range-left">${flag(nation, 14)}<span class="range-name">${wins ? fullName : `${fullName[0]}. ${fullName.slice(fullName.lastIndexOf(" ") + 1)}`}</span>
        <span class="range-badge range-badge--stage">R${stage(a)}</span><span class="range-badge range-badge--${prone ? "prone" : "stand"}">${prone ? "P" : "S"}</span></div></div>
      <div class="range-row-bottom"><div class="dot-wrap">${targetStates(a.shoot, now.time).map((d) => html`<span class="${DOTS[d]}"></span>`)}</div>${isTeam() && spareRounds(sparesLeft(a.fired))}</div></div>`;
  })}</div>`;
}
function wholeRange(active: OnRange[]): Html {
  // With more athletes than mats, the next one waits until the mat is free
  const on = new Map<number, OnRange>();
  for (const a of sortBy(active, (a) => a.shoot.shootEnd < now.time ? 1 : 0, (a) => a.shoot.tStart)) if (!on.has(a.shoot.mat)) on.set(a.shoot.mat, a);
  return rangeScreen(`${venue(now.venue_id)!.name} range`, windFlag(wind()), [...on].map(([mat, { shoot: s, fired, place }]) => ({
    mat, who: s.fullName, name: s.short, nation: s.nation, own: s.nation === now.nation, prone: isProne(s),
    dots: targetStates(s, now.time).map((d) => DOTS[d]), spares: isTeam() ? sparesLeft(fired) : null, place: fired >= s.shotTimes!.length ? ordinal(place) : "",
  })), rangeBoard());
}
const STAGE_OPEN = 10; // athletes through a shooting before its standings take over, where they start one by one
/** Sped up, the picture falls behind and the mats do not: the standings go with the mats. */
const rangeClock = () => now.pace > 2 ? now.time : seenTime();
/** The shootings somebody is through by now, and the one to show. */
function rangeStages(): { stops: RaceEvent[]; k: number } {
  const t = rangeClock(), through = groupBy(derived().seen.filter((e) => e.checkpointType === "SHOOT" && e.tEnd <= t && !e.lapped), (e) => e.checkpointIndex);
  const stops = sortBy([...through.values()].map(([e]) => e), (e) => e.checkpointIndex), open = stops.filter((e) => firstWins() || through.get(e.checkpointIndex)!.length >= STAGE_OPEN);
  return { stops, k: now.rangeStage === "live" ? (open.at(-1) ?? stops[0])?.checkpointIndex ?? 0 : now.rangeStage };
}
/** Beside the mats: the standings after a shooting, with everybody who is over the timing line. */
function rangeBoard(): Html | false {
  const { stops, k } = rangeStages();
  if (!stops.length) return false;
  const rows = checkpointOrder(k, rangeClock()), own = rows.filter((r) => r.nation === now.nation);
  const name = (e: RaceEvent) => checkpointName(events(), e.checkpointIndex).replace(/After (.)/, (_, x: string) => x.toUpperCase());
  return html`<div class="range-board post-cover"><div class="range-board__top"><b>${name(stops.find((e) => e.checkpointIndex === k) ?? stops[0])}</b>${stops.length > 1 && html`<select class="form-control" aria-label="Shooting" data-change="range_stage"><option value="live" ${now.rangeStage === "live" && html`selected`}>Live</option>${stops.map((e) => html`<option value="${e.checkpointIndex}" ${e.checkpointIndex === now.rangeStage && html`selected`}>${name(e)}</option>`)}</select>`}</div>
    <div class="range-board__rows">${boardRows(rows, own.find((r) => r.fresh) ?? own[0])}</div></div>`;
}

// ---- Standings ---------------------------------------------------------------

const FOCUS_SEC = 9; // however fast the race goes
/** "Live" shows the standings that matter most to the player's athletes, and stays with one for a while before moving on. */
function follow(): void {
  const next = focusCheckpoint(derived().seen, now.nation, firstWins(), seenTime());
  if ((next.k === now.focus.k && next.name === now.focus.name) || (now.running && performance.now() - now.focusSince < 1000 * FOCUS_SEC)) return;
  now.focusSince = performance.now();
  now.focus = next;
}
interface Standing { id: string; who: string; nation: string; place: number; name: string; runner?: string; shots: string; gap: string; moved?: number; home?: boolean; fresh?: boolean }
const boardAt = () => now.checkpoint === "live" ? now.focus.k : now.checkpoint;
/** "Live" where the first across the line wins: the order on the course right now. It is worked out once a second, so that it can be read. */
const onCourse = () => now.checkpoint === "live" && firstWins();
let order: { race: unknown; level: unknown; at: number; time: number; title: string; rows: Standing[] } | null = null;
function courseOrder(): { title: string; rows: Standing[] } {
  const t = seenTime(), at = performance.now();
  const level = levelNow();
  if (order?.race === now.race && order.level === level && (order.time === t || (at - order.at < 1000 && t >= order.time))) return order;
  const ev = derived().seen, here = livePlaces(events(), t), all = sortBy(here, (p) => seenPlace(isTeam() ? p.id : p.fullName) ?? p.place), lead = all[0], on = groupBy(ev.filter((e) => e.tStart <= t), (e) => e.id), last = Math.max(...ev.map((e) => e.checkpointIndex));
  const rows = all.map((p, i): Standing => {
    const own = on.get(p.id)!, e = own.findLast((e) => e.fullName === p.fullName) ?? own.at(-1)!, home = own.some((e) => e.checkpointIndex === last && e.tEnd <= t);
    return { id: p.id, who: p.fullName, nation: e.nation, place: i + 1, name: isTeam() ? p.id : p.fullName, runner: isTeam() ? surname(p.fullName) : undefined, shots: shotsOf(p.id, last, t), home, gap: i === 0 ? "" : !home && e.checkpointType === "SHOOT" && e.tEnd > t ? "Range" : `+${formatMS(Math.max(0, p.gap))}` };
  });
  const two = rows.filter((r) => level?.some((x) => x.name === r.who));
  if (two.length === 2 && Math.abs(rows.indexOf(two[0]) - rows.indexOf(two[1])) === 1) rows.splice(rows.indexOf(two[0]), 2, ...sortBy(two, (r) => surname(r.who)).map((r) => ({ ...r, place: two[0].place, gap: two[0].gap })));
  const e = lead && on.get(lead.id)?.at(-1), title = !e ? "" : rows[0].home ? "Finish" : `${e.leg === undefined ? "" : `Leg ${e.leg} \u00b7 `}Lap ${e.lap} of ${e.laps}`;
  order = { race: now.race, level, at, time: t, title, rows };
  return order;
}
/** How they shot until then: every shooting, or in relays penalty loops and spare rounds. */
function shotsOf(id: string, k: number, t: number): string {
  const own = derived().seen.filter((e) => e.id === id && e.checkpointType === "SHOOT" && e.checkpointIndex <= k && e.tEnd <= t && !e.lapped);
  return !isTeam() ? own.map((e) => e.misses ?? 0).join("+") : own.length ? `${sum(own.map((e) => e.misses ?? 0))}+${sum(own.map(spares))}` : "";
}
/** The times at a point of the course, once they are seen to get there. */
function checkpointOrder(k: number, t = seenTime()): Standing[] {
  const ev = derived().seen, came = new Map(ev.filter((e) => e.checkpointIndex === k).map((e) => [e.fullName, e.tEnd]));
  return leaderboardAt(ev, k, t).map((l) => ({
    id: l.id, who: l.fullName, nation: l.nation, place: l.place, name: l.label, runner: isTeam() && l.label === l.nation ? surname(l.fullName) : undefined, shots: isTeam() ? l.total : shotsOf(l.id, k, t),
    gap: l.place === 1 ? formatMS(l.raceTime) : `+${formatMS(l.gap)}`, moved: k > 1 ? l.moved : 0, fresh: !isOver() && t - (came.get(l.fullName) ?? 0) < 6 * Math.max(1, now.pace),
  }));
}
function leaderboard(): Html {
  const k = boardAt(), rows = onCourse() ? courseOrder().rows : checkpointOrder(k), ev = events(), t = seenTime(), last = Math.max(...ev.map((e) => e.checkpointIndex)), nationOf = new Map(ev.map((e) => [e.id, e.nation]));
  if (!rows.length && now.checkpoint === "live") return html`<div class="board-live__none is-waiting"></div>`;
  if (!rows.length) return html`<div class="board-live__none">${isTeam() ? "No teams yet" : "No athletes yet"}</div>`;
  // The lapped come last
  const gone = onCourse() || k === last ? [...lappedBy(ev, t)].filter((id) => !rows.some((r) => r.id === id)) : [], star = now.checkpoint === "live" ? rows.find((r) => r.who === now.focus.name) ?? rows.find((r) => r.nation === now.nation) : undefined;
  return boardRows(rows, star, gone.map((id) => ({ id, nation: nationOf.get(id)! })));
}
/** `star`: stays in sight however far down they are. */
function boardRows(rows: Standing[], star?: Standing, gone: { id: string; nation: string }[] = []): Html {
  const twice = groupBy(rows, (r) => surname(r.name));
  const short = (n: string) => n.length === 3 ? n : (twice.get(surname(n))?.length ?? 0) > 1 ? `${n[0]}. ${surname(n)}` : surname(n);
  return html`<div class="board-live">${rows.map((r, i) => html`<div class="${cls("board-live__row", r.nation === now.nation && "is-own", r === star && "is-star", r.fresh && "is-fresh", r.home && !rows[i + 1]?.home && "is-last-home", r.place <= 3 && "is-top")}" data-key="${r.id} ${isTeam() ? "" : r.who}" role="button" tabindex="0" data-do="view_athlete" data-name="${r.who}">
      <b class="board-live__place">${r.place}</b><img src="${flagFile(r.nation)}" alt=""><span class="board-live__name">${short(r.name)}${r.runner && html` <small>${r.runner}</small>`}</span>
      <i class="${r.moved ? r.moved > 0 ? "is-up" : "is-down" : ""}">${!!r.moved && `${r.moved > 0 ? "\u25b2" : "\u25bc"}${Math.abs(r.moved)}`}</i><span class="board-live__shots">${r.shots}</span><span class="${cls("board-live__gap", r.gap === "Range" && "is-range")}">${r.gap}</span></div>`)}
    ${gone.map(({ id, nation }) => html`<div class="${cls("board-live__row is-gone", nation === now.nation && "is-own")}" data-key="${id} gone"><b class="board-live__place"></b><img src="${flagFile(nation)}" alt=""><span class="board-live__name">${short(id)}</span><i></i><span></span><span class="board-live__gap">LAP</span></div>`)}</div>`;
}
function startlist(): Html {
  const st = statusAt(now.race!, now.time), line = (s: typeof st[number], cells: (Html | string | null)[]) => ({ cells, highlight: s.nation === now.nation, more: html`data-do="view_athlete" data-name="${s.fullName}"` });
  if (!isTeam()) return table(["", "Name", "Status"], st.map((s) => line(s, [flag(s.nation, 14), s.fullName, s.status])));
  // A header row per nation followed by its legs
  const legs = groupBy(now.race!.engine.draws.flatMap((d, i) => d?.athletes.map((a) => ({ name: a.fullName, leg: i + 1 })) ?? []), (x) => x.name), first = (n: string) => Math.min(...legs.get(n)!.map((l) => l.leg));
  return table(["", "Name", "Status"], sortBy([...groupBy(st, (s) => s.nation)], ([n]) => n).flatMap(([nation, own]) => [
    { cells: [flag(nation, 14), html`<b>${nation}</b>`, ""], highlight: nation === now.nation },
    ...sortBy(own, (s) => first(s.fullName)).map((s) => line(s, ["", html`<span class="startlist-leg"><span class="pill pill-bib">${legs.get(s.fullName)!.map((l) => `L${l.leg}`).join(" ")}</span> ${s.fullName}</span>`, s.status])),
  ]));
}

// ---- Around the race ---------------------------------------------------------

function liveFeed(): Html[] {
  const clock = seenTime();
  // A lapped team is there by its nation: a click is about whoever was on the course
  const who = (l: { name: string; t: number }) => l.name.length === 3 ? events().findLast((e) => e.id === l.name && e.tStart <= l.t)?.fullName ?? "" : l.name;
  return derived().story.filter((l) => l.t <= clock).slice(-80).reverse().map((l, i) => html`<div role="button" tabindex="0" data-do="watch_athlete" data-name="${who(l)}" class="${cls("feed-item", !!now.follow && who(l) === now.follow && "is-watched", l.tone && `is-${l.tone}`, l.own && "is-own", i === 0 && "is-new")}" data-key="${l.t} ${l.name} ${l.text}">${l.nation && html`<img src="${flagFile(l.nation)}" alt="">`}
    <div><div class="feed-item__name">${l.name}</div><div class="feed-item__text">${l.text}</div></div>${who(l) && peekDot(who(l), !now.career)}</div>`);
}
function boardHtml(board: FinishBoard | null): Html {
  if (!board) return html`<div class="finish-board__empty">\u2013:\u2013\u2013.\u2013</div>`;
  return html`<div class="finish-board__title">${board.title}</div><div class="finish-board__rows">${board.rows.map((r) => html`<div class="${cls("finish-row", r.own && "is-own", r.new && "is-new")}" data-key="${r.who}" role="button" tabindex="0" data-do="view_athlete" data-name="${r.who}"><span class="finish-row__place">${r.place}</span>
    <img src="${flagFile(r.nation)}" alt=""><span class="finish-row__name">${fitName(r.name, 16)}</span><span class="finish-row__shots">${r.shooting}</span><span class="finish-row__time">${formatTenths(r.time)}</span>
    <span class="finish-row__gap">${r.place > 1 && `+${r.gap < 60 ? r.gap.toFixed(1) : formatTenths(r.gap)}`}</span></div>`)}</div>`;
}
/** The film is a little behind, and so is the board: times show when they cross the line. */
const lineClock = () => tracksideWorks() ? Math.min(filmClock(), now.time) : now.time;
/** The same for what is told about the race. If the film has stopped somewhere, the race goes on without it. */
function seenTime(): number {
  const line = lineClock(), at = performance.now();
  if (line !== moved.line || !now.running || photoOn()) moved = { line, at };
  return isOver() || at - moved.at > 3000 ? now.time : line;
}
let moved = { line: -1, at: 0 };
function finishLine(): Html {
  return finishScreen(`${venue(now.venue_id)!.name} finish`, boardHtml(finishBoard(events(), lineClock(), now.nation)));
}

const foesHere = () => new Set(unique(events().filter((e) => e.nation === now.nation).map((e) => e.fullName)).map(rivalHere).filter(Boolean));
// ---- The pace to chase ---------------------------------------------------------

const rated = (name: string) => findAthlete(name)?.overall_rating ?? 60;
/** Their rival, or whoever is about as good; best somebody who is out there already. */
function chaseRival(name: string): string {
  const known = rivalHere(name);
  if (known) return known;
  const own = rated(name), starts = startsOf(), from = starts.get(name) ?? 0;
  return sortBy([...starts].filter(([n]) => n !== name && findAthlete(n)?.nation !== now.nation), ([n, at]) => Math.abs(rated(n) - own) + (at > from ? 4 : 0))[0]?.[0] ?? "";
}
const startsOf = () => new Map(events().map((e) => [e.fullName, e.startOffset]));
const GOALS: [Goal, string][] = [["win", "Leader"], ["flowers", "Top 6"], ["points", "Top 40"], ["rival", "Rival"]];
/** What they chase; until the player says something else, what is in reach. */
function goalOf(name: string): Goal | null {
  if (firstWins() || !mine().includes(name)) return null;
  const chosen = now.chases.get(name);
  if (chosen !== undefined) return chosen;
  const all = [...startsOf().keys()];
  return usualGoal(1 + all.filter((n) => rated(n) > rated(name)).length, all.length);
}
let paced: { key: string; race: unknown; pace: PaceNow | null } | null = null;
type PaceNow = { pace: Chased; label: string };
/** Whoever they ski against now. The same one as long as nothing has changed. */
function chasing(name: string, time = now.time, goal = goalOf(name)): PaceNow | undefined {
  if (!goal) return undefined;
  const ev = events(), k = ev.filter((e) => e.fullName === name && e.tEnd <= time).length, home = goal === "flowers" || goal === "points" || goal === "win" ? Math.floor(time / 60) : 0, key = [name, goal, k, home].join();
  if (paced?.key !== key || paced.race !== now.race) {
    const { raceType } = now.race!.engine.draws[0]!, found = paceFor(ev, FORMATS[raceType], name, goal, time, goal === "rival" ? chaseRival(name) : "", rated);
    paced = { key, race: now.race, pace: found && { pace: found, label: found.who ? surname(found.who) : goal === "win" ? "Winning pace" : `${GOALS.find(([g]) => g === goal)![1]} pace` } };
  }
  return paced.pace ?? undefined;
}
/** Whom the one in the picture chases, and how far away that is. */
function chaseBar(name: string): Html | false {
  const goal = goalOf(name);
  if (firstWins() || beforeStart() || !mine().includes(name) || !statusAt(now.race!, now.time).some((s) => s.fullName === name && s.status === "On course")) return false;
  const pace = chasing(name), own = events().filter((e) => e.fullName === name), by = pace ? chasedBy() ?? aheadAt(own, pace.pace, now.time) : null, field = startsOf().size;
  return html`<div class="watch__chase"><span>Chase</span>${GOALS.filter(([g]) => g !== "points" || field >= 45).map(([g, label]) => html`<button type="button" class="${cls(g === goal && "is-on")}" aria-pressed="${String(g === goal)}" data-do="chase_pace" data-name="${name}" data-goal="${g}">${label}</button>`)}
    ${pace && by !== null && html`<b class="${by > 0 ? "is-behind" : "is-ahead"}">${goal === "rival" || goal === "win" ? html`<em>${pace.label}</em>` : ""}${by > 0 ? "+" : "\u2212"}${Math.abs(by) < 60 ? Math.abs(by).toFixed(1) : formatMS(Math.abs(by))}</b>`}</div>`;
}
on({
  /** A second click: nobody. */
  chase_pace({ name, goal }) { now.chases.set(name, goalOf(name) === goal ? null : goal as Goal); },
});

/** The race from beside the track with the map in a corner; only the map where the browser can't draw the rest. */
function watching(map: Html): Html {
  if (!tracksideWorks()) return map;
  if (zeroing()) return html`<div class="watch is-track is-zeroing">${zeroView(placeAt(0), coached().map((n) => findAthlete(n)!), now.race!.engine.bibs, () => turned)}</div>`;
  const who = coursePositions(events(), now.time).some((p) => p.fullName === now.follow) ? now.follow : inPicture(), a = findAthlete(who), more = who === inPicture() ? aheadOf() : null;
  return html`<div class="watch is-track"><div class="watch__view" id="trackside" data-own></div>${map}${a && chaseBar(a.fullName)}${byeCard()}
    ${a && html`<div class="watch__who"><button type="button" data-do="watch_next" data-by="-1" aria-label="The athlete before">\u2039</button>${flag(a.nation, 17)}<button type="button" class="watch__name" data-do="view_athlete" data-name="${a.fullName}"><span class="just-whole">${fitName(a.fullName)}</span><span class="just-short">${surname(a.fullName)}</span></button><button type="button" data-do="watch_next" data-by="1" aria-label="The next athlete">\u203a</button>${now.follow && html`<button type="button" class="watch__auto" data-do="watch_auto">Auto</button>`}
      ${more && html`${more.text && html`<span>${more.text}</span>`}${Math.abs(more.climb) >= 3 && html`<i class="${more.climb > 0 ? "is-up" : "is-down"}">${more.climb > 0 ? "\u25b2" : "\u25bc"} ${Math.abs(more.climb)}%</i>`}`}</div>`}</div>`;
}
function filmTrack(): void {
  const box = trackBox();
  if (coming && coming !== box) stopComing();
  if (box && !coming && (now.over ? tracksideWorks() : true)) updateTrackside(box, { ...sceneAt(now.time), post: now.over });
}
/** The place as it is at that time of the race. */
const placeAt = (time: number): StagePlace => {
  const { engine } = now.race!, [{ raceType, athletes: [one] }] = engine.draws as { raceType: RaceType; athletes: { gender: Gender }[] }[];
  return { venue: now.venue_id, km: FORMATS[raceType].skiKm[one.gender], day: dayHere(), snow: inSummer() ? 0 : snowAt(engine, time), wind: round(10 * windAt(engine.wind, time)) / 10, summer: inSummer(), crowded: crowded(), home: hostCountry() || now.nation, own: atHome(), team: isTeam() };
};
/** Whoever is about to shoot for the player: the camera goes in with them. */
/** When two come to the line almost together the camera is with them, unless the player has picked somebody else. */
const photoOf = (time: number) => { const p = photoDue(); return p && !now.follow && now.pace <= 2 && time > p.at - PHOTO_FROM && time < p.at + 2 ? p.pair.find((x) => x.nation === now.nation)?.name ?? p.pair[0].name : ""; };
/** Nor does it leave somebody who comes home for the last time. */
const byeOf = (time: number) => now.pace > 2 ? "" : lastRaces().find(({ name }) => { const e = homeOf(name); return e?.nation === now.nation && time > e.tEnd - 16 && time < e.tEnd + 6; })?.name ?? "";
const comingIn = (time: number) => { const [e] = arriving(); return e && time >= seenFrom(e) - 0.01 ? e.fullName : ""; };
function sceneAt(time: number): Scene {
  const { engine } = now.race!, leaders = bibs(), d = derived();
  const who = comingIn(time) || now.follow || inPicture(), pace = who ? chasing(who, time) : undefined;
  const colors = new Map(leaders ? [[leaders.yellow, "yellow"], [leaders.red, "red"]].flatMap(([n, c]) => n ? [[n, c!]] : []) as [string, string][] : []);
  return {
    events: events(), seen: d.seen, shoots: d.shoots, type: engine.draws[0]!.raceType, ...placeAt(time), time, pace: now.pace, running: now.running,
    byes: lastRaces(), photo: photoDue(), nation: now.nation, follow: comingIn(time) || photoOf(time) || now.follow || byeOf(time), coming: !!comingIn(time), alone: new Set([...now.auto].filter((n) => !now.scope.has(n))), starts: startsUntil(), together: firstWins(), places: placesNow(unique(coursePositions(events(), time).map((p) => p.fullName))), bibs: colors, numbers: engine.bibs, known: new Set([...rivalsToFollow(events(), now.nation, d.favourites, firstWins(), time), ...foesHere()]), ghost: pace ? { id: pace.pace.id, of: who, events: pace.pace.events, label: pace.label } : null,
  };
}
function mapFlags(rivals: string[]): void {
  const here = coursePositions(events(), now.time).filter((p) => isTeam() || p.nation === now.nation || rivals.includes(p.id) || foesHere().has(p.fullName)), places = placesNow(here.map((p) => p.fullName)), ids = isTeam() ? unique(events().map((e) => e.id)).sort() : [];
  const foes = foesHere();
  updateMap(coursePath(now.venue_id), here.map((p) => {
    const foe = foes.has(p.fullName) || p.nation === now.league?.against || (p.nation !== now.nation && !!now.league?.group?.includes(p.nation)), own = p.nation === now.nation, place = places.get(p.fullName)?.place;
    // In a pack only the front three rivals are named; in interval starts all of them, as long as there is room
    const name = firstWins() && !own && !foe && ((place ?? 0) > 3 || (isTeam() && !place)) ? "" : isTeam() ? p.nation : p.fullName.slice(p.fullName.lastIndexOf(" ") + 1);
    return {
      id: p.id, who: p.fullName, nation: p.nation, x: p.x, own, side: isTeam() && !own ? ids.indexOf(p.id) % 5 - 2 : 0, small: isTeam() && !own, foe, minor: !name || (!firstWins() && !own && !foe),
      label: isTeam() && !name ? "" : `${place ?? ""} ${name}`.trim(),
    };
  }));
}

/** The standings worth looking back at: after every shooting, at the changeovers and at the finish. */
function checkpointOptions(): Html[] {
  const stops = sortBy([...new Map(events().filter((e) => e.checkpointType === "SHOOT" || e.isFinish).map((e) => [e.checkpointIndex, e])).values()], (e) => e.checkpointIndex);
  const option = ({ checkpointIndex: k }: RaceEvent) => html`<option value="${k}" ${k === now.checkpoint && html`selected`}>${checkpointName(events(), k).replace(/^Leg \d+ \u00b7 /, "")}</option>`;
  return isTeam() ? [...groupBy(stops, (e) => e.leg!)].map(([leg, own]) => html`<optgroup label="Leg ${leg}">${own.map(option)}</optgroup>`) : stops.map(option);
}
function raceTab(): Html {
  follow();
  const d = derived(), t = now.time, team = sortBy(teamRows(), (a) => a.name === now.moments?.at?.name ? 0 : 1), active = rangeNow(d.shoots, t, hangTime(now.pace)), rivals = rivalsToFollow(events(), now.nation, d.favourites, firstWins(), t);
  const speed = (id: string, label: string) => html`<button type="button" class="${cls("bm-btn bm-btn--speed", String(now.speed) === id && "active")}" data-do="race_speed" data-speed="${id}">${label}</button>`;
  const screen = (id: "range" | "finish", label: string) => html`<button type="button" id="${id}_button" class="${cls("bm-btn", id === "finish" && d.runs.some((r) => Math.abs(r.fin - t - 8) < 10) && "is-live")}" aria-pressed="${String(now.over === id)}" data-do="race_over" data-screen="${id}">${label}</button>`;
  const here = coursePositions(events(), t), mine = here.filter((p) => p.nation === now.nation), lead = (mine.length ? mine : here).reduce<typeof here[number] | null>((a, p) => !a || p.lap > a.lap ? p : a, null);
  const { climb: hill } = now.race!.engine.course ?? PLAIN, k = boardAt(), viewed = findAthlete(now.viewer);
  return html`<div class="${cls("race-shell", inSummer() && "is-summer")}"><div class="race-controls"><button type="button" id="start_pause" class="bm-btn bm-btn--primary" data-do="start_pause">${now.running ? "Pause" : "Start"}</button>
      ${!now.moments && html`<div class="race-controls__group">${speed("auto", "Auto")}${speed("1", "1\u00d7")}${speed("15", "15\u00d7")}</div>`}<button type="button" class="bm-btn" data-do="skip_to_finish">Skip to Finish</button>
      <div class="race-clock ${now.running ? "is-running" : "is-paused"}"><div class="race-clock__label">RACE TIME</div><div class="race-clock__time">${formatHMS(t)}</div></div>
      <div class="race-controls__right">${screen("range", "Range")}${screen("finish", "Finish line")}<button type="button" class="bm-btn" data-do="race_drawer">Startlist</button>${isOver() && html`<button type="button" class="bm-btn bm-btn--primary" data-do="show_results">Show Results</button>`}</div></div>
    <div class="${cls("race-body", now.over ? `is-${now.over}` : tracksideWorks() && "is-big")}"><div class="race-col"><div class="race-col__title"><div class="shiny-html-output">${flag(now.nation, 13)}<strong>${countryName(now.nation)}</strong></div></div><div class="race-col__body">${yourAthletes(team)}</div></div>
      <div class="race-col">${skyPanel(t)}<div id="zero_room">${zeroRoom()}</div>${watching(courseMap(lead ? `Lap ${lead.lap} / ${lead.laps}` : "", { level: snowAt(now.race!.engine, t), wind: wind() }, RANGE_AT, [0, CLIMB_ON_MAP].map((more) => (hill.part - 1 + hill.from + more) / LAP_PARTS * RANGE_AT) as [number, number], "map"))}<div id="own_range">${(!now.moments || now.moments.begun) && ownRange(active)}</div><div id="coach_call">${!(now.moments?.at && !now.moments.begun) && coachCall(team)}</div>
        <div class="race-col__title race-col__title--split"><span>${onCourse() ? courseOrder().title : checkpointName(events(), k).replace(/After (.)/, (_, x: string) => x.toUpperCase()).replace(/, lap \d+$/, "")}</span><select class="form-control" data-change="race_checkpoint"><option value="live" ${now.checkpoint === "live" && html`selected`}>Live</option>${checkpointOptions()}</select></div><div class="race-col__body" id="leaderboard">${leaderboard()}</div></div>
      <div class="race-col">${startClock()}${duelPanel()}${chasePanel()}<div class="race-range">${rangeFeed(active, rivals)}</div><div class="race-col__title">Live</div><div class="race-col__body">${liveFeed()}</div></div>
      ${momentBriefing(team)}${now.over === "range" && wholeRange(active)}${now.over === "finish" && finishLine()}
      <div class="${cls("race-drawer", now.drawer && "is-open")}" id="race_drawer"><div class="left-tab-strip">${(["startlist", "athlete"] as const).map((x) => html`<button class="${cls("left-tab-btn", now.drawerTab === x && "active")}" data-do="drawer_tab" data-tab="${x}">${x === "startlist" ? "Startlist" : "Athlete"}</button>`)}
          <button class="left-tab-btn race-drawer__close" data-do="race_drawer">\u00d7</button></div>
        <div class="left-tab-content"><div class="left-tab-panel active" id="startlist">${now.drawer && (now.drawerTab === "startlist" ? startlist()
          : html`<div class="bm-bio bm-bio--compact">${viewed ? athletePanel(viewed, app.career, events(), t) : html`<div class="bio-wrap"><div class="bio-empty">No athlete selected</div></div>`}</div>`)}</div></div></div></div></div>`;
}
afterRender(() => {
  if (!racing()) return;
  mapFlags(rivalsToFollow(events(), now.nation, derived().favourites, firstWins(), now.time));
  if (now.over === "finish") updateLine(derived().runs, lineClock, render);
  filmTrack();
});

// ---- Results -----------------------------------------------------------------

const results = () => computeResults(now.race!, now.race_type, isPursuit());
/** Sprint & Pursuit: the sprint is done and the pursuit hasn't been run yet. */
const pursuitNext = () => isQuick() && quick.type === "SPPU" && !now.seed;
on({
  show_results() {
    now.view = "results";
    if (results().some((r) => r.nation === now.nation && r.rank <= 3)) play("cheer", 0.4);
  },
  back_to_race() { now.view = "race"; },
  replay: decisive,
  flowers: ceremony,
  next_race() {
    now.seed = sprintTop60(results() as SoloResult[]);
    now.race_type = "PU";
    now.roster = pursuitRoster(now.seed);
    if (inMoments) playMoments();
    else startRace();
  },
  finish_race() {
    closeTeams();
    if (now.league) return leagueDone(results(), unique(events().map((e) => e.fullName)));
    if (!now.career) return anotherRace();
    if (inSummer()) storeSummerRace(career(), now.career.gender as Gender, results() as SoloResult[]);
    else {
      recordRace(career(), results(), now.career, unique(events().map((e) => e.fullName)), new Map([...now.wishes].filter(([n]) => !globeFoe(n))));
    }
    for (const [name, r] of Object.entries(career().rivals)) if (!inSummer() && r.last?.key === raceKey(now.career)) notify(duel(career(), name, r), "message", 8);
    noteCareerShots(career(), now.byHand);
    notify("Results saved.", "message", 2);
    newRace({});
    raceDone();
  },
  quick_exit() { app.modal = dialog("Exit Race?", html`Are you sure you want to leave this race?`, html`${button("Cancel", "modal_close")}${button("Leave", "quick_leave", "bm-btn--danger")}`); },
  quick_leave() {
    app.modal = null;
    anotherRace();
  },
  career_exit_race() {
    app.modal = dialog("Exit Race?", html`Are you sure you want to leave this race and return to HQ?`, html`${button("Cancel", "modal_close")}${button("Leave", "career_leave_race", "bm-btn--danger")}`);
  },
  career_leave_race() {
    app.modal = null;
    newRace({});
    raceDone();
  },
});
/** Quick Race again, from choosing the race on. */
function anotherRace(): void {
  newRace({});
  go("team");
}
let raceDone = () => go("career");
/** Where a career goes on after a race. */
export const afterRace = (f: () => void): void => { raceDone = f; };

let leagueDone: (results: Result[], people: string[]) => void = () => {};
/** Where the Ultimate league goes on after a race. */
export const afterLeagueRace = (f: typeof leagueDone): void => { leagueDone = f; };

export function screen(top: Html): Html {
  if (now.view === "results") {
    return html`<div class="mode-shell">${resultsScreen({ ...now, place: placeAt(now.time) }, results(), events(), html`<button type="button" class="bm-btn" data-do="back_to_race">\u2190 Back to Race</button>${decided() && html`<button type="button" class="bm-btn" data-do="replay">Replay</button>`}${honoured() && html`<button type="button" class="bm-btn" data-do="flowers">Flower ceremony</button>`}
      ${pursuitNext() ? html`<button type="button" class="bm-btn bm-btn--primary" data-do="next_race">Start Pursuit \u2192</button>` : html`<button type="button" class="bm-btn bm-btn--primary" data-do="finish_race">${isQuick() ? "Done" : "Finish & Save"}</button>`}`)}</div>`;
  }
  return html`<div class="mode-shell"><div class="mode-topbar">${top}</div><div class="tabbable"><div class="tab-content"><div class="tab-pane active" data-key="${now.tab}">${now.tab === "Race" && now.race ? raceTab() : setupTab()}</div></div></div></div>`;
}
addScreen("quick", () => screen(now.race ? html`<div class="mode-topbar__left"></div><div class="mode-topbar__center"><div class="bm-topbar__title">${venue(now.venue_id)!.name} \u2014 ${raceTitle(now.race_type, now.gender)}</div></div>
  <div class="mode-topbar__right"><button type="button" class="btn bm-topbtn is-main" data-do="quick_exit">Exit Race</button>${settingsButton()}</div>` : html`<button type="button" class="btn btn-default" data-do="home">\u2190 Home</button>${settingsButton()}`));
addScreen("career_race", () => screen(html`<div class="mode-topbar__left"></div><div class="mode-topbar__center"><div class="bm-topbar__title">${venue(now.venue_id)!.name} \u2014 ${raceTitle(now.race_type, now.gender)}</div></div>
  <div class="mode-topbar__right"><button type="button" class="btn bm-topbtn is-main" data-do="career_exit_race">Exit Race</button>${settingsButton()}</div>`));
