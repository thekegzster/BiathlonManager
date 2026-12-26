// Starting, loading and deleting Ultimate Teams.
import { nations } from "../../core/data.ts";
import { venue } from "../../race/venues.ts";
import { squadOf } from "../../ultimate/cards.ts";
import { cleanCode, codeFor, COLORS, RIVAL_CLUBS, SQUAD, SYMBOLS } from "../../ultimate/clubs.ts";
import { newUltimate, renewSave } from "../../ultimate/season.ts";
import type { Ultimate } from "../../ultimate/types.ts";
import { addScreen, app, dialog, go, notify, on, render } from "../app.ts";
import { SYMBOL_PATHS } from "../crest.ts";
import { cls, type Html, html, raw } from "../html.ts";
import { button, flag } from "../parts.ts";
import { cleanName, deleteUltimate, listUltimates, readUltimate, type Save, save } from "../saves.ts";
import { useClubs } from "../theme.ts";
import { venuePicker } from "../venue_picker.ts";
import { forgetLeague } from "./league.ts";
import { openTab } from "./shared.ts";
import { forgetTrade } from "./trades.ts";

const MINE = "UT1"; // the crest while it is being made
const form = { player: "", name: "", code: "", own: false, colors: ["#1d3f8f", "#f2f2ea"] as [string, string], symbol: "peak", home: "MART" };
let saves: Save[] = [], pick = "";
const show = (title: string, body: Html, footer: Html, easy = false) => { app.modal = dialog(title, body, footer, "menu-modal", easy); };
const ghost = (label: string, action: string, style = "bm-btn--ghost") => button(label, action, style);
const when = (time: number) => new Date(time).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).replace(" at ", ", ");

function open(st: Ultimate): void {
  app.career = null;
  app.ultimate = st;
  app.modal = null;
  useClubs(st.clubs);
  forgetTrade();
  forgetLeague();
  const again = renewSave(st);
  openTab(st.rival ? "Club" : "Packs");
  go("ultimate");
  // From before there were groups and a knockout
  if (again) show("A new kind of season", html`<p>Season ${st.season} starts again: four seeding races, groups of four, then a knockout. Every race is a relay. Your athletes and coins stay.</p>${(["M", "W"] as const).some((g) => squadOf(st, st.me, g).length > SQUAD.most) && html`<p>Squads are now ${SQUAD.most} men and ${SQUAD.most} women. Letting the others go costs nothing.</p>`}`, ghost("Continue", "modal_close", "bm-btn--primary"));
}
async function loadMenu(): Promise<void> {
  saves = await listUltimates();
  pick = saves[0]?.name ?? "";
  if (!saves.length) show("Load Team", html`No saved teams yet.`, ghost("Close", "modal_close"), true);
  else show("Load Team", html`<div class="form-group"><label class="control-label">Team</label><select class="form-control" data-change="ult_save_pick">${saves.map((s, i) => html`<option value="${s.name}" ${i === 0 && html`selected`}>${s.name}  \u2014  ${when(s.changed)}</option>`)}</select></div>`,
    html`${ghost("Back", "home_ultimate")}${ghost("Delete", "ult_delete", "bm-btn--danger")}${ghost("Load", "ult_open", "bm-btn--primary")}`);
  render();
}
const preview = () => {
  useClubs([{ code: MINE, colors: form.colors, symbol: form.symbol }]);
  delete document.documentElement.dataset.nation; // the colours of the page follow
};
on({
  home_ultimate() { show("Ultimate Team", html`<div class="menu-modal__choices">${button("New Team", "ult_new", "bm-btn--primary bm-btn--lg")}${button("Load Team", "ult_load", "bm-btn--lg")}</div>`, ghost("Close", "modal_close"), true); },
  ult_load() { void loadMenu(); },
  ult_save_pick(_, el) { pick = (el as HTMLSelectElement).value; },
  async ult_open() {
    try { open(await readUltimate(pick)); } catch (e) { notify(`Failed to load save: ${(e as Error).message}`, "error", 8); }
    render();
  },
  ult_delete() { show("Delete Team", html`<p>Delete <b>${pick}</b>? This cannot be undone.</p>`, html`${ghost("Cancel", "ult_load")}${ghost("Delete", "ult_delete_now", "bm-btn--danger")}`); },
  async ult_delete_now() {
    try { await deleteUltimate(pick); notify(`Deleted team: ${pick}`); } catch (e) { notify(`Delete failed: ${(e as Error).message}`, "error", 8); }
    await loadMenu();
  },
  ult_new() {
    app.modal = null;
    app.nation = MINE;
    preview();
    go("ult_new");
  },
  ult_player(_, el) { form.player = (el as HTMLInputElement).value; },
  ult_name(_, el) {
    form.name = (el as HTMLInputElement).value.slice(0, 26);
    if (!form.own) form.code = codeFor(form.name);
  },
  ult_code(_, el) {
    form.code = cleanCode((el as HTMLInputElement).value);
    form.own = form.code !== "";
  },
  ult_color({ i, color }) {
    const at = +i;
    // Two different colours: picking the other one swaps them
    if (form.colors[1 - at] === color) form.colors[1 - at] = form.colors[at];
    form.colors[at] = color;
    preview();
  },
  ult_symbol({ symbol }) { form.symbol = symbol; preview(); },
  ult_venue({ venue }) { form.home = venue; },
  async ult_create() {
    const name = form.name.trim(), file = cleanName(name);
    if (!file) return notify("Give your team a name.", "error");
    if (form.code.length !== 3) return notify("The short name needs three letters.", "error");
    if (RIVAL_CLUBS.some((c) => c[1] === form.code) || nations.some((n) => n.nat === form.code)) return notify(`${form.code} is taken. Choose other letters.`, "error");
    if ((await listUltimates()).some((s) => s.name.toLowerCase() === file.toLowerCase())) notify("There is a saved team with this name already.", "error", 6);
    else {
      app.nation = null;
      open(newUltimate(file, form.player.trim() || "The boss", { name, code: form.code, colors: [...form.colors], symbol: form.symbol, home: form.home }));
      save();
    }
    render();
  },
});
addScreen("ult_new", () => {
  const text = (label: string, action: string, value: string, more = html``) => html`<div class="form-group"><label class="control-label" for="${action}">${label}</label><input type="text" class="form-control" id="${action}" data-input="${action}" value="${value}" autocomplete="off" spellcheck="false" ${more}></div>`;
  const swatches = (i: 0 | 1, label: string) => html`<div class="form-group"><span class="control-label">${label}</span><div class="swatches">${COLORS.map((c) => html`<button type="button" class="${cls("swatch", form.colors[i] === c && "is-chosen")}" style="background:${c}" aria-label="${c}" data-do="ult_color" data-i="${i}" data-color="${c}"></button>`)}</div></div>`;
  return html`<div class="bm-career"><div class="bm-career__header"><div class="bm-h1">Create Your Team</div></div><div class="bm-career__body"><div class="bm-panel bm-panel--right ult-maker"><div class="ult-maker__form">${text("Your name", "ult_player", form.player)}${text("Team name", "ult_name", form.name, html`maxlength="26"`)}${text("Short name", "ult_code", form.code, html`maxlength="3" style="width:90px;"`)}
      <div class="form-group"><span class="control-label">Home</span>${venuePicker("ult_venue", form.home)}</div>
      ${swatches(0, "Main colour")}${swatches(1, "Second colour")}
      <div class="form-group"><span class="control-label">Symbol</span><div class="symbols">${SYMBOLS.map((s) => html`<button type="button" class="${cls("symbol", form.symbol === s && "is-chosen")}" aria-label="${s}" data-do="ult_symbol" data-symbol="${s}">${raw(`<svg viewBox="8 8 48 48" fill="currentColor" stroke="currentColor" stroke-width="0">${SYMBOL_PATHS[s].replace('fill="none"', 'fill="none" stroke="currentColor"')}</svg>`)}</button>`)}</div></div></div>
      <div class="ult-maker__show"><div class="ult-maker__crest" data-key="${form.colors.join()} ${form.symbol}">${flag(MINE, 230)}</div><b>${form.name || "Your team"}</b><span>${form.code}</span><span>${venue(form.home)!.name}</span></div>
      <div class="bm-actions">${button("Back", "home")}${button("Create Team \u2192", "ult_create", "bm-btn--primary bm-btn--lg")}</div></div></div></div>`;
});
