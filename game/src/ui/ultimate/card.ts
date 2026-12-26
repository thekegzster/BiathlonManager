// The card of an athlete, and what opens when it is clicked.
import type { Gender } from "../../core/types.ts";
import { ordinal, round, surname } from "../../core/util.ts";
import { baseOf, buyout, canUpgrade, cardOf, chemistryOf, clubOf, CONTRACTS, isHot, nextUpgrade, SKILLS, squadOf, UPGRADE, upgradeCard, upgradesOf, wageDeal } from "../../ultimate/cards.ts";
import { SQUAD, STYLES } from "../../ultimate/clubs.ts";
import { ranking } from "../../ultimate/goals.ts";
import { TIERS, tierOf } from "../../ultimate/packs.ts";
import { askFor, canRenew, release, renew } from "../../ultimate/season.ts";
import { ultimateStats } from "../../ultimate/stats.ts";
import { tradesOpen } from "../../ultimate/trades.ts";
import type { Skill, Ultimate } from "../../ultimate/types.ts";
import { app, dialog, notify, on, ultimate } from "../app.ts";
import { percentText } from "../athlete.ts";
import { cls, type Html, html } from "../html.ts";
import { button, energyColor, flag, headshot } from "../parts.ts";
import { play } from "../sound.ts";
import { flagColors } from "../theme.ts";
import { change, money, openTab, plural } from "./shared.ts";

/** Somebody without a photo: a hat and a jacket in the colours of their country. */
function bust(nation: string, g: Gender): Html {
  const [a, b = "#ffffff"] = flagColors(nation);
  return html`<svg class="ucard__bust" viewBox="0 0 100 90" aria-hidden="true"><path d="M8 90 Q10 66 34 61 L50 68 L66 61 Q90 66 92 90 Z" fill="${a}"/><path d="M34 61 L50 68 L66 61 L64 55 H36 Z" fill="${b}"/>
    ${g === "W" && html`<path d="M33 34 Q30 56 34 62 L40 58 V36 Z M67 34 Q70 56 66 62 L60 58 V36 Z" fill="#5a4030"/>`}<path d="M35 32 Q35 58 50 60 Q65 58 65 32 Z" fill="#d9b18f"/><path d="M32 33 Q31 10 50 9 Q69 10 68 33 Q50 27 32 33 Z" fill="${a}"/><path d="M31.500 34 Q50 27 68.500 34 L68.500 27.500 Q50 20.500 31.500 27.500 Z" fill="${b}"/></svg>`;
}
const SHORT: Record<Skill, string> = { ski: "SKI", prone: "PRN", stand: "STA", speed: "SPD" };
/** `more`: attributes for a click. */
export function athleteCard(st: Ultimate, name: string, style = "", more: Html = html``): Html {
  const a = cardOf(st, name), base = baseOf(st, name), face = headshot(name), hot = isHot(st, name), skills = { ski: a.ski_rating, prone: a.prone_rating, stand: a.stand_rating, speed: a.shoot_speed_rating }, { up } = st.cards[name];
  return html`<div class="${cls("ucard", `ucard--${TIERS[tierOf(a.overall_rating)]}`, hot && "is-hot", style)}" ${more}><div class="ucard__top"><div class="ucard__rating">${round(a.overall_rating)}</div>${flag(base.nation, 16)}${hot && html`<span class="ucard__hot">In form</span>`}
      ${face ? html`<img class="ucard__face" src="${face}" alt="" loading="lazy">` : bust(base.nation, base.gender)}</div>
    <div class="ucard__plate"><div class="ucard__name">${surname(name)}</div><div class="ucard__skills">${SKILLS.map((s) => html`<div class="${cls("ucard__skill", up[s] > 0 && "is-up")}"><b>${round(skills[s])}</b><span>${SHORT[s]}</span></div>`)}</div></div></div>`;
}
export const chemistryDots = (n: number): Html => html`<span class="chem" role="img" aria-label="Chemistry ${n} of 3" title="Chemistry ${n} / 3">${[0, 1, 2].map((i) => html`<i class="${cls(i < n && "is-on")}"></i>`)}</span>`;

let firing = "";
function details(st: Ultimate, name: string): Html {
  const c = st.cards[name], a = baseOf(st, name), own = c.club === st.me, stats = ultimateStats(st, name), line = ranking(st, a.gender, c.club ? clubOf(st, c.club).league : undefined).find((l) => l.name === name), club = c.club ? clubOf(st, c.club) : null;
  const fact = (label: string, value: Html | string | number) => html`<div><span>${label}</span><b>${value}</b></div>`;
  const ask = canRenew(st, name) ? askFor(st, name) : 0, few = squadOf(st, st.me, a.gender).length <= SQUAD.least, up = own && canUpgrade(c);
  return html`<div class="ucard-page">${athleteCard(st, name, "is-large")}<div class="ucard-page__about"><div class="ucard-page__name">${name}</div><div class="ucard-page__from">${flag(a.nation, 14)} ${a.nation}${a.age != null && html`<span>Age ${a.age}</span>`}${club ? html`<span class="ucard-page__club">${flag(club.code, 18)} ${club.name}</span>` : html`<span>Without a club</span>`}</div>
    <div class="ucard-page__facts">${line && fact("Overall", `${ordinal(line.place)}, ${line.points} pts`)}${line && fact("Podiums", line.podiums)}${fact("Prone hits", percentText(stats.prone))}${fact("Standing hits", percentText(stats.stand))}
      ${club && fact("Wage", money(c.wage))}${club && fact("Contract", c.until <= st.season ? "Last season" : `Until season ${c.until}`)}${own && fact("Energy", html`<span style="color:${energyColor(c.energy)}">${round(c.energy)}</span>`)}${own && fact("Chemistry", chemistryDots(chemistryOf(st, st.me).get(name)!))}
      ${club && fact("Upgrades", upgradesOf(c))}${own && !up && fact("Next upgrade", `${round(c.xp)} / ${nextUpgrade(c)}`)}</div>
    ${up && html`<div class="ucard-page__part"><h3>Upgrade</h3><div class="ult-choices">${SKILLS.map((s) => html`<button type="button" class="ult-choice" data-do="ult_upgrade" data-name="${name}" data-skill="${s}"><b>+${UPGRADE[s].by}</b>${UPGRADE[s].label}</button>`)}</div></div>`}
    ${ask > 0 && html`<div class="ucard-page__part"><h3>New contract</h3>${contracts(name, ask, "ult_renew")}</div>`}
    ${own && html`<div class="ucard-page__part">${firing === name ? html`<span class="ucard-page__sure">Let ${surname(name)} go for ${money(buyout(st, name))}?</span> ${button("Yes", "ult_release", "bm-btn--sm bm-btn--danger", html`data-name="${name}"`)} ${button("No", "ult_keep", "bm-btn--sm")}` : !few && button("Release", "ult_fire", "bm-btn--sm bm-btn--ghost", html`data-name="${name}"`)}</div>`}
    ${club && !own && html`<div class="ucard-page__part"><p>${STYLES[club.style].label}</p>${tradesOpen(st) && button("Make an offer", "trade_for", "bm-btn--primary", html`data-name="${name}"`)}</div>`}</div></div>`;
}
/** One to three seasons, and what each costs. */
export const contracts = (name: string, ask: number, action: string, off = false): Html =>
  html`<div class="ult-choices">${CONTRACTS.map((_, i) => html`<button type="button" class="ult-choice" ${off && html`disabled`} data-do="${action}" data-name="${name}" data-seasons="${i + 1}"><b>${money(wageDeal(ask, i + 1))}</b>${plural(i + 1, "season")}</button>`)}</div>`;

export function openCard(name: string): void {
  firing = "";
  app.modal = () => dialog("", details(ultimate(), name), button("Close", "modal_close", "bm-btn--ghost"), "menu-modal ucard-modal")();
}
on({
  ult_card({ name }) { openCard(name); },
  ult_upgrade: change((st, { name, skill }) => { upgradeCard(st.cards[name], skill as Skill); play("hit"); }),
  ult_fire({ name }) { firing = name; },
  ult_keep() { firing = ""; },
  ult_release: change((st, { name }) => {
    const cost = buyout(st, name);
    if (cost > Math.max(0, st.coins)) return notify("Not enough coins", "warning");
    st.coins -= cost;
    st.book.releases = (st.book.releases ?? 0) - cost;
    release(st, name);
    app.modal = null;
  }),
  ult_renew: change((st, { name, seasons }) => {
    if (!renew(st, name, +seasons, wageDeal(askFor(st, name), +seasons))) return notify("Over the wage limit", "warning");
    notify(`${name} stays.`);
    app.modal = null;
  }),
  ult_open_tab({ tab }) { openTab(tab as Parameters<typeof openTab>[0]); },
});
