// The trophy room: a wall with shelves that fill up with crystal globes, medals and the bibs of the
// winners, and pictures of the player's best athletes. What is still to be won has its place already.
import type { Career, SeasonRecord } from "../../career/types.ts";
import { hash, sortBy, sum, surname } from "../../core/util.ts";
import { isTeamRace, raceLabel } from "../../race/formats.ts";
import { venue } from "../../race/venues.ts";
import { cls, type Html, html } from "../html.ts";
import { faceOf, flag } from "../parts.ts";
import { flagColors } from "../theme.ts";
import { numberOf } from "./shared.ts";

const GLOBES = 5, MEDALS = 8, BIBS = 7, FRAMES = 4;
/** A ball of cut crystal on a foot; gold for the overall. */
const crystal = (big: boolean): Html => html`<svg viewBox="0 0 60 82" aria-hidden="true"><defs><radialGradient id="crystal" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#fff"/><stop offset="0.35" stop-color="#cfeefb"/><stop offset="0.75" stop-color="#76b9da"/><stop offset="1" stop-color="#3c7ca3"/></radialGradient></defs>
  <path class="${cls("room-globe__foot", big && "is-gold")}" d="M16 82 L20 72 H40 L44 82 Z M26 54 H34 L36 73 H24 Z"/><circle cx="30" cy="29" r="27" fill="url(#crystal)"/>
  <path d="M30 2 L44 13 L38 29 L46 46 L30 56 L14 46 L22 29 L16 13 Z M3 29 L16 13 M3 29 L14 46 M3 29 H57 L44 13 M57 29 L46 46 M16 13 H44 M14 46 H46" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="0.9"/><path d="M16 13 L30 2 L22 29 Z M38 29 L57 29 L44 13 Z" fill="#fff" fill-opacity="0.32"/><path d="M9 20 Q13 9 23 6" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round"/></svg>`;
const spare = (n: number): unknown[] => Array(Math.max(0, n)).fill(0), empty = (n: number, style: string) => spare(n).map(() => html`<i class="${style} is-empty"></i>`);

/** Every race an athlete of the player has won, the World Cup and the big races first. */
function wonRaces(st: Career, record: SeasonRecord[]) {
  const seasons = [...Object.entries(st.past_seasons).map(([season, p]) => ({ season: +season, history: p.history })), { season: st.season, history: st.history }];
  return sortBy(seasons.flatMap(({ season, history }) => {
    const nation = record.find((r) => r.season === season)?.nation;
    return !nation ? [] : history.races.flatMap(({ key, series, race_type, venue_id }) => { const [first] = history.results[key] ?? []; return first?.nation === nation ? [{ season, series, race_type, venue_id, nation, bib: first.bib, name: "fullName" in first ? first.fullName : null }] : []; });
  }), (w) => /ibu|junior/i.test(w.series) ? 1 : 0, (w) => -w.season).map((w) => ({ ...w, team: isTeamRace(w.race_type) }));
}
export function trophyRoom(st: Career, record: SeasonRecord[]): Html {
  const globes = sortBy(record.flatMap((r) => r.globes.map((g) => ({ ...g, season: r.season }))), (g) => g.globe === "Overall" ? 0 : 1, (g) => -g.season);
  const nations = new Map(record.map((r) => [r.season, r.nation])), relays = new Set<string>();
  // A relay is one medal on the shelf, not four
  const medals = sortBy(st.medals.filter((m) => { const key = `${m.season} ${m.race_type} ${m.gender}`; return m.rank <= 3 && nations.get(m.season) === m.nation && !(isTeamRace(m.race_type) && (relays.has(key) || !relays.add(key))); }), (m) => m.rank, (m) => -m.season), wins = wonRaces(st, record);
  const shelfGlobes = globes.slice(0, 6), shelfMedals = medals.slice(0, 8), rail = wins.slice(0, 7), more = (n: number) => n > 0 && html`<span class="room__more">+${n}</span>`, years = (m: { season: number }) => `\u2019${String(m.season).slice(-2)}`;
  const all = new Map<string, { wins: number; podiums: number }>();
  for (const a of record.flatMap((r) => r.athletes)) { const x = all.get(a.fullName) ?? { wins: 0, podiums: 0 }; all.set(a.fullName, { wins: x.wins + a.wins, podiums: x.podiums + a.podiums }); }
  const best = sortBy([...all].filter(([, a]) => a.podiums > 0), ([, a]) => -a.wins, ([, a]) => -a.podiums).slice(0, FRAMES), people = new Map(st.world.athletes.map((a) => [a.fullName, a]));
  const shelf = (label: string, style: string, content: unknown[], n: Html | false) => html`<div class="room__shelf ${style}"><div class="room__things">${content as Html[]}${n}</div><div class="room__board"><span>${label}</span></div></div>`;
  return html`<div class="room" style="--own:${flagColors(st.nation)[0]}"><div class="room__wall"><div class="room__left">
    ${shelf("Crystal globes", "is-globes", [...shelfGlobes.map((g) => html`<div class="${cls("room-globe", g.globe === "Overall" && "is-big")}" title="${g.globe} ${g.season}: ${g.fullName ?? g.nation}">${crystal(g.globe === "Overall")}<b>${g.fullName ? surname(g.fullName) : g.nation}</b><span>${g.globe} ${years(g)}</span></div>`), ...empty(GLOBES - shelfGlobes.length, "room-globe")], more(globes.length - shelfGlobes.length))}
    ${shelf("Medals", "is-medals", [...shelfMedals.map((m) => html`<div class="${cls("room-medal", `is-${["gold", "silver", "bronze"][m.rank - 1]}`)}" title="${raceLabel(m.race_type)} ${m.season}${isTeamRace(m.race_type) ? "" : `: ${m.fullName}`}"><i></i><u></u><b>${isTeamRace(m.race_type) ? { M: "Men", W: "Women" }[m.gender] ?? "Team" : surname(m.fullName)}</b><span>${raceLabel(m.race_type)} ${years(m)}</span></div>`), ...empty(MEDALS - shelfMedals.length, "room-medal")], more(medals.length - shelfMedals.length))}
    <div class="room__rail"><div class="room__things">${rail.map((w) => { const [a, b = "#ffffff", c = a] = flagColors(w.nation); return html`<div class="room-bib" style="--lean:${(3 * (hash(`${w.name}${w.venue_id}${w.race_type}`) - 0.5)).toFixed(1)}deg" title="${raceLabel(w.race_type)}, ${venue(w.venue_id)?.name} ${w.season}"><div class="room-bib__cloth"><i style="background:linear-gradient(90deg, ${a} 33%, ${b} 33% 66%, ${c} 66%)"></i><b>${w.bib ?? ""}</b><em>${venue(w.venue_id)?.name.split(/ na |–| /)[0]}</em></div><strong>${w.team || !w.name ? "Relay" : surname(w.name)}</strong></div>`; })}${empty(BIBS - rail.length, "room-bib")}${more(wins.length - rail.length)}</div></div>
    </div><div class="room__right"><div class="room__name">${flag(st.nation, 22)}<b>${st.meta.player_name}</b><div>${numberOf(sum(record.map((r) => r.wins)), "win")} \u00b7 ${numberOf(sum(record.map((r) => r.podiums)), "podium")}</div></div>
      <div class="room__frames">${best.map(([name, a]) => { const who = people.get(name); return html`<div class="room-frame"><div>${who ? faceOf(who, "room-frame__face") : html`<span class="room-frame__face"></span>`}</div><b>${name}</b><span>${a.wins > 0 ? numberOf(a.wins, "win") : numberOf(a.podiums, "podium")}</span></div>`; })}${spare(FRAMES - best.length).map(() => html`<div class="room-frame is-empty"><div></div></div>`)}</div></div></div><div class="room__floor"></div></div>`;
}
