// The season on screen: what is raced for this weekend, the groups, the knockout, and how it ended.
import { count, ordinal } from "../../core/util.ts";
import { raceTitle } from "../../race/formats.ts";
import { venue } from "../../race/venues.ts";
import { clubOf, mine } from "../../ultimate/cards.ts";
import { LEAGUES, WEEKENDS } from "../../ultimate/clubs.ts";
import { alive, bracket, cupOf, duelOf, duelPrize, goingOn, GROUP_NAMES, groupOf, groupTable, inKnockout, other, PAY, placesOf, racesOn, reached, runOf, type Side, STAGES, stageOf, winsIn } from "../../ultimate/cup.ts";
import { hostOf, nextSlot } from "../../ultimate/season.ts";
import type { Cup, Duel, League, Ultimate } from "../../ultimate/types.ts";
import { app, dialog } from "../app.ts";
import { courseTraits } from "../course.ts";
import { cls, type Html, html } from "../html.ts";
import { button, flag, medalClass } from "../parts.ts";
import { money, reward } from "./shared.ts";

const SERIOUS = ["Nobody gets a day off for this one.", "I want that cup. You're in the way.", "No friends today.", "Two wins. That's all we need.", "Bring your whole squad. You'll need it."];
const boss = (st: Ultimate, code: string) => SERIOUS[(st.season + st.weekend + code.charCodeAt(0)) % SERIOUS.length];
const gapText = (gap: number | null | undefined) => gap == null ? "Lapped" : `+${Math.floor(gap / 60)}:${String(Math.round(gap % 60)).padStart(2, "0")}`;
const ROUND = ["Quarter-final", "Semi-final", "Final"];
export const roundName = (st: Ultimate, code = st.me): string => {
  const round = st.weekend - 4, d = duelOf(st, code);
  return round === 2 && d && cupOf(st, clubOf(st, code).league)!.rounds[2][1] === d ? "Third place" : ROUND[round];
};
const nameOf = (st: Ultimate, code: string) => clubOf(st, code).name;

/** The way through the season, with where it is now. */
const way = (st: Ultimate) => html`<ol class="cup-way">${STAGES.map((name, i) => html`<li class="${cls(i < stageOf(st.weekend) && "is-done", i === stageOf(st.weekend) && "is-now")}">${name}</li>`)}</ol>`;
const wholeCup = html`<button type="button" class="cup-link" data-do="league_open" data-view="Cup">See the whole cup</button>`;

/** A group: the first two go on, a third with luck. */
export function groupBox(st: Ultimate, cup: Cup, i: number, title = `Group ${GROUP_NAMES[i]}`): Html {
  const on = goingOn(cup), started = Object.keys(cup.points).length > 0;
  return html`<section class="${cls("cup-group", groupOf(cup, st.me) === i && "is-mine")}"><h3>${title}<span>Points</span></h3>${groupTable(cup, i).map((c, p) => html`<div class="${cls("cup-line", c === st.me && "is-mine", started && !on.includes(c) && "is-out", p === 1 && "is-cut")}" data-key="${c}"><i>${p + 1}</i>${flag(c, 20)}<span>${nameOf(st, c)}</span><b>${cup.points[c] ?? 0}</b></div>`)}</section>`;
}
/** The races of the weekend, and how those already run went. */
function programme(st: Ultimate): Html {
  const next = nextSlot(st), d = duelOf(st, st.me);
  return html`<div class="hq-programme">${racesOn(st.weekend).map((r) => {
    const run = st.races.find((x) => x.weekend === st.weekend && x.slot === r.slot), own = run?.results.find((x) => x.nation === st.me)?.rank, won = d?.races[r.slot], over = !!d?.winner && !won;
    return html`<div class="${cls("ult-race", r.slot === next?.slot && "is-next", over && "is-off")}"><span>${raceTitle(r.type, r.gender)}</span>${d ? won ? html`<em>${won.winner === st.me ? "Won" : "Lost"}</em>${flag(won.winner, 22)}` : r.slot === 2 && r.slot !== next?.slot && html`<em>${over ? "Not needed" : "If it is 1\u20131"}</em>`
      : run && html`${flag(run.results[0].nation, 22)}<b class="hq-race__best is-${medalClass(own ?? 99)}">${own ? ordinal(own) : ""}</b>`}</div>`;
  })}</div>`;
}
const pips = (d: Duel, code: string) => html`<div class="duel-pips" role="img" aria-label="${winsIn(d, code)} of 2">${[0, 1].map((i) => html`<i class="${cls(i < winsIn(d, code) && "is-won")}"></i>`)}</div>`;
function versus(st: Ultimate, d: Duel): Html {
  const side = (code: string) => html`<div class="cup-duel__club">${flag(code, 76)}<b>${nameOf(st, code)}</b>${pips(d, code)}</div>`, foe = other(d, st.me);
  return html`<div><div class="cup-duel">${side(st.me)}<i>v</i>${side(foe)}</div>${!d.races.length && html`<p class="cup-boss">${clubOf(st, foe).boss}: \u201c${boss(st, foe)}\u201d</p>`}</div>`;
}
/** What this weekend is about. */
function goal(st: Ultimate): Html {
  const d = duelOf(st, st.me), wc = mine(st).league === "wc";
  if (st.weekend === 1) return html`The better you do in these four races, the easier your group will be.`;
  if (!d) return html`Two of the four go through, and so do the two best thirds. Only your place within the group counts.`;
  const foe = html`<b>${nameOf(st, other(d, st.me))}</b>`, name = roundName(st);
  return d.winner ? d.winner === st.me ? html`You beat ${foe}.` : html`${foe} were better this time.`
    : html`${winsIn(d, st.me) ? html`Finish ahead of ${foe} once more` : d.races.length ? html`Beat ${foe} in both of the races that are left` : html`Finish ahead of ${foe} twice`} to ${name === "Third place" ? "take third place" : name === "Final" ? wc ? "win the World Cup" : "win the IBU Cup" : name === "Semi-final" ? wc ? "reach the final" : "reach the final and move up to the World Cup" : "reach the semi-final"}.`;
}
/** The top of the club's page. */
export function weekend(st: Ultimate): Html {
  const v = venue(st.venues[st.weekend - 1])!, host = hostOf(st), next = nextSlot(st), { league } = mine(st), cup = cupOf(st, league), d = duelOf(st, st.me), here = alive(st, st.me), stage = stageOf(st.weekend);
  const title = !here ? `Out ${runOf(st, st.me) === "Groups" ? "after the groups" : `in the ${runOf(st, st.me).toLowerCase()}s`}` : stage === 0 ? "Seeding races" : stage === 1 ? `Group ${GROUP_NAMES[groupOf(cup!, st.me)]}` : roundName(st), prize = here && d && !d.winner && duelPrize(st, st.me);
  return html`<div class="hq-week"><div class="hq-event is-cup"><div><div class="hq-event__venue">${title}</div><div class="hq-event__name"><span>${LEAGUES[league]}, weekend ${st.weekend} of ${WEEKENDS}</span><span>${v.name}</span></div>${courseTraits(v.venue_id)}
      ${host?.code === st.me && here && html`<div class="ult-host is-home">${flag(host.code, 26)}<span>Your own fans are here</span></div>`}
      <p class="cup-goal">${here ? goal(st) : "The others race on without you."}</p>${prize && html`<div class="cup-prize">${reward(prize)}</div>`}
      ${next ? html`<button type="button" class="hq-go" data-do="ult_race">${raceTitle(next.type, next.gender)}<span>\u2192</span></button>` : html`<button type="button" class="hq-go" data-do="${here ? "ult_weekend" : "ult_rest"}">${here ? "Finish weekend" : "On to the summer"}<span>\u2192</span></button>`}
      ${here ? next && html`<button type="button" class="ult-skip" data-do="ult_weekend">Simulate the weekend</button>` : html`<button type="button" class="ult-skip" data-do="ult_weekend">Only this weekend</button>`}</div>
    ${here ? html`<div class="cup-side-by">${d ? versus(st, d) : stage === 1 && groupBox(st, cup!, groupOf(cup!, st.me), "Your group")}${programme(st)}</div>` : cup && inKnockout(st.weekend) && html`<div class="cup-others">${cup.rounds.at(-1)!.map((x) => box(st, x))}</div>`}</div>
    <div class="cup-foot">${way(st)}${wholeCup}</div></div>`;
}

const side = (st: Ultimate, d: Side, code?: string) => code ? html`<div class="${cls("cup-side", d.winner && (d.winner === code ? "is-won" : "is-out"), code === st.me && "is-mine")}">${flag(code, 18)}<span title="${nameOf(st, code)}">${nameOf(st, code)}</span><i>${d.races?.length ? count(d.races, (r) => r.winner === code) : ""}</i></div>` : html`<div class="cup-side is-open"></div>`;
const box = (st: Ultimate, d: Side) => html`<div class="${cls("cup-box", (d.a === st.me || d.b === st.me) && "is-mine")}">${side(st, d, d.a)}${side(st, d, d.b)}</div>`;

/** Right after the race that decided it. */
export function showCupResult(st: Ultimate): void {
  const d = duelOf(st, st.me)!, won = d.winner === st.me, foe = other(d, st.me), name = roundName(st), title = won ? name === "Final" ? `You win the ${LEAGUES[mine(st).league]}!` : name === "Third place" ? "Third place!" : "Through!" : name === "Final" ? "Second in the final" : name === "Semi-final" ? "No final this time" : name === "Third place" ? "Fourth place" : "Out in the quarter-finals";
  app.modal = dialog(title, html`<div class="cup-duel is-result">${[st.me, foe].map((c) => html`<div class="${cls("cup-duel__club", c !== d.winner && "is-out")}">${flag(c, 72)}<b>${nameOf(st, c)}</b><strong>${winsIn(d, c)}</strong></div>`)}</div>
    <div class="duel-races">${d.races.map((r) => html`<div>${flag(r.winner, 20)}<span>${raceTitle(r.type, r.gender)}</span><b>${gapText(r.gap)}</b></div>`)}</div>
    ${won && html`<div class="cup-prize">${reward(duelPrize(st, st.me))}</div>`}`, button("Continue", "modal_close", "bm-btn--primary"), "menu-modal ult-report");
}
/** For the report of a weekend: the draw, or who is next. */
export function whatNext(st: Ultimate): Html | false {
  const cup = cupOf(st, mine(st).league), d = duelOf(st, st.me);
  if (!cup || st.weekend > WEEKENDS) return false;
  if (st.weekend === 2) return groupBox(st, cup, groupOf(cup, st.me), "Your group");
  if (st.weekend === 3) return groupBox(st, cup, groupOf(cup, st.me));
  return !!d && html`<p class="cup-next">${roundName(st)} next, against ${flag(other(d, st.me), 20)} <b>${nameOf(st, other(d, st.me))}</b></p>`;
}
/** The whole season of a league: seeding, groups and the knockout. */
export function cupTab(st: Ultimate, l: League): Html {
  const cup = cupOf(st, l);
  if (!cup) return html`<div class="cup-top"><h2>Seeding</h2><p>Four relays give points to every club. After them the twelve clubs are drawn into three groups, the best three kept apart.</p></div>
    <div class="cup-group is-seeding"><h3>Club<span>Points</span></h3>${[...placesOf(st, l)].map(([c, p]) => html`<div class="${cls("cup-line", c === st.me && "is-mine", p % 3 === 0 && p < 12 && "is-cut")}" data-key="${c}"><i>${p}</i>${flag(c, 20)}<span>${nameOf(st, c)}</span><b>${st.table[c] ?? 0}</b></div>`)}</div>`;
  const [quarter, semi, [final, bronze]] = bracket(cup), d = duelOf(st, st.me), run = st.weekend > WEEKENDS || !alive(st, st.me) || !!d?.winner && d.winner !== st.me && st.weekend !== 5, own = l === mine(st).league, pay = PAY[l], winner = final.winner;
  const status = winner ? `${nameOf(st, winner)} ${winner === st.me ? "win" : "won"} the ${LEAGUES[l]}` : own && run ? "You are out" : own && reached(cup, st.me) ? `You are in the ${STAGES[reached(cup, st.me) + 1].toLowerCase()}` : STAGES[stageOf(st.weekend)];
  const col = (name: string, duels: Side[], prize: { coins: number; pack?: "standard" | "rare" | "ultimate" | "starter" }) => html`<section><header><b>${name}</b>${reward(prize)}</header><div class="cup-col">${duels.map((d) => html`<div class="cup-cell">${box(st, d)}</div>`)}</div></section>`;
  return html`<div class="cup-top"><h2>${status}</h2><p>${l === "ibu" ? "Both finalists move up to the World Cup." : "The last two clubs go down to the IBU Cup."}</p></div>
    <div class="cup-groups">${cup.groups.map((_, i) => groupBox(st, cup, i))}</div>
    <div class="cup-bracket is-three">${col("Quarter-finals", quarter, pay.duel[0])}${col("Semi-finals", semi, pay.duel[1])}<section><header><b>Final</b>${reward(pay.duel[2])}</header><div class="cup-col"><div class="cup-cell">${box(st, final)}</div></div><div class="cup-third"><b>Third place</b>${money(pay.bronze)}${box(st, bronze)}</div></section></div>`;
}
