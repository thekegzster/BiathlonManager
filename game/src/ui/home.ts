import { addScreen, app, go, on } from "./app.ts";
import { homeShow } from "./home_show.ts";
import { html } from "./html.ts";

addScreen("home", () => html`<div class="home-screen"><div class="home-visual">${homeShow()}</div>
  <div class="home-panel"><h1 class="home-logo"><img src="BiathlonManagerLogoDark.png" alt="Biathlon Manager 2026"></h1>
    <nav class="home-menu"><button type="button" class="home-menu__item is-primary" data-do="home_career">Career Mode</button>
      <button type="button" class="home-menu__item" data-do="home_ultimate">Ultimate Team</button>
      <button type="button" class="home-menu__item" data-do="home_quick">Quick Race</button>
      <button type="button" class="home-menu__item" data-do="settings">Settings</button></nav></div></div>`);
on({
  home() {
    app.career = null;
    app.ultimate = null;
    app.nation = null;
    app.modal = null;
    go("home");
  },
});
