// The settings menu. They belong to this browser, not to a career.
import { type Level, LEVEL_KEYS, LEVELS } from "../race/aiming.ts";
import { app, dialog, on, render } from "./app.ts";
import { cls, type Html, html } from "./html.ts";
import { type Drill, practise } from "./practice.ts";
import { recordAt } from "./record.ts";
import { play, setVolume } from "./sound.ts";

const KEY = "biathlon-settings";
export const settings = {
  level: "amateur" as Level,
  /** The player shoots, and may take over before the line and on the climb. */
  shoot: true,
  /** What the player does about the wind: push the shots on the paper, or aim to the side in a gust. */
  sights: "move" as "move" | "aim",
  sprint: true,
  climb: true,
  /** How the race is watched: from beside the track, or on the map. */
  watch: "track" as "track" | "map",
  /** The view beside the track fills the screen, with everything else on top. */
  big: true,
  /** The flower ceremony after a race with one of the player's athletes in the best six. */
  flowers: true,
  sound: 2,
  music: 2,
};
try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) ?? "{}")); } catch { /* the usual ones, then */ }
if (!(settings.level in LEVELS)) settings.level = "amateur";
setVolume(settings.sound / 3, settings.music / 3);
export const keepSettings = (): void => localStorage.setItem(KEY, JSON.stringify(settings));

function choice<K extends keyof typeof settings>(label: string, what: K, options: [typeof settings[K], string][]): Html {
  return html`<div class="setting" role="group" aria-label="${label}"><span class="setting__label">${label}</span><div class="setting__options">${options.map(([value, text]) => html`<button type="button" class="${cls("setting__option", settings[what] === value && "is-picked")}"
    aria-pressed="${String(settings[what] === value)}" data-do="setting" data-what="${what}" data-value="${JSON.stringify(value)}">${text}</button>`)}</div></div>`;
}
const LOUD: [number, string][] = [[0, "Off"], [1, "Low"], [2, "Medium"], [3, "High"]];
const WHO: [boolean, string][] = [[true, "I can take over"], [false, "Athletes only"]];
const SHOOTER: [boolean, string][] = [[true, "You"], [false, "The athletes"]];
export const SIGHTS: [typeof settings.sights, string][] = [["move", "Push your shots"], ["aim", "Aim into the wind"]];
const DRILLS: [Drill, string][] = [["prone", "Prone"], ["stand", "Standing"], ["sprint", "Sprint"], ["climb", "Climb"]];
const practice = () => html`<div class="setting" role="group" aria-label="Practice"><span class="setting__label">Practice</span><div class="setting__options">${DRILLS.map(([value, text]) => html`<button type="button" class="setting__option" data-do="practice" data-value="${value}">${text}</button>`)}</div></div>`;
/** Hits in races at this level. */
const record = () => { const text = recordAt(settings.level); return !!text && html`<div class="setting__record"><span>Your hits in races</span><b>${text}</b></div>`; };
const body = () => html`<div class="settings">${choice("Difficulty", "level", LEVEL_KEYS.map((l) => [l, LEVELS[l].label]))}${record()}${practice()}${choice("Shooting", "shoot", SHOOTER)}${choice("Wind", "sights", SIGHTS)}${choice("Big climb", "climb", WHO)}${choice("Final sprint", "sprint", WHO)}${choice("Flower ceremony", "flowers", [[true, "Show"], [false, "Skip"]])}
  ${choice("Sound", "sound", LOUD)}${choice("Music", "music", LOUD)}
  <div class="setting"><span class="setting__label">Full screen</span><div class="setting__options"><button type="button" class="${cls("setting__option", !!document.fullscreenElement && "is-picked")}" data-do="full_screen">${document.fullscreenElement ? "On" : "Off"}</button></div></div>
  ${app.screen === "career" && html`<div class="setting"><span class="setting__label">Tutorial</span><div class="setting__options"><button type="button" class="setting__option" data-do="tour_start">Show again</button></div></div>`}</div>`;
export const settingsButton = (): Html => html`<button type="button" class="settings-button" data-do="settings" aria-label="Settings" title="Settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2.4"/><circle cx="8" cy="17" r="2.4"/></svg></button>`;

on({
  settings() { app.modal = () => dialog("Settings", body(), html`<button type="button" class="btn btn-default" data-do="modal_close">Done</button>`, "menu-modal settings-modal")(); },
  setting({ what, value }) {
    Object.assign(settings, { [what]: JSON.parse(value) });
    keepSettings();
    setVolume(settings.sound / 3, settings.music / 3);
    if (what === "sound") play("hit");
  },
  practice({ value }) {
    const again = app.modal;
    app.modal = null;
    practise(value as Drill, () => {
      app.modal = again;
      render();
    });
  },
  full_screen() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  },
});
