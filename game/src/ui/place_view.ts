// The place itself behind a page: its stadium in the light of the day, seen from a slow flight around it.
import { raceWeather } from "../career/calendar.ts";
import type { Career, RaceInfo } from "../career/types.ts";
import type { RaceType } from "../core/types.ts";
import { FORMATS } from "../race/formats.ts";
import { hostCountry, now } from "./race_state.ts";
import { isSummerVenue, venue } from "../race/venues.ts";
import { afterRender } from "./app.ts";
import { type Html, html } from "./html.ts";
import { dayHere, dayOf } from "./places.ts";
import { placeFor } from "./tableau.ts";
import { flyOver, type PlaceView, type StagePlace, tracksideWorks } from "./trackside/view.ts";

let shown: { place: PlaceView; wide: boolean } | null = null, inBox: Element | null = null, key = "";
/** The picture for the back of a page; one at a time. Nothing where the browser can't draw it. */
export function placeView(place: PlaceView, wide = false): Html | false {
  if (!tracksideWorks()) return false;
  shown = { place, wide };
  return html`<div class="place-view" id="place_view" data-own></div>`;
}
const placeKey = () => JSON.stringify(shown);
afterRender(() => {
  const box = document.getElementById("place_view");
  if (!box || !shown || (box === inBox && key === placeKey() && box.firstChild)) return;
  [inBox, key] = [box, placeKey()];
  // The page first: a new place takes a moment
  setTimeout(() => {
    if (!box.isConnected || !shown || inBox !== box) return;
    flyOver(box, shown.place, shown.wide);
    box.classList.add("is-there");
  }, 60);
});

const lap = (type: keyof typeof FORMATS, gender: string) => FORMATS[type].skiKm[gender === "W" ? "W" : "M"];
/** A race of the career, in the weather it had. */
export const racePlace = (st: Career, info: RaceInfo): StagePlace => placeFor(info.venue_id, info.race_type as RaceType, info.gender, dayOf(info), st.nation, venue(info.venue_id)?.country === st.nation, Math.min(1.4, raceWeather(st, info)?.says.snow[0] ?? 0));
/** A stop of the calendar, in the weather that is expected. */
export function stopView(st: Career, info: RaceInfo): Html | false {
  const says = raceWeather(st, info)?.says;
  return placeView({ venue: info.venue_id, km: lap(info.race_type as keyof typeof FORMATS, info.gender), day: dayOf(info), snow: Math.min(1.4, says?.snow[0] ?? 0), wind: says?.wind[0] ?? 0.2, summer: isSummerVenue(info.venue_id), home: venue(info.venue_id)?.country || st.nation });
}
/** Where a club race will be. */
export const clubView = (id: string, type: string, gender: string, home: string): Html | false => placeView({ venue: id, km: lap(type as keyof typeof FORMATS, gender), day: id, snow: 0, wind: 0.3, summer: false, home });
/** Where the race that is being set up will be. */
export const setupView = (): Html | false => placeView({ venue: now.venue_id, km: lap(now.race_type === "SPPU" ? "SP" : now.race_type as keyof typeof FORMATS, now.gender), day: dayHere(), snow: 0, wind: 0.3, summer: isSummerVenue(now.venue_id), home: hostCountry() || now.nation });
