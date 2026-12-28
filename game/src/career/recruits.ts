// Two rare ways to a new athlete besides the prospects. Cross-country skiers who wonder about
// biathlon turn up on the Scouting tab for a few weeks, not every season: they ski well, shoot
// badly, and may say no when asked. And some athletes have a second nationality: if their team
// drops them, or they never get to race the World Cup, they may ask for a place on team day.
import type { Gender } from "../core/types.ts";
import { athletes as real, nationSpots } from "../core/data.ts";
import { chance, normal, pickOne, pickSome, uniform } from "../core/rng.ts";
import { clamp, count, sortBy, unique, without } from "../core/util.ts";
import { REAL_SEASONS } from "./history.ts";
import { addNews, changeMood } from "./mood.ts";
import { juniorName } from "./names.ts";
import { growAge, growthLeft, markUnseen } from "./potential.ts";
import { nationSize, shiftRatings } from "./scouting.ts";
import { ownAthletes, realSize, settleSquads } from "./squads.ts";
import type { Career, Guest, Person, SeasonLine } from "./types.ts";

// ---- Cross-country skiers ----------------------------------------------------

const SKIER_CHANCE = 0.055; // a week: about every second season
const SKIER_WEEKS = 3; // how long they think about it
const SKIER_JOINS = [0.45, 0.6]; // chance of a yes: without a tryout, and after one
const SKIER_QUOTES = [
  "I've skied all my life. What is it like with a rifle?", "Five years of ski races. I need something new.",
  "I watched your last race. I could do that. Well, the skiing.", "My ski team has no place for me next winter. Do you?",
];
const SKIER_YES = ["Fine. Teach me to shoot.", "I'm in. Which end do I hold?"];
const SKIER_NO = ["I'll stay with skiing. It was nice to be asked.", "I thought about it. The rifle isn't for me."];

/** A strong skier for this nation who has hardly ever shot. */
function makeSkier(st: Career): Person {
  const { nation } = st, g = pickOne((["M", "W"] as Gender[]).filter((g) => realSize(nation, g) > 0)), ski = clamp(normal(76 + 16 * nationSize(nation), 4), 68, 97);
  // Built from a slow shooter who skis like that
  const close = sortBy(real.filter((a) => a.gender === g), (a) => Math.abs(a.ski_rating - ski)).slice(0, 12), born = sortBy(close, (a) => a.shoot_speed_rating)[0];
  const aim = () => clamp(normal(33, 4), 22, 42), age = pickOne([19, 20, 21, 22, 23, 24, 25]), late = uniform(2.5, 5);
  const taken = new Set([...st.world.athletes, ...real, ...st.scouting.prospects].map((a) => a.fullName)), team = ownAthletes(st).map((a) => a.fullName);
  const base: Person = { ...born, fullName: juniorName(nation, g, taken, team), nation, age, late, guess: normal(), potential: 0 };
  const a = shiftRatings(base, { ski: ski - born.ski_rating, prone: aim() - born.prone_rating, stand: aim() - born.stand_rating });
  return { ...a, prone: Math.min(a.prone, 0.68), stand: Math.min(a.stand, 0.6), potential: Math.min(94, a.overall_rating + growthLeft(growAge(a)) * uniform(0.2, 0.9) + 1) };
}

/** Every week: one who waited too long goes back to skiing, and now and then a new one asks. */
export function updateSkier(st: Career): void {
  const s = st.scouting;
  if (s.skier && (s.skier.answer || s.skier.until < st.week || s.skier.season !== st.season)) s.skier = null;
  if (st.week < 1 || s.skier_season === st.season || !chance(SKIER_CHANCE)) return;
  s.skier_season = st.season;
  s.skier = { season: st.season, week: st.week, until: st.week + SKIER_WEEKS - 1, athlete: makeSkier(st), quote: pickOne(SKIER_QUOTES), tried: false, answer: null };
  addNews(st, s.skier.athlete.fullName, s.skier.quote);
}
export const skierWaits = (st: Career): boolean => !!st.scouting.skier && !st.scouting.skier.answer;

/** They answer once. With a yes they train with the team from today. */
export function askSkier(st: Career): void {
  const s = st.scouting.skier;
  if (!s || s.answer) return;
  const joins = chance(SKIER_JOINS[s.tried ? 1 : 0]);
  s.answer = joins ? "yes" : "no";
  s.reply = pickOne(joins ? SKIER_YES : SKIER_NO);
  if (!joins) return;
  st.world.athletes = [...st.world.athletes.filter((a) => a.fullName !== s.athlete.fullName), s.athlete];
  delete st.devs[s.athlete.fullName];
  markUnseen(st, [s.athlete.fullName]);
  changeMood(st, s.athlete.fullName, 14);
  settleSquads(st);
}

// ---- A second nationality ----------------------------------------------------

const ROOTS_SHARE = 0.03; // of all athletes
const ROOTS_HERE = 5; // athletes abroad who could race for the player's nation
const GUEST_WAITS = 0.05; // chance that one who never races the World Cup asks, a year
const GUEST_QUOTES = {
  dropped: ["They sent me an email. After all those years. Is there room for me with you?", "They don't need me any more. I'd like to show them they're wrong."],
  unhappy: ["I'm fast enough, and I still watch the World Cup on television. Let me race for you.", "I've waited long enough over there. My other passport is yours."],
};

// Countries people move between
const RELATED = [
  "NOR SWE DEN FIN GRL", "EST FIN LAT LTU", "GER AUT SUI ITA", "FRA BEL SUI ITA CAN MAR", "CZE SVK POL", "SLO CRO SRB BIH MKD AUT", "UKR POL MDA ROU LTU",
  "KAZ UZB MGL UKR GER", "USA CAN GBR AUS NOR", "USA MEX GER", "ARG CHI ESP ITA BRA MEX", "NED BEL GER", "KOR JPN CHN USA THA MGL", "ROU MDA BUL GRE MKD GER", "GBR FRA GRE THA SWE",
].map((x) => x.split(" "));
export function relatedTo(nation: string): string[] {
  const near = without(unique(RELATED.filter((r) => r.includes(nation)).flat()), nation);
  return near.length ? near : without(["GER", "NOR", "USA"], nation);
}

// The only established World Cup athletes with a second nationality, and which
const KNOWN_ROOTS: Record<string, string> = { "Lotte Lie": "NOR", "Florent Claude": "FRA" };
const ESTABLISHED = { starts: 10, points: 40 }; // World Cup races or points, all seasons together
function established(seasons: readonly SeasonLine[]): Set<string> {
  const starts = new Map<string, number>(), points = new Map<string, number>();
  for (const s of seasons) {
    starts.set(s.fullName, (starts.get(s.fullName) ?? 0) + (s.wc_starts ?? 0));
    points.set(s.fullName, (points.get(s.fullName) ?? 0) + (s.wc_points ?? 0));
  }
  return new Set([...starts.keys()].filter((n) => starts.get(n)! >= ESTABLISHED.starts || points.get(n)! >= ESTABLISHED.points));
}
const realStars = established(REAL_SEASONS);

/** Someone who races for `from` and isn't established turns out to have the passport of `to`, if nobody has it yet. */
export function giveRoots(st: Career, from: string, to: string): void {
  const team = st.world.athletes.filter((a) => a.nation === from), stars = established([...REAL_SEASONS, ...st.careers]);
  if (team.some((a) => st.roots[a.fullName] === to)) return;
  const fits = team.filter((a) => !(a.fullName in st.roots) && !stars.has(a.fullName) && (a.age ?? 27) <= 28 && a.overall_rating >= 55);
  if (fits.length) st.roots[pickOne(fits).fullName] = to;
}

/** Who has a second nationality. Kept for the whole career, with a few for the player's nation. */
export function ensureRoots(st: Career): void {
  const { nation } = st, stars = established([...REAL_SEASONS, ...st.careers]);
  for (const n of realStars) if (!(n in KNOWN_ROOTS)) delete st.roots[n];
  const pool = st.world.athletes.filter((a) => a.fullName in st.roots || !stars.has(a.fullName));
  if (!Object.keys(st.roots).length) st.roots = Object.fromEntries(pickSome(pool, Math.floor(pool.length * ROOTS_SHARE)).map((a) => [a.fullName, pickOne(relatedTo(a.nation))]));
  st.roots = Object.fromEntries(pool.filter((a) => a.fullName in st.roots).map((a) => [a.fullName, st.roots[a.fullName]]));
  for (const a of st.world.athletes) if (a.fullName in KNOWN_ROOTS && a.nation !== KNOWN_ROOTS[a.fullName]) st.roots[a.fullName] = KNOWN_ROOTS[a.fullName];
  const here = count(pool, (a) => st.roots[a.fullName] === nation && a.nation !== nation), near = relatedTo(nation);
  for (const a of pickSome(pool.filter((a) => near.includes(a.nation) && !(a.fullName in st.roots)), Math.max(0, ROOTS_HERE - here))) st.roots[a.fullName] = nation;
}

/**
 * After the other nations' team days: who of them asks the player for a place, if anyone.
 * `before`, `after`: the athletes of the other nations. Nobody asks who would be the weakest of the
 * team.
 */
export function findGuest(st: Career, before: Person[], after: Person[]): Guest | null {
  const team = ownAthletes(st), stayed = new Set(after.map((a) => a.fullName));
  const asks = before.flatMap((a) => {
    if (st.roots[a.fullName] !== st.nation || (a.age ?? 27) > 33 || a.overall_rating < 45) return [];
    const weakest = Math.min(...team.filter((m) => m.gender === a.gender).map((m) => m.overall_rating));
    if (a.overall_rating <= (Number.isFinite(weakest) ? weakest : 0)) return [];
    const dropped = !stayed.has(a.fullName), spots = nationSpots(a.nation, a.gender, st.world.nations);
    const place = 1 + count(before, (b) => b.nation === a.nation && b.gender === a.gender && b.overall_rating > a.overall_rating);
    return dropped || (spots > 0 && place > spots && a.overall_rating >= 62 && chance(GUEST_WAITS)) ? [{ athlete: a, dropped }] : [];
  });
  return asks.length ? pickOne(asks.map(({ athlete, dropped }) => ({ athlete, dropped, quote: pickOne(GUEST_QUOTES[dropped ? "dropped" : "unhappy"]), answer: null }))) : null;
}
const INVITE_QUOTES = ["I heard you wanted to talk. I'm listening.", "They don't know I'm on the phone with you."];
const INVITE_ANSWERS = { yes: ["All right. I'll bring my own skis.", "I've thought about it for years. Yes."], refused: ["It's good to be asked. But my friends are all here.", "No. I'd rather beat you."] };
/** Nobody asks by themselves, but there may be someone at a rival whom the player can ask. */
export function findInvite(st: Career, after: Person[], rivals: string[]): Guest | null {
  const team = ownAthletes(st), fits = after.filter((a) => rivals.includes(a.nation) && st.roots[a.fullName] === st.nation && (a.age ?? 27) <= 32 && count(team, (m) => m.gender === a.gender && m.overall_rating < a.overall_rating) >= 2);
  return fits.length && chance(0.8) ? { athlete: pickOne(fits), dropped: false, invite: true, quote: pickOne(INVITE_QUOTES), answer: null } : null;
}
export function answerGuest(st: Career, welcome: boolean): void {
  const guest = st.offseason?.team?.guest;
  if (!guest || guest.answer) return;
  guest.answer = !welcome ? "no" : !guest.invite || chance(0.55) ? "yes" : "refused";
  if (guest.invite && guest.answer !== "no") guest.quote = pickOne(INVITE_ANSWERS[guest.answer]);
}
/** The guest as an athlete of the player's nation, if there is one who was welcomed. */
export function welcomed(st: Career): Person | null {
  const guest = st.offseason?.team?.guest;
  return guest?.answer === "yes" ? { ...guest.athlete, nation: st.nation } : null;
}
