import { addScreen, app, go, on } from "./app.ts";
import { homeShow } from "./home_show.ts";
import { cls, type Html, html } from "./html.ts";
import { closeSaved, type Mode, savedGames } from "./saved_games.ts";

/** What a mode starts with. */
const MODES: Record<Mode, { title: string; items: [label: string, action: string][] }> = {
  career: { title: "Career Mode", items: [["New Career", "career_new"], ["Load Career", "career_load"]] }, ultimate: { title: "Ultimate Team", items: [["New Team", "ult_new"], ["Load Team", "ult_load"]] },
};
let menu: Mode | null = null;
const item = (label: string, action: string, first = false): Html => html`<button type="button" class="${cls("home-menu__item", first && "is-primary")}" data-do="${action}">${label}</button>`;
addScreen("home", () => html`<div class="home-screen"><div class="home-visual">${homeShow()}</div>
  <div class="home-panel"><h1 class="home-logo"><img src="BiathlonManagerLogoDark.png" alt="Biathlon Manager 2026"></h1>
    ${savedGames() ?? (menu ? html`<nav class="home-menu" data-key="${menu}" aria-label="${MODES[menu].title}"><h2 class="home-menu__title">${MODES[menu].title}</h2>${MODES[menu].items.map(([label, action], i) => item(label, action, i === 0))}<button type="button" class="home-menu__back" data-do="home">\u2190 Back</button></nav>`
      : html`<nav class="home-menu" data-key="main">${item("Career Mode", "home_career", true)}${item("Ultimate Team", "home_ultimate")}${item("Quick Race", "home_quick")}${item("Settings", "settings")}</nav>`)}</div></div>`);
const open = (mode: Mode) => {
  menu = mode;
  closeSaved();
  app.modal = null;
  go("home");
};
on({
  home_career() { open("career"); },
  home_ultimate() { open("ultimate"); },
  home() {
    menu = null;
    closeSaved();
    app.career = null;
    app.ultimate = null;
    app.nation = null;
    app.modal = null;
    go("home");
  },
});
