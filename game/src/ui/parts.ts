// Small pieces that many screens use.
import type { Career, Person, Setback } from "../career/types.ts";
import { isUnseen, potentialRange, unseenRange } from "../career/potential.ts";
import { TRAITS } from "../career/traits.ts";
import type { TraitId } from "../career/types.ts";
import { experienceOf } from "../career/experience.ts";
import { TIRED_BELOW } from "../career/training.ts";
import { moodWord } from "../career/mood.ts";
import { clamp, level, mean, range, realNation, round, sortBy, unique } from "../core/util.ts";
import { shootingRating } from "../core/ratings.ts";
import type { Gender } from "../core/types.ts";
import type { TargetState } from "../race/live.ts";
import { experienceWord, realExperience } from "../race/nerves.ts";
import { snowWord } from "../race/weather.ts";
import { windLevel } from "../race/wind.ts";
import { countryName } from "../core/data.ts";
import { cls, type Html, html } from "./html.ts";
import { flagColors, flagFile } from "./theme.ts";
import { athletePicture } from "./trackside/portrait.ts";

export const flag = (nation: string | null | undefined, height = 16): Html | null =>
  nation ? html`<img src="${flagFile(nation)}" height="${height}" title="${realNation(nation)}" alt="${realNation(nation)}" class="flag">` : null;

declare global {
  // Names of the portraits there are, from the page
  var HEADSHOTS: string[];
}
let portraits: Set<string> | null = null;
export function headshot(name: string): string | null {
  portraits ??= new Set(globalThis.HEADSHOTS ?? []);
  // Cut out, or taken somewhere on the course
  const file = [".png", ".jpg"].map((end) => name.toLowerCase().replaceAll(" ", "_") + end).find((f) => portraits!.has(f));
  return file ? `Headshots/${file}` : null;
}
export const hasBackground = (photo: string): boolean => photo.endsWith(".jpg");
/** Somebody without a photo: a hat and a jacket in the colours of their country. */
function bust(nation: string, g: Gender, style: string): Html {
  const [a, b = "#ffffff"] = flagColors(nation);
  return html`<svg class="${style}" viewBox="0 0 100 90" aria-hidden="true"><path d="M8 90 Q10 66 34 61 L50 68 L66 61 Q90 66 92 90 Z" fill="${a}"/><path d="M34 61 L50 68 L66 61 L64 55 H36 Z" fill="${b}"/>
    ${g === "W" && html`<path d="M33 34 Q30 56 34 62 L40 58 V36 Z M67 34 Q70 56 66 62 L60 58 V36 Z" fill="#5a4030"/>`}<path d="M35 32 Q35 58 50 60 Q65 58 65 32 Z" fill="#d9b18f"/><path d="M32 33 Q31 10 50 9 Q69 10 68 33 Q50 27 32 33 Z" fill="${a}"/><path d="M31.500 34 Q50 27 68.500 34 L68.500 27.500 Q50 20.500 31.500 27.500 Z" fill="${b}"/></svg>`;
}
/** Somebody as they look beside the track; the plain figure where that can't be drawn. */
export function person(a: { fullName: string; nation: string; gender: Gender }, style: string): Html {
  const url = athletePicture(a.fullName, a.nation, a.gender === "W");
  return url ? html`<img class="${style} is-drawn" src="${url}" alt="">` : bust(a.nation, a.gender, style);
}
/** Their photo, or a drawn picture. */
export const faceOf = (a: { fullName: string; nation: string; gender: Gender }, style: string): Html => { const photo = headshot(a.fullName); return photo ? html`<img class="${style}" src="${photo}" alt="" loading="lazy">` : person(a, style); };
export const button = (label: string | Html, action: string, style = "", more = html``): Html => html`<button type="button" class="${cls("bm-btn", style)}" data-do="${action}" ${more}>${label}</button>`;

/** A button that can't be used now says why under the pointer; `reason` empty: it can. */
export const because = (reason: string | null | false, content: Html): Html => reason ? html`<span class="why" tabindex="0" data-why="${reason}">${content}</span>` : content;
// Near the edge of the page the reason moves over, so that all of it can be read
for (const what of ["pointerover", "focusin"]) globalThis.document?.addEventListener(what, (e) => {
  const el = (e.target as Element).closest?.<HTMLElement>(".why");
  if (!el) return;
  const { left, width } = el.getBoundingClientRect(), room = (el.closest(".career-content__body") ?? document.documentElement).getBoundingClientRect(), half = 122, middle = left + width / 2;
  el.style.setProperty("--over", `${Math.max(0, room.left + 8 + half - middle) - Math.max(0, middle + half - room.right + 8)}px`);
});

/** "J. Dale-Skjevdal", or "I. L. Tandrevold" when that is still long */
export function withInitials(name: string, most = 14): string {
  const parts = name.split(" "), start = (x: string) => `${x[0]}.`, short = [start(parts[0]), ...parts.slice(1)].join(" ");
  return short.length > most ? [...parts.slice(0, -1).map(start), parts.at(-1)].join(" ") : short;
}
/** The whole name where there is room for it. */
export const fitName = (name: string, most = 18): string => name.length > most ? withInitials(name, most) : name;

// ---- Ratings -----------------------------------------------------------------

const TIERS = ["gray", "bronze", "silver", "gold", "plat"];
const badge = (value: number, text: string | number, more = "") => html`<span class="${cls(`rating rating--${TIERS[level(round(value), [60, 70, 80, 90])]}`, more)}">${text}</span>`;
/** A rating on a background that says how good it is. */
export const ratingBadge = (value: number | null | undefined): Html => value == null ? badge(0, "\u2013") : badge(value, round(value));
export const unknownBadge = (): Html => html`<span class="rating rating--unknown" aria-label="Not known yet">?</span>`;
/** Two ratings somebody is between; the colour of the middle. */
export const rangeBadge = (r: [number, number], more = ""): Html => badge(mean(r), `${r[0]}\u2013${r[1]}`, cls("rating--range", more));
/** The overall rating as far as the player knows it: "?" for a junior who hasn't raced yet. */
export function overallBadge(st: Career | null, name: string, value: number): Html {
  if (!st || !isUnseen(st, name)) return ratingBadge(value);
  const races = st.unseen[name];
  return races === 0 ? unknownBadge() : rangeBadge(unseenRange(name, value, races), "is-rough");
}
export function potentialBadge(st: Career, a: Person): Html {
  const r = potentialRange(st, a);
  return r ? rangeBadge(r) : unknownBadge();
}

interface Rated {
  ski_rating: number;
  prone_rating: number;
  stand_rating: number;
  shoot_speed_rating: number;
  ski_form?: number;
  prone_form?: number;
  stand_form?: number;
}
/** Skiing and shooting side by side, and what shooting is made of below. `known`: false for a junior who has to race first. `today`: their skiing in this race, if it isn't the usual one. */
export function skillRatings(a: Rated, arrows = false, known = true, today: number | null = null): Html {
  const skill = (label: string, value: number, form?: number, now: number | null = null) => html`<div class="skill">${known ? ratingBadge(value) : unknownBadge()}<div class="skill__name">${label}${arrows && formArrow(form ?? 0)}${now !== null && html` <b class="${now > value ? "is-up" : "is-down"}">${now} today</b>`}</div></div>`;
  const shooting = a.prone_form === undefined || a.stand_form === undefined ? undefined : (a.prone_form + a.stand_form) / 2;
  return html`<div class="skills">${skill("Skiing", a.ski_rating, a.ski_form, today)}${skill("Shooting", shootingRating(a), shooting)}<div class="skills__parts">${skill("Prone", a.prone_rating)}${skill("Standing", a.stand_rating)}${skill("Speed", a.shoot_speed_rating)}</div></div>`;
}
/** Both in a list row. */
export const mainSkills = (a: Rated): Html => skillChips({ Ski: a.ski_rating, Shoot: shootingRating(a) });
/** The same in a list row: names and small numbers. */
const skillChips = (values: Record<string, number>): Html =>
  html`<span class="skill-chips">${Object.entries(values).map(([label, value]) => html`<span class="skill-chip">${label}${ratingBadge(value)}</span>`)}</span>`;

// ---- How athletes are --------------------------------------------------------

export const energyColor = (energy: number): string => round(energy) >= TIRED_BELOW ? "var(--green)" : round(energy) >= TIRED_BELOW / 2 ? "var(--yellow)" : "var(--red)";
/** Form out of 100: 50 is an ordinary day. Most start the season lower and are at their best when it matters. */
export const formNumber = (form: number): number => round(clamp(50 + 8 * form, 0, 100));
const GOOD_FORM = 1.2;
export const formColor = (form: number): string => form >= GOOD_FORM ? "var(--green)" : form <= -GOOD_FORM ? "var(--yellow)" : "var(--text)";
/** In a list row, with its name. */
export const formChip = (form: number): Html => html`<span class="skill-chip form-chip">Form<b style="color:${formColor(form)}">${formNumber(form)}</b></span>`;
/** Whether skiing or shooting is better or worse than usual; nothing when it's normal. */
function formArrow(form: number): Html | null {
  if (Math.abs(form) < GOOD_FORM) return null;
  const arrow = form > 0 ? "\u25b2" : "\u25bc";
  return html`<span class="form-arrow form-arrow--${form > 0 ? "up" : "down"}">${Math.abs(form) >= 3.5 ? arrow + arrow : arrow}</span>`;
}
/** "Flu 2w" */
export const setbackChip = (s: Setback | null | undefined): Html | null => s ? html`<span class="setback setback--${s.level}">${s.name} ${s.weeks}w</span>` : null;
export function moodFace(mood: number): Html {
  const bend = round(3.2 * clamp((mood - 56) / 28, -1, 1), 1), word = moodWord(mood), kind = { Happy: "good", Content: "fine", Unhappy: "low" }[word] ?? "bad", n = (x: number) => x.toFixed(1);
  return html`<svg class="mood mood--${kind}" viewBox="0 0 20 20" role="img" aria-label="${word}"><circle cx="10" cy="10" r="8.4"/><circle class="mood__eye" cx="7.1" cy="8" r="1.1"/><circle class="mood__eye" cx="12.9" cy="8" r="1.1"/>
    <path d="M6.4 ${n(12.8 - bend / 3)} Q10 ${n(12.8 + bend)} 13.6 ${n(12.8 - bend / 3)}"/></svg>`;
}

/** What stands out about somebody, as far as anyone has noticed. */
export const traitChips = (traits: TraitId[]): Html => html`<span class="traits">${traits.map((t) => html`<span class="${cls("trait", TRAITS[t].good ? "is-good" : "is-bad")}" title="${TRAITS[t].does}">${TRAITS[t].label}</span>`)}</span>`;

// ---- Shooting and weather ----------------------------------------------------

/** The 45 mm that count lying down, as a share of the 115 mm that count standing up. */
export const PRONE_RING = 45 / 115;
export const DOTS: Record<TargetState, string> = { pending: "dot", spare: "dot open", hit: "dot hit", miss: "dot miss" };
export const sparesLeft = (fired: number): number => 3 - Math.max(0, fired - 5);
export const spareRounds = (left: number): Html =>
  html`<span class="spares" role="img" aria-label="${left} spare rounds left">${range(3).map((i) => html`<i class="${cls("spare", i < left && "is-left")}"></i>`)}</span>`;
/** A target the player shot at. Missed in a relay it stays open as long as there are spare rounds for it. */
export const dotOf = (mine: boolean[], fired: number, spares: number): string => mine.includes(true) ? DOTS.hit : !mine.length ? DOTS.pending : fired < 5 + spares && spares ? DOTS.spare : DOTS.miss;
export const missesText = (n: number): string => n === 1 ? "1 miss" : `${n} misses`;

/** Shows where the wind blows and how hard. `side`: also says it, where two of them are compared. */
export function windFlag(w: number, side = false): Html {
  const word = windLevel(w), long = (w < 0 ? -1 : 1) * (8 + 20 * Math.abs(w)), drop = 8 + 12 * (1 - Math.abs(w)) ** 2;
  return html`<span class="wind wind--${word.toLowerCase()}"><svg viewBox="0 0 64 26"><line x1="32" x2="32" y1="2" y2="25"/><path d="M32 3 L${(32 + long).toFixed(1)} ${drop.toFixed(1)} L32 13 Z"/></svg>${word}${side && word !== "Calm" && (w > 0 ? " right" : " left")}</span>`;
}

const flake = html`<svg viewBox="0 0 20 20"><path d="M10 1 V19 M2.2 5.5 L17.8 14.5 M17.8 5.5 L2.2 14.5 M7.5 2.5 L10 5 L12.5 2.5 M7.5 17.5 L10 15 L12.5 17.5"/></svg>`;
export function snowSign(level: number): Html | false {
  const word = snowWord(level);
  return word !== null && html`<span class="snow" role="img" aria-label="${word}">${range(level >= 1.5 ? 2 : 1).map(() => flake)}<span>${word}</span></span>`;
}

// ---- Choosing ----------------------------------------------------------------

/** Clickable list of nations. */
export const nationButtons = (nations: string[], action: string, selected: string | null): Html[] =>
  sortBy(unique(nations), countryName).map((n) => html`<button type="button" class="${cls("bm-nation", n === selected && "is-selected")}" data-do="${action}" data-nation="${n}">
    <div class="bm-nation__flagwrap"><img src="CountryFlags/${n}.png" class="bm-flag" alt=""></div><div class="bm-nation__meta"><div class="bm-nation__code">${countryName(n)}</div></div></button>`);
/** When it counts: who shakes, and who doesn't. Nothing while it makes no difference. */
export const nervesWord = (nerves: number): string => nerves >= 0.24 ? "Very nervous" : nerves >= 0.1 ? "Nervous" : nerves <= -0.1 ? "Cool head" : "";
export const nervesStyle = (nerves: number): string => nerves < 0 ? "is-calm" : nerves >= 0.24 ? "is-high" : "";
/** How much an athlete has been through, in a word. */
export const experienceOfAthlete = (st: Career | null, name: string): string => experienceWord(st ? experienceOf(st)(name) : realExperience(name));
/** Nations as a grid of flags. */
export const flagPicks = (label: string, nations: string[], action: string, chosen: string | null): Html | false => nations.length > 0 && html`<div class="form-group"><span class="control-label">${label}</span><div class="flag-grid">${nations.map((n) =>
  html`<button type="button" class="${cls("flag-pick", n === chosen && "is-chosen")}" title="${countryName(n)}" aria-label="${countryName(n)}" data-do="${action}" data-nation="${n}">${flag(n, 26)}</button>`)}</div></div>`;
/** Text tabs. */
export const textTabs = (options: readonly string[], chosen: string, action: string, style = "", labels: Record<string, string> = {}): Html =>
  html`<div class="series-tabs ${style}"><div class="shiny-options-group">${options.map((o) => html`<label class="radio-inline"><input type="radio" name="${action}" value="${o}" ${o === chosen && html`checked`} data-change="${action}"><span>${labels[o] ?? o}</span></label>`)}</div></div>`;
export const tabs = (options: readonly string[], chosen: string, action: string): Html =>
  html`<ul class="nav nav-tabs">${options.map((o) => html`<li class="${o === chosen && "active"}"><a role="button" tabindex="0" data-do="${action}" data-tab="${o}">${o}</a></li>`)}</ul>`;

/** A name with the parts that were typed standing out. */
const marked = (name: string, words: string[]): Html => html`${name.split(new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "i")).map((part, i) => i % 2 ? html`<mark>${part}</mark>` : part)}`;
/** Where to look for an athlete: a text box with a list of who fits. What is typed belongs to the caller. */
export function searchBox(action: string, placeholder: string, typed: string, choices: { name: string; nation: string }[], open = typed !== ""): Html {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean), found = open ? choices.filter((c) => { const name = c.name.toLowerCase(); return words.every((w) => name.includes(w)); }).slice(0, 12) : [];
  return html`<div class="search"><input type="text" class="form-control" placeholder="${placeholder}" value="${typed}" data-input="${action}_type" autocomplete="off" spellcheck="false">
    ${found.length > 0 && html`<div class="selectize-dropdown">${found.map((c) => html`<div class="option" role="button" tabindex="0" data-do="${action}" data-name="${c.name}">${flag(c.nation, 18)}<span class="search__name">${marked(c.name, words)}</span><span class="search__nation">${countryName(c.nation)}</span></div>`)}</div>`}</div>`;
}

/** A plain table. `rows`: cells, with what belongs to the row. */
export interface Row {
  cells: (Html | string | number | null)[];
  highlight?: boolean;
  more?: Html;
  style?: string;
}
export const table = (columns: string[], rows: Row[], style = ""): Html =>
  html`<div class="dataTables_wrapper"><table class="display dataTable ${style}"><thead><tr>${columns.map((c) => html`<th>${c}</th>`)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr class="${cls(r.highlight && "highlight-row", r.style)}" ${r.more}>${r.cells.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table></div>`;
/** CSS name for a podium place. */
export const medalClass = (rank: number): string => ["", "gold", "silver", "bronze"][rank] ?? "";

/**
 * One target with the bullets that were aimed at it; those far off are drawn at the edge. Lying down only the small ring
 * counts, standing up all of the black. `near`: close to the part that counts, to see a group of shots.
 */
export function target(hit: boolean | null, x: number[], y: number[], hits: boolean[], prone: boolean, style = "", penalty = false): Html {
  const scale = prone ? PRONE_RING : 1, half = 1.6, edge = 1.42;
  return html`<svg class="target ${style}" viewBox="${-half} ${-half} ${2 * half} ${2 * half}"><circle class="${cls("target__disc", hit === true && "is-hit", hit === false && "is-miss", penalty && "is-penalty")}" r="1"/><circle class="${cls("target__ring", prone && "is-live")}" r="${round(PRONE_RING, 3)}"/><g class="target__shots">${x.map((_, i) => {
    const far = Math.max(1, scale * Math.hypot(x[i], y[i]) / edge);
    return html`<circle class="bullet ${hits[i] ? "is-hit" : "is-miss"}" r="${prone ? 0.13 : 0.17}" cx="${round(scale * x[i] / far, 3)}" cy="${round(-scale * y[i] / far, 3)}"/>`;
  })}</g></svg>`;
}
