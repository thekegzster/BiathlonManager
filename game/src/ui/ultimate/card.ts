// The card of an athlete, and what opens when it is clicked.
import { shootingRating } from "../../core/ratings.ts";
import { ordinal, round } from "../../core/util.ts";
import { baseOf, buyout, canUpgrade, cardOf, chemistryOf, clubOf, CONTRACTS, isHot, nextUpgrade, SKILLS, squadOf, upgradeCard, UPGRADES, upgradesOf, wageDeal } from "../../ultimate/cards.ts";
import { SQUAD, STYLES } from "../../ultimate/clubs.ts";
import { ranking } from "../../ultimate/goals.ts";
import { cantBorrow, lendable, loanWage } from "../../ultimate/loans.ts";
import { TIERS, tierOf } from "../../ultimate/packs.ts";
import { inMarket } from "../../ultimate/market.ts";
import { isLegend, pastOf, yearsOf } from "../../ultimate/retired.ts";
import { release } from "../../ultimate/season.ts";
import { cantExtend, LESS, type Mood, moodOf, offerContract, talksOpen, talkState, wants } from "../../ultimate/talks.ts";
import { ultimateStats } from "../../ultimate/stats.ts";
import { tradesOpen } from "../../ultimate/trades.ts";
import type { Skill, Ultimate } from "../../ultimate/types.ts";
import { app, dialog, notify, on, ultimate } from "../app.ts";
import { percentText } from "../athlete.ts";
import { cls, type Html, html } from "../html.ts";
import { because, button, energyColor, flag, hasBackground, headshot, person } from "../parts.ts";
import { play } from "../sound.ts";
import { labButton } from "./lab.ts";
import { shortName } from "./names.ts";
import { change, money, openTab, plural } from "./shared.ts";

const PARTS = [["prone", "PRN"], ["stand", "STA"], ["speed", "SPD"]] as const;
/** `more`: attributes for a click. */
export function athleteCard(st: Ultimate, name: string, style = "", more: Html = html``): Html {
  const a = cardOf(st, name), base = baseOf(st, name), hot = isHot(st, name), parts = { prone: a.prone_rating, stand: a.stand_rating, speed: a.shoot_speed_rating }, { up } = st.cards[name];
  const skill = (label: string, value: number, better: boolean) => html`<div class="${cls("ucard__skill", better && "is-up")}"><b>${round(value)}</b><span>${label}</span></div>`;
  const photo = headshot(name), legend = isLegend(name), gone = !!pastOf(name), label = shortName(st, name);
  return html`<div class="${cls("ucard", `ucard--${TIERS[tierOf(a.overall_rating)]}`, gone && (legend ? "is-legend" : "is-retired"), hot && "is-hot", style)}" ${more}><div class="ucard__top"><div class="ucard__rating">${round(a.overall_rating)}</div>${flag(base.nation, 16)}<svg class="ucard__peaks" viewBox="0 0 150 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 92 L34 48 L50 66 L88 18 L118 58 L132 44 L150 66 V120 H0 Z"/><path d="M88 18 L104 40 L92 36 L84 46 L76 33 Z M34 48 L43 58 L35 57 L28 62 L26 58 Z"/></svg>${hot && html`<span class="ucard__hot">In form</span>`}
      ${gone && html`<span class="ucard__years">${legend && html`<b>Legend</b>`}${yearsOf(name)}</span>`}${photo ? html`<img class="${cls("ucard__bust is-photo", hasBackground(photo) && "is-scene")}" src="${photo}" alt="" loading="lazy">` : person(base, "ucard__bust")}</div>
    <div class="ucard__plate"><div class="${cls("ucard__name", label.length > 17 ? "is-longer" : label.length > 12 && "is-long")}">${label}</div><div class="ucard__skills">${skill("SKI", a.ski_rating, up.ski > 0)}${skill("SHOOT", shootingRating(a), PARTS.some(([s]) => up[s] > 0))}</div><div class="ucard__parts">${PARTS.map(([s, short]) => skill(short, parts[s], up[s] > 0))}</div></div></div>`;
}
export const chemistryDots = (n: number): Html => html`<span class="chem" role="img" aria-label="Chemistry ${n} of 3" title="Chemistry ${n} / 3">${[0, 1, 2].map((i) => html`<i class="${cls(i < n && "is-on")}"></i>`)}</span>`;

let firing = "", less = false;
const SAYS: Record<Mood, string> = { idle: "I want to race more than this. If I stay, it has to be worth it.", proud: "I\u2019ve had a good season. I think I\u2019ve earned a raise.", home: "I feel at home here. Let\u2019s find a way.", open: "I\u2019d like to stay, if the offer is right." };
/** Somebody in their last season: what they say, and what they ask for. */
function talks(st: Ultimate, name: string): Html | false {
  const c = st.cards[name];
  if (c.club !== st.me || c.loan || !talksOpen(st) || (c.until > st.season && !c.later)) return false;
  if (c.later) return html`<div class="ucard-page__part"><h3>New contract</h3><p>Signed until season ${c.until}, for ${money(c.later)} a weekend from next season on.</p></div>`;
  const state = talkState(st, name), low = less && state === "open", ask = wants(st, name) * (low ? LESS : 1), quote = state === "over" ? "I\u2019ll see what the auction brings." : state === "final" ? "No. You know what I want." : SAYS[moodOf(st, name)], why = cantExtend(st, wageDeal(ask, 1));
  return html`<div class="ucard-page__part"><h3>Contract talks</h3><p class="ult-quote">\u201c${quote}\u201d</p>${state !== "over" && html`${why ? html`<p>${why}</p>` : contracts(name, ask, low ? "talk_less" : "talk_sign")}${state === "open" && button(low ? "Back to what they ask" : "Offer less", "talk_switch", "bm-btn--sm bm-btn--ghost")}${low && html`<p>You can try this once. They may walk away.</p>`}`}</div>`;
}
function answer(st: Ultimate, name: string, seasons: number, low: boolean): void {
  const said = offerContract(st, name, seasons, low);
  less = false;
  if (!said) return notify("Over your wage limit for next season", "warning");
  play(said === "signed" ? "bells" : "miss");
  if (said === "signed") notify(`${name} stays until season ${st.cards[name].until}`, "message", 5);
}
function details(st: Ultimate, name: string): Html {
  const c = st.cards[name], a = baseOf(st, name), own = c.club === st.me, stats = ultimateStats(st, name), line = ranking(st, a.gender, c.club ? clubOf(st, c.club).league : undefined).find((l) => l.name === name), club = c.club ? clubOf(st, c.club) : null;
  const fact = (label: string, value: Html | string | number) => html`<div><span>${label}</span><b>${value}</b></div>`;
  const inLab = st.lab?.name === name, few = !inLab && squadOf(st, st.me, a.gender).length <= SQUAD.least, up = own && canUpgrade(c);
  return html`<div class="ucard-page">${athleteCard(st, name, "is-large")}<div class="ucard-page__about"><div class="ucard-page__name">${name}</div><div class="ucard-page__from">${flag(a.nation, 14)} ${a.nation}${a.age != null ? html`<span>Age ${a.age}</span>` : pastOf(name) && html`<span>${isLegend(name) ? "Legend" : "Retired"}</span>`}${club ? html`<span class="ucard-page__club">${flag(club.code, 18)} ${club.name}</span>` : html`<span>${inMarket(st, name) ? "Up for auction" : "Without a club"}</span>`}</div>
    <div class="ucard-page__facts">${line && fact("This season", `${ordinal(line.place)}, ${line.points} pts`)}${line && fact("Fastest legs", line.wins)}${fact("Prone hits", percentText(stats.prone))}${fact("Standing hits", percentText(stats.stand))}
      ${club && fact("Wage", money(c.wage))}${club && fact("Contract", c.loan ? "On loan" : c.until <= st.season ? "Last season" : `Until season ${c.until}`)}${own && fact("Energy", html`<span style="color:${energyColor(c.energy)}">${round(c.energy)}</span>`)}${own && !inLab && fact("Chemistry", chemistryDots(chemistryOf(st, st.me).get(name)!))}
      ${club && fact("Upgrades", upgradesOf(c))}${c.loan && fact("Belongs to", clubOf(st, c.loan.from).name)}${own && !up && !c.loan && fact("Next upgrade", `${round(c.xp)} / ${nextUpgrade(c)}`)}</div>
    ${talks(st, name)}${up && html`<div class="ucard-page__part"><h3>Upgrade</h3><div class="ult-choices">${SKILLS.map((u) => html`<button type="button" class="ult-choice" data-do="ult_upgrade" data-name="${name}" data-what="${u}"><b>+${UPGRADES[u].by}</b>${UPGRADES[u].label}</button>`)}</div></div>`}
    ${c.loan && html`<div class="ucard-page__part">${button("Send back", "ult_send_back", "bm-btn--sm bm-btn--ghost", html`data-name="${name}"`)}</div>`}
    ${lendable(st).includes(name) && html`<div class="ucard-page__part">${because(cantBorrow(st, name), button(html`Borrow until the summer ${money(loanWage(st, name))}`, "ult_borrow", "bm-btn--primary", html`data-name="${name}" ${cantBorrow(st, name) && html`disabled`}`))}</div>`}
    ${own && !c.loan && html`<div class="ucard-page__part">${firing !== name && html`${labButton(st, name)} `}${firing === name ? html`<span class="ucard-page__sure">${buyout(st, name) ? html`Pay ${money(buyout(st, name))} to let ${shortName(st, name)} go?` : `Let ${shortName(st, name)} go for free?`}</span> ${button("Yes", "ult_release", "bm-btn--sm bm-btn--danger", html`data-name="${name}"`)} ${button("No", "ult_keep", "bm-btn--sm")}` : because(few && `You need at least ${SQUAD.least} ${a.gender === "M" ? "men" : "women"}`, button("Release", "ult_fire", "bm-btn--sm bm-btn--ghost", html`data-name="${name}" ${few && html`disabled`}`))}</div>`}
    ${club && !own && html`<div class="ucard-page__part"><p>${STYLES[club.style].label}</p>${tradesOpen(st) && button("Make an offer", "trade_for", "bm-btn--primary", html`data-name="${name}"`)}</div>`}</div></div>`;
}
/** One to three seasons, and what each costs. */
export const contracts = (name: string, ask: number, action: string, off = false): Html =>
  html`<div class="ult-choices">${CONTRACTS.map((_, i) => html`<button type="button" class="ult-choice" ${off && html`disabled`} data-do="${action}" data-name="${name}" data-seasons="${i + 1}"><b>${money(wageDeal(ask, i + 1))}</b>${plural(i + 1, "season")}</button>`)}</div>`;

export function openCard(name: string): void {
  firing = "";
  less = false;
  app.modal = () => dialog("", details(ultimate(), name), button("Close", "modal_close", "bm-btn--ghost"), "menu-modal ucard-modal")();
}
on({
  ult_card({ name }) { openCard(name); },
  ult_upgrade: change((st, { name, what }) => { upgradeCard(st.cards[name], what as Skill); play("hit"); }),
  talk_switch() { less = !less; },
  talk_sign: change((st, { name, seasons }) => answer(st, name, +seasons, false)),
  talk_less: change((st, { name, seasons }) => answer(st, name, +seasons, true)),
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
  ult_open_tab({ tab }) { openTab(tab as Parameters<typeof openTab>[0]); },
});
