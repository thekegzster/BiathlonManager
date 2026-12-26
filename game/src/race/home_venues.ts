// Where nations without a venue of their own would hold a World Cup, and the three courses the
// player can build when they get one.
import type { Venue } from "./venues.ts";

const PLACES: [string, string, number, number][] = [
  ["ARG", "Ushuaia", -54.72, -68], ["AUS", "Falls Creek", -36.87, 147.28], ["BEL", "Elsenborn", 50.46, 6.22], ["BIH", "Igman", 43.75, 18.27], ["BRA", "Campos do Jordão", -22.74, -45.59],
  ["BRT", "Glenmore", 57.17, -3.68], ["BUL", "Bansko", 41.84, 23.49], ["CHI", "Corralco", -38.43, -71.57], ["CRO", "Mrkopalj", 45.31, 14.86], ["DEN", "Rold Skov", 56.83, 9.85], ["ESP", "Candanchú", 42.79, -0.53],
  ["GBR", "Glenmore", 57.17, -3.68], ["GRE", "Metsovo", 39.77, 21.18], ["GRL", "Nuuk", 64.18, -51.72], ["JPN", "Sapporo", 42.99, 141.38], ["KAZ", "Shchuchinsk", 52.94, 70.2], ["LTU", "Ignalina", 55.34, 26.16],
  ["MAR", "Ifrane", 33.53, -5.11], ["MDA", "Soroca", 48.15, 28.28], ["MEX", "Nevado de Toluca", 19.1, -99.76], ["MGL", "Ulaanbaatar", 47.92, 106.92], ["MKD", "Mavrovo", 41.65, 20.73], ["NED", "Vaals", 50.77, 5.98],
  ["ROU", "Fundata", 45.43, 25.28], ["SRB", "Zlatibor", 43.73, 19.7], ["THA", "Chiang Mai", 18.79, 98.98], ["UKR", "Bukovel", 48.36, 24.4], ["UZB", "Amirsoy", 41.49, 69.96],
];
/** `from`: the real venues, for the drawing of the lap. */
export const homeVenues = (from: Venue[]): Venue[] => PLACES.map(([country, name, lat, lon], i) => (
  { venue_id: `${country}_HOME`, name, country, ski_speed_mult: 0.995, shoot_acc_mult: 0.995, level: "IBU", lat, lon, path: from[i * 7 % from.length].path }
));

export type Course = "climb" | "range" | "flat";
/**
 * What a course does. `spread`: how far apart the skiers are, against a usual course; `misses`: how
 * many more there are; `windy`: it blows more often.
 */
export const COURSES: Record<Course, { label: string; text: string; spread: number; misses: number; windy?: boolean }> = {
  climb: { label: "The wall", text: "Strong skiers break clear", spread: 1.4, misses: 1 },
  range: { label: "The open range", text: "Wind on every mat", spread: 1, misses: 1.3, windy: true },
  flat: { label: "The fast loop", text: "Everybody stays together", spread: 0.65, misses: 1 },
};
