// The saved careers and teams, in the menu of the home screen: a click goes on with one of them.
import { inPreseason } from "../career/season.ts";
import { inSummer } from "../career/summer.ts";
import type { Career } from "../career/types.ts";
import { leagueName } from "../ultimate/season.ts";
import type { Ultimate } from "../ultimate/types.ts";
import { app, notify, on, render } from "./app.ts";
import { crest } from "./crest.ts";
import { cls, type Html, html, raw } from "./html.ts";
import { flag } from "./parts.ts";
import { deleteSave, deleteUltimate, listSaves, listUltimates, readSave, readUltimate, type Save } from "./saves.ts";

export type Mode = "career" | "ultimate";
/** What there is to know about one of them before it is opened. */
interface About { mark: Html | null; where: string }
const careerNow = (st: Career): About => ({ mark: flag(st.nation, 26), where: `Season ${st.season}, ${inSummer(st) ? "summer" : inPreseason(st) ? "preseason" : `week ${st.week}`}` });
const teamNow = (st: Ultimate): About => ({ mark: raw(crest(st.clubs.find((c) => c.code === st.me)!)), where: `Season ${st.season}, ${leagueName(st)}` });
const KINDS = {
  career: { title: "Load Career", none: "No saved careers yet.", open: "career_open", list: listSaves, remove: deleteSave, look: async (name: string) => careerNow(await readSave(name)) },
  ultimate: { title: "Load Team", none: "No saved teams yet.", open: "ult_open", list: listUltimates, remove: deleteUltimate, look: async (name: string) => teamNow(await readUltimate(name)) },
};
let shown: { mode: Mode; saves: Save[] } | null = null, asked = "";
const known = new Map<string, About>(), keyOf = (mode: Mode, s: Save) => `${mode} ${s.name} ${s.changed}`;

function when(time: number): string {
  const day = (t: number) => new Date(t).toDateString(), clock = new Date(time).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return day(time) === day(Date.now()) ? `Today, ${clock}` : day(time) === day(Date.now() - 864e5) ? `Yesterday, ${clock}` : new Date(time).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
async function load(mode: Mode): Promise<void> {
  asked = "";
  let saves: Save[] = [];
  try { saves = await KINDS[mode].list(); } catch (e) { notify(`Failed to read the saves: ${(e as Error).message}`, "error", 8); }
  shown = { mode, saves };
  render();
  // One after the other, while the list is there already
  for (const s of saves) {
    if (shown?.saves !== saves || app.screen !== "home") return;
    if (known.has(keyOf(mode, s))) continue;
    // One that can't be read says so when it is opened
    try { known.set(keyOf(mode, s), await KINDS[mode].look(s.name)); render(); } catch { /* only its name, then */ }
  }
}
export const closeSaved = (): void => { shown = null; };
export function savedGames(): Html | null {
  if (!shown) return null;
  const { mode, saves } = shown, { title, none, open } = KINDS[mode];
  return html`<nav class="home-menu" data-key="${mode} saved" aria-label="${title}"><h2 class="home-menu__title">${title}</h2>
    ${saves.length ? html`<div class="home-saves">${saves.map((s, i) => {
      const about = known.get(keyOf(mode, s));
      return html`<div class="home-save" data-key="${s.name}">${asked === s.name
        ? html`<div class="home-save__ask" role="group" aria-label="Delete ${s.name}"><p>Delete <b>${s.name}</b>? This can\u2019t be undone.</p><button type="button" class="home-save__yes" data-do="saved_delete" data-name="${s.name}">Delete</button><button type="button" data-do="saved_ask" data-name="">Keep</button></div>`
        : html`<button type="button" class="${cls("home-menu__item home-save__open", i === 0 && "is-primary")}" data-do="${open}" data-name="${s.name}"><span class="home-save__mark">${about?.mark}</span><span class="home-save__text"><b>${s.name}</b><span>${about?.where ?? "\u00a0"}</span></span><span class="home-save__when">${when(s.changed)}</span></button>
          <button type="button" class="home-save__drop" data-do="saved_ask" data-name="${s.name}" aria-label="Delete ${s.name}" title="Delete">\u00d7</button>`}</div>`;
    })}</div>` : html`<p class="home-saves__none">${none}</p>`}
    <button type="button" class="home-menu__back" data-do="home_${mode}">\u2190 Back</button></nav>`;
}
on({
  career_load() { void load("career"); },
  ult_load() { void load("ultimate"); },
  saved_ask({ name }) { asked = name; },
  async saved_delete({ name }) {
    const mode = shown!.mode;
    try {
      await KINDS[mode].remove(name);
      notify(`Deleted: ${name}`);
    } catch (e) {
      notify(`Delete failed: ${(e as Error).message}`, "error", 8);
    }
    await load(mode);
  },
});
