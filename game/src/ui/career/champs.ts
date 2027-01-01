// The championships at HQ: naming the team, the favourites, the medal ceremonies and coming home.
import { unknownLast } from "../../career/potential.ts";
import { CHAMPS, champsName, champsOn, raceInfo, pendingRaces, SERIES } from "../../career/calendar.ts";
import { nextOwnRace } from "../../career/career_race.ts";
import { champsCandidates, champsPlaces, champsTeam, mustName, nameTeam, PREPS, suggestTeam } from "../../career/champs_team.ts";
import { expected } from "../../career/favourites.ts";
import { eventGoals } from "../../career/goals.ts";
import { GENDERS, ownTeam } from "../../career/squads.ts";
import { seasonMedals } from "../../career/standings.ts";
import type { Career, ChampsPrep, Current, Medal } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { countryName } from "../../core/data.ts";
import { groupBy, hash, range, round, sortBy, toggle } from "../../core/util.ts";
import { raceTitle } from "../../race/formats.ts";
import { app, dialog, on } from "../app.ts";
import { cls, type Html, html, raw } from "../html.ts";
import { energyColor, experienceOfAthlete, flag, formArrow, mainSkills, moodFace, overallBadge, setbackChip } from "../parts.ts";
import { nameWithPeek, peekDot } from "../peek.ts";
import { podium } from "../results.ts";
import { play } from "../sound.ts";
import { flagColors, flagFile } from "../theme.ts";
import { change, goalLine, medalDot, medalTableView, numberOf, press, section, thousands } from "./shared.ts";

// ---- Naming the team ---------------------------------------------------------

const view = { career: null as Career | null, season: 0, team: { M: [], W: [] } as Record<Gender, string[]>, prep: null as ChampsPrep | null };
const SHOWN = 4; // of those who stay at home
export function nomination(st: Career): Html | false {
  if (!mustName(st)) return false;
  if (view.career !== st || view.season !== st.season) Object.assign(view, { career: st, season: st.season, team: suggestTeam(st), prep: null });
  const { country, name } = st.calendar.championships!;
  const col = (g: Gender) => {
    const all = champsCandidates(st, g), places = champsPlaces(st, g), able = new Set(all.map((a) => a.fullName));
    view.team[g] = view.team[g].filter((n) => able.has(n));
    const picked = view.team[g], full = picked.length >= places;
    const row = (a: Current) => {
      const on = picked.includes(a.fullName);
      return html`<button type="button" class="${cls("name-row", on && "is-picked")}" data-key="${a.fullName}" data-do="champs_pick" data-value="${a.fullName}" data-gender="${g}" aria-pressed="${String(on)}" ${full && !on && html`disabled`}><i class="name-row__mark"></i>${moodFace(a.mood)}<span class="name-row__name">${a.fullName}</span>${peekDot(a.fullName)}${formArrow(a.form)}${setbackChip(a.setback)}
        <span class="name-row__right"><span class="experience">${experienceOfAthlete(st, a.fullName)}</span><span style="color:${energyColor(a.energy)}">${round(a.energy)}</span>${!(a.fullName in st.unseen) && mainSkills(a)}${overallBadge(st, a.fullName, a.overall_rating)}</span></button>`;
    };
    return places > 0 && html`<div><h3>${g === "M" ? "Men" : "Women"}<span class="${cls(full && "is-full")}">${picked.length} / ${places}</span></h3>${unknownLast(st, all.slice(0, places + SHOWN), () => 0).map(row)}</div>`;
  };
  const ready = !!view.prep && GENDERS.every((g) => view.team[g].length === champsPlaces(st, g));
  return html`<section class="season-panel naming"><div class="host__top">${flag(country, 34)}<div><h2>Your team for the ${champsName(st.season)}</h2><span>${name}, in 2 weeks</span></div></div>
    <div class="naming__cols">${GENDERS.map(col)}</div><h3>The last week before</h3>
    <div class="host__options">${(Object.keys(PREPS) as ChampsPrep[]).map((p) => press("champs_prep", p, cls("prep", p === view.prep && "is-picked"), html`<b>${PREPS[p].label}</b><span>${PREPS[p].does}</span>${PREPS[p].away && html`<i>No World Cup that week</i>`}`, html`aria-pressed="${String(p === view.prep)}"`))}</div>
    <div class="naming__do"><button type="button" class="hq-go" data-do="champs_name" ${!ready && html`disabled`}>Name the team</button></div></section>`;
}
on({
  champs_pick({ value, gender }) { view.team[gender as Gender] = toggle(view.team[gender as Gender], value); },
  champs_prep({ value }) { view.prep = value as ChampsPrep; },
  champs_name: change((st) => { if (view.prep) nameTeam(st, view.team, view.prep); }),
});

// ---- During them -------------------------------------------------------------

/** Who is expected to win the next race there. */
export function favouritesNow(st: Career): Html | false {
  if (!champsOn(st)) return false;
  const next = nextOwnRace(st, SERIES.filter((s) => s === CHAMPS)) ?? pendingRaces(st, CHAMPS, st.week).map(raceInfo)[0];
  return !!next && section(`${raceTitle(next.race_type, next.gender)}, favorites`, html`${expected(st, next).map((f) => html`<div class="${cls("hq-line", f.nation === st.nation && "is-mine")}"><span class="hq-line__place">${f.place}</span>${flag(f.nation, 13)}<span class="hq-line__name">${f.fullName ? nameWithPeek(f.fullName) : countryName(f.nation)}</span></div>`)}`);
}

// ---- Scenes ------------------------------------------------------------------
// They wait in line until the player is back at HQ.

const waiting: { draw: () => Html; sound?: "cheer" | "bells" }[] = [];
export function nextScene(): void {
  if (app.modal || app.screen !== "career") return;
  const s = waiting.shift();
  if (!s) return;
  app.modal = s.draw;
  if (s.sound) play(s.sound);
}
const scene = (body: Html, style: string, button = "Continue") => dialog("", body, html`<button type="button" class="bm-btn bm-btn--primary" data-do="scene_next">${button}</button>`, `scene ${style}`, false);
on({
  scene_next() {
    app.modal = null;
    nextScene();
  },
});

export function openingScene(st: Career): void {
  const { country, name } = st.calendar.championships!, now = champsTeam(st), team = now && ownTeam(st).filter((a) => now.team[a.gender].includes(a.fullName));
  waiting.push({ sound: "bells", draw: scene(html`<div class="champs-modal">${flag(country, 54)}<div class="champs-modal__name">${champsName(st.season)} ${st.season}</div><div class="champs-modal__venue">${name}</div>
    ${now && team && html`<div class="scene__team"><div class="scene__label">After ${PREPS[now.prep].label.toLowerCase()}</div>${sortBy(unknownLast(st, team), (a) => a.gender).map((a) => html`<div>${moodFace(a.mood)}<span>${a.fullName}</span>${formArrow(a.form)}${setbackChip(a.setback)}<b style="color:${energyColor(a.energy)}">${round(a.energy)}</b></div>`)}</div>`}
    ${eventGoals(st, CHAMPS).map((g) => goalLine(g))}</div>`, "") });
}
/** `medals`: new ones of the player's nation. The best gets the stage. */
export function ceremony(st: Career, medals: Medal[]): void {
  const races = sortBy([...groupBy(medals, (m) => [m.race_type, m.gender, m.rank].join("|")).values()], (m) => m[0].rank), [best, ...others] = races, [{ race_type, gender, rank }] = best;
  const results = st.history.results[[CHAMPS, 0, race_type, gender].join("|")];
  if (!results) return;
  const first = [2, 1, 3].map((r) => results.find((x) => x.rank === r)?.nation);
  waiting.push({ sound: "cheer", draw: scene(html`<div class="ceremony"><div class="ceremony__title">${["Gold", "Silver", "Bronze"][rank - 1]} for ${countryName(st.nation)}</div><div class="ceremony__race">${raceTitle(race_type, gender)}</div>
    <div class="ceremony__flags">${first.map((n, i) => html`<div class="${cls("ceremony__pole", `is-${["silver", "gold", "bronze"][i]}`)}">${n && flag(n, 44)}</div>`)}</div>${podium(results, st.nation)}
    ${others.length > 0 && html`<div class="ceremony__more">${others.map((m) => html`<div>${medalDot(m[0].rank)}<b>${raceTitle(m[0].race_type, m[0].gender)}</b><span>${m.map((x) => x.fullName).join(", ")}</span></div>`)}</div>`}</div>`, "is-wide") });
}
/** People waiting at home: rows of heads, some with a flag. */
function crowd(nation: string, share: number): Html {
  const [a, b = "#fff"] = flagColors(nation), image = flagFile(nation), n = Math.round(12 + 58 * share), out: string[] = [];
  for (const i of range(n)) {
    const row = i % 3, x = (440 * ((0.618 * i + 0.04 * hash(`x${i}`)) % 1) - 10).toFixed(1), y = 78 + 15 * row + 5 * hash(`y${i}`), tone = ["#1a2740", "#22314e", "#2c3d5e"][row];
    if (hash(`f${i}`) < 0.36) out.push(`<g transform="translate(${x} ${y.toFixed(1)})"><path d="M8 0V-30" stroke="#94a3b8" stroke-width="1.4"/><image class="crowd__flag" href="${image}" x="8" y="-31" width="19" height="13" preserveAspectRatio="xMinYMin meet"/></g>`);
    out.push(`<g transform="translate(${x} ${y.toFixed(1)})" fill="${tone}"><circle r="7"/><path d="M-12 26C-12 12 -7 8 0 8C7 8 12 12 12 26Z"/>${hash(`h${i}`) < 0.5 ? `<path d="M-7 -1.500A7 7.500 0 0 1 7 -1.500Z" fill="${hash(`c${i}`) < 0.5 ? a : b}"/>` : ""}</g>`);
  }
  return html`<svg class="crowd" viewBox="0 0 420 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${raw(out.join(""))}</svg>`;
}
export function homecoming(st: Career): void {
  const home = champsTeam(st)?.home, medals = seasonMedals(st).filter((m) => m.nation === st.nation), people = home?.crowd ?? 0;
  const who = sortBy([...groupBy(medals, (m) => m.fullName)].map(([name, own]) => ({ name, ranks: own.map((m) => m.rank).sort((a, b) => a - b) })), (w) => w.ranks[0], (w) => -w.ranks.length);
  waiting.push({ sound: medals.length ? "cheer" : undefined, draw: scene(html`<div class="homecoming">${crowd(st.nation, Math.min(1, people / 16000))}<div class="homecoming__title">${medals.length ? "Welcome home" : "Home again"}</div>
    ${home && html`<div class="homecoming__people">${medals.length ? `${thousands(people)} people came` : "A few people came"}</div>`}
    <div class="homecoming__cols"><div>${who.length ? who.map((w) => html`<div class="homecoming__who"><b>${w.name}</b><span>${w.ranks.map(medalDot)}</span></div>`) : html`<div class="homecoming__none">No medals this time</div>`}</div><div>${medalTableView(seasonMedals(st), st.nation, 5)}</div></div>
    ${eventGoals(st, CHAMPS).map((g) => goalLine(g))}${home && (home.kids || home.lift !== 0) && html`<div class="homecoming__gain">${home.lift !== 0 && html`<span>${moodFace(home.lift > 0 ? 90 : 30)}${home.lift > 0 ? "The whole team is happier" : "The team is down"}</span>`}${home.kids && html`<span>${numberOf(1, "more tryout")} for new talent</span>`}</div>`}</div>`, "is-wide") });
}
