// Careers are files on this computer, written by the small server that also serves the game.
import type { Career } from "../career/types.ts";
import { sortBy } from "../core/util.ts";
import { app, notify } from "./app.ts";

export interface Save {
  name: string;
  changed: number;
}
const address = (name: string) => `saves/${encodeURIComponent(name)}`;
export async function listSaves(): Promise<Save[]> {
  return sortBy(await (await fetch("saves")).json() as Save[], (s) => -s.changed);
}
export async function readSave(name: string): Promise<Career> {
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

let writing: Promise<unknown> = Promise.resolve(), waiting = false;
/** Saves the career; several changes in the same moment become one file. */
export function save(told = false): void {
  if (waiting && !told) return;
  waiting = true;
  writing = writing.then(async () => {
    waiting = false;
    const st = app.career;
    if (!st) return;
    st.meta.last_saved_at = new Date().toISOString();
    try {
      const answer = await fetch(address(st.meta.save_name), { method: "PUT", body: JSON.stringify(st) });
      if (!answer.ok) throw new Error(await answer.text());
      if (told) notify("Saved.", "message", 2);
    } catch (e) {
      notify(`Saving failed: ${(e as Error).message}`, "error", 8);
    }
  });
}
