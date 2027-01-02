// Course and shooting format of each race type.
import type { Gender, RaceType, Stance } from "../core/types.ts";

export interface RaceFormat {
  /** Per lap. */
  skiKm: Record<Gender, number>;
  laps: number;
  shoots: Stance[];
  /** Seconds for each miss. */
  penalty: number;
  spares: number;
}

const PS: Stance[] = ["prone", "stand"];
const PSPS: Stance[] = [...PS, ...PS];
const PPSS: Stance[] = ["prone", "prone", "stand", "stand"];
const format = (M: number, W: number, laps: number, shoots: Stance[], penalty: number, spares = 0): RaceFormat => (
  { skiKm: { M, W }, laps, shoots, penalty, spares }
);

export const FORMATS: Record<RaceType, RaceFormat> = {
  IN: format(4, 3, 5, PSPS, 60),
  SI: format(3, 2.5, 5, PSPS, 45),
  SP: format(3.33, 2.5, 3, PS, 25),
  PU: format(2.5, 2, 5, PPSS, 25),
  MS: format(3, 2.5, 5, PPSS, 25),
  M6: format(3, 2.5, 5, PPSS, 25),
  SS: format(1.8, 1.8, 5, PPSS, 13),
  RL: format(2.5, 2, 3, PS, 25, 3),
  MX: format(2.5, 2, 3, PS, 25, 3),
  SMX: format(1.5, 1.5, 2, PS, 13, 3),
};

// In a single mixed relay the two take turns and go twice. A turn ends with the
// standing shooting, only the last one has another lap to the finish. Laps by turn:
export const SMX_TURNS = [2, 2, 2, 3];

export const isMassStart = (type: string): boolean => type === "MS" || type === "M6" || type === "SS";
/** Relays are scored by nation instead of by athlete. */
export const RANGE_AT = 0.9; // where on the lap the range starts (0-1)
export const isTeamRace = (type: string): boolean => type === "RL" || type === "MX" || type === "SMX";
/** Largest field allowed. */
export const fieldCap = (type: string): number => type === "MS" ? 30 : type === "M6" ? 60 : Infinity;

/** Athletes per gender in a relay team, in running order. */
export function relayLegs(type: string, gender: Gender = "M"): [Gender, number][] {
  if (type === "MX") return [["W", 2], ["M", 2]];
  if (type === "SMX") return [["W", 1], ["M", 1]];
  return [[gender, 4]];
}

export const RACE_LABELS: Record<string, string> = {
  IN: "Individual", SI: "Short Individual", SP: "Sprint", PU: "Pursuit", SPPU: "Sprint & Pursuit", MS: "Mass Start",
  M6: "Mass Start 60", SS: "Super Sprint", RL: "Relay", MX: "Mixed Relay", SMX: "Single Mixed Relay",
};
export const raceLabel = (type: string): string => RACE_LABELS[type] ?? type;
/** For example "Men's Sprint"; mixed relays already say so in their name. */
export const raceTitle = (type: string, gender: string): string =>
  (gender === "M" ? "Men's " : gender === "W" ? "Women's " : "") + raceLabel(type);
