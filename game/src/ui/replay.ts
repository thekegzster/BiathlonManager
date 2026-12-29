// The moment that decided the race once more, slowly and full screen, before the results.
import type { TurningPoint } from "../race/turning_point.ts";
import { filmAgain, type Scene, stopFilm } from "./trackside/view.ts";

let close: (() => void) | null = null;
/** `scene`: the race as it was at a certain time. */
export function replay(point: TurningPoint, scene: (time: number) => Scene): void {
  close?.();
  const el = document.createElement("div"), box = document.createElement("div"), tag = document.createElement("div"), skip = document.createElement("button"), stop = new AbortController();
  el.className = "replay";
  box.className = "replay__view";
  tag.className = "replay__tag";
  tag.textContent = "Replay";
  skip.type = "button";
  skip.className = "replay__skip";
  skip.textContent = "Skip";
  el.append(box, tag, skip);
  document.body.append(el);
  close = () => {
    close = null;
    stop.abort();
    stopFilm();
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), 450);
  };
  const end = () => close?.();
  skip.addEventListener("click", end);
  addEventListener("keydown", (e) => {
    if (![" ", "Escape", "Enter"].includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat) end();
  }, { signal: stop.signal, capture: true });
  filmAgain(box, point, scene, end);
}
