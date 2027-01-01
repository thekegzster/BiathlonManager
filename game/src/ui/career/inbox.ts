// The news at the top of HQ. Every line stays until the player says they have seen it.
import { acknowledge, mail } from "../../career/inbox.ts";
import { DEFEND_PLACE, EARN_PLACE, trialGoal } from "../../career/chances.ts";
import type { Career, Consequence, Mail, SpotNews } from "../../career/types.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, setbackChip, traitChips } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { effects } from "./effects.ts";
import { change, goalLine, objectiveLine, openTab, picture, press } from "./shared.ts";
import { recordNews } from "./trophies.ts";

const SPOT = { trial: "World Cup chance", kept: "World Cup spot kept", lost: "Back to the IBU Cup" };
/** What a World Cup place from the IBU Cup means for the player. */
function spotText(st: Career, s: SpotNews): string {
  if (s.state === "kept") return `The ${s.gender === "M" ? "men" : "women"} have it this season and next.`;
  const goal = trialGoal(st, s.gender);
  return s.state === "trial" ? `${s.won}.${goal ? ` A top ${DEFEND_PLACE} in the ${goal.now === "Last weekend" ? "next World Cup weekend" : "next two World Cup weekends"} keeps the spot.` : ""}` : `No top ${DEFEND_PLACE} this time. Another top ${EARN_PLACE} in the IBU Cup brings a new chance.`;
}
function content(st: Career, m: Mail): Html {
  const says = (who: string, more: Html | string, text: string, did?: Consequence[]) => html`${picture({ face: who })}<div class="mail__text"><div class="mail__who">${who}${more}</div><div class="mail__said">\u201c${text}\u201d</div>${did && effects(st, did, who)}</div>`;
  const list = (title: string, lines: Html[]) => html`<div class="mail__text"><div class="mail__who">${title}</div><div class="mail__lines">${lines}</div></div>`;
  switch (m.kind) {
    case "word": return says(m.who, st.world.athletes.some((a) => a.fullName === m.who && a.nation === st.nation) ? peekDot(m.who) : "", m.text, m.did);
    case "made": return says(m.who, html`${peekDot(m.who)}<span class="${cls("made-chip", m.lost && "is-over")}">${traitChips([m.trait], m.gold ? m.trait : undefined)}</span>`, m.text);
    case "skier": return says(m.who, html`<span>Cross-country skier</span>`, m.text);
    case "hurt": return list("Your team", m.lines.map(([what, who]) => html`<div><b>${what}</b> ${who.join(", ")}</div>`));
    case "stars": return list("Out", m.who.map((a) => html`<div>${flag(a.nation, 12)} ${a.fullName} ${setbackChip(a.setback)}</div>`));
    case "squads": return list(m.coach, [...m.up.length ? [html`<div><b>World Cup</b> ${m.up.join(", ")}</div>`] : [], ...m.rest.length ? [html`<div><b>Resting</b> ${m.rest.join(", ")}</div>`] : []]);
    case "goal": return goalLine(m.goal, "goal--news");
    case "challenge": return objectiveLine({ ...m.goal, done: true }, true);
    case "record": return recordNews(m.record);
    case "aim": return objectiveLine({ ...m.goal, from: `New goal for ${m.goal.from}` }, true);
    case "spot": return html`${picture({ face: m.who })}<div class="mail__text"><div class="mail__who">${m.who}${peekDot(m.who)}<span class="${`spot-chip is-${m.state}`}">${SPOT[m.state]}</span></div><div class="mail__said">${spotText(st, m)}</div></div>`;
    case "spots": return list("World Cup spots", m.lines.map((s) => html`<div>${flag(s.nation, 12)} ${s.who} <span class="${`spot-chip is-${s.state}`}">${SPOT[s.state]}</span></div>`));
    case "host": return html`${flag(m.nation, 34)}<div class="mail__text"><div class="mail__who">World Cup ${m.season}</div><div class="mail__said">${m.won ? `It's ours! The World Cup comes to ${m.venue}.` : `${m.venue} gets it. Half of our money comes back.`}</div></div>`;
  }
}
export function inbox(st: Career): Html | false {
  const all = mail(st);
  return all.length > 0 && html`<section class="mail-list" aria-label="News">${all.map((m) => html`<div class="mail ${m.kind === "skier" && "is-offer"}" data-key="${m.id}">${content(st, m)}
    <div class="mail__do">${m.kind === "skier" && press("mail_scouting", "", "mail__btn is-main", "Meet them")}${press("mail_seen", m.id, "mail__btn", "Got it")}</div></div>`)}
    ${all.length > 2 && html`<div class="mail-list__all">${press("mail_seen", "all", "mail__btn", "Got it all")}</div>`}</section>`;
}
on({
  mail_seen: change((st, id) => acknowledge(st, id === "all" ? null : +id)),
  mail_scouting() { openTab("Scouting"); },
});
