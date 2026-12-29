// The Scouting tab: a map of the country, what the scouts saw, and the shortlist.
import { askSkier } from "../../career/recruits.ts";
import { TRAITS, knownTraits, type Spot, storyOf } from "../../career/traits.ts";
import { visitRace } from "../../career/visit.ts";
import { canVisit, keenLevel, OTHERS, PROMISE, sayAtHome, talkOf, visitHome } from "../../career/wooing.ts";
import { holdTryout, NATIONAL_FINAL, raceSeen, regionMap, scoutTrips, scoutTryouts, type SeenResult, seenResults, TRYOUT_KM, watchRace } from "../../career/scouting.ts";
import type { Career, LocalRace, Person, Scouting, Tryout } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { clamp, count, round, sortBy, toggle } from "../../core/util.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { potentialBadge, traitChips } from "../parts.ts";
import { watchVisit } from "./visit.ts";
import { change, coachStrip, pips, press, section } from "./shared.ts";

const view = { career: null as Career | null, region: null as string | null, prospect: null as string | null, race: 0 };

/** "+0:42", or the full time without `plus` */
function clock(seconds: number, plus = true): string {
  const s = round(seconds);
  return `${plus ? "+" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
const weekName = (week: number | null) => week === 0 ? "Preseason" : `Week ${week}`;
export function scouting(st: Career): Html {
  // Another career, another country
  if (view.career !== st) Object.assign(view, { career: st, region: null, prospect: null, race: 0 });
  const region = view.region ?? Object.keys(st.scouting.events)[0] ?? null, prospect = st.scouting.prospects.some((p) => p.fullName === view.prospect) ? view.prospect : null;
  // Next to the map while there is nothing else to read there, otherwise below it
  const beside = !prospect && !st.scouting.races.some((r) => r.region === region);
  return html`<div class="scout"><div><div>${map(st, region)}</div><div>${skier(st)}${!beside && shortlist(st)}</div></div><div class="scout-panel">${prospect ? prospectPanel(st, prospect) : region && regionPanel(st, region)}${beside && html`<div>${shortlist(st)}</div>`}</div></div>`;
}
on({
  scout_region({ value }) { Object.assign(view, { region: value, prospect: null, race: 0 }); },
  scout_race({ value }) { view.race = +value; },
  scout_back() { view.prospect = null; },
  scout_prospect({ value }) { view.prospect = value; },
  scout_go: change((st, region) => {
    view.race = 0;
    watchRace(st, region);
  }),
  scout_visit: change((st, region, { spot }) => {
    view.race = 0;
    const visit = visitRace(st, region, spot as Spot);
    if (visit) watchVisit(st, visit, spot as Spot);
  }),
  scout_home: change((st, name) => visitHome(st, name)),
  scout_say: change((st, id, { name }) => sayAtHome(st, name, +id)),
  scout_star: change((st, name) => { if (st.scouting.prospects.some((p) => p.fullName === name)) st.scouting.starred = toggle(st.scouting.starred, name); }),
  scout_tryout: change((st, name) => holdTryout(st, name)),
  skier_ask: change((st) => askSkier(st)),
});

// ---- The map -----------------------------------------------------------------

function map(st: Career, selected: string | null): Html {
  const s = st.scouting, regions = regionMap(st.nation), [first] = regions;
  if (!first) return html``;
  const { width, height } = first, size = Math.max(width, height) / 420, visits = (r: string) => count(s.races, (x) => x.season === s.season && x.region === r);
  // Long names stay inside the map
  const labelX = (r: typeof first) => { const half = Math.min(r.region.length * 4.8, width / 2); return clamp(r.x, half, width - half); };
  return html`${coachStrip(st, ["juniors"])}<div class="scout__top">${pips(s.trips, scoutTrips(st), "Trips")}${pips(s.tryouts, scoutTryouts(st), "Tryouts", "For the whole season")}</div>
    <svg class="scout-map" viewBox="-16 -16 ${round(width + 32)} ${round(height + 32)}" role="group" aria-label="Regions">
      ${sortBy(regions, (r) => r.region === selected ? 1 : 0).map((r) => html`<path class="${cls("region", r.region === selected && "is-selected", `is-known-${Math.min(3, visits(r.region))}`)}" d="${r.path}" tabindex="0" role="button" data-do="scout_region" data-value="${r.region}" aria-label="${r.region}"><title>${r.region}</title></path>`)}
      ${regions.filter((r) => r.region in s.events).map((r) => {
        const seen = !!raceSeen(s, r.region);
        return html`<g class="${cls("region-race", seen && "is-seen")}" transform="translate(${r.x.toFixed(1)} ${r.y.toFixed(1)}) scale(${size.toFixed(2)})"><circle r="11"/>${seen ? html`<path d="M-5 0 L-1.5 4 L5.5 -4"/>` : html`<circle class="region-race__dot" r="4"/>`}</g>`;
      })}
      ${regions.filter((r) => r.region === selected).map((r) => html`<text x="${labelX(r)}" y="${r.y + 28 * size}" text-anchor="middle">${r.region}</text>`)}</svg>`;
}
export function starButton(s: Scouting, name: string): Html {
  const there = s.starred.includes(name);
  return press("scout_star", name, cls("scout-star", there && "is-on"), there ? "\u2605" : "\u2606", html`aria-label="Shortlist ${name}" aria-pressed="${String(there)}"`);
}

// ---- Local races -------------------------------------------------------------

/** Results of one local race for one gender. */
function raceSheet(s: Scouting, race: LocalRace, g: Gender): Html | false {
  const rows = race.results.filter((r) => r.gender === g), around = new Set(s.prospects.map((p) => p.fullName));
  return rows.length > 0 && html`<div class="sheet__row sheet__row--head"><span></span><span></span><span>${g === "M" ? "Men" : "Women"}</span><span>Time</span><span>Ski</span><span>Misses</span><span>Range</span></div>
    ${rows.map((r) => html`<div class="sheet__row"><span class="sheet__place">${r.rank}</span>${around.has(r.fullName) ? starButton(s, r.fullName) : html`<span></span>`}
      ${around.has(r.fullName) ? press("scout_prospect", r.fullName, "sheet__name", [r.fullName, html`<span>${r.age}</span>`]) : html`<span class="sheet__name is-gone">${r.fullName}</span>`}
      <span>${r.rank === 1 ? clock(r.time, false) : clock(r.behind)}</span><span class="${r.ski_behind === 0 && "is-best"}">${r.ski_behind === 0 ? clock(r.ski, false) : clock(r.ski_behind)}</span><span>${r.misses_p}+${r.misses_s}</span><span>${clock(r.range, false)}</span></div>`)}`;
}
const SPOTS: { spot: Spot; name: string; sees: string }[] = [{ spot: "range", name: "At the range", sees: "Who stays calm" }, { spot: "climb", name: "On the climb", sees: "Who is strong uphill" }, { spot: "finish", name: "At the finish", sees: "Who fights, and who talks" }];
const SPOT_ART: Record<Spot, Html> = {
  range: html`<svg viewBox="0 0 90 34" aria-hidden="true">${[0, 1, 2, 3, 4].map((i) => html`<circle cx="${13 + 16 * i}" cy="17" r="6" class="${i < 3 ? "is-hit" : ""}"/>`)}</svg>`,
  climb: html`<svg viewBox="0 0 90 34" aria-hidden="true"><path d="M2 31 C24 30 34 24 48 14 S72 4 88 4"/><circle cx="53" cy="6" r="4" class="is-hit"/></svg>`,
  finish: html`<svg viewBox="0 0 90 34" aria-hidden="true"><path d="M20 32 V6 H70 V32"/><path d="M20 12 H70" stroke-dasharray="6 6" stroke-width="6"/></svg>`,
};
const noticedIn = (s: Scouting, race: LocalRace): Html | false => !!race.noticed?.length && html`<div class="noticed">${race.noticed.filter((n) => s.prospects.some((p) => p.fullName === n.name)).map((n) => html`<div>${press("scout_prospect", n.name, "sheet__name", n.name)}${traitChips([n.trait])}</div>`)}</div>`;
/** How much they want to come; nothing about those nobody has seen. */
export function keenChip(st: Career, name: string): Html | false {
  const k = st.scouting.keen[name];
  if (!k || !(name in st.looks)) return false;
  if (k.answer === "no") return html`<span class="keen is-bad">${OTHERS[k.other!].gone}</span>`;
  const [word, , tone] = keenLevel(k);
  return html`<span class="keen is-${tone}">${word}</span>`;
}
/** What the scouts have found out, and what the player can do about it. */
function about(st: Career, a: Person): Html {
  const s = st.scouting, name = a.fullName, k = s.keen[name], traits = knownTraits(st, a), talk = k && talkOf(k), other = k?.other;
  return html`<div class="person">${s.notes[name]?.story && html`<p class="person__story">${storyOf(name)}</p>`}${traits.length > 0 && html`<div class="person__traits">${traits.map((t) => html`<div>${traitChips([t])}<span>${TRAITS[t].does}</span></div>`)}</div>`}
    ${name in st.looks && html`<div class="person__keen">${keenChip(st, name)}${other && k.answer !== "no" && html`<span class="person__other">${OTHERS[other].label}</span>`}${k?.promised && html`<span class="person__other">World Cup by week 8 promised</span>`}
      ${!st.offseason?.team && press("scout_home", name, "scout-home", s.trips < 1 ? "No trips left" : "Visit at home", canVisit(st, name) ? html`` : html`disabled`)}</div>`}
    ${talk && html`<div class="home-talk" data-key="${k!.talk!.worry}"><p>\u201c${talk.text}\u201d</p>${k!.talk!.reply ? html`<p class="home-talk__reply">\u201c${k!.talk!.reply}\u201d</p>`
      : html`<div class="home-talk__answers">${[...talk.answers, ...talk.promise ? [{ id: -1, label: PROMISE }] : []].map((x) => html`<button type="button" class="${cls("home-talk__answer", x.id === -1 && "is-promise")}" data-do="scout_say" data-value="${x.id}" data-name="${name}">${x.label}</button>`)}</div>`}</div>`}</div>`;
}
function regionPanel(st: Career, region: string): Html {
  const s = st.scouting, races = s.races.filter((r) => r.region === region).reverse(), here = region in s.events && !raceSeen(s, region), race = races[Math.min(view.race, races.length - 1)];
  return html`<div class="scout-panel__top"><h2>${region}</h2>${here ? html`<span class="scout-wind">${s.trips < 1 ? "No trips left this week" : s.events[region]}</span>`
      : !raceSeen(s, region) && html`<span class="scout-wind">No race this week</span>`}</div>
    ${here && s.trips > 0 && html`<div class="spots"><div class="spots__title">Where do you stand?</div>${SPOTS.map(({ spot, name, sees }) => html`<button type="button" class="spot" data-do="scout_visit" data-value="${region}" data-spot="${spot}">${SPOT_ART[spot]}<b>${name}</b><span>${sees}</span></button>`)}${press("scout_go", region, "scout-link spots__only", "Only get the results")}</div>`}
    ${races.length > 1 && html`<div class="scout-weeks">${races.map((r, i) => press("scout_race", i, cls("scout-week", r === race && "is-on"), `${r.season === s.season ? "" : `${r.season} `}${weekName(r.week)}`))}</div>`}
    ${race && html`<div class="sheet"><div class="sheet__title">${race.season !== s.season && `${race.season}, `}${weekName(race.week)}, ${race.wind.toLowerCase()}</div>${noticedIn(s, race)}${raceSheet(s, race, "M")}${raceSheet(s, race, "W")}</div>`}`;
}

// ---- Prospects ---------------------------------------------------------------

/** How a prospect did in every race seen, latest first. */
export const placesSeen = (results: SeenResult[], name: string): Html => html`<span class="scout-places">${results.filter((r) => r.fullName === name).slice(0, 6).reverse().map((r) => (
  html`<span class="${cls("scout-place", r.rank <= 3 && "is-top")}" title="${r.race}${r.week !== null && `, week ${r.week}`}">${r.rank}</span>`
))}</span>`;
const tryoutCard = ({ result }: Tryout) => html`<div class="tryout"><div class="tryout__row tryout__row--head"><span>Tryout</span><span>${TRYOUT_KM} km</span><span>Prone</span><span>Standing</span></div>
  ${result.map((r) => html`<div class="${cls("tryout__row", !r.mine && "is-prospect")}"><span>${r.fullName}</span><span>${clock(r.ski, false)}</span><span>${r.prone}/10</span><span>${r.stand}/10</span></div>`)}</div>`;
const tests = (s: Scouting, name: string) => [...s.tests[name] ?? []].reverse().map(tryoutCard);
/** Everything known about one prospect. */
export function prospectPanel(st: Career, name: string, page = true): Html {
  const s = st.scouting, a = s.prospects.find((p) => p.fullName === name)!, results = seenResults(s).filter((r) => r.fullName === name);
  return html`${page && html`<div class="scout-panel__top">${press("scout_back", "", "scout-back", "\u2190", html`aria-label="Back"`)}<h2>${name}<span class="scout-age">${a.age}</span></h2>${starButton(s, name)}</div>`}
    <div class="scout-potential"><span>Potential</span>${potentialBadge(st, a)}</div>${about(st, a)}
    <div class="scout-panel__sub">${page && press("scout_region", a.region, "scout-link", a.region)}${press("scout_tryout", name, "scout-go", s.tryouts < 1 ? "No tryouts left" : "Invite to a tryout", s.tryouts < 1 ? html`disabled` : html``)}</div>${tests(s, name)}
    ${results.length > 0 && html`<div class="sheet sheet--own"><div class="sheet__row sheet__row--head"><span></span><span>Race</span><span>Behind</span><span>Ski</span><span>Misses</span><span>Range</span></div>
      ${results.map((r) => html`<div class="sheet__row"><span class="sheet__place">${r.rank}<small>/${r.starters}</small></span><span>${r.race === NATIONAL_FINAL ? r.race : weekName(r.week)}${r.season !== st.season && `, ${r.season}`}</span><span>${r.rank === 1 ? "\u2013" : clock(r.behind)}</span>
        <span>${r.ski_behind === 0 ? "Best" : clock(r.ski_behind)}</span><span>${r.misses_p}+${r.misses_s}</span><span>${clock(r.range, false)}</span></div>`)}</div>`}`;
}
/** A cross-country skier who wonders about biathlon. */
function skier(st: Career): Html | false {
  const s = st.scouting, k = s.skier;
  if (!k) return false;
  const name = k.athlete.fullName;
  return section("From Cross-Country", html`<div class="xc__who"><span class="sheet__name">${name}<span>${k.athlete.age}</span></span>${k.answer ? html`<span class="scout-short__region">${k.answer === "yes" ? "Joined your team" : "Said no"}</span>`
      : html`<div class="xc__do">${press("scout_tryout", name, "day-btn", "Tryout", s.tryouts < 1 ? html`disabled` : html``)}${press("skier_ask", "", "day-btn", "Ask to join")}</div>`}</div>
    ${!k.answer && k.tried && html`<div class="scout-potential"><span>Potential</span>${potentialBadge(st, k.athlete)}</div>`}<div class="xc__quote">\u201c${k.reply ?? k.quote}\u201d</div>${tests(s, name)}`, "xc");
}
function shortlist(st: Career): Html | false {
  const s = st.scouting, results = seenResults(s), rows = sortBy(s.starred.flatMap((n) => s.prospects.find((p) => p.fullName === n) ?? []), (p) => p.gender);
  return s.starred.length > 0 && section("Shortlist", rows.map((p) => html`<div class="scout-short">${starButton(s, p.fullName)}<div class="scout-short__who">${press("scout_prospect", p.fullName, "sheet__name", [p.fullName, html`<span>${p.age}</span>`])}
    <span class="scout-short__more">${keenChip(st, p.fullName)}${traitChips(knownTraits(st, p))}</span></div>${placesSeen(results, p.fullName)}${potentialBadge(st, p)}</div>`));
}
