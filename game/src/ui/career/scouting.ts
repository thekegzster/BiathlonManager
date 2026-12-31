// The Scouting tab: a map of the country, what the scouts saw, and the shortlist.
import { askSkier } from "../../career/recruits.ts";
import { TRAITS, knownTraits, type Spot, storyOf } from "../../career/traits.ts";
import { MARKS, visitRace } from "../../career/visit.ts";
import { canPromise, keenLevel, OTHERS, PROMISE, promise } from "../../career/wooing.ts";
import { holdTryout, NATIONAL_FINAL, raceSeen, regionMap, scoutTrips, scoutTryouts, type SeenResult, seenResults, TRYOUT_KM, watchRace } from "../../career/scouting.ts";
import type { Career, LocalRace, Person, Scouting, Tryout } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { clamp, count, mean, range, round, sortBy, toggle } from "../../core/util.ts";
import { on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { potentialRange } from "../../career/potential.ts";
import { potentialBadge, textTabs, traitChips } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { watchVisit } from "./visit.ts";
import { change, coachStrip, pips, press, section, shortName } from "./shared.ts";

const view = { career: null as Career | null, region: null as string | null, prospect: null as string | null, race: 0, tab: "Map", pick: null as string | null, sort: "potential" as keyof typeof SORTS };
const starred = (st: Career): Person[] => st.scouting.starred.flatMap((n) => st.scouting.prospects.find((p) => p.fullName === n) ?? []);

/** "+0:42", or the full time without `plus` */
function clock(seconds: number, plus = true): string {
  const s = round(seconds);
  return `${plus ? "+" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
const weekName = (week: number | null) => week === 0 ? "Preseason" : `Week ${week}`;
export function scouting(st: Career): Html {
  // Another career, another country
  if (view.career !== st) Object.assign(view, { career: st, region: null, prospect: null, race: 0, tab: "Map", pick: null });
  const n = starred(st).length, tabs = textTabs(["Map", "Shortlist"], view.tab, "scout_tab", "scout__tabs", { Map: "Map", Shortlist: n ? `Shortlist (${n})` : "Shortlist" });
  if (view.tab === "Shortlist") return html`${tabs}${shortlist(st)}`;
  const region = view.region ?? Object.keys(st.scouting.events)[0] ?? null, prospect = st.scouting.prospects.some((p) => p.fullName === view.prospect) ? view.prospect : null;
  return html`${tabs}<div class="scout"><div><div>${map(st, region)}</div><div>${skier(st)}</div></div><div class="scout-panel">${prospect ? prospectPanel(st, prospect) : region && regionPanel(st, region)}</div></div>`;
}
on({
  scout_region({ value }) { Object.assign(view, { region: value, prospect: null, race: 0, tab: "Map" }); },
  scout_tab(_, el) { view.tab = (el as HTMLInputElement).value; },
  scout_short({ value }) { view.pick = value; },
  scout_sort({ value }) { view.sort = value as keyof typeof SORTS; },
  scout_race({ value }) { view.race = +value; },
  scout_back() { view.prospect = null; },
  scout_prospect({ value }) { view.prospect = value; },
  scout_go: change((st, region) => {
    view.race = 0;
    watchRace(st, region);
  }),
  scout_visit: change((st, region) => {
    view.race = 0;
    const visit = visitRace(st, region);
    if (visit) watchVisit(st, visit);
  }),
  scout_promise: change((st, name) => promise(st, name)),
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

/** Ten shots as they were counted: five lying, five standing. */
const shotDots = (p: number, st: number): Html => html`<span class="local__shots" role="img" aria-label="${p} missed prone, ${st} standing">${[p, st].map((m) => html`<span>${range(5).map((i) => html`<i class="${cls(i >= 5 - m && "is-miss")}"></i>`)}</span>`)}</span>`;
/** Results of one local race for one gender. */
function raceSheet(st: Career, race: LocalRace, g: Gender): Html | false {
  const s = st.scouting, rows = race.results.filter((r) => r.gender === g), around = new Set(s.prospects.map((p) => p.fullName)), quickest = Math.min(...rows.map((r) => r.range));
  return rows.length > 0 && html`<section class="local"><div class="local__head"><h3>${g === "M" ? "Men" : "Women"}</h3><span></span><span>Shooting</span><span>Ski</span><span>Range</span><span>Time</span></div>
    ${rows.map((r) => { const here = around.has(r.fullName), seen = race.noticed?.filter((n) => n.name === r.fullName).map((n) => n.trait) ?? []; return html`<div class="${cls("local__row", r.rank <= 3 && `is-${r.rank}`, s.starred.includes(r.fullName) && "is-starred")}"><b class="local__place">${r.rank}</b>${here ? starButton(s, r.fullName) : html`<span></span>`}
      <div class="local__who">${here ? html`<div class="local__open">${press("scout_prospect", r.fullName, "local__name", r.fullName)}${peekDot(r.fullName)}</div>` : html`<span class="local__name is-gone">${r.fullName}</span>`}<div><span>${r.age}</span>${seen.length > 0 && traitChips(seen)}</div></div>${shotDots(r.misses_p, r.misses_s)}
      <span class="${cls("local__part", r.ski_behind === 0 && "is-best")}">${r.ski_behind === 0 ? "Best" : clock(r.ski_behind)}</span><span class="${cls("local__part", r.range === quickest && "is-best")}">${clock(r.range, false)}</span><span class="local__time">${r.rank === 1 ? clock(r.time, false) : clock(r.behind)}</span></div>`; })}</section>`;
}
/** A place to go, with what there is to see on the way. */
const raceCard = (region: string, wind: string): Html => html`<div class="go-race"><svg viewBox="0 0 300 46" aria-hidden="true"><path class="go-race__hill" d="M0 40 C40 40 62 36 88 21 S132 8 154 13 S186 34 214 34 H300 V46 H0 Z"/><path d="M0 40 C40 40 62 36 88 21 S132 8 154 13 S186 34 214 34 H300"/>${range(5).map((i) => html`<circle cx="${196 + 8 * i}" cy="25" r="2.5"/>`)}<path d="M266 34 V17 H284 V34"/></svg>
  <div><b>Local race</b><span>${wind}</span></div>${press("scout_visit", region, "bm-btn bm-btn--primary", "Go there")}${press("scout_go", region, "scout-link", "Only get the results")}</div>`;
/** How much they want to come; nothing about those nobody has seen. */
export function keenChip(st: Career, name: string): Html | false {
  const k = st.scouting.keen[name];
  if (!k || !(name in st.looks)) return false;
  if (k.answer === "no") return html`<span class="keen is-bad">${OTHERS[k.other!].gone}</span>`;
  const [word, , tone] = keenLevel(k);
  return html`<span class="keen is-${tone}">${word}</span>`;
}
/** What was seen on the climb, at the range (with the shots watched so far) and at the finish; the rest is still open. */
export const markRow = ({ marks = {}, shots }: Partial<Career["scouting"]["notes"][string]> = {}, fresh?: Spot): Html => html`<div class="marks">${(["climb", "range", "finish"] as const).map((spot) => { const m = marks[spot]; return html`<div class="${cls("marks__one", m === undefined ? "is-open" : `is-${m}`, spot === fresh && "is-fresh")}"><span>${MARKS[spot].label}${spot === "range" && shots && html`<i>${shots[0]}/${shots[1]}</i>`}</span><b>${m === undefined ? "?" : MARKS[spot].words[m]}</b></div>`; })}</div>`;
/** What the scouts have found out, and what the player can do about it. */
function about(st: Career, a: Person): Html {
  const s = st.scouting, name = a.fullName, k = s.keen[name], traits = knownTraits(st, a), other = k?.other;
  return html`<div class="person">${name in st.looks && markRow(s.notes[name])}${s.notes[name]?.story && html`<p class="person__story">${storyOf(name)}</p>`}${traits.length > 0 && html`<div class="person__traits">${traits.map((t) => html`<div>${traitChips([t])}<span>${TRAITS[t].does}</span></div>`)}</div>`}
    ${name in st.looks && html`<div class="person__keen">${keenChip(st, name)}${other && k.answer !== "no" && html`<span class="person__other">${OTHERS[other].label}</span>`}${k?.promised && html`<span class="person__other">World Cup by week 8 promised</span>`}
      ${canPromise(st, name) && press("scout_promise", name, "scout-home", `Promise a ${PROMISE}`)}</div>`}</div>`;
}
function regionPanel(st: Career, region: string): Html {
  const s = st.scouting, races = s.races.filter((r) => r.region === region).reverse(), here = region in s.events && !raceSeen(s, region), race = races[Math.min(view.race, races.length - 1)];
  return html`<div class="scout-panel__top"><h2>${region}</h2>${here ? html`<span class="scout-wind">${s.trips < 1 ? "No trips left this week" : ""}</span>`
      : !raceSeen(s, region) && html`<span class="scout-wind">No race this week</span>`}</div>
    ${here && s.trips > 0 && raceCard(region, s.events[region])}
    ${races.length > 1 && html`<div class="scout-weeks">${races.map((r, i) => press("scout_race", i, cls("scout-week", r === race && "is-on"), `${r.season === s.season ? "" : `${r.season} `}${weekName(r.week)}`))}</div>`}
    ${race && html`<div class="local__title">${race.season !== s.season && `${race.season}, `}${weekName(race.week)}<span>${race.wind}</span></div><div class="locals">${raceSheet(st, race, "W")}${raceSheet(st, race, "M")}</div>`}`;
}

// ---- Prospects ---------------------------------------------------------------

/** How a prospect did in every race seen, latest first. */
export const placesSeen = (results: SeenResult[], name: string, last = 6): Html => html`<span class="scout-places">${results.filter((r) => r.fullName === name).slice(0, last).reverse().map((r) => (
  html`<span class="${cls("scout-place", r.rank <= 3 && "is-top")}" title="${r.race}${r.week !== null && `, week ${r.week}`}">${r.rank}</span>`
))}</span>`;
const tryoutCard = ({ result }: Tryout) => html`<div class="tryout"><div class="tryout__row tryout__row--head"><span>Tryout</span><span>${TRYOUT_KM} km</span><span>Prone</span><span>Standing</span></div>
  ${result.map((r) => html`<div class="${cls("tryout__row", !r.mine && "is-prospect")}"><span>${r.fullName}</span><span>${clock(r.ski, false)}</span><span>${r.prone}/10</span><span>${r.stand}/10</span></div>`)}</div>`;
const tests = (s: Scouting, name: string) => [...s.tests[name] ?? []].reverse().map(tryoutCard);
/** Everything known about one prospect. */
export function prospectPanel(st: Career, name: string, page = true, back = page): Html {
  const s = st.scouting, a = s.prospects.find((p) => p.fullName === name)!, results = seenResults(s).filter((r) => r.fullName === name);
  return html`${page && html`<div class="scout-panel__top">${back && press("scout_back", "", "scout-back", "\u2190", html`aria-label="Back"`)}<h2>${name}<span class="scout-age">${a.age}</span></h2>${starButton(s, name)}</div>`}
    <div class="scout-potential"><span>Potential</span>${potentialBadge(st, a)}</div>${about(st, a)}
    <div class="scout-panel__sub">${page && press("scout_region", a.region, "scout-link", a.region)}${press("scout_tryout", name, "scout-go", s.tryouts < 1 ? "No tryouts left" : "Invite to a tryout", s.tryouts < 1 ? html`disabled` : html``)}</div>${tests(s, name)}
    ${results.length > 0 && html`<div class="local local--own"><div class="local__head"><span></span><span>Race</span><span>Shooting</span><span>Ski</span><span>Range</span><span>Behind</span></div>
      ${results.map((r) => html`<div class="${cls("local__row", r.rank <= 3 && `is-${r.rank}`)}"><b class="local__place">${r.rank}<small>/${r.starters}</small></b><span>${r.race === NATIONAL_FINAL ? r.race : weekName(r.week)}${r.season !== st.season && `, ${r.season}`}</span>${shotDots(r.misses_p, r.misses_s)}
        <span class="${cls("local__part", r.ski_behind === 0 && "is-best")}">${r.ski_behind === 0 ? "Best" : clock(r.ski_behind)}</span><span class="local__part">${clock(r.range, false)}</span><span class="local__time">${r.rank === 1 ? "\u2013" : clock(r.behind)}</span></div>`)}</div>`}`;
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

// ---- The shortlist -----------------------------------------------------------

const SORTS = { races: "Last races", keen: "Interest", potential: "Potential" };
const LAST = 3; // races that count for how they are doing
/** Everybody with a star, women and men apart, next to all that is known about one of them. */
function shortlist(st: Career): Html {
  const s = st.scouting, results = seenResults(s), all = starred(st), open = s.prospects.find((p) => p.fullName === view.pick) ?? null;
  const worth: Record<keyof typeof SORTS, (p: Person) => number> = {
    potential: (p) => { const r = potentialRange(st, p); return r ? -mean(r) : Infinity; },
    races: (p) => { const places = results.filter((r) => r.fullName === p.fullName).slice(0, LAST).map((r) => r.rank); return places.length ? mean(places) : Infinity; },
    keen: (p) => { const k = s.keen[p.fullName]; return !k || !(p.fullName in st.looks) ? 1 : k.answer === "no" ? 2 : -k.value; },
  };
  const groups = (["W", "M"] as Gender[]).map((g) => ({ g, rows: sortBy(all.filter((p) => p.gender === g), worth[view.sort], worth.potential) })).filter(({ rows }) => rows.length), shown = open ?? groups[0]?.rows[0];
  if (!shown) return html`<div class="shorts__none">Nobody has a star yet. Give one to the juniors you want to follow.</div>`;
  const row = (p: Person) => html`<div class="${cls("shorts__row", p === shown && "is-open", s.keen[p.fullName]?.answer === "no" && "is-gone")}" data-key="${p.fullName}">${starButton(s, p.fullName)}${press("scout_short", p.fullName, "shorts__name", html`<span>${p.fullName}</span><span>${shortName(p.fullName)}</span>`, html`aria-pressed="${String(p === shown)}" aria-label="${p.fullName}"`)}<span class="shorts__age">${p.age}</span>
    ${placesSeen(results, p.fullName, LAST)}<span>${keenChip(st, p.fullName)}</span>${potentialBadge(st, p)}</div>`;
  return html`<div class="shorts"><div class="shorts__list"><div class="shorts__row shorts__head"><span></span><span></span><span></span>${(Object.keys(SORTS) as (keyof typeof SORTS)[]).map((k) => press("scout_sort", k, cls(k === view.sort && "is-on"), SORTS[k], html`aria-pressed="${String(k === view.sort)}"`))}</div>
    ${groups.map(({ g, rows }) => html`<section data-key="${g}"><h3>${g === "M" ? "Men" : "Women"}<span>${rows.length}</span></h3>${rows.map(row)}</section>`)}</div>
    <div class="scout-panel shorts__open" data-key="${shown.fullName}">${prospectPanel(st, shown.fullName, true, false)}</div></div>`;
}
