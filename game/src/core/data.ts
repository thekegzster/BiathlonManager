// The real athletes and nations, from data/*.json. The overall ratings there only add up the parts.
import type { Athlete, Gender, Nation } from "./types.ts";
import { lopsided } from "./ratings.ts";
import { hash } from "./util.ts";
import athletesJson from "../../data/athletes.json" with { type: "json" };
import nationsJson from "../../data/nations.json" with { type: "json" };

/** Nobody knows how old some of the newcomers are: 20 to 26, always the same for a name. */
export const newcomerAge = (name: string): number => 20 + Math.floor(7 * hash(`${name}age`));
export const athletes = (athletesJson as Athlete[]).map((a) => ({ ...a, age: a.age ?? newcomerAge(a.fullName), overall_rating: Math.round(a.overall_rating - lopsided(a)) }));
export const nations = nationsJson as Nation[];

const byName = new Map(athletes.map((a) => [a.fullName, a]));
export const athlete = (name: string): Athlete | undefined => byName.get(name);

/** World Cup start places a nation has earned; 0 means it only races the IBU Cup. */
export const nationSpots = (nation: string, gender: Gender, from: Nation[] = nations): number =>
  from.find((n) => n.nat === nation && n.gender === gender)?.wc_spots ?? 0;

const COUNTRIES: Record<string, string> = Object.fromEntries("ARG Argentina,AUS Australia,AUT Austria,BEL Belgium,BIH Bosnia and Herzegovina,BRA Brazil,BRT Refugee Team,BUL Bulgaria,CAN Canada,CHI Chile,CHN China,CRO Croatia,CZE Czechia,DEN Denmark,ESP Spain,EST Estonia,FIN Finland,FRA France,GBR Great Britain,GER Germany,GRE Greece,GRL Greenland,ITA Italy,JPN Japan,KAZ Kazakhstan,KOR South Korea,LAT Latvia,LTU Lithuania,MAR Morocco,MDA Moldova,MEX Mexico,MGL Mongolia,MKD North Macedonia,NED Netherlands,NOR Norway,POL Poland,ROU Romania,SLO Slovenia,SRB Serbia,SUI Switzerland,SVK Slovakia,SWE Sweden,THA Thailand,UKR Ukraine,USA United States,UZB Uzbekistan".split(",").map((x) => [x.slice(0, 3), x.slice(4)]));
export const countryName = (nation: string): string => COUNTRIES[nation] ?? nation;
