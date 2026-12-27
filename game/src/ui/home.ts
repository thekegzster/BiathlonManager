import { athletes } from "../core/data.ts";
import { range, unique, without } from "../core/util.ts";
import { addScreen, app, go, on } from "./app.ts";
import { type Html, html } from "./html.ts";

const FLAG_COLUMNS = 7;
const mixed = <T>(xs: T[]) => xs.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
const between = (from: number, to: number) => Math.floor(from + Math.random() * (to - from));

/** Endless wall of flags. Each column holds its flags twice and slides down by exactly one copy, so the loop has no visible seam. */
function flagWall(): Html {
  const nations = without(unique(athletes.map((a) => a.nation)), "BRT"); // a neutral team with no flag
  return html`<div class="home-flag-wall">${range(FLAG_COLUMNS).map(() => {
    const flags = mixed(nations).map((n) => html`<img src="CountryFlags/${n}.png" class="home-flag" alt="" title="${n}">`);
    return html`<div class="home-flag-column" style="animation-duration:${between(130, 190)}s; animation-delay:-${between(0, 120)}s;">${flags}${flags}</div>`;
  })}</div>`;
}
let wall: Html | null = null;

addScreen("home", () => html`<div class="home-screen"><div class="home-layout">
  <div class="home-panel"><h1 class="home-logo"><img src="BiathlonManagerLogoDark.png" alt="Biathlon Manager 2026"></h1>
    <nav class="home-menu"><button type="button" class="home-menu__item is-primary" data-do="home_career">Career Mode</button>
      <button type="button" class="home-menu__item" data-do="home_ultimate">Ultimate Team</button>
      <button type="button" class="home-menu__item" data-do="home_pro">Pro Biathlete</button>
      <button type="button" class="home-menu__item" data-do="home_quick">Quick Race</button>
      <button type="button" class="home-menu__item" data-do="settings">Settings</button></nav></div>
  <div class="home-visual">${wall ??= flagWall()}</div></div></div>`);
on({
  home() {
    app.career = null;
    app.ultimate = null;
    app.nation = null;
    app.modal = null;
    go("home");
  },
});
