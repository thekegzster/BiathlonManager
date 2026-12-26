// Venues and their effect on ski speed and shooting.
import type { Athlete } from "../core/types.ts";
import { clamp, mean, top } from "../core/util.ts";
import { type Course, COURSES, homeVenues } from "./home_venues.ts";
import { SPREAD, terrainOf } from "./terrain.ts";
import venuesJson from "../../data/venues.json" with { type: "json" };

export interface Venue {
  venue_id: string;
  name: string;
  country: string;
  ski_speed_mult: number;
  shoot_acc_mult: number;
  /** WRL or IBU. */
  level: string;
  lat: number;
  lon: number;
  /** The lap as a drawing: 700 by 230, from the finish line to the end of the range. */
  path: string | null;
  /** Built by the player for a World Cup at home. */
  course?: Course;
}
export const venues = venuesJson as Venue[];
/** Where the summer races are: a loop on roller skis around the lake of the Olympic park, and the track at home, where nobody watches. */
export const LOOP_ONE = "LOOP", HOME_TRACK = "HOME";
const SUMMER_VENUES: Venue[] = [
  {
    venue_id: LOOP_ONE, name: "Loop One Festival", country: "GER", ski_speed_mult: 1.06, shoot_acc_mult: 1, level: "", lat: 48.17, lon: 11.55,
    path: "M430 188 C480 188 540 190 590 182 C640 174 668 150 662 122 C656 94 610 92 580 104 C550 116 520 128 486 118 C452 108 470 70 440 52 C410 34 350 40 300 38 C250 36 180 24 130 40 C80 56 52 90 70 114 C88 138 140 116 172 128 C204 140 150 188 210 188 C280 188 360 188 430 188 Z",
  },
  { venue_id: HOME_TRACK, name: "Team Scrimmage", country: "", ski_speed_mult: 1.06, shoot_acc_mult: 1, level: "", lat: 0, lon: 0, path: null },
];
export const isSummerVenue = (id: string): boolean => SUMMER_VENUES.some((v) => v.venue_id === id);
const HOME_VENUES = homeVenues(venues);
const all = new Map([...venues, ...SUMMER_VENUES, ...HOME_VENUES].map((v) => [v.venue_id, v]));
/** A course of the player's own is part of the id: "OSL+climb". */
export const withCourse = (id: string, course: Course): string => `${plainVenue(id)}+${course}`;
export const plainVenue = (id: string): string => id.split("+")[0];
export const courseOf = (id: string): Course | undefined => id.split("+")[1] as Course | undefined;
export function venue(id: string): Venue | undefined {
  const v = all.get(plainVenue(id)), course = courseOf(id);
  return v && course ? { ...v, venue_id: id, course } : v;
}
/** Where a nation would hold a World Cup: the greatest venues first. */
export function homeOf(nation: string): Venue[] {
  const own = venues.filter((v) => v.country === nation), great = own.filter((v) => v.level === "WRL");
  return great.length ? great : own.length ? own : HOME_VENUES.filter((v) => v.country === nation);
}
export const coursePath = (id: string): string => venue(id)?.path ?? venues.find((v) => v.path)!.path!;

export function applyVenue(field: Athlete[], id: string): Athlete[] {
  const v = venue(id);
  if (!v) return field;
  const { spread, misses } = v.course ? COURSES[v.course] : { spread: SPREAD[terrainOf(id).hills], misses: 1 };
  const share = (p: number) => clamp(1 - misses * (1 - p * v.shoot_acc_mult), 0, 1);
  // Around the best, so they are neither faster nor slower on the whole
  const usual = Object.fromEntries(["M", "W"].map((g) => [g, spread === 1 ? 0 : mean(top(field.filter((a) => a.gender === g), 60, (a) => a.skiSpeedKPH).map((a) => a.skiSpeedKPH))]));
  const speed = (a: Athlete) => spread === 1 ? a.skiSpeedKPH : usual[a.gender] + spread * (a.skiSpeedKPH - usual[a.gender]);
  return field.map((a) => ({ ...a, skiSpeedKPH: speed(a) * v.ski_speed_mult, prone: share(a.prone), stand: share(a.stand) }));
}
