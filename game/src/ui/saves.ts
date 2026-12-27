// Careers are files on this computer, written by the small server that also serves the game.
import type { Career } from "../career/types.ts";
import type { Ultimate } from "../ultimate/types.ts";
import { sortBy } from "../core/util.ts";
import { app, notify } from "./app.ts";

export interface Save {
  name: string;
  changed: number;
}
/** Ultimate Teams are files of their own, next to the careers. No career can have a "." in its name. */
const ULTIMATE = "Ultimate.", PRO = "Pro.";
const address = (name: string) => `saves/${encodeURIComponent(name)}`;
const all = async () => sortBy(await (await fetch("saves")).json() as Save[], (s) => -s.changed);
export const listSaves = async (): Promise<Save[]> => (await all()).filter((s) => ![ULTIMATE, PRO].some((p) => s.name.startsWith(p)));
export const listUltimates = async (): Promise<Save[]> => (await all()).filter((s) => s.name.startsWith(ULTIMATE)).map((s) => ({ ...s, name: s.name.slice(ULTIMATE.length) }));
export const readUltimate = (name: string): Promise<Ultimate> => read(ULTIMATE + name);
export const deleteUltimate = (name: string): Promise<void> => deleteSave(ULTIMATE + name);
/** A Pro Biathlete has two files: the career that is on, and the wall with everybody who came before. */
export const readPro = async <T>(what: "run" | "wall"): Promise<T | null> => (await all()).some((s) => s.name === PRO + what) ? await read<T>(PRO + what) : null;
export const deletePro = (what: "run"): Promise<void> => deleteSave(PRO + what);
let writingPro: Promise<unknown> = Promise.resolve();
export function savePro(what: "run" | "wall", content: unknown): void {
  const body = JSON.stringify(content);
  writingPro = writingPro.then(async () => {
    try {
      const answer = await fetch(address(PRO + what), { method: "PUT", body });
      if (!answer.ok) throw new Error(await answer.text());
    } catch (e) { notify(`Saving failed: ${(e as Error).message}`, "error", 8); }
  });
}
/** Once everything that is being written is there. */
export const proWritten = (): Promise<unknown> => writingPro;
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

let writing: Promise<unknown> = Promise.resolve(), waiting = false;
/** Saves the career or the Ultimate Team; several changes in the same moment become one file. */
export function save(told = false): void {
  if (waiting && !told) return;
  waiting = true;
  writing = writing.then(async () => {
    waiting = false;
    const st = app.ultimate ?? app.career;
    if (!st) return;
    st.meta.last_saved_at = new Date().toISOString();
    try {
      const answer = await fetch(address("kind" in st ? ULTIMATE + st.meta.save_name : st.meta.save_name), { method: "PUT", body: JSON.stringify(st) });
      if (!answer.ok) throw new Error(await answer.text());
      if (told) notify("Saved.", "message", 2);
    } catch (e) {
      notify(`Saving failed: ${(e as Error).message}`, "error", 8);
    }
  });
}
