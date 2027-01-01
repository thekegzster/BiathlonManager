export type Gender = "M" | "W";
export type Stance = "prone" | "stand";
export type RaceType = "IN" | "SI" | "SP" | "PU" | "MS" | "M6" | "SS" | "RL" | "MX" | "SMX";

/** An athlete's true strength. Stored data keeps the names it has always had. */
export interface Athlete {
  fullName: string;
  nation: string;
  gender: Gender;
  age: number | null;
  level: string | null;
  skiSpeedKPH: number;
  sdSkiSpeedKPH: number;
  /** Share of shots that hit. */
  prone: number;
  stand: number;
  /** Seconds for each of the five shots, and how much they vary. */
  prone_shots: number[];
  prone_shots_sd: number[];
  stand_shots: number[];
  stand_shots_sd: number[];
  overall_rating: number;
  ski_rating: number;
  shoot_accuracy_rating: number;
  shoot_speed_rating: number;
  prone_rating: number;
  stand_rating: number;
  /** How much faster they are at the end of the last lap, and how much better they hang on to others, as shares. */
  knack?: { finish: number; hold: number };
}

export interface Nation {
  nat: string;
  gender: Gender;
  /** Start places, and those in the World Cup (0: only races the IBU Cup). */
  spots: number;
  wc_spots: number;
  /** Won during the season in the IBU Cup, see chances.ts: by whom, until when they have to defend it, and whether the nation has it for the next season too. */
  holder?: string;
  trial?: { from: number; until: number };
  holds?: boolean;
}

/** One line of a startlist. Relays also have a team and a leg. */
export interface Starter {
  fullName: string;
  nation: string;
  gender: Gender;
  order: number;
  team_order?: number;
  leg?: number;
}
