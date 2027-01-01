// The traits: on an athlete's page, and those of the whole team with all there are in My Team.
import { type Made, MADE, onTheWay } from "../../career/made.ts";
import { TRAITS } from "../../career/traits.ts";
import { GENDERS, ownTeam } from "../../career/squads.ts";
import type { Career, Current, TraitId } from "../../career/types.ts";
import { html, type Html } from "../html.ts";
import { faceOf, fitName, madeSoFar, traitChips } from "../parts.ts";
import { peekDot } from "../peek.ts";

const CLOSEST = 3;
/** What they have, and for the player's own what they are closest to. */
export function traitSection(a: Current, own: boolean): Html | false {
  const mine = a.traits ?? [], soon = own ? onTheWay(a) : [], toGold = (t: TraitId) => soon.find((s) => s.gold && s.kind === t), rest = soon.filter((s) => !s.gold && !s.lost).slice(0, CLOSEST);
  const ends = (t: TraitId) => soon.find((s) => s.lost && (t === "shaky" ? "calm" : t) === s.kind), count = (s: { points: number; of: number } | undefined, what: string) => !!s && html`<span class="ath-trait__way">${what} <b>${s.points} / ${s.of}</b></span>`;
  return (mine.length > 0 || rest.length > 0) && html`<div class="ath-objectives ath-traits"><div class="bm-ath-season__title">Traits</div>
    ${mine.map((t) => html`<div class="ath-trait">${traitChips([t], a.gold)}<span>${TRAITS[t].does}</span>${count(toGold(t), "Gold")}${count(ends(t), "Gone")}</div>`)}
    ${rest.map((s) => html`<div class="ath-trait is-soon"><span class="trait trait--soon">${TRAITS[s.kind].label}</span><span>${TRAITS[s.kind].how}</span>${count(s, "")}</div>`)}</div>`;
}

/** Everyone in the team, and below what there is and how it comes. */
export function teamTraits(st: Career): Html {
  const team = ownTeam(st), row = (a: Current) => html`<div class="tt-row" data-key="${a.fullName}">${faceOf(a, "board__face")}<div class="tt-name"><span role="button" tabindex="0" data-do="athlete" data-name="${a.fullName}">${fitName(a.fullName)}</span>${peekDot(a.fullName)}</div>${traitChips(a.traits ?? [], a.gold)}<div class="tt-next">${onTheWay(a).slice(0, 1).map(madeSoFar)}</div></div>`;
  return html`<div class="tt"><div class="tt-cols">${GENDERS.map((g) => html`<section><div class="tt-head"><h3>${g === "M" ? "Men" : "Women"}</h3><span>Closest</span></div>${team.filter((a) => a.gender === g).map(row)}</section>`)}</div>
    <section class="tt-all"><div class="tt-head"><h3>All traits</h3><span>Twice as many again turn one into <span class="trait is-gold">Gold</span> for a stronger effect</span></div>${(Object.keys(TRAITS) as TraitId[]).map((t) => html`<div class="ath-trait">${traitChips([t])}<span>${TRAITS[t].does}</span><span class="tt-how">${TRAITS[t].how ?? "From the start"}</span><b>${t === "learner" ? "" : `${MADE[t === "shaky" ? "calm" : t as Made]} races`}</b></div>`)}</section></div>`;
}
