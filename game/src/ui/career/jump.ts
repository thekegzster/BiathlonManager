// Skipping to a race: which ones can be chosen, at HQ and in the calendar.
import { raceInfo, raceKey } from "../../career/calendar.ts";
import { canEnter } from "../../career/career_race.ts";
import { inPreseason } from "../../career/season.ts";
import type { CalendarRace, Career, Current } from "../../career/types.ts";

/** A race still to come that the player's athletes could be in. */
export const canJump = (st: Career, race: CalendarRace, team?: Current[]): boolean =>
  !inPreseason(st) && race.week >= st.week && !(raceKey(raceInfo(race)) in st.history.results) && canEnter(st, raceInfo(race), team, true);
