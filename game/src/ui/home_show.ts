// The menu's background: one of the great venues with a race going on, and after a while the next one.
import { athletes } from "../core/data.ts";
import { hash, sortBy } from "../core/util.ts";
import { FORMATS } from "../race/formats.ts";
import { shootings } from "../race/live.ts";
import { runRace } from "../race/simulate.ts";
import { terrainOf } from "../race/terrain.ts";
import { venue } from "../race/venues.ts";
import { afterRender } from "./app.ts";
import { type Html, html } from "./html.ts";
import { flag } from "./parts.ts";
import { filmShow, type PlaceView, tracksideWorks } from "./trackside/view.ts";
import { courseOf } from "./trackside/course.ts";
import type { Take } from "./trackside/show.ts";

const STOPS = ["OST", "HOC", "LGB", "OBE", "RUH", "ANT", "NMS", "KON", "OSL", "POK", "LEN", "OTE", "CAN", "SOL", "LKP"], FIELD = 24;
const TAKES: Take[][] = [["sights", "chase", "faces"], ["arrive", "roadside", "sights"], ["crane", "sights", "mats"], ["sights", "roadside", "faces"]], SECONDS = [7, 7, 6];
interface Stop { id: string; place: PlaceView; race: Parameters<typeof filmShow>[2]; takes: Take[] }
let queue: string[] = [], count = Math.floor(4 * Math.random()), now: Stop | null = null, coming: Stop | null = null, filmed: Element | null = null;

function prepare(): Stop {
  // Every stop once before one comes again
  if (!queue.length) queue = sortBy(STOPS.filter((s) => s !== now?.id), () => Math.random());
  // Its hills and woods are ready then, too
  const id = queue.pop()!, gender = Math.random() < 0.5 ? "M" : "W", day = String(Math.random());
  const best = sortBy(athletes.filter((a) => a.gender === gender), (a) => -(a.overall_rating ?? 0)).slice(0, 2 * FIELD), field = sortBy(best, (a) => hash(`${a.fullName} ${day}`)).slice(0, FIELD);
  const race = runRace(field, "MS", field.map((a, i) => ({ fullName: a.fullName, nation: a.nation, gender: a.gender, order: i + 1 })), { course: terrainOf(id) });
  courseOf(id, FORMATS.MS.skiKm[gender]);
  return {
    id, takes: TAKES[count++ % TAKES.length], race: { events: race.events, shoots: shootings(race.events, true, race.engine.bibs), numbers: race.engine.bibs, bibs: new Map([[field[0].fullName, "yellow"], [field[1].fullName, "red"]]) },
    place: { venue: id, km: FORMATS.MS.skiKm[gender], day, snow: Math.random() < 0.25 ? 1 : 0, wind: 0.2 + 0.5 * Math.random(), summer: false, home: venue(id)!.country },
  };
}
const sign = (id: string): Html => html`${flag(venue(id)!.country, 22)}<span>${venue(id)!.name}</span>`;
function show(box: HTMLElement): void {
  now = coming ?? prepare();
  coming = null;
  filmShow(box, now.place, now.race, now.takes.map((take, i) => ({ take, sec: SECONDS[i] })), () => { if (box.isConnected) show(box); });
  box.classList.add("is-there");
  const plate = document.getElementById("home_place");
  if (plate) {
    plate.innerHTML = sign(now.id).text;
    plate.getAnimations().forEach((a) => a.cancel());
    plate.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 700, delay: 500, easing: "ease-out", fill: "backwards" });
  }
  // The next race is run while nobody waits for it
  setTimeout(() => { if (box.isConnected) coming ??= prepare(); }, 9000);
}
export const homeShow = (): Html | false => tracksideWorks() && html`<div class="place-view" id="home_show" data-own></div><div class="home-place" id="home_place" data-own></div>`;
afterRender(() => {
  const box = document.getElementById("home_show");
  if (!box || box === filmed) return;
  filmed = box;
  // The menu first: a place takes a moment
  setTimeout(() => { if (box.isConnected) show(box); }, 60);
});
