// Careers are files on this computer, written by the small server that also serves the game.
import type { Career } from "../career/types.ts";
import type { Ultimate } from "../ultimate/types.ts";
import { sortBy } from "../core/util.ts";
import { app, notify, render } from "./app.ts";
import { cls, type Html, html } from "./html.ts";

export interface Save {
  name: string;
  changed: number;
}
/** Ultimate Teams are files of their own, next to the careers. No career can have a "." in its name. */
const ULTIMATE = "Ultimate.", PRO = "Pro."; // Pro Biathlete lives on the branch pro-biathlete
const address = (name: string) => `saves/${encodeURIComponent(name)}`;
const all = async () => sortBy(await (await fetch("saves")).json() as Save[], (s) => -s.changed);
export const listSaves = async (): Promise<Save[]> => (await all()).filter((s) => ![ULTIMATE, PRO].some((p) => s.name.startsWith(p)));
export const listUltimates = async (): Promise<Save[]> => (await all()).filter((s) => s.name.startsWith(ULTIMATE)).map((s) => ({ ...s, name: s.name.slice(ULTIMATE.length) }));
export const readUltimate = (name: string): Promise<Ultimate> => read(ULTIMATE + name);
export const deleteUltimate = (name: string): Promise<void> => deleteSave(ULTIMATE + name);
export const readSave = (name: string): Promise<Career> => read(name);
async function read<T>(name: string): Promise<T> {
  const answer = await fetch(address(name));
  if (!answer.ok) throw new Error(await answer.text());
  return await answer.json();
}
export async function deleteSave(name: string): Promise<void> {
  const answer = await fetch(address(name), { method: "DELETE" });
  if (!answer.ok) throw new Error(await answer.text());
}
/** Only letters, numbers, spaces, "_" and "-": it becomes a file name. */
export const cleanName = (name: string): string => name.replace(/[^A-Za-z0-9 _-]/g, "").replace(/\s+/g, " ").trim();

const SAVED_SHOWN = 1800;
let shown = 0; // the timer while the button says "Saved"
/** Says that it worked once the file is written. */
export const saveButton = (): Html => html`<button type="button" class="${cls("btn bm-btn bm-btn--sm save-btn", shown > 0 && "is-saved")}" style="width:100%;" data-do="career_save"><span aria-live="polite">${shown ? html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 4.8"/></svg>Saved` : "Save"}</span></button>`;
function showSaved(on: boolean): void {
  clearTimeout(shown);
  shown = on ? setTimeout(() => showSaved(false), SAVED_SHOWN) : 0;
  render();
}

let writing: Promise<unknown> = Promise.resolve(), waiting = false;
/** Saves the career or the Ultimate Team; several changes in the same moment become one file. */
export function save(told = false): void {
  if (waiting && !told) return;
  if (told && shown) showSaved(false);
  waiting = true;
  writing = writing.then(async () => {
    waiting = false;
    const st = app.ultimate ?? app.career;
    if (!st) return;
    st.meta.last_saved_at = new Date().toISOString();
    try {
      const answer = await fetch(address("kind" in st ? ULTIMATE + st.meta.save_name : st.meta.save_name), { method: "PUT", body: JSON.stringify(st) });
      if (!answer.ok) throw new Error(await answer.text());
      if (told) showSaved(true);
    } catch (e) {
      notify(`Saving failed: ${(e as Error).message}`, "error", 8);
    }
  });
}
