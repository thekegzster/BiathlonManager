// Goodbye to somebody after their last race: their career in a few numbers.
import { type CareerSum, careerSum } from "../career/farewell.ts";
import type { Career } from "../career/types.ts";
import { ordinal } from "../core/util.ts";
import { type Html, html } from "./html.ts";
import { faceOf, flag } from "./parts.ts";
import { nameWithPeek } from "./peek.ts";

const numbers = (c: CareerSum): [string | number, string][] => {
  const won = ([[c.wins, c.wins === 1 ? "win" : "wins"], [c.podiums, c.podiums === 1 ? "podium" : "podiums"], [c.medals, c.medals === 1 ? "medal" : "medals"]] as [number, string][]).filter(([n]) => n > 0);
  return [[c.seasons, c.seasons === 1 ? "season" : "seasons"], ...won, ...won.length < 2 && c.best ? [[ordinal(c.best), "best overall"] as [string, string]] : []];
};
/** The same on a line: what they have won, or for how long they were there. */
export function farewellLine(st: Career, name: string): Html | false {
  const a = st.world.athletes.find((x) => x.fullName === name), all = a ? numbers(careerSum(st, name)) : [];
  return !!a && html`<div class="bye-line">${flag(a.nation, 14)}${nameWithPeek(name)}<span>${(all.length > 1 ? all.slice(1, 3) : all).map(([n, what]) => `${n} ${what}`).join(", ")}</span></div>`;
}
/** `rank`: in the World Cup race they have just finished. */
export function farewellCard(st: Career, name: string, rank?: number): Html | false {
  const a = st.world.athletes.find((x) => x.fullName === name);
  if (!a) return false;
  const c = careerSum(st, name, rank);
  return html`<div class="bye" data-key="bye ${name}">${faceOf(a, "bye__face")}<div class="bye__text"><div class="bye__last">Last race</div><div class="bye__name">${flag(a.nation, 15)}<b>${name}</b><span>${c.from}\u2013${c.to}</span></div>
    <div class="bye__numbers">${numbers(c).map(([n, what]) => html`<div><b>${n}</b><span>${what}</span></div>`)}</div></div></div>`;
}
