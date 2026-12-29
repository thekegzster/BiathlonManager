// The coach's briefing before a big moment: a screen to take in where the race stands, and then go on.
import type { Briefing } from "../race/briefing.ts";
import type { Coach } from "../career/types.ts";
import { formatMS, ordinal, surname } from "../core/util.ts";
import { portrait } from "./face.ts";
import { cls, type Html, html } from "./html.ts";
import { person, flag, headshot } from "./parts.ts";

/** `coach`: who talks, or nobody the player knows. `more`: how the athlete is, from the race screen. `go`: what the player does next. */
export function briefingScreen(b: Briefing, m: { key: string; title: string; name: string; place: number | null }, about: { nation: string; gender: "M" | "W"; coach?: Coach; relay: boolean; count: number; more: (Html | false)[]; wind: Html; go: string }): Html {
  const { coach, nation } = about, photo = headshot(m.name), apart = (x: number) => Math.abs(x) < 0.3 ? "alongside" : `${Math.abs(x) < 60 ? `${Math.abs(x).toFixed(1)} s` : formatMS(Math.abs(x))} ${x > 0 ? "ahead" : "behind"}`;
  return html`<div class="brief-back"><section class="brief" data-key="${m.key}" role="dialog" aria-label="${m.title}">
    <header class="brief__top">${photo ? html`<img class="brief__face" src="${photo}" alt="">` : person({ fullName: m.name, nation, gender: about.gender }, "brief__face")}<div><div class="brief__kind">${m.title}<span>${about.count === 1 ? "The first big moment" : `Big moment ${about.count}`}</span></div>
      <h2>${flag(nation, 22)}${m.name}</h2><div class="brief__lap">${b.leg > 0 && html`<span>Leg ${b.leg} of ${b.legs}</span>`}<span>Lap ${b.lap} of ${b.laps}</span>${about.wind}</div></div><b class="brief__place">${m.place === null ? "\u2013" : ordinal(b.place)}</b></header>
    <div class="brief__coach">${portrait(coach ?? { name: `Coach ${nation}`, nation, gender: "M", age: 50 })}<div class="brief__says"><div class="brief__who">${coach?.name ?? "Your coach"}</div>${b.words.map((w) => html`<p>${w}</p>`)}</div></div>
    <div class="brief__cols"><div class="brief__table">${b.lines.map((l, i) => html`<div class="${cls("brief__line", l.me && "is-me", i > 0 && l.place > b.lines[i - 1].place + 1 && "is-after")}"><b>${l.place}</b>${flag(l.nation, 16)}<span>${surname(l.name)}</span><i>${!l.me && apart(l.ahead)}</i></div>`)}</div>
      <div class="brief__state"><div class="brief__stops">${b.stops.map((s) => html`<div class="${cls("brief__stop", s.now && "is-now", s.misses !== null && "is-done")}"><span>${s.label}</span><b>${s.now ? "Now" : s.misses === null ? "" : about.relay ? `${s.misses}+${s.spares}` : s.misses === 0 ? "Clean" : `${s.misses} ${s.misses === 1 ? "miss" : "misses"}`}</b></div>`)}</div>${about.more}</div></div>
    <footer class="brief__go"><button type="button" class="bm-btn bm-btn--ghost" data-do="moment_skip">Skip</button><button type="button" class="bm-btn bm-btn--primary" data-do="moment_go">${about.go}</button></footer></section></div>`;
}
