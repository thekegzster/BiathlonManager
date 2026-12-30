// A live picture on a page: some athletes at a place, filmed calmly for as long as the page is
// open. The podium above the results, the zeroing before a race, and somebody's own page.
import { FORMATS, isTeamRace } from "../race/formats.ts";
import type { RaceType } from "../core/types.ts";
import { isSummerVenue, venue } from "../race/venues.ts";
import { afterRender } from "./app.ts";
import { type Html, html } from "./html.ts";
import { stageOpen } from "./stage.ts";
import type { Course } from "./trackside/course.ts";
import { act, type Act, freeFor, type StagePlace, tracksideWorks } from "./trackside/view.ts";

/** `t`: seconds since it began; `shape`: how wide the picture is for its height. */
export type Picture = (course: Course, t: number, shape: number) => Act;
interface Slot { key: string; place: StagePlace; what: Picture; box: HTMLElement | null; on: string }
const slots = new Map<string, Slot>(), calm = matchMedia("(prefers-reduced-motion: reduce)");

/** The box for it. With another `key` it begins again. Nothing where the browser can't draw it. */
export function tableau(id: string, key: string, place: StagePlace, what: Picture): Html | false {
  if (!tracksideWorks()) return false;
  const old = slots.get(id);
  slots.set(id, { key, place, what, box: old?.box ?? null, on: old?.on ?? "" });
  return html`<div class="place-view tableau" id="${id}" data-own></div>`;
}
/** A place for a page, without a race that goes on there. */
export function placeFor(id: string, type: RaceType, gender: string, day: string, home: string, own: boolean, snow = 0): StagePlace {
  return { venue: id, km: FORMATS[type].skiKm[gender === "W" ? "W" : "M"], day, snow, wind: 0.3, summer: isSummerVenue(id), crowded: true, home: venue(id)?.country || home, own, team: isTeamRace(type) };
}
function play(id: string, box: HTMLElement): void {
  const { on } = slots.get(id)!;
  let start = 0, last = 0, size = "";
  const next = (now: number) => {
    const slot = slots.get(id);
    if (!box.isConnected || slot?.box !== box || slot.on !== on) return;
    requestAnimationFrame(next);
    if (stageOpen() || !freeFor(box) || !box.clientWidth) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0, is = `${box.clientWidth} ${box.clientHeight} ${slot.key}`;
    last = now;
    if (calm.matches && size === is && box.firstChild) return;
    size = is;
    start += dt;
    if (!act(box, slot.place, dt, (course) => slot.what(course, start, box.clientWidth / box.clientHeight))) return;
    box.classList.add("is-there");
  };
  requestAnimationFrame(next);
}
afterRender(() => {
  for (const [id, slot] of slots) {
    const box = document.getElementById(id);
    if (!box) { slots.delete(id); continue; }
    if (slot.box === box && slot.on === slot.key) continue;
    [slot.box, slot.on] = [box, slot.key];
    // The page first: a new place takes a moment
    setTimeout(() => { if (box.isConnected && slots.has(id)) play(id, box); }, 60);
  }
});
