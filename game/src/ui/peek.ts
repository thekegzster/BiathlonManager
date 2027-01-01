// A quick look at an athlete: a card that opens beside the little "i" while the mouse is on it.
import { REAL_SEASONS, careerHistory } from "../career/history.ts";
import { objectivesStatus } from "../career/objectives.ts";
import { seasonSoFar } from "../career/goals.ts";
import { isUnseen } from "../career/potential.ts";
import { knownTraits } from "../career/traits.ts";
import { currentAthletes } from "../career/training.ts";
import { juniorStandings } from "../career/standings.ts";
import type { Career, Current, Prospect } from "../career/types.ts";
import type { Athlete } from "../core/types.ts";
import { ordinal, round, sortBy } from "../core/util.ts";
import { cardOf } from "../ultimate/cards.ts";
import { ranking } from "../ultimate/goals.ts";
import { leagueName } from "../ultimate/season.ts";
import { afterRender, app, on } from "./app.ts";
import { percentText, seasonStats } from "./athlete.ts";
import { keenChip } from "./career/scouting.ts";
import { objectiveLine } from "./career/shared.ts";
import { type Html, html, morph } from "./html.ts";
import { person, experienceOfAthlete, flag, headshot, overallBadge, potentialBadge, setbackChip, skillRatings, traitChips } from "./parts.ts";
import { findAthlete, skiToday } from "./race_state.ts";

/** `quick`: in a race without a career around it. */
export const peekDot = (name: string, quick = false): Html =>
  html`<span class="peek-btn" data-name="${name}" ${quick && html`data-quick="1"`} tabindex="0" role="button" aria-label="Quick look at ${name}" data-do="peek">i</span>`;
on({ peek() {} });
/** The athlete as the card shows them, with their ratings now. */
export function who(name: string, quick: boolean): Athlete & Partial<Current> | undefined {
  if (app.ultimate) return name in app.ultimate.cards ? cardOf(app.ultimate, name) : undefined;
  if (quick || !app.career) return findAthlete(name);
  const one = app.career.world.athletes.find((a) => a.fullName === name);
  return one && currentAthletes(app.career, [one])[0];
}
/** For names in results, which may be from long ago: nothing for those who have left since. */
export const nameWithPeek = (name: string, shown = name): Html => {
  const quick = app.screen === "quick";
  return html`<span class="peek-name"><span>${shown}</span>${who(name, quick) && peekDot(name, quick)}</span>`;
};

const rank = (label: string, points: number | null | undefined, place: number) => html`<div class="peek__rank"><span>${label}</span><span class="peek__pts">${points != null && `${points} pts`}</span><b>${ordinal(place)}</b></div>`;
/** Where they are in the standings; before the first races, where they finished last time. */
function ranks(st: Career | null, a: Athlete): Html[] {
  if (app.ultimate) {
    const own = ranking(app.ultimate, a.gender).find((l) => l.name === a.fullName);
    return own ? [rank(leagueName(app.ultimate), own.points, own.place)] : [];
  }
  const g = a.gender.toLowerCase();
  const now = st ? Object.entries({ "World Cup": st.standings[`world_cup_${g}`], "IBU Cup": st.standings[`ibu_cup_${g}`], "Junior Cup": juniorStandings(st, a.gender) }).flatMap(([series, table]) => {
    const mine = table?.find((s) => s.fullName === a.fullName);
    return mine ? [rank(series, mine.points, mine.rank)] : [];
  }) : [];
  if (now.length) return now;
  const last = lastSeason(st, a.fullName);
  return last ? ([["World Cup", "wc"], ["IBU Cup", "ibu"]] as const).flatMap(([series, key]) => last[`${key}_place`] ? [rank(`${series} ${last.season}`, last[`${key}_points`], last[`${key}_place`]!)] : []) : [];
}
const lastSeason = (st: Career | null, name: string) => app.ultimate ? undefined : (st ? careerHistory(st, name) : sortBy(REAL_SEASONS.filter((s) => s.fullName === name), (s) => -s.season))[0];

function peekCard(st: Career | null, a: Athlete & Partial<Current>): Html {
  const photo = headshot(a.fullName), stats = seasonStats(st, a), places = ranks(st, a), fact = (label: string, value: string | number) => html`<div><span>${label}</span><b>${value}</b></div>`;
  const own = st && a.nation === st.nation ? st : null; // of rivals, only what anybody can see
  // Nothing shot yet this season: the last one says more
  const last = stats.prone === null && stats.stand === null ? lastSeason(st, a.fullName) : undefined, hits = last ?? stats, when = last ? ` ${last.season}` : "";
  return html`<div class="peek__card"><div class="peek__head">${photo ? html`<img class="peek__photo" src="${photo}" alt="">` : person(a, "peek__photo")}
      <div><div class="peek__name">${a.fullName}</div><div class="peek__from">${flag(a.nation, 14)}${a.nation}${a.age != null && html`<span>Age ${a.age}</span>`}</div>${setbackChip(a.setback)}</div>${overallBadge(st, a.fullName, a.overall_rating)}</div>
    <div class="peek__ranks">${places.length ? places : html`<div class="peek__rank"><span>Ranking</span><b>\u2013</b></div>`}</div>${skillRatings(a, false, !st || !isUnseen(st, a.fullName), skiToday(a))}
    ${own && html`<div class="peek__rank peek__potential"><span>Potential</span>${potentialBadge(own, a as Current)}</div>`}
    ${st && !!(a as Current).traits?.length && traitChips((a as Current).traits!, (a as Current).gold)}
    <div class="peek__facts">${fact(`Prone hits${when}`, percentText(hits.prone))}${fact(`Standing hits${when}`, percentText(hits.stand))}${fact("Experience", experienceOfAthlete(st, a.fullName))}${own && a.energy !== undefined && fact("Energy", round(a.energy))}</div>
    ${own && html`<div class="peek__goal">${objectivesStatus(own, a.fullName, seasonSoFar(own, true)).filter((o) => o.level === "challenge").map((o) => objectiveLine(o))}</div>`}</div>`;
}

/** A junior who isn't on the team yet: what the scouts know, and no more. */
function prospectCard(st: Career, a: Prospect): Html {
  const traits = knownTraits(st, a);
  return html`<div class="peek__card"><div class="peek__head">${person(a, "peek__photo")}<div><div class="peek__name">${a.fullName}</div><div class="peek__from">${a.region}<span>Age ${a.age}</span></div></div></div>
    <div class="peek__known"><div class="peek__rank"><span>Interest</span>${keenChip(st, a.fullName) || html`<span class="peek__open">Not known yet</span>`}</div><div class="peek__rank peek__potential"><span>Potential</span>${potentialBadge(st, a)}</div></div>${traits.length > 0 && traitChips(traits)}</div>`;
}

let at: HTMLElement | null = null, box: HTMLElement | null = null;
function open(e: Event): void {
  const dot = (e.target as Element).closest?.<HTMLElement>(".peek-btn");
  if (!dot || dot === at) return;
  const { name, quick } = dot.dataset, st = quick ? null : app.career, a = who(name!, !!quick);
  const junior = a ? undefined : st?.scouting.prospects.find((p) => p.fullName === name);
  if (!a && !junior) return;
  if (!box) {
    box = document.createElement("div");
    box.className = "peek";
    document.body.append(box);
  }
  at = dot;
  morph(box, a ? peekCard(st, a) : prospectCard(st!, junior!));
  const { left, right, top } = dot.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight;
  box.style.left = `${right + 10 + w > innerWidth - 8 ? Math.max(8, left - 10 - w) : right + 10}px`;
  box.style.top = `${Math.max(8, Math.min(top - 24, innerHeight - h - 8))}px`;
  box.classList.add("is-on");
}
function close(): void {
  at = null;
  box?.classList.remove("is-on");
}
document.addEventListener("mouseover", open);
document.addEventListener("focusin", open);
document.addEventListener("mouseout", (e) => { if (at && !at.contains(e.relatedTarget as Node | null)) close(); });
for (const what of ["focusout", "pointerdown", "scroll"]) document.addEventListener(what, close, true);
// Whoever it was about may have gone somewhere else
afterRender(() => { if (at && !at.isConnected) close(); });
