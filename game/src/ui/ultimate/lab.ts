// The Lab on screen: a treadmill for one athlete, and a monitor with what they work on.
import { shortName } from "./names.ts";
import { round } from "../../core/util.ts";
import { bestFirst, SKILLS, squadOf, UPGRADES } from "../../ultimate/cards.ts";
import { cantEnter, cantLeave, enterLab, leaveLab, skillsOf, weakest, weekendsLeft } from "../../ultimate/lab.ts";
import type { Skill, Ultimate } from "../../ultimate/types.ts";
import { notify, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { because, button } from "../parts.ts";
import { athleteCard } from "./card.ts";
import { change, openTab, plural } from "./shared.ts";

/** What is on the monitor: a heartbeat, five targets, or the rhythm of the shots. */
function trace(skill: Skill): Html {
  if (skill === "ski") {
    const beat = (x: number) => `L${x + 26} 34 l6 -6 l6 6 l6 0 l5 9 l8 -38 l8 46 l6 -17 l9 0 l7 -8 l8 8 L${x + 120} 34`;
    return html`<g class="lab-heart"><path d="M0 34 ${[0, 120, 240, 360, 480].map(beat).join(" ")}"/></g>`;
  }
  if (skill === "speed") return html`<path class="lab-floor" d="M10 56 H230"/>${[0, 1, 2, 3, 4].map((i) => html`<path class="lab-shot" style="--i:${i}" d="M${35 + 42 * i} 56 V14"/>`)}`;
  return html`${[0, 1, 2, 3, 4].map((i) => html`<circle class="lab-target" cx="${32 + 44 * i}" cy="34" r="17"/><circle class="lab-hit" style="--i:${i}" cx="${32 + 44 * i}" cy="34" r="${skill === "prone" ? 7 : 17}"/>`)}`;
}
const room = (stand: Html, monitor: Html, on = false): Html => html`<div class="${cls("lab-room", on && "is-on")}"><div class="lab-room__place">${stand}<div class="lab-mill" aria-hidden="true"><div class="lab-mill__belt"></div></div></div><div class="lab-monitor">${monitor}</div></div>`;

function inside(st: Ultimate): Html {
  const { name, skill } = st.lab!, now = skillsOf(st, name), left = weekendsLeft(st, name), why = cantLeave(st), better = (s: Skill) => html`<b>${round(now[s])}</b>${left !== null && html`<i>\u2192</i><b class="is-next">${Math.min(99, round(now[s] + UPGRADES[s].by))}</b>`}`;
  return html`${room(html`<button type="button" class="ult-spot" data-do="ult_card" data-name="${name}" aria-label="${name}">${athleteCard(st, name)}</button>`, html`<div class="lab-monitor__name">${name}</div><svg viewBox="0 0 240 68" aria-hidden="true">${left !== null && trace(skill)}</svg>
      <div class="lab-monitor__skill"><span>${UPGRADES[skill].label}</span>${better(skill)}</div><div class="lab-monitor__when">${left === null ? "Nothing left to learn here" : left === 1 ? "After the next weekend" : `In about ${plural(left, "weekend")}`}</div>`, left !== null)}
    <h2 class="ult-title">Working on</h2><div class="ult-choices lab-skills">${SKILLS.map((s) => html`<button type="button" class="${cls("ult-choice", s === skill && "is-chosen")}" aria-pressed="${String(s === skill)}" data-do="lab_skill" data-skill="${s}">${UPGRADES[s].label}<span>${better(s)}</span></button>`)}</div>
    <div class="lab-out">${because(why, button("Back to the team", "lab_out", "", why ? html`disabled` : html``))}</div>`;
}
const empty = (): Html => room(html`<div class="lab-empty">Free</div>`, html`<div class="lab-monitor__name">Nobody in The Lab</div><p>Whoever is in here doesn't race, but gets better at one thing every few weekends. They don't take up a place in the team.</p>`);

export function lab(st: Ultimate): Html {
  return html`<div class="lab">${st.lab ? inside(st) : empty()}${(["M", "W"] as const).map((g) => {
    const team = bestFirst(st, squadOf(st, st.me, g));
    return team.length > 0 && html`<h2 class="ult-title">${g === "M" ? "Men" : "Women"}</h2><div class="ult-cards is-small lab-team">${team.map((n) => {
      const why = cantEnter(st, n);
      return html`<div class="lab-pick" data-key="${n}"><button type="button" class="ult-spot" data-do="ult_card" data-name="${n}" aria-label="${n}">${athleteCard(st, n)}</button><span class="lab-pick__weak">Weakest: <b>${UPGRADES[weakest(st, n)].label.replace("Shooting speed", "Speed")}</b></span>${because(why, button(st.lab ? "Swap in" : "Send in", "lab_in", "bm-btn--sm", html`data-name="${n}" ${why && html`disabled`}`))}</div>`;
    })}</div>`;
  })}</div>`;
}
/** For the card of one of the player's athletes. */
export function labButton(st: Ultimate, name: string): Html {
  if (st.lab?.name === name) return button("In The Lab", "ult_open_tab", "bm-btn--sm", html`data-tab="The Lab"`);
  const why = cantEnter(st, name);
  return because(why, button(st.lab ? html`Swap with ${shortName(st, st.lab.name)} in The Lab` : "Send to The Lab", "lab_in", "bm-btn--sm", html`data-name="${name}" ${why && html`disabled`}`));
}
/** The Lab under the squad, for whoever is in it. */
export const inTheLab = (st: Ultimate): Html | false => !!st.lab && html`<div class="ult-squad__head"><h2>The Lab</h2></div><div class="ult-cards"><button type="button" class="ult-spot" data-key="${st.lab.name}" data-do="ult_open_tab" data-tab="The Lab" aria-label="${st.lab.name} in The Lab">${athleteCard(st, st.lab.name)}<span class="ult-spot__line">${UPGRADES[st.lab.skill].label}</span></button></div>`;
/** What the weekend brought, for the report. */
export const labReport = (st: Ultimate): Html | false => {
  const r = st.report?.lab, left = r && weekendsLeft(st, r.name);
  return !!r && html`<div class="lab-report"><span>The Lab</span><b>${shortName(st, r.name)}</b>${r.ups ? html`<b class="is-next">+${r.ups * UPGRADES[r.skill].by} ${UPGRADES[r.skill].label.toLowerCase()}</b>` : left ? html`<span>${plural(left, "weekend")} to go</span>` : false}</div>`;
};
on({
  lab_in: change((st, { name }) => {
    const why = enterLab(st, name);
    if (why) return notify(why, "warning");
    openTab("The Lab");
  }),
  lab_out: change((st) => {
    const why = leaveLab(st);
    if (why) notify(why, "warning");
  }),
  lab_skill: change((st, { skill }) => { if (st.lab) st.lab.skill = skill as Skill; }),
});
