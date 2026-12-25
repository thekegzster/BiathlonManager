// Venues and their effect on ski speed and shooting.
import type { Athlete } from "../core/types.ts";
import { clamp } from "../core/util.ts";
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
}
export const venues = venuesJson as Venue[];
export const venue = (id: string): Venue | undefined => venues.find((v) => v.venue_id === id);
export const coursePath = (id: string): string => venue(id)?.path ?? venues.find((v) => v.path)!.path!;

export function applyVenue(field: Athlete[], id: string): Athlete[] {
  const v = venue(id);
  if (!v) return field;
  const share = (p: number) => clamp(p * v.shoot_acc_mult, 0, 1);
  return field.map((a) => ({ ...a, skiSpeedKPH: a.skiSpeedKPH * v.ski_speed_mult, prone: share(a.prone), stand: share(a.stand) }));
}
