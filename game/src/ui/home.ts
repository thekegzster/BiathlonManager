import { FORMATS } from "../race/formats.ts";
import { venue } from "../race/venues.ts";
import { addScreen, app, go, on } from "./app.ts";
import { type Html, html } from "./html.ts";
import { flag } from "./parts.ts";
import { placeView } from "./place_view.ts";

const STOPS = ["OST", "HOC", "LGB", "OBE", "RUH", "ANT", "NMS", "KON", "OSL"];
/** One of the big stops, another one every time the game is opened. */
const stop = STOPS[Math.floor(Math.random() * STOPS.length)], day = String(Math.random()), snow = Math.random() < 0.3 ? 1 : 0;
function visual(): Html {
  const v = venue(stop), view = v && placeView({ venue: stop, km: FORMATS.SP.skiKm.M, day, snow, wind: 0.4, summer: false, home: v.country }, true);
  return html`${view}${view && html`<div class="home-place">${flag(v.country, 20)}${v.name}</div>`}`;
}

addScreen("home", () => html`<div class="home-screen"><div class="home-layout">
  <div class="home-panel"><h1 class="home-logo"><img src="BiathlonManagerLogoDark.png" alt="Biathlon Manager 2026"></h1>
    <nav class="home-menu"><button type="button" class="home-menu__item is-primary" data-do="home_career">Career Mode</button>
      <button type="button" class="home-menu__item" data-do="home_ultimate">Ultimate Team</button>
      <button type="button" class="home-menu__item" data-do="home_quick">Quick Race</button>
      <button type="button" class="home-menu__item" data-do="settings">Settings</button></nav></div>
  <div class="home-visual">${visual()}</div></div></div>`);
on({
  home() {
    app.career = null;
    app.ultimate = null;
    app.nation = null;
    app.modal = null;
    go("home");
  },
});
