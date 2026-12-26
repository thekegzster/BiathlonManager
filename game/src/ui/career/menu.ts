// Starting, loading and deleting careers.
import { newCareer } from "../../career/season.ts";
import { athletes } from "../../core/data.ts";
import { top } from "../../core/util.ts";
import { addScreen, app, dialog, go, notify, on, render } from "../app.ts";
import { type Html, html } from "../html.ts";
import { button, flag, nationButtons } from "../parts.ts";
import { upgrade } from "../../career/upgrade.ts";
import { cleanName, deleteSave, listSaves, readSave, type Save, save } from "../saves.ts";
import { squadCard } from "../setup.ts";
import { openTab } from "./shared.ts";
import { startTour } from "./tour.ts";

const form = { player: "", save: "", replace: false, pick: "" };
let saves: Save[] = [];
const show = (title: string, body: Html, footer: Html, easy = false) => { app.modal = dialog(title, body, footer, "menu-modal", easy); };
const ghost = (label: string, action: string, style = "bm-btn--ghost") => button(label, action, style);
function menu(): void {
  show("Career Mode", html`<div class="menu-modal__choices">${button("New Career", "career_new", "bm-btn--primary bm-btn--lg")}${button("Load Career", "career_load", "bm-btn--lg")}</div>`, ghost("Close", "modal_close"), true);
}
const when = (time: number) => new Date(time).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).replace(" at ", ", ");
async function loadMenu(): Promise<void> {
  saves = await listSaves();
  form.pick = saves[0]?.name ?? "";
  if (!saves.length) show("Load Career", html`No saved careers yet.`, ghost("Close", "modal_close"), true);
  else {
    show("Load Career", html`<div class="form-group"><label class="control-label">Career</label><select class="form-control" data-change="save_pick">${saves.map((s, i) => html`<option value="${s.name}" ${i === 0 && html`selected`}>${s.name}  \u2014  ${when(s.changed)}</option>`)}</select></div>`,
      html`${ghost("Back", "home_career")}${ghost("Delete", "career_delete", "bm-btn--danger")}${ghost("Load", "career_open", "bm-btn--primary")}`);
  }
  render();
}
on({
  home_career: menu,
  career_load() { void loadMenu(); },
  save_pick(_, el) {
    const { value } = el as HTMLSelectElement;
    form.pick = value;
    const picked = saves.find((s) => s.name === value)!;
    saves = [picked, ...saves.filter((s) => s !== picked)];
  },
  career_new() {
    const text = (label: string, action: string, value: string) => html`<div class="form-group"><label class="control-label" for="${action}">${label}</label><input type="text" class="form-control" id="${action}" data-input="${action}" data-enter="career_create" value="${value}" autocomplete="off" spellcheck="false"></div>`;
    show("New Career", html`${text("Your name", "new_player", form.player)}${text("Save name", "new_save", form.save)}<div class="checkbox"><label><input type="checkbox" data-change="new_replace"><span>Replace an older save with this name</span></label></div>`,
      html`${ghost("Back", "home_career")}${ghost("Choose Nation \u2192", "career_create", "bm-btn--primary")}`);
    form.replace = false;
    setTimeout(() => document.getElementById("new_player")?.focus());
  },
  new_player(_, el) { form.player = (el as HTMLInputElement).value; },
  new_save(_, el) { form.save = (el as HTMLInputElement).value; },
  new_replace(_, el) { form.replace = (el as HTMLInputElement).checked; },
  async career_create() {
    form.save = cleanName(form.save);
    if (!form.player.trim()) return notify("Please enter your name.", "error");
    if (!form.save) return notify("Please enter a save name.", "error");
    const taken = (await listSaves()).some((s) => s.name.toLowerCase() === form.save.toLowerCase());
    if (taken && !form.replace) notify("That save already exists. Choose another name, or tick the box to replace it.", "error", 6);
    else {
      app.modal = null;
      app.nation = null;
      go("career_setup");
    }
    render();
  },
  async career_open() {
    try {
      app.career = upgrade(await readSave(form.pick));
      app.modal = null;
      enter();
      notify(`Loaded career: ${form.pick}`);
    } catch (e) {
      notify(`Failed to load save: ${(e as Error).message}`, "error", 8);
    }
    render();
  },
  career_delete() {
    show("Delete Career", html`<p>Delete <b>${form.pick}</b>? This cannot be undone.</p>`, html`${ghost("Cancel", "career_load")}${ghost("Delete", "career_delete_now", "bm-btn--danger")}`);
  },
  async career_delete_now() {
    const name = form.pick;
    try {
      await deleteSave(name);
      notify(`Deleted career: ${name}`);
    } catch (e) {
      notify(`Delete failed: ${(e as Error).message}`, "error", 8);
    }
    await loadMenu();
  },
  career_nation({ nation }) { app.nation = nation; },
  career_start() {
    if (!app.nation) return notify("Pick a nation first.", "warning");
    app.career = newCareer(form.save, form.player.trim(), app.nation);
    save();
    enter();
    startTour();
  },
});
/** Opening a career starts at HQ, or where the off-season was left. */
function enter(): void {
  const st = app.career!;
  openTab("HQ");
  go(st.offseason?.team || st.job.talks ? "season" : "career");
}

addScreen("career_setup", () => {
  const { nation } = app, squad = (g: string) => top(athletes.filter((a) => a.nation === nation && a.gender === g), 15, (a) => a.overall_rating).map(squadCard);
  return html`<div class="bm-career"><div class="bm-career__header"><div class="bm-h1">Choose Your Nation</div></div><div class="bm-career__body">
    <div class="bm-panel bm-panel--left bm-panel--team"><div class="bm-panel__title">Nation</div><div class="bm-nation-list">${nationButtons(athletes.map((a) => a.nation), "career_nation", nation)}</div></div>
    <div class="bm-panel bm-panel--right bm-panel--squad"><div class="bm-squad-wrap">${nation ? html`<div class="bm-squad__header">${flag(nation, 28)}<div class="bm-h2">${nation}</div></div><div class="bm-roster__grid">
        <div><div class="bm-roster__title">Men</div><div class="bm-roster__squad">${squad("M")}</div></div><div><div class="bm-roster__title">Women</div><div class="bm-roster__squad">${squad("W")}</div></div></div>`
      : html`<div class="bm-empty bm-empty--right"><div class="bm-h2">Pick a nation to see your athletes</div></div>`}</div>
      <div class="bm-actions">${button("Back", "home")}${button("Start Career \u2192", "career_start", "bm-btn--primary bm-btn--lg")}</div></div></div></div>`;
});
