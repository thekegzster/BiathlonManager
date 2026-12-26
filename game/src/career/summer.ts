// The summer before a season: one stop a month, each with two camps that have room for a few. The
// player says who goes where, everyone else trains at home. Camps make athletes better and most of
// them tired; who is worn out learns little and gets hurt. It ends with a roller-ski race against
// guests from other countries, the first look at who is in shape before the teams are picked. The
// player says who starts there, too.
import type { Gender, Starter } from "../core/types.ts";
import { chance, exponential, pickOne, pickSome, shuffle, uniform } from "../core/rng.ts";
import { clamp, interpolate, mean, range, round, sortBy, top, without } from "../core/util.ts";
import { computeResults, type SoloResult } from "../race/results.ts";
import { runRace } from "../race/simulate.ts";
import { careerHistory, REAL_SEASONS } from "./history.ts";
import { changeMood } from "./mood.ts";
import { growAge, growthLeft, growthShare } from "./potential.ts";
import { GENDERS, ownAthletes } from "./squads.ts";
import { addEnergy, currentAthletes, expectedRanks, getDev, limitForm, raceField, SHOOTING_YEARS, tiredness } from "./training.ts";
import type { Career, Person, SeasonLine, Skill, Skills, Summer, SummerNote } from "./types.ts";

export interface Camp {
  label: string;
  /** What it looks like on screen. */
  scene: "peaks" | "range" | "hill" | "sea" | "team" | "road";
  venues: string[];
  places: [number, number];
  /** Rating points for somebody young with room to grow. */
  gain: Partial<Skills>;
  energy: number;
  mood?: number;
  /** Chance to get hurt. */
  risk?: number;
  /** Only up to this age. */
  young?: number;
}
export const CAMPS: Record<string, Camp> = {
  altitude: { label: "Altitude camp", scene: "peaks", venues: ["Livigno", "Font-Romeu", "Sierra Nevada", "Bormio"], places: [4, 6], gain: { ski: 1.1 }, energy: -30 },
  hills: { label: "Mountain runs", scene: "hill", venues: ["Obertilliach", "Ramsau", "Le Grand-Bornand", "Sjusj\u00f8en"], places: [3, 5], gain: { ski: 1.5 }, energy: -42, risk: 0.12 },
  rollers: { label: "Roller-ski camp", scene: "road", venues: ["Oberhof", "Ruhpolding", "Nov\u00e9 M\u011bsto", "Ot\u00e4p\u00e4\u00e4"], places: [5, 7], gain: { ski: 0.7, stand: 0.3 }, energy: -20 },
  bikes: { label: "Cycling week", scene: "road", venues: ["Mallorca", "Girona", "Lake Garda"], places: [4, 6], gain: { ski: 0.7 }, energy: -24, mood: 4 },
  talents: { label: "Talent camp", scene: "hill", venues: ["Lenzerheide", "Pokljuka", "Osrblie"], places: [4, 6], gain: { ski: 0.8, prone: 0.5, stand: 0.5 }, energy: -24, young: 23 },
  shooting: { label: "Shooting camp", scene: "range", venues: ["Hochfilzen", "Antholz", "Kontiolahti"], places: [5, 7], gain: { prone: 0.7, stand: 0.7 }, energy: -12 },
  standing: { label: "Standing only", scene: "range", venues: ["Ruhpolding", "\u00d6stersund", "Arber"], places: [4, 5], gain: { stand: 1.4 }, energy: -10 },
  prone: { label: "Prone clinic", scene: "range", venues: ["Oberhof", "Hochfilzen", "Pokljuka"], places: [4, 5], gain: { prone: 1.4 }, energy: -8 },
  trip: { label: "Team trip", scene: "team", venues: ["Lofoten", "the Dolomites", "Iceland", "the Tatras"], places: [6, 9], gain: {}, energy: 18, mood: 11 },
  sea: { label: "Week by the sea", scene: "sea", venues: ["Crete", "Sardinia", "Croatia", "the Algarve"], places: [4, 6], gain: {}, energy: 45, mood: 6 },
};
const HARD = ["altitude", "hills", "rollers", "bikes", "talents"], EASY = ["shooting", "standing", "prone", "trip", "sea"];
/** August and September are only in careers from when the summers were longer. */
export const MONTHS = ["June", "July", "August", "September"];
const STOPS = 2;
const HOME_ENERGY = 24, LAST_REST = 8;
const HOME_GAIN = 0.12;
const ELSEWHERE = 1 / 6; // what a month of camps brings the athletes of other countries, in rating points
const CAMP_WORTH = 4 / 3;
const STEP_UP = 0.13; // chance that somebody young makes a step over the summer
const GUESTS = 16;
/** Places in the roller-ski race for the men and for the women of a team. */
export const ROLLER_PLACES = 10;
const SKILLS: Skill[] = ["ski", "prone", "stand"];

/** A new summer, with the camps of every month. */
export function newSummer(st: Career, months = STOPS): Summer {
  const hard = shuffle(HARD), easy = shuffle(EASY);
  const stops = range(months).map((i) => shuffle([hard[i], easy[i]]).map((kind) => {
    const { venues, places: [from, to] } = CAMPS[kind];
    return { kind, venue: pickOne(venues), places: from + Math.floor(uniform(0, to - from + 1)) };
  }));
  const s: Summer = { stop: 0, stops, sent: [[], []], notes: {}, wish: null, race: null };
  s.wish = newWish(st, s);
  return s;
}
/** Still something of the summer to come before the preseason. */
export const inSummer = (st: Career): boolean => !!st.offseason && !st.offseason.team && !st.job.talks && !!st.offseason.summer;
/** The camps are over and the race hasn't started: who goes there? */
export const pickingRacers = (s: Summer): boolean => s.stop >= s.stops.length && !s.race;
export const canGo = (a: { age: number | null }, kind: string): boolean => (a.age ?? 27) <= (CAMPS[kind].young ?? Infinity);

/** What an athlete can say about last season. */
interface LastSeason {
  races: number;
  podiums: number;
  /** Places won or lost in the standings since the year before. */
  climbed: number;
  /** Hit rates above or below those of the others. */
  prone: number;
  stand: number;
  ski: number;
  /** Rating points they ski better or worse than they shoot. */
  skier: number;
}
const ENOUGH = 5; // races to say anything about a season
const COSTLY = -0.03, SHARP = 0.03; // hit rates against the others: that cost places, that won some
function lastSeasons(st: Career): (name: string) => LastSeason | null {
  const starts = (l: SeasonLine) => (l.wc_starts ?? 0) + (l.ibu_starts ?? 0), before = st.season - 1;
  const lines = [...REAL_SEASONS, ...st.careers].filter((l) => l.season === before && starts(l) >= ENOUGH);
  const usual = (s: "prone" | "stand") => mean(lines.flatMap((l) => l[s] == null ? [] : [l[s] as number])), prone = usual("prone"), stand = usual("stand");
  return (name) => {
    const l = lines.find((l) => l.fullName === name), old = careerHistory(st, name).find((l) => l.season === before - 1), cup = l?.wc_place ? "wc_place" : "ibu_place";
    return l ? {
      races: starts(l), podiums: (l.wc_podiums ?? 0) + (l.ibu_podiums ?? 0), climbed: l[cup] && old?.[cup] ? old[cup] - l[cup] : 0,
      prone: l.prone == null ? 0 : l.prone - prone, stand: l.stand == null ? 0 : l.stand - stand, ski: l.ski ?? 0, skier: l.ski == null || l.shooting == null ? 0 : l.ski - l.shooting,
    } : null;
  };
}

/** Said by those of whom it is true. What anybody can say has no condition. */
type Line = [text: string, fits?: (l: LastSeason) => boolean];
const outskied = (l: LastSeason) => l.skier <= -6, slow = (l: LastSeason) => outskied(l) && !l.podiums, long = (l: LastSeason) => l.races >= 15, slipped = (l: LastSeason) => l.climbed <= -10;
const WISHES: Record<Camp["scene"], Line[]> = {
  peaks: [["Send me up high. I sleep better there."], ["Thin air and no phone signal. Perfect."], ["I shot well enough last winter. It was the skis that let me down.", (l) => outskied(l) && l.prone + l.stand > 0], ["I lost too many places last winter. I want them back.", slipped]],
  hill: [["Give me the steep stuff."], ["I want to suffer a bit this summer."], ["Everybody dropped me on the climbs last winter. Not again.", slow], ["Last winter went well. Now I want more.", (l) => l.climbed >= 10 || (l.podiums > 0 && l.climbed > -5)]],
  road: [["I'd love a week on the road."], ["Wheels, sun, long days. Please."], ["I was too slow last winter. I know what to do about it.", slow]],
  range: [["Just me and five targets. I'd like that."], ["I like the quiet at the range."]],
  team: [["We never see each other without rifles. Let's go!"], ["Who's bringing the cards?"], ["It was a long winter. I could use some laughs.", long], ["That podium still needs a proper party.", (l) => l.podiums > 0], ["Last winter was no fun. I'd like to laugh again.", (l) => slipped(l) && !l.podiums]],
  sea: [["My legs want sand, not snow."], ["I've packed my swimsuit already."], ["So many races last winter. I just want to lie down.", long]],
};
const AIM: Record<string, Line[]> = {
  prone: [["I gave too much away lying down last winter.", (l) => l.prone <= COSTLY], ["My prone shooting cost me last winter. I want to fix it.", (l) => l.prone <= COSTLY], ["Prone went well last winter. I want to clean every one of them.", (l) => l.prone >= SHARP]],
  standing: [["Standing cost me last winter. Let me work on it.", (l) => l.stand <= COSTLY], ["I'd come in with the best and leave from the penalty loop. Standing has to get better.", (l) => l.stand <= COSTLY && l.ski >= 85], ["Standing is my strength. I want to keep it that way.", (l) => l.stand >= SHARP]],
  shooting: [["My shooting cost me last winter. I want to work on it.", (l) => l.prone + l.stand <= 2 * COSTLY], ["I know the penalty loop better than my own street. Send me to the range.", (l) => l.prone + l.stand <= 3 * COSTLY], ["I hit nearly everything last winter. I don't want to lose that.", (l) => l.prone + l.stand >= 3 * SHARP]],
};
/** Somebody who would love to go to one of the two camps, mostly one with a good reason. */
export function newWish(st: Career, s: Summer): Summer["wish"] {
  const camp = Math.floor(uniform(0, 2)), { kind } = s.stops[s.stop][camp], last = lastSeasons(st), lines = [...AIM[kind] ?? [], ...WISHES[CAMPS[kind].scene]];
  const all = ownAthletes(st).filter((a) => canGo(a, kind)).map((a) => {
    const l = last(a.fullName);
    return { name: a.fullName, own: lines.filter(([, fits]) => fits && l && fits(l)) };
  });
  const a = pickOne(all, all.map((x) => x.own.length ? 4 : 1));
  return a ? { name: a.name, camp, text: pickOne(a.own.length ? a.own : lines.filter(([, fits]) => !fits))[0] } : null;
}

/** Sends somebody to one of the two camps, or back home. */
export function sendTo(st: Career, name: string, camp: number): void {
  const s = st.offseason?.summer, a = ownAthletes(st).find((a) => a.fullName === name);
  if (!s || s.stop >= s.stops.length || !a) return;
  const there = s.sent[camp]?.includes(name);
  s.sent = s.sent.map((names) => without(names, name));
  const to = s.stops[s.stop][camp];
  if (to && !there && s.sent[camp].length < to.places && canGo(a, to.kind)) s.sent[camp].push(name);
}
/** What a coach would do with the places left: the tired rest, the others go where they learn most. */
export function fillCamps(st: Career): void {
  const s = st.offseason?.summer;
  if (!s) return;
  if (pickingRacers(s)) s.racers = GENDERS.flatMap((g) => fillRacers(st, g, s.racers ?? []));
  if (s.stop >= s.stops.length) return;
  const team = currentAthletes(st, ownAthletes(st)).filter((a) => !s.sent.flat().includes(a.fullName));
  s.stops[s.stop].forEach(({ kind }, i) => {
    const { energy, gain } = CAMPS[kind], free = s.stops[s.stop][i].places - s.sent[i].length, taken = s.sent.flat();
    const worth = (a: typeof team[number]) => energy > 0 ? -a.energy - 0.3 * a.mood : a.energy < 60 ? -1 : SKILLS.reduce((sum, k) => sum + (gain[k] ?? 0) * learns(a, k), 0) * (a.overall_rating / 75) ** 2;
    s.sent[i].push(...top(team.filter((a) => canGo(a, kind) && !taken.includes(a.fullName) && worth(a) > (energy > 0 ? -95 : 0)), Math.max(0, free), worth).map((a) => a.fullName));
  });
}

/** How much somebody gets out of a camp: the young and those with room to grow the most. */
function learns(a: Person, skill: Skill): number {
  const age = growAge(a) - (skill === "ski" ? 0 : SHOOTING_YEARS);
  return interpolate([18, 22, 26, 30, 34, 38], [1.1, 1, 0.8, 0.55, 0.35, 0.2], age) * clamp((99 - a[`${skill}_rating`]) / 25, 0.3, 1.1) * clamp(growthShare(a, growAge(a)), 0.15, 1.2);
}
/** The month passes. Then comes the next stop, or the race. */
export function endStop(st: Career): void {
  const s = st.offseason?.summer;
  if (!s || s.stop >= s.stops.length) return;
  for (const a of currentAthletes(st, ownAthletes(st))) {
    const name = a.fullName, d = getDev(st, name), at = s.sent.findIndex((names) => names.includes(name)), camp = at < 0 ? null : CAMPS[s.stops[s.stop][at].kind], tired = tiredness(d.energy);
    d.setback = null; // a month is long enough
    let up = 0;
    for (const k of SKILLS) {
      const by = CAMP_WORTH * (camp ? camp.gain[k] ?? 0 : HOME_GAIN) * learns(a, k) * (1 - 0.7 * tired) * (0.35 + 0.65 * exponential());
      d.base[k] += by;
      d.form[k] = limitForm(d.form[k] + 0.6 * by);
      if (camp) up += by;
    }
    if (camp?.mood) changeMood(st, name, camp.mood);
    if (s.wish?.name === name && at === s.wish.camp) changeMood(st, name, 7);
    const hurt = !!camp && chance((camp.risk ?? 0) + (camp.energy < 0 ? 0.02 + 0.12 * tired : 0));
    if (hurt) d.setback = { name: pickOne(["Sore knee", "Calf strain", "Sore back"]), level: chance(0.7) ? 1 : 2, cost: 3, weeks: pickOne([1, 2]) };
    const note: SummerNote = { camp: camp ? s.stops[s.stop][at].kind : null, up: hurt ? 0 : up > 1 ? 2 : up > 0.35 ? 1 : 0, ...(hurt ? { hurt } : {}) };
    s.notes[name] = [...s.notes[name] ?? [], note];
    addEnergy(st, name, (camp ? camp.energy : HOME_ENERGY));
  }
  s.stop++;
  s.sent = [[], []];
  s.wish = null;
  if (s.stop < s.stops.length) s.wish = newWish(st, s);
  else {
    stepUps(st);
    s.racers = GENDERS.flatMap((g) => fillRacers(st, g, []));
  }
}

/** The other countries had their camps, too. And every summer some of the young come back as different athletes, in all countries. */
function stepUps(st: Career): void {
  for (const a of st.world.athletes) {
    if (a.nation !== st.nation) for (const k of SKILLS) getDev(st, a.fullName).base[k] += ELSEWHERE * st.offseason!.summer!.stops.length * learns(a, k) * exponential();
    if ((a.age ?? 27) > 23 || !chance(STEP_UP * clamp(growthShare(a, growAge(a)), 0.3, 1.3))) continue;
    const { base, form } = getDev(st, a.fullName), by = uniform(1.5, 3.5) * clamp(growthLeft(growAge(a)) / 10, 0.5, 1.2);
    for (const k of SKILLS) {
      base[k] += by * uniform(0.6, 1.2);
      form[k] = limitForm(form[k] + 1.5);
    }
  }
}
const fit = (st: Career, g: Gender) => currentAthletes(st, ownAthletes(st).filter((a) => a.gender === g)).filter((a) => !a.setback);
/** Those chosen so far, and the best of the others for the places left. */
function fillRacers(st: Career, g: Gender, chosen: string[]): string[] {
  const all = fit(st, g), there = all.filter((a) => chosen.includes(a.fullName));
  return [...there, ...top(without(all, ...there), ROLLER_PLACES - there.length, (a) => a.overall_rating)].map((a) => a.fullName);
}
/** In or out of the roller-ski race. */
export function pickRacer(st: Career, name: string): void {
  const s = st.offseason?.summer;
  if (!s || !pickingRacers(s)) return;
  const now = s.racers ?? [], all = GENDERS.map((g) => fit(st, g).map((a) => a.fullName)).find((names) => names.includes(name));
  if (now.includes(name)) s.racers = without(now, name);
  else if (all && now.filter((n) => all.includes(n)).length < ROLLER_PLACES) s.racers = [...now, name];
}
export function startRollers(st: Career): void {
  const s = st.offseason?.summer;
  if (s && pickingRacers(s) && s.racers?.length) s.race = GENDERS.flatMap((g) => rollerRace(st, g, s.racers!));
}
/** A sprint on roller skis: the player's athletes and a few guests. */
function rollerRace(st: Career, g: Gender, racers: string[]): { gender: Gender; results: (SoloResult & { better: number })[] }[] {
  const mine = fit(st, g).filter((a) => racers.includes(a.fullName));
  if (!mine.length) return [];
  const others = top(st.world.athletes.filter((a) => a.gender === g && a.nation !== st.nation), 70, (a) => a.overall_rating), guests = pickSome(others, GUESTS);
  const roster: Starter[] = shuffle([...mine, ...guests]).map(({ fullName, nation, gender }, i) => ({ fullName, nation, gender, order: i + 1 }));
  const results = computeResults(runRace(raceField(st, null), "SP", roster), "SP") as SoloResult[], expected = expectedRanks(st, results.map((r) => r.fullName));
  for (const a of mine) addEnergy(st, a.fullName, -5);
  return [{ gender: g, results: results.map((r, i) => ({ ...r, better: round(expected[i] - r.rank) })) }];
}

/** After the race the preseason begins. */
export function leaveSummer(st: Career): void {
  if (!st.offseason?.summer) return;
  for (const a of ownAthletes(st)) addEnergy(st, a.fullName, LAST_REST);
  delete st.offseason.summer;
}
/** Whatever is left of the summer, run by the coaches. */
export function skipSummer(st: Career): void {
  for (const _ of st.offseason?.summer?.stops ?? []) {
    if (!st.offseason?.summer || pickingRacers(st.offseason.summer) || st.offseason.summer.race) break;
    fillCamps(st);
    endStop(st);
  }
  startRollers(st);
  leaveSummer(st);
}
/** Everyone of the team, best first, for the camp screen. */
export const summerTeam = (st: Career, g: Gender) => sortBy(currentAthletes(st, ownAthletes(st).filter((a) => a.gender === g)), (a) => -a.overall_rating);
