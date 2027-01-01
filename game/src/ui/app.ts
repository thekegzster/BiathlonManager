// What is on screen, and what a click does. Elements say it in their attributes: data-do="name"
// for a click, data-change for an input. The function gets the other data- attributes.
import type { Career } from "../career/types.ts";
import type { Ultimate } from "../ultimate/types.ts";
import { type Html, html, morph } from "./html.ts";
import { nationTheme } from "./theme.ts";

export type ScreenName = "home" | "team" | "quick" | "career_setup" | "career" | "team_select" | "career_race" | "season" | "weekend" | "ult_new" | "ultimate" | "ult_team" | "ult_race" | "ult_stars";
export const app = {
  screen: "home" as ScreenName,
  career: null as Career | null,
  /** An Ultimate Team; never open together with a career. */
  ultimate: null as Ultimate | null,
  /** Nation whose colours are on, if there is no career yet. */
  nation: null as string | null,
  modal: null as (() => Html) | null,
};
/** The career, where there has to be one. */
export const career = (): Career => app.career!;
export const ultimate = (): Ultimate => app.ultimate!;

type Data = Record<string, string>;
export type Action = (data: Data, el: HTMLElement, e: Event) => void;
const actions: Record<string, Action> = {};
/** Every action is followed by a new render. */
export function on(more: Record<string, Action>): void {
  for (const name of Object.keys(more)) if (name in actions) throw new Error(`Two actions are called ${name}`);
  Object.assign(actions, more);
}
const screens: Partial<Record<ScreenName, () => Html>> = {}, after: (() => void)[] = [];
export const addScreen = (name: ScreenName, draw: () => Html): void => { screens[name] = draw; };
/** Runs after each render, for the parts that scripts draw. */
export const afterRender = (f: () => void): void => void after.push(f);

export function go(screen: ScreenName): void {
  app.screen = screen;
}

// ---- Messages ----------------------------------------------------------------

let notes: { text: string | Html; type: string; id: number }[] = [], noteId = 0;
export function notify(text: string | Html, type: "message" | "warning" | "error" = "message", seconds = 4): void {
  const id = ++noteId;
  // The same thing twice is said once, for longer
  if (typeof text === "string") notes = notes.filter((n) => n.text !== text);
  notes.push({ text, type, id });
  setTimeout(() => { notes = notes.filter((n) => n.id !== id); render(); }, seconds * 1000);
}
/** Shown over everything while something takes a while. */
let busy: { title: string; detail: string; share: number } | null = null;
/** Goes through `steps` and shows how far it is, without freezing the page. */
export async function working<T extends { share: number }>(title: string, steps: Iterable<T>, detail: (step: T) => string): Promise<void> {
  let last = 0;
  try {
    for (const step of steps) {
      if (performance.now() - last < 40) continue;
      busy = { title, detail: detail(step), share: step.share };
      render();
      await new Promise((done) => setTimeout(done));
      last = performance.now();
    }
  } finally { busy = null; }
}

// ---- Drawing -----------------------------------------------------------------

export function render(): void {
  const nation = app.screen.startsWith("ult") ? app.ultimate?.me ?? app.nation : app.screen.startsWith("career") || ["team_select", "season", "weekend"].includes(app.screen) ? app.career?.nation ?? app.nation : null, root = document.documentElement;
  if (root.dataset.nation !== (nation ?? "")) {
    root.dataset.nation = nation ?? "";
    root.removeAttribute("style");
    for (const [name, value] of Object.entries(nationTheme(nation ?? ""))) root.style.setProperty(name, value);
  }
  morph(document.getElementById("app")!, html`<div data-key="${app.screen}">${screens[app.screen]!()}</div>
    ${app.modal && html`<div class="modal-backdrop in"></div>${app.modal()}`}
    ${busy && html`<div class="busy"><div class="shiny-notification"><div class="shiny-progress-notification"><div class="progress"><div class="progress-bar" style="width:${100 * busy.share}%"></div></div>
      <div class="progress-text"><span class="progress-message">${busy.title}</span><span class="progress-detail">${busy.detail}</span></div></div></div></div>`}
    <div class="notes">${notes.map((n) => html`<div class="shiny-notification shiny-notification-${n.type}" data-key="${n.id}" data-do="note_close" data-id="${n.id}">${n.text}</div>`)}</div>`);
  for (const f of after) f();
}

/** A dialog. `easy`: closes with a click next to it. */
export const dialog = (title: string, body: Html, footer: Html, kind = "menu-modal", easy = true): (() => Html) => () => (
  html`<div class="modal in bm-modal ${kind}" tabindex="-1" data-do="modal_outside" data-easy="${easy ? 1 : 0}"><div class="modal-dialog"><div class="modal-content"><div class="modal-header"><h4 class="modal-title">${title}</h4></div>
    <div class="modal-body">${body}</div><div class="modal-footer">${footer}</div></div></div></div>`
);
on({
  modal_close() { app.modal = null; },
  // Only a press that also began next to the dialog: selecting text may end outside
  modal_outside(_, el, e) { if (el.dataset.easy === "1" && [e.target as Element, pressed].every((x) => !x?.closest(".modal-content"))) app.modal = null; },
  note_close({ id }) { notes = notes.filter((n) => n.id !== +id); },
});

// ---- Listening ---------------------------------------------------------------

function act(name: string | undefined, el: HTMLElement, e: Event): void {
  if (!name || !actions[name] || busy) return;
  actions[name]({ ...el.dataset } as Data, el, e);
  render();
}
/** The same as a click on a button for `name`. */
export function press(name: string): void {
  if (busy) return;
  actions[name]({}, document.body, new Event("press"));
  render();
}
const closest = (e: Event, what: string) => (e.target as Element | null)?.closest?.<HTMLElement>(`[data-${what}]`);
/** Where the mouse went down. */
let pressed: Element | null = null;
export function listen(): void {
  document.addEventListener("pointerdown", (e) => { pressed = e.target as Element; }, true);
  document.addEventListener("click", (e) => {
    const el = closest(e, "do");
    if (el && !(el as HTMLButtonElement).disabled) act(el.dataset.do, el, e);
  });
  document.addEventListener("change", (e) => { const el = closest(e, "change"); if (el) act(el.dataset.change, el, e); });
  document.addEventListener("input", (e) => { const el = closest(e, "input"); if (el) act(el.dataset.input, el, e); });
  document.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement;
    if ((e.key === "Enter" || e.key === " ") && el.dataset.do && el.getAttribute("role") === "button") {
      e.preventDefault();
      act(el.dataset.do, el, e);
    }
    if (e.key === "Enter" && el.dataset.enter) act(el.dataset.enter, el, e);
    if (e.key === "Escape" && app.modal && document.querySelector('.modal[data-easy="1"]')) { app.modal = null; render(); }
  });
}
