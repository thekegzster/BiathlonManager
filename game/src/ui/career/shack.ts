// The wax cabin from the inside. The crew irons, scrapes and brushes all day; clicking someone
// gets a word out of them.
import { raceTitle } from "../../race/formats.ts";
import { skillLevel } from "../../career/staff.ts";
import { waxNation } from "../../career/wax.ts";
import { BRANDS, sponsorName } from "../../career/sponsors.ts";
import type { Career, Coach } from "../../career/types.ts";
import { ordinal, pickLine, range } from "../../core/util.ts";
import { venue } from "../../race/venues.ts";
import { app, career, on } from "../app.ts";
import { head, looksOf } from "../face.ts";
import { cls, type Html, html, raw } from "../html.ts";
import { scatter } from "../stage.ts";
import { play } from "../sound.ts";

const view = { who: -1, text: "", said: [] as string[] };
const LINES = [
  "Minus four and humid. My knee said so yesterday.", "Rule one: nobody opens the window.", "I named this pair Astrid. She's fast, but moody.", "Don't touch that tin. Nobody knows what's in it.",
  "Fourteen layers. Thirteen would be lazy.", "We were here at five. The skis don't sleep either.", "Scrape, brush, scrape, brush. That's the whole secret.", "Someone put a sandwich on the iron once. Fast sandwich.",
  "It isn't glue. It only looks like glue.", "The athletes get the medals. We get the good coffee.", "You can't see the difference. The snow can.", "I tried the red one on my kitchen drawers. Beautiful.", "Every flake is different. Annoying, really.", "Mind the cat. She's in charge here.",
];
const BEARDED = ["The beard? It filters the fumes.", "There is some klister in here from 1998. The beard, I mean."];
const crewSize = (c: Coach) => c.level >= 3.3 ? 3 : c.level >= 2.3 ? 2 : 1;
function crew(c: Coach): { name: string; nation: string; age: number; woman: boolean }[] {
  return [c.name, ...c.crew ?? []].slice(0, crewSize(c)).map((name, i) => ({ name, nation: i ? waxNation(name) : c.nation, age: i ? 30 + 9 * i : c.age, woman: i ? /^(Solveig|Ragnhild|Greta|Ulla|Aino|Helmi|Heidi|Resi|Carla|Odile|Vreni|Vlasta|Metka|Halina|Dolly) /.test(name) : c.gender === "W" }));
}
const beardOf = (p: ReturnType<typeof crew>[number]) => looksOf(p.name, p.nation, p.woman, p.age, true).beard;
function wordsOf(st: Career, i: number): string {
  const c = st.staff.wax!, p = crew(c)[i], [last] = st.skis.past, lines = [...LINES];
  if (beardOf(p) >= 2) lines.push(...BEARDED);
  if (last?.place <= 3) lines.unshift("Did you see them glide? That was us.", "Best skis in months. Nobody touch anything.");
  if (last?.place > 0.7 * last?.of) lines.unshift("The snow was wrong. Not the wax. The snow.", "We don't talk about the last race.");
  if (skillLevel(c, "fresh") >= 3) lines.push("Let it snow. Please, let it snow.");
  if (st.staff.wax!.trait === "sings") lines.push("They only glide if you sing to them. In F major.");
  const said = pickLine(lines.filter((l) => !view.said.includes(l)));
  view.said = [...view.said, said].slice(-8);
  return said;
}

// ---- The room ----------------------------------------------------------------

const WAXES = ["#d8433b", "#3f7fd0", "#4aa564", "#e6b83c", "#8b5bb0", "#e08a3a", "#e9edf2", "#58606c"];
const SKIS = ["#c8343c", "#2d63a8", "#f0f2f5", "#e2a72e", "#2f7d5b", "#1f2530", "#c8343c", "#2d63a8", "#f0f2f5"];
const WORK = ["iron", "scrape", "brush"];

function worker(p: ReturnType<typeof crew>[number], i: number, x: number): Html {
  const l = looksOf(p.name, p.nation, p.woman, p.age, true), work = WORK[i], shirt = ["#a63a32", "#3c5f86", "#4d6b48"][i];
  const tool = work === "iron" ? `<g class="shack-steam"><circle cx="0" cy="-16" r="7"/><circle cx="10" cy="-22" r="9"/><circle cx="-8" cy="-26" r="8"/></g><path d="M-26 8H24Q26 -4 12 -6H-16Q-24 -4 -26 8Z" fill="#c9d0d8"/><path d="M-12 -6Q-10 -18 2 -18H10V-13H2Q-5 -13 -6 -6Z" fill="#22262e"/><circle cx="16" cy="1" r="2.500" fill="#e0452f"/>`
    : work === "scrape" ? `<rect x="-14" y="-8" width="28" height="17" rx="2" fill="#bfe3ee" opacity=".9"/><g class="shack-shaving"><path d="M14 8q8 -8 10 2q-2 8 -8 4" fill="none" stroke="#f4e3b0" stroke-width="2.500"/></g>`
    : `<rect x="-20" y="-7" width="40" height="9" rx="3" fill="#9a6a35"/><path d="M-18 2V9M-13 2V9M-8 2V9M-3 2V9M2 2V9M7 2V9M12 2V9M17 2V9" stroke="#e8d9a8" stroke-width="3"/>`;
  return html`<g class="shack-worker" transform="translate(${x} 0)" role="button" tabindex="0" aria-label="${p.name}" data-do="shack_talk" data-who="${i}">
    <g class="shack-body shack-body--${i}"><path d="M-52 470C-54 372 -44 338 0 336C44 338 54 372 52 470Z" fill="${shirt}"/>${raw(`<path d="M-44 380H44M-50 420H50M-20 338V470M20 338V470" stroke="#000" opacity=".16" stroke-width="7"/><path d="M-27 366H27V470H-27Z" fill="#59616d"/><path d="M-27 368Q-24 340 -18 338M27 368Q24 340 18 338" stroke="#59616d" stroke-width="7" fill="none"/>`)}
      <g transform="translate(0 312) scale(1.75)">${head(l, true)}</g></g>
    <g class="shack-arm shack-arm--${work}">${raw(`<path d="M-44 372Q-60 420 -22 442" stroke="${shirt}" stroke-width="21" fill="none" stroke-linecap="round"/><path d="M44 372Q62 416 26 440" stroke="${shirt}" stroke-width="21" fill="none" stroke-linecap="round"/><circle cx="-18" cy="443" r="11" fill="${l.skin}"/><circle cx="22" cy="441" r="11" fill="${l.skin}"/><g transform="translate(4 452)">${tool}</g>`)}</g>
    <text class="shack-name" y="604" text-anchor="middle">${p.name}</text></g>`;
}
function room(st: Career): Html {
  const c = st.staff.wax, people = c ? crew(c) : [], at = people.length === 1 ? [560] : people.length === 2 ? [430, 720] : [340, 575, 810], brand = BRANDS[sponsorName(st)], [last] = st.skis.past;
  const flakes = range(26).map((i) => `<circle class="shack-flake" cx="${785 + 190 * scatter(i)}" cy="90" r="${(1.4 + 1.8 * scatter(i + 40)).toFixed(1)}" style="animation-delay:-${(9 * scatter(i + 80)).toFixed(1)}s;animation-duration:${(6 + 5 * scatter(i + 7)).toFixed(1)}s"/>`).join("");
  const planks = range(13).map((i) => `<path d="M0 ${40 + 38 * i}H1100" stroke="#4a2f1c" stroke-width="2.500" opacity=".6"/>`).join("");
  return html`<svg class="shack__room" viewBox="0 0 1100 620" preserveAspectRatio="xMidYMid slice" role="group" aria-label="Wax cabin">${raw(`
    <defs><radialGradient id="lamp" cx=".5" cy=".12" r=".75"><stop offset="0" stop-color="#ffdf9a" stop-opacity=".3"/><stop offset="1" stop-color="#2a1408" stop-opacity=".28"/></radialGradient><clipPath id="pane"><rect x="782" y="86" width="196" height="150"/></clipPath></defs>
    <rect width="1100" height="620" fill="#7d5231"/>${planks}<rect y="560" width="1100" height="60" fill="#4b3120"/>
    <rect x="766" y="70" width="228" height="182" rx="4" fill="#4a2f1c"/><g clip-path="url(#pane)"><rect x="782" y="86" width="196" height="150" fill="#24405f"/><path d="M782 236V190Q840 168 890 186T978 178V236Z" fill="#dfe8f0"/><path d="M812 196l16-54 16 54zM846 190l20-70 20 70zM926 186l15-46 15 46z" fill="#142a3a"/>${flakes}</g>
    <path d="M880 86V236M782 160H978" stroke="#4a2f1c" stroke-width="7"/><path d="M766 86Q800 100 782 236H766ZM994 86Q960 100 978 236H994Z" fill="#b5342f" opacity=".85"/>
    <rect x="300" y="146" width="400" height="11" rx="2" fill="#4a2f1c"/><rect x="300" y="66" width="400" height="11" rx="2" fill="#4a2f1c"/>`)}
    ${raw(range(14).map((i) => `<rect x="${314 + 27 * i}" y="${i % 5 === 3 ? 38 : 46}" width="21" height="${i % 5 === 3 ? 28 : 20}" rx="3" fill="${WAXES[i * 3 % 8]}"/>`).join("") + range(11).map((i) => i % 4 === 2 ? `<g><rect x="${318 + 34 * i}" y="116" width="24" height="30" rx="4" fill="#c9d0d8"/><rect x="${318 + 34 * i}" y="124" width="24" height="12" fill="${WAXES[i % 8]}"/></g>` : `<rect x="${316 + 34 * i}" y="126" width="28" height="20" rx="3" fill="${WAXES[(i * 5 + 1) % 8]}"/>`).join(""))}
    ${raw(SKIS.map((color, i) => `<g transform="translate(${44 + 22 * i} 0)"><path d="M0 556V138Q0 116 8 108Q14 120 13 140V556Z" fill="${color}"/><rect x="1" y="300" width="11" height="66" fill="#1c222b"/></g>`).join(""))}
    <rect x="30" y="256" width="226" height="13" rx="2" fill="#4a2f1c"/>
    <g transform="translate(1000 0)">${raw(`<rect x="-74" y="330" width="134" height="232" rx="8" fill="#23262c"/><rect x="-22" y="0" width="30" height="332" fill="#2c3037"/><rect x="-54" y="392" width="94" height="78" rx="6" fill="#0e0f12"/><g class="shack-fire"><path d="M-40 466Q-44 430 -22 412Q-22 430 -10 420Q-8 400 8 396Q4 424 20 428Q34 446 26 466Z" fill="#f08a24"/><path d="M-24 466Q-26 444 -10 434Q-2 446 6 436Q16 452 10 466Z" fill="#ffd45e"/></g><path d="M-54 418H40M-54 444H40" stroke="#23262c" stroke-width="5"/><path d="M-60 330q-2 -34 28 -34h6q22 0 20 34z" fill="#8b3a30"/><path d="M-6 304q18 -8 24 6" stroke="#8b3a30" stroke-width="6" fill="none"/>`)}</g>
    <g transform="translate(1000 0)">${raw('<g class="shack-steam shack-steam--pot"><circle cx="18" cy="298" r="7"/><circle cx="26" cy="286" r="9"/><circle cx="16" cy="272" r="8"/></g>')}</g>
    ${brand && html`<g transform="translate(306 170)"><rect width="150" height="44" rx="3" fill="${brand.color}"/><text x="75" y="28" text-anchor="middle" class="shack-poster" fill="${brand.ink ?? "#fff"}">${sponsorName(st)}</text></g>`}
    ${people.map((p, i) => worker(p, i, at[i]))}
    ${raw(`<rect x="270" y="474" width="640" height="24" rx="4" fill="#a06b3c"/><rect x="270" y="494" width="640" height="8" fill="#6b4425"/><path d="M300 500V578M880 500V578M590 500V578" stroke="#5a391f" stroke-width="16"/><path d="M286 468H872Q896 466 902 452Q900 474 872 474H286Z" fill="#1d2733"/><path d="M286 466H872" stroke="#f2f4f7" stroke-width="3"/>
    <g transform="translate(884 452)"><rect x="-13" y="0" width="22" height="22" rx="3" fill="#e9edf2"/><path d="M9 5q9 0 9 6t-9 6" stroke="#e9edf2" stroke-width="3.500" fill="none"/><g class="shack-steam"><circle cx="-4" cy="-8" r="4"/><circle cx="3" cy="-15" r="5"/></g></g>`)}
    <g class="shack-cat" role="button" tabindex="0" aria-label="Cat" data-do="shack_cat">${raw('<path d="M952 584Q952 548 990 548Q1034 546 1038 584Z" fill="#d98a3d"/><path class="shack-tail" d="M1034 578Q1066 574 1060 550" stroke="#d98a3d" stroke-width="9" fill="none" stroke-linecap="round"/><circle cx="960" cy="556" r="18" fill="#e29a4e"/><path d="M945 546l-2-18 13 9zM975 546l2-18-13 9z" fill="#e29a4e"/><path d="M951 556q3 3 6 0M963 556q3 3 6 0M957 563h6" stroke="#4a2a10" stroke-width="2" fill="none" stroke-linecap="round"/>')}</g>
    ${raw(`<path d="M560 0V26" stroke="#1c1008" stroke-width="4"/><path d="M526 50Q560 4 594 50Z" fill="#2c3037"/><ellipse cx="560" cy="51" rx="22" ry="7" fill="#fff0c0"/>`)}
    <g transform="translate(478 170)"><rect width="224" height="74" rx="4" fill="#23302b" stroke="#4a2f1c" stroke-width="7"/><text class="shack-chalk" x="112" y="29" text-anchor="middle">${last ? boardRace(last.key) : "No race yet"}</text>${last && html`<text class="shack-chalk is-big" x="112" y="59" text-anchor="middle">${ordinal(last.place)} of ${last.of}</text>`}</g>
    <rect width="1100" height="620" fill="url(#lamp)" pointer-events="none"/>
    </svg>${view.who >= 0 && people[view.who] && html`<div class="shack__says" data-key="${view.text}" style="left:${100 * at[view.who] / 1100}%">${view.text}</div>`}`;
}
/** "OBE|SP|M..." in chalk: where the last race was. */
function boardRace(key: string): string {
  const race = career().history.races.findLast((r) => r.key === key);
  return race ? `${venue(race.venue_id)!.name.replace(/ .*/, "")} ${raceTitle(race.race_type, race.gender).toLowerCase()}`.slice(0, 30) : "Last race";
}

export function enterShack(): void {
  view.who = -1;
  app.modal = () => html`<div class="modal in bm-modal shack-modal" tabindex="-1" data-do="modal_outside" data-easy="1"><div class="modal-content shack" role="dialog" aria-label="Wax cabin">${room(career())}
    <button type="button" class="btn btn-default shack__leave" data-do="modal_close">Leave</button></div></div>`;
  play("iron");
}
/** From outside, at night. */
export const cabin = (): Html => html`<svg viewBox="0 0 320 150" aria-hidden="true" class="${cls("cabin")}">${raw(`<rect width="320" height="150" fill="#16263c"/><path d="M0 118Q80 96 160 112T320 104V150H0Z" fill="#c9d6e3"/><path d="M26 118l18-62 18 62zM60 116l13-44 13 44zM262 112l20-70 20 70zM240 110l11-36 11 36z" fill="#0d1a29"/>
  <rect x="112" y="72" width="96" height="48" fill="#6b4427"/><path d="M112 84H208M112 96H208M112 108H208" stroke="#4a2d18" stroke-width="1.500"/><path d="M100 76L160 38L220 76Z" fill="#eef3f8"/><rect x="184" y="34" width="12" height="24" fill="#4a2d18"/><g class="shack-steam"><circle cx="190" cy="28" r="5"/><circle cx="196" cy="18" r="7"/><circle cx="190" cy="8" r="6"/></g>
  <rect x="124" y="84" width="24" height="18" fill="#ffd77a"/><path d="M136 84V102M124 93H148" stroke="#4a2d18" stroke-width="2"/><rect x="168" y="84" width="20" height="36" fill="#3a2413"/><path d="M214 120L226 70M221 120L231 72" stroke="#c8343c" stroke-width="3"/>`)}</svg>`;
on({
  shack_enter() { if (career().staff.wax) enterShack(); },
  shack_talk({ who }) {
    view.who = +who;
    view.text = wordsOf(career(), +who);
    play("iron");
  },
  shack_cat() {
    view.who = -1;
    view.text = "";
    play("purr");
  },
});
