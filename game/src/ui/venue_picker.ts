// Choosing a venue: a dropdown with the flag of every place.
import { type Venue, venue, venues } from "../race/venues.ts";
import { cls, type Html, html } from "./html.ts";
import { flag } from "./parts.ts";

/** On the World Cup calendar in the last five years, though a career uses them as smaller venues. */
const ALSO_WORLD_CUP = new Set(["LEN", "OTE", "CAN", "SOL"]);
const byName = venues.toSorted((a, b) => a.name.localeCompare(b.name, "en")), isWorldCup = (v: Venue) => v.level === "WRL" || ALSO_WORLD_CUP.has(v.venue_id);
const GROUPS = [{ label: "World Cup", list: byName.filter(isWorldCup) }, { label: "IBU Cup", list: byName.filter((v) => !isWorldCup(v)) }];

/** `action` gets the chosen place as `data-venue`. */
export function venuePicker(action: string, chosen: string): Html {
  const id = `${action}_list`, now = venue(chosen)!;
  return html`<div class="venue-pick"><button type="button" class="venue-pick__btn" popovertarget="${id}" aria-label="Venue: ${now.name}">${flag(now.country, 18)}<span>${now.name}</span></button>
    <div class="venue-pick__list" id="${id}" popover="auto">${GROUPS.map((g) => html`<div class="venue-pick__group">${g.label}</div>${g.list.map((v) =>
      html`<button type="button" class="${cls("venue-pick__item", v.venue_id === chosen && "is-chosen")}" data-do="${action}" data-venue="${v.venue_id}">${flag(v.country, 18)}<span>${v.name}</span></button>`)}`)}</div></div>`;
}

const listOf = (e: Event) => (e.target as Element).closest?.<HTMLElement>(".venue-pick__list");
// These two events do not bubble, so they are caught on their way down
document.addEventListener("beforetoggle", (e) => {
  const list = listOf(e), button = list?.previousElementSibling;
  if (!list || !button || (e as ToggleEvent).newState !== "open") return;
  // Under its button, or above it where there is more room
  const { left, top, bottom, width } = button.getBoundingClientRect(), below = innerHeight - bottom - 16, up = below < 260 && top > below;
  Object.assign(list.style, { left: `${left}px`, minWidth: `${width}px`, maxHeight: `${Math.min(400, up ? top - 16 : below)}px`, top: up ? "auto" : `${bottom + 4}px`, bottom: up ? `${innerHeight - top + 4}px` : "auto" });
}, true);
document.addEventListener("toggle", (e) => {
  const list = listOf(e), item = (e as ToggleEvent).newState === "open" && list?.querySelector<HTMLElement>(".is-chosen");
  if (!item) return;
  item.scrollIntoView({ block: "center" });
  item.focus({ preventScroll: true });
}, true);
document.addEventListener("click", (e) => { if ((e.target as Element).closest?.(".venue-pick__item")) listOf(e)!.hidePopover(); }, true);
document.addEventListener("keydown", (e) => {
  const list = listOf(e), step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!list || !step) return;
  e.preventDefault();
  const items = [...list.querySelectorAll<HTMLElement>(".venue-pick__item")];
  items[items.indexOf(document.activeElement as HTMLElement) + step]?.focus();
});
