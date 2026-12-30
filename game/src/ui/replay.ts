// What fills the screen between the finish and the results: the moment that decided the race once
// more, slowly, and the flower ceremony of the best six. Both can be skipped at any time.
import { countryName } from "../core/data.ts";
import { surname } from "../core/util.ts";
import type { Result } from "../race/results.ts";
import type { TurningPoint } from "../race/turning_point.ts";
import { play } from "./sound.ts";
import { flagFile } from "./theme.ts";
import { STAND } from "./trackside/podium.ts";
import { filmAgain, filmGlimpse, filmHonours, type Scene, stopFilm, stopHonours } from "./trackside/view.ts";

const make = (tag: string, kind: string, text = "") => Object.assign(document.createElement(tag), { className: kind, textContent: text });
let close: (() => void) | null = null;
/** `stop` ends the picture, and `then` is what comes after it. */
function onScreen(title: string, stop: () => void, then: () => void): { el: HTMLElement; box: HTMLElement; end: () => void } {
  close?.();
  const el = make("div", "replay"), box = make("div", "replay__view"), skip = make("button", "replay__skip", "Skip") as HTMLButtonElement, keys = new AbortController();
  skip.type = "button";
  el.append(box, make("div", "replay__tag", title), skip);
  document.body.append(el);
  close = () => {
    close = null;
    keys.abort();
    stop();
    el.classList.add("is-leaving");
    setTimeout(() => el.remove(), 450);
  };
  const end = () => {
    if (!close) return;
    close();
    then();
  };
  skip.addEventListener("click", end);
  addEventListener("keydown", (e) => {
    if (![" ", "Escape", "Enter"].includes(e.key)) return;
    e.preventDefault();
    if (!e.repeat) end();
  }, { signal: keys.signal, capture: true });
  return { el, box, end };
}
/** `scene`: the race as it was at a certain time. */
export function replay(point: TurningPoint, scene: (time: number) => Scene, then: () => void = () => {}): void {
  const { box, end } = onScreen("Replay", stopFilm, then);
  filmAgain(box, point, scene, end);
}
/** Somebody comes to the range and takes the mat at `turn`. */
export function arrival(name: string, scene: (time: number) => Scene, from: number, turn: number, to: number, then: () => void): void {
  const { box, end } = onScreen(name, stopFilm, then);
  filmGlimpse(box, scene, { name, from, to, turn, first: "front", second: "mat" }, end);
}
/** The best six step up with their flowers, the winner last. */
export function flowers(results: Result[], scene: Scene, women: Set<string>, own: string): void {
  const best = results.slice(0, 6).map((r) => ({ nation: r.nation, names: "legs" in r ? [...new Set(r.legs.map((l) => l.fullName))] : [r.fullName] }));
  const { el, box, end } = onScreen("Flower ceremony", stopHonours, () => {}), row = make("div", "flowers"), cells = new Map<number, HTMLElement>();
  // They stand here as they do in the picture
  for (const rank of STAND) {
    const team = best[rank - 1], cell = make("div", "flowers__one");
    if (team) {
      cell.append(make("b", "", String(rank)), Object.assign(document.createElement("img"), { src: flagFile(team.nation), alt: team.nation }), make("span", "", team.names.length > 1 ? countryName(team.nation) : surname(team.names[0])));
      cell.classList.toggle("is-own", team.nation === own);
      cell.classList.toggle("is-winner", rank === 1);
      cells.set(rank, cell);
    }
    row.append(cell);
  }
  el.append(row);
  filmHonours(box, scene, best, women, own, (rank) => {
    cells.get(rank)?.classList.add("is-on");
    play(rank === 1 || best[rank - 1].nation === own ? "roar" : "cheer", rank === 1 ? 1 : 0.6);
  }, end);
}
