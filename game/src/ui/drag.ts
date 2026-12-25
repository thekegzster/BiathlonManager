// Dragging things to another place in a list, or to another list, with a mouse, pen or finger.
import { render } from "./app.ts";

interface Drag {
  /** What can be dragged, and the lists it can go to. */
  item: string;
  list: string;
  /** Can something from this list go there? */
  fits?(from: HTMLElement, to: HTMLElement): boolean;
  /** It was let go; it already stands where it should be. */
  done(item: HTMLElement): void;
}
const START = 5; // pixels before a click becomes a drag
let held: { drag: Drag; item: HTMLElement; from: HTMLElement; x: number; y: number; copy?: HTMLElement } | null = null;
const near = (el: Element | null, what: string) => el?.closest<HTMLElement>(what) ?? null;

export function draggable(drag: Drag): void {
  document.addEventListener("pointerdown", (e) => {
    const item = near(e.target as Element, drag.item);
    if (e.button === 0 && item) held = { drag, item, from: item.parentElement!, x: e.clientX, y: e.clientY };
  });
}

function lift(h: NonNullable<typeof held>): HTMLElement {
  const { left, top, width } = h.item.getBoundingClientRect(), copy = h.item.cloneNode(true) as HTMLElement;
  copy.classList.add("is-lifted");
  Object.assign(copy.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` });
  document.body.append(copy);
  h.item.classList.add("sortable-ghost");
  document.body.classList.add("is-dragging");
  return copy;
}
document.addEventListener("pointermove", (e) => {
  if (!held) return;
  const { drag, item, from, x, y } = held;
  if (!held.copy && Math.hypot(e.clientX - x, e.clientY - y) < START) return;
  const copy = held.copy ??= lift(held);
  copy.style.transform = `translate(${e.clientX - x}px, ${e.clientY - y}px)`;
  const under = document.elementFromPoint(e.clientX, e.clientY), list = near(under, drag.list), over = near(under, drag.item);
  if (!list || over === item || drag.fits?.(from, list) === false) return;
  if (over?.parentElement === list) {
    const all = [...list.children], at = all.indexOf(item), to = all.indexOf(over);
    over[at >= 0 && at < to ? "after" : "before"](item);
  } else if (list !== item.parentElement) list.append(item);
});
/** A click that ends a drag is no click. */
const swallow = (e: Event) => { e.stopPropagation(); e.preventDefault(); };
function drop(moved: boolean): void {
  const h = held;
  held = null;
  if (!h?.copy) return;
  h.copy.remove();
  h.item.classList.remove("sortable-ghost");
  document.body.classList.remove("is-dragging");
  if (moved) h.drag.done(h.item);
  render();
  addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => removeEventListener("click", swallow, { capture: true }));
}
document.addEventListener("pointerup", () => drop(true));
document.addEventListener("pointercancel", () => drop(false));
