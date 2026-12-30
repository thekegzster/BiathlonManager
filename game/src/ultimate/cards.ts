// Cards: an athlete's locked ratings, the upgrades they have earned, what they cost and are worth,
// and how well they fit into their club.
import { athletes as real, nations } from "../core/data.ts";
import { chance, normal, pickOne, uniform } from "../core/rng.ts";
import { overallAfter, quicker } from "../core/ratings.ts";
import type { Athlete, Gender } from "../core/types.ts";
import { clamp, count, mapValues, round, sortBy, sum, unique } from "../core/util.ts";
import { hasNames, juniorName } from "../career/names.ts";
import { shiftRatings } from "../career/scouting.ts";
import { tiredness } from "../career/training.ts";
import { SQUAD, WAGE_LIMIT, WEEKENDS } from "./clubs.ts";
import { isLegend, retiredByName } from "./retired.ts";
import type { Card, Club, League, Skill, Ultimate } from "./types.ts";

export const SKILLS: Skill[] = ["ski", "prone", "stand", "speed"];
/** What an upgrade adds to each rating: each saves about two seconds on a relay leg. */
export const UPGRADES: Record<Skill, { label: string; by: number }> = { ski: { label: "Skiing", by: 1 }, prone: { label: "Prone", by: 4 }, stand: { label: "Standing", by: 4 }, speed: { label: "Shooting speed", by: 6 } };
export const MOST_UPGRADES = 10;
const HOT = 3; // rating points of an in-form card
const CHEMISTRY = [0, 0.7, 1.4, 2.2]; // rating points in a race

const none = { ski: 0, prone: 0, stand: 0, speed: 0 };
export const newCard = (club: string | null, season: number, until: number, wage: number): Card => ({ club, until, wage, since: season, up: { ...none }, xp: 0, hot: 0, energy: 100 });

const realByName = new Map(real.map((a) => [a.fullName, a])), known = new WeakMap<Athlete[], { size: number; all: Map<string, Athlete> }>();
/** Somebody as the data has them. */
export function baseOf(st: Ultimate, name: string): Athlete {
  const found = realByName.get(name);
  if (found) return found;
  let made = known.get(st.made);
  if (made?.size !== st.made.length) known.set(st.made, made = { size: st.made.length, all: new Map(st.made.map((a) => [a.fullName, a])) });
  return made.all.get(name) ?? retiredByName(name)!;
}
export const nowMark = (st: Ultimate): number => st.season * 10 + st.weekend;
export const isHot = (st: Ultimate, name: string): boolean => st.cards[name].hot === nowMark(st);

/** `extra`: rating points on top, for a race. */
function boosted(st: Ultimate, name: string, extra: number): Athlete {
  const { up } = st.cards[name], more = extra + (isHot(st, name) ? HOT : 0), a = shiftRatings(baseOf(st, name) as Parameters<typeof shiftRatings>[0], { ski: up.ski + more, prone: up.prone + more, stand: up.stand + more }) as Athlete;
  const shoot_speed_rating = a.shoot_speed_rating + up.speed;
  return { ...a, shoot_speed_rating: Math.min(99, shoot_speed_rating), overall_rating: Math.min(99, overallAfter(a, { ...a, shoot_speed_rating })), prone_shots: quicker(a.prone_shots, up.speed), stand_shots: quicker(a.stand_shots, up.speed) };
}
/** The card as it reads now. */
export const cardOf = (st: Ultimate, name: string): Athlete => boosted(st, name, 0);
export const overall = (st: Ultimate, name: string): number => cardOf(st, name).overall_rating;
/** Ready to race for their club: with chemistry, and slower when they are tired. */
export function racerOf(st: Ultimate, name: string, chemistry: number): Athlete {
  const a = boosted(st, name, CHEMISTRY[chemistry]), { club, energy } = st.cards[name], { ski_rating, prone_rating, stand_rating, shoot_speed_rating, shoot_accuracy_rating, overall_rating } = cardOf(st, name);
  // On screen they are what the card says
  return { ...a, ski_rating, prone_rating, stand_rating, shoot_speed_rating, shoot_accuracy_rating, overall_rating, nation: club!, skiSpeedKPH: a.skiSpeedKPH * (1 - 0.04 * tiredness(energy)) };
}

/** Everybody who can race for a club: not whoever is in The Lab. */
export const squadOf = (st: Ultimate, club: string, g?: Gender): string[] =>
  Object.keys(st.cards).filter((n) => st.cards[n].club === club && n !== st.lab?.name && (!g || baseOf(st, n).gender === g));
/** With whoever is in The Lab. */
export const everybody = (st: Ultimate, club: string): string[] => Object.keys(st.cards).filter((n) => st.cards[n].club === club);
export const bestFirst = (st: Ultimate, names: string[]): string[] => sortBy(names, (n) => -overall(st, n), (n) => n);
export const clubOf = (st: Ultimate, code: string): Club => st.clubs.find((c) => c.code === code)!;
export const mine = (st: Ultimate): Club => clubOf(st, st.me);
/** The league a club races in next: in the summer they have already moved up or down. */
export const leagueOf = (st: Ultimate, code: string): League => st.market?.leagues[code] ?? clubOf(st, code).league;
export const wageLimit = (st: Ultimate, code = st.me): number => WAGE_LIMIT[leagueOf(st, code)];
export const wagesOf = (st: Ultimate, club: string): number => sum(everybody(st, club).map((n) => st.cards[n].wage));

// ---- Chemistry ---------------------------------------------------------------

const REGIONS = [
  ["NOR", "SWE", "FIN", "DEN", "GRL"], ["EST", "LAT", "LTU"], ["GER", "AUT", "SUI", "NED", "BEL"], ["FRA", "ITA", "ESP", "AND", "MAR"], ["CZE", "SVK", "POL", "HUN"], ["SLO", "CRO", "SRB", "BIH", "MKD", "BUL", "ROU", "GRE", "MDA", "TUR", "ARM"],
  ["UKR", "KAZ", "UZB", "MGL"], ["USA", "CAN", "MEX", "GBR", "AUS"], ["KOR", "JPN", "CHN", "THA"], ["ARG", "CHI", "BRA"],
];
const regionOf = (nation: string) => REGIONS.findIndex((r) => r.includes(nation));
/** How well somebody would fit in with these teammates, 0-3: countrymen, neighbours, and time together. */
export function chemistryWith(st: Ultimate, name: string, team: string[]): number {
  const { nation } = baseOf(st, name), others = team.filter((n) => n !== name).map((n) => baseOf(st, n).nation), same = count(others, (n) => n === nation), region = regionOf(nation), near = region < 0 ? 0 : count(others, (n) => n !== nation && regionOf(n) === region);
  const old = team.includes(name) && st.season > st.cards[name].since;
  return Math.min(3, (same >= 3 ? 2 : same >= 1 ? 1 : 0) + (near >= 3 || (near >= 1 && !same) ? 1 : 0) + (old ? 1 : 0));
}
export function chemistryOf(st: Ultimate, club: string): Map<string, number> {
  const team = squadOf(st, club);
  return new Map(team.map((n) => [n, chemistryWith(st, n, team)]));
}

// ---- Money -------------------------------------------------------------------

/** What an athlete of this rating asks for a weekend. */
export const wageFor = (rating: number): number => round((1.05 + 0.05 * clamp((rating - 60) / 30, 0, 1)) * 10 * 2 ** ((rating - 40) / 10));
const LEGEND_WAGE = 1.3; // so that one card doesn't win everything
/** What they ask for a weekend. */
export const askOf = (st: Ultimate, name: string): number => round(wageFor(overall(st, name)) * (isLegend(name) ? LEGEND_WAGE : 1));
/** What a longer contract does to the wage: being safe has its price. */
export const CONTRACTS = [0.96, 1, 1.06];
export const wageDeal = (ask: number, seasons: number): number => round(ask * CONTRACTS[seasons - 1]);
/** What a card is worth in coins on the open market. */
export const priceOf = (rating: number): number => 300 * 1.116 ** (rating - 60);
export function valueOf(st: Ultimate, name: string): number {
  const c = st.cards[name], left = c.until - st.season + (st.weekend > WEEKENDS ? 0 : 1); // seasons they still race
  return priceOf(overall(st, name) - (isHot(st, name) ? HOT * 0.6 : 0)) * (left <= 0 ? 0.35 : left === 1 ? 0.75 : left === 2 ? 1 : 1.08) * clamp(1.25 - 0.25 * c.wage / askOf(st, name), 0.7, 1.15);
}
/** Selling the rights to a new card nobody has a place for. */
export const quickSale = (st: Ultimate, name: string): number => round(0.16 * priceOf(overall(st, name)));
/** Ending a contract early. */
export const buyout = (st: Ultimate, name: string): number => {
  const c = st.cards[name];
  if (squadOf(st, c.club!, baseOf(st, name).gender).length > SQUAD.most) return 0; // from before squads were smaller
  return round(c.wage * (Math.max(0, WEEKENDS + 1 - st.weekend) * 0.5 + Math.max(0, c.until - st.season) * WEEKENDS * 0.35));
};

// ---- Upgrades ----------------------------------------------------------------

export const upgradesOf = (c: Card): number => c.ups ?? 0;
export const nextUpgrade = (c: Card): number => 20 + 9 * round(upgradesOf(c));
export const canUpgrade = (c: Card): boolean => !c.loan && upgradesOf(c) < MOST_UPGRADES && c.xp >= nextUpgrade(c);
export function upgradeCard(c: Card, what: Skill): void {
  if (!canUpgrade(c)) return;
  c.xp -= nextUpgrade(c);
  c.ups = upgradesOf(c) + 1;
  c.up[what] += UPGRADES[what].by;
}

// ---- New faces ---------------------------------------------------------------

const homes = unique(nations.map((n) => n.nat)).filter(hasNames);
const homeWeight = new Map(homes.map((n) => [n, 2 + count(real, (a) => a.nation === n)]));
/** A made-up junior of about this strength. */
/** `home`: the country they come from; otherwise it is left to chance. */
export function makeJunior(st: Ultimate, g: Gender, rating: number, home = ""): string {
  const near = sortBy(real.filter((a) => a.gender === g), (a) => Math.abs(a.overall_rating - rating)).slice(0, 25), from = pickOne(near), nation = homeWeight.has(home) ? home : pickOne(homes, homes.map((n) => homeWeight.get(n)!));
  const taken = new Set([...Object.keys(st.cards), ...realByName.keys()]), fullName = juniorName(nation, g, taken), off = mapValues({ ski: 0, prone: 0, stand: 0 }, () => normal(0, 3));
  const a = shiftRatings({ ...from, fullName, nation, age: pickOne([18, 19, 20, 21, 22]) } as Parameters<typeof shiftRatings>[0], { ski: off.ski + 0.8 * (rating - from.overall_rating), prone: off.prone + (rating - from.overall_rating), stand: off.stand + (rating - from.overall_rating) });
  st.made.push(a);
  st.cards[fullName] = newCard(null, st.season, 0, 0);
  return fullName;
}
export const juniorRating = (): number => chance(0.04) ? uniform(64, 73) : clamp(normal(50, 5.5), 39, 63);
