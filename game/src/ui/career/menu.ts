// Starting, loading and deleting careers.
import { newCareer } from "../../career/season.ts";
import { athletes, countryName, nationSpots } from "../../core/data.ts";
import { pickOne } from "../../core/rng.ts";
import { sortBy, top, unique } from "../../core/util.ts";
import { addScreen, app, dialog, go, notify, on, render } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { button, flag } from "../parts.ts";
import { upgrade } from "../../career/upgrade.ts";
import { cleanName, deleteSave, listSaves, readSave, type Save, save } from "../saves.ts";
import { squadCard } from "../setup.ts";
import { openTab } from "./shared.ts";
import { startTour } from "./tour.ts";

const form = { player: "", save: "", pick: "" };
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
const NATIONS = sortBy(unique(athletes.map((a) => a.nation)), countryName);
const inWorldCup = (n: string) => nationSpots(n, "M") + nationSpots(n, "W") > 0;
/** What a career is called when the player does not say. */
const ownName = () => cleanName(`${form.player.trim() || "My"} ${countryName(app.nation!)}`);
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
    app.modal = null;
    app.nation ??= pickOne(NATIONS.filter(inWorldCup));
    go("career_setup");
    setTimeout(() => document.getElementById("new_player")?.focus());
  },
  new_player(_, el) { form.player = (el as HTMLInputElement).value; },
  new_save(_, el) { form.save = (el as HTMLInputElement).value; },
  career_nation({ nation }) { app.nation = nation; },
  async career_start() {
    if (!form.player.trim()) {
      document.getElementById("new_player")?.focus();
      return notify("Please enter your name.", "error");
    }
    const taken = new Set((await listSaves()).map((s) => s.name.toLowerCase())), typed = cleanName(form.save);
    let name = typed || ownName();
    if (typed && taken.has(typed.toLowerCase())) show("Replace Career", html`<p>There is a career called <b>${typed}</b> already. Replace it? This cannot be undone.</p>`, html`${ghost("Cancel", "modal_close")}${ghost("Replace", "career_replace", "bm-btn--danger")}`);
    else {
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${ownName()} ${i}`;
      begin(name);
    }
    render();
  },
  career_replace() { begin(cleanName(form.save)); },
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
});
function begin(name: string): void {
  app.modal = null;
  app.career = newCareer(name, form.player.trim(), app.nation!);
  form.save = "";
  save();
  enter();
  startTour();
}
/** Opening a career starts at HQ, or where the off-season was left. */
function enter(): void {
  const st = app.career!;
  openTab("HQ");
  go(st.offseason?.team || st.job.talks ? "season" : "career");
}

addScreen("career_setup", () => {
  const nation = app.nation!, squad = (g: string) => top(athletes.filter((a) => a.nation === nation && a.gender === g), 15, (a) => a.overall_rating).map(squadCard);
  const text = (label: string, action: string, value: string, hint = "") => html`<div class="form-group"><label class="control-label" for="${action}">${label}</label><input type="text" class="form-control" id="${action}" data-input="${action}" data-enter="career_start" value="${value}" placeholder="${hint}" maxlength="30" autocomplete="off" spellcheck="false"></div>`;
  const list = (label: string, nations: string[]) => html`<div class="form-group"><span class="control-label">${label}</span><div class="flag-grid">${nations.map((n) => html`<button type="button" class="${cls("flag-pick", n === nation && "is-chosen")}" title="${countryName(n)}" aria-label="${countryName(n)}" data-do="career_nation" data-nation="${n}">${flag(n, 26)}</button>`)}</div></div>`;
  return html`<div class="bm-career"><div class="bm-career__header"><div class="bm-h1">Start Your Career</div></div><div class="bm-career__body"><div class="bm-panel bm-panel--right career-maker">
      <div class="career-maker__form">${text("Your name", "new_player", form.player)}${text("Career name", "new_save", form.save, ownName())}${list("World Cup nations", NATIONS.filter(inWorldCup))}${list("IBU Cup nations", NATIONS.filter((n) => !inWorldCup(n)))}</div>
      <div class="career-maker__show"><div class="career-maker__nation" data-key="${nation}">${flag(nation, 84)}<div><b>${countryName(nation)}</b><span>${inWorldCup(nation) ? "World Cup" : "IBU Cup"}</span></div></div>
        <div class="career-maker__squads" data-key="${nation} squads">${(["M", "W"] as const).map((g) => html`<div><div class="bm-roster__title">${g === "M" ? "Men" : "Women"}</div><div class="bm-roster__squad">${squad(g)}</div></div>`)}</div></div>
      <div class="bm-actions">${button("Back", "home")}${button("Start Career \u2192", "career_start", "bm-btn--primary bm-btn--lg")}</div></div></div></div>`;
});
