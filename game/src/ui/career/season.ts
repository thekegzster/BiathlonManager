// After the last week: the review (globes, the season, what the federation says), the talks about
// the player's job, and team day.
import { budgetLeft, federationPay } from "../../career/budget.ts";
import { CHAMPS, champsName } from "../../career/calendar.ts";
import { goalsStatus, goalStatus, seasonSoFar } from "../../career/goals.ts";
import { askForMore, seasonVerdict, signContract, stayTerms, TRUST_STAR, trustLines, trustNow } from "../../career/job.ts";
import { getMood } from "../../career/mood.ts";
import { objectivesStatus } from "../../career/objectives.ts";
import { isUnseen, unknownLast } from "../../career/potential.ts";
import { answerGuest } from "../../career/recruits.ts";
import { answerWanted, wentOver } from "../../career/rival_teams.ts";
import { scoutTryouts, seenResults } from "../../career/scouting.ts";
import { finishSeason, leaveTeamDay } from "../../career/season.ts";
import { allOf, GENDERS, ownAthletes, ownPlaces, ownTeam, SQUAD_KEYS, SQUADS, teamFits, teamLimit } from "../../career/squads.ts";
import { nationsCup, seasonGlobes, seasonMedals } from "../../career/standings.ts";
import { canPay, makeOffer, nextSquads, OFFER_PAY, OFFERS, releaseAthlete, signProspect, teamReady } from "../../career/team_day.ts";
import type { Career, JobOffer, Leaving, Person } from "../../career/types.ts";
import type { Gender } from "../../core/types.ts";
import { countryName, nationSpots } from "../../core/data.ts";
import { count, mean, round, sortBy, sum, top } from "../../core/util.ts";
import { addScreen, career, go, on } from "../app.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, headshot, mainSkills, moodFace, overallBadge, potentialBadge, ratingBadge } from "../parts.ts";
import { peekDot } from "../peek.ts";
import { save } from "../saves.ts";
import { ownRanks, trustBar } from "./hq.ts";
import { rivalReview } from "./rival_teams.ts";
import { squadRow } from "./staff.ts";
import { keenChip, placesSeen, prospectPanel, starButton } from "./scouting.ts";
import { change, coins, goalLine, line, medalTableView, numberOf, objectiveLine, openTab, panel, picture, pips, press } from "./shared.ts";

const view = { job: null as string | null, gender: "M" as Gender, open: null as string | null };

addScreen("season", () => {
  const st = career(), { talks } = st.job;
  const [title, body, next] = talks ? ["Your Job", job(st), nextButton(signLabel(), "job_sign", !!view.job)]
    : st.offseason?.team ? [`Before Season ${st.season}`, teamDay(st), nextButton("Confirm Team \u2192", "team_done", teamReady(st))]
    : [`Season ${st.season}`, review(st), nextButton("Off-season \u2192", "season_finish", true)];
  return html`<div class="mode-shell"><div class="season-topbar"><div class="bm-h1">${title}</div>${next}</div><div class="season-body" data-key="${title}">${body}</div></div>`;
});
const nextButton = (label: string, action: string, ready: boolean) => html`<button type="button" class="bm-btn bm-btn--primary" data-do="${action}" ${!ready && html`disabled`}>${label}</button>`;
on({
  season_finish: change((st) => {
    if (st.offseason || st.job.talks) return;
    Object.assign(view, { job: null, gender: "M", open: null });
    finishSeason(st);
  }),
  job_pick({ value }) { view.job = value; },
  job_ask: change((st) => {
    view.job = null;
    askForMore(st);
  }),
  job_sign: change((st) => {
    if (!view.job) return;
    const [what, value] = view.job.split("|");
    signContract(st, what === "go" ? { go: value } : { stay: +value });
    view.job = view.open = null;
  }),
  day_gender({ value }) { view.gender = value as Gender; },
  team_prospect({ value }) { view.open = view.open === value ? null : value; },
  team_offer: change((st, offer, { name }) => makeOffer(st, name, offer)),
  team_guest: change((st, answer) => answerGuest(st, answer === "yes")),
  team_wanted: change((st, offer) => answerWanted(st, offer)),
  team_release: change((st, name) => releaseAthlete(st, name)),
  team_sign: change((st, name) => signProspect(st, name)),
  team_done() {
    if (!leaveTeamDay(career())) return;
    save();
    openTab("HQ");
    go("career");
  },
});

// ---- The review --------------------------------------------------------------

function review(st: Career): Html {
  const globes = seasonGlobes(st), { nation } = st;
  const champion = (g: Gender) => {
    const w = globes.find((x) => x.globe === "Overall" && x.gender === g), photo = w && headshot(w.fullName!);
    return !!w && html`<div class="${cls("champion", w.nation === nation && "is-mine")}">${photo ? html`<img class="champion__photo" src="${photo}" alt="">` : html`<div class="champion__photo">${flag(w.nation, 48)}</div>`}
      <div class="champion__title">${g === "M" ? "Men's" : "Women's"} Overall</div><div class="champion__name">${w.fullName}</div><div class="champion__sub">${photo && flag(w.nation, 14)} ${w.points} pts</div></div>`;
  };
  const lines = globes.filter((g) => g.globe !== "Overall").map((g) => line(g.nation, g.fullName ?? countryName(g.nation), `${{ M: "Men's ", W: "Women's " }[g.gender] ?? ""}${g.globe}`, g.nation === nation)), [cup] = nationsCup(st.history);
  const ranks = ownRanks(st, ["World Cup", "IBU Cup", CHAMPS]), medal = (style: string, label: string, n: number) => html`<div class="sp-medal sp-medal--${style}"><div class="sp-medal__n">${n}</div><div class="sp-medal__lbl">${label}</div></div>`;
  const before = new Map(ownAthletes(st).map((a) => [a.fullName, a.overall_rating])), better = ownTeam(st).filter((a) => round(a.overall_rating) > round(before.get(a.fullName)!) && !isUnseen(st, a.fullName));
  const soFar = seasonSoFar(st, true), met = Object.keys(st.objectives).flatMap((n) => objectivesStatus(st, n, soFar)).filter((g) => g.level === "challenge" && (g.given || g.done));
  return html`<div class="season-grid">${panel("Crystal Globes", html`<div class="champions">${champion("M")}${champion("W")}</div>`, lines, cup ? line(cup.nation, cup.nation, "Nations Cup", cup.nation === nation) : html``)}
    <div>${federationPanel(st)}${st.calendar.championships && panel(champsName(st.season), medalTableView(seasonMedals(st), nation, 5))}${rivalReview(st)}${panel("Your Goals", [...goalsStatus(st), ...(st.sponsor?.goals ?? []).map((g) => goalStatus(g, st))].map((g) => goalLine(g)))}
      ${met.length > 0 && panel("Challenges Met", met.map((g) => objectiveLine({ ...g, done: true }, true)))}
      ${panel("Your Season", html`<div class="sp-medals">${medal("gold", "Gold", count(ranks, (r) => r === 1))}${medal("silver", "Silver", count(ranks, (r) => r === 2))}${medal("bronze", "Bronze", count(ranks, (r) => r === 3))}${medal("top10", "Top 10", count(ranks, (r) => r <= 10))}</div>`)}
      ${better.length > 0 && panel("Most Improved", top(better, 4, (a) => a.overall_rating - before.get(a.fullName)!).map((a) => line(nation, a.fullName, `${round(before.get(a.fullName)!)} \u2192 ${round(a.overall_rating)}`)))}</div></div>`;
}

const WORDS = {
  fired: "We told you what we needed. It's over. Thank you for everything.",
  warning: "We can't go on like this. You have one more season.",
  high: "We wouldn't want anyone else on that range.",
  fine: "Good. Let's keep working.",
  low: "We hoped for more. You know that.",
};
const says = (st: Career, trust: number, text: string) => html`<div class="fed"><div class="fed__flag">${flag(st.nation, 34)}</div><div class="fed__text">\u201c${text}\u201d</div>${moodFace(trust)}</div>`;
/** What the federation says, and what made up its mind. */
function federationPanel(st: Career): Html {
  const trust = trustNow(st, true), verdict = seasonVerdict(st);
  return panel("Federation", says(st, trust, WORDS[verdict !== "fine" ? verdict : trust >= TRUST_STAR ? "high" : trust >= 45 ? "fine" : "low"]), trustBar(trust), html`<div class="trust-lines">${sortBy(trustLines(st, true), (l) => -l.change).map(({ label, change: by }) => (
    html`<div class="trust-line"><span>${label}</span><span class="is-${by > 0 ? "up" : "down"}" aria-label="${by > 0 ? "Up" : "Down"}">${(by > 0 ? "\u25b2" : "\u25bc").repeat(Math.abs(by) >= 10 ? 3 : Math.abs(by) >= 5 ? 2 : 1)}</span></div>`
  ))}</div>`);
}

// ---- The player's job --------------------------------------------------------

const option = (value: string, style: string, content: (Html | string | false)[]) => press("job_pick", value, cls("job-option", style, value === view.job && "is-picked"), content, html`role="radio" aria-checked="${String(value === view.job)}"`);
function job(st: Career): Html {
  const talks = st.job.talks!, terms = stayTerms(st);
  const text = talks.asked === "yes" ? "All right. You've earned it." : talks.asked === "no" ? "There is no more. And we didn't like being asked."
    : talks.verdict !== "fine" ? WORDS[talks.verdict] : talks.ends ? "Your contract is up. We'd like you to stay." : "They've been calling us about you. We hope you'll stay.";
  return html`<div class="job"><div class="season-panel">${says(st, st.job.trust, text)}${terms.length > 0 && html`<div class="job__stay" role="radiogroup">
      ${terms.map(({ years, extra }) => option(`stay|${years}`, "", [html`<span class="job-option__name">${years === 0 ? "Stay" : numberOf(years, "season")}</span>`, years > 0 && extra > 0 && coins(extra, true)]))}
      ${talks.ends && talks.verdict === "fine" && !talks.asked && html`<button type="button" class="job-option is-ask" data-do="job_ask">Ask for more</button>`}</div>`}</div>
    ${talks.offers.length > 0 && html`<div class="offers" role="radiogroup">${talks.offers.map((o) => offerCard(st, o))}</div>`}</div>`;
}
/** Another nation: what it says, who is there, and the terms. */
function offerCard(st: Career, o: JobOffer): Html {
  const best = GENDERS.flatMap((g) => top(st.world.athletes.filter((a) => a.nation === o.nation && a.gender === g), 2, (a) => a.overall_rating)), spots = sum(GENDERS.map((g) => nationSpots(o.nation, g, st.world.nations)));
  return option(`go|${o.nation}`, "offer", [html`<div class="offer__top">${flag(o.nation, 40)}<span class="offer__nation">${countryName(o.nation)}</span></div><div class="offer__text">\u201c${o.text}\u201d</div>
    <div class="offer__team">${best.map((a) => html`<div class="offer__athlete">${picture({ face: a.fullName })}<span class="offer__name">${a.fullName}</span>${overallBadge(st, a.fullName, a.overall_rating)}</div>`)}</div>
    <div class="offer__terms"><span>${spots === 0 ? "IBU Cup" : "World Cup"}</span><span>${numberOf(o.years, "season")}</span>${coins(federationPay(st.world.nations, o.nation) + o.extra)}</div>`]);
}
function signLabel(): string {
  const [what, value] = view.job?.split("|") ?? [];
  return what === "go" ? `Sign with ${value} \u2192` : value === "0" ? "Stay \u2192" : "Sign \u2192";
}

// ---- Team day: who stays, who goes and who is new ----------------------------

const talk = (style: string, face: string, who: Html, text: string, more: Html | null, answer: string | null, options: Html) => html`<div class="${cls("hq-moment leaving", answer && "is-answered")}" data-key="${style}">${picture({ face })}
  <div class="hq-moment__talk"><div class="hq-moment__who">${who}</div><div class="hq-moment__text">\u201c${text}\u201d</div>${more}</div>${answer ? html`<div class="hq-moment__answer">${answer}</div>` : html`<div class="hq-moment__options">${options}</div>`}</div>`;
function leavingCard(st: Career, l: Leaving): Html {
  const { fullName: name, answer } = l, stays = !!answer && answer in OFFERS, a = ownAthletes(st).find((x) => x.fullName === name)!;
  const text = !answer ? l.quote : stays ? OFFERS[answer].yes : answer === "go" ? "Thank you for all of it. I'll miss the snow." : "Thank you. But I've made up my mind.";
  const offer = (key: string, label: Html | string, style = "", off = false) => html`<button type="button" class="hq-moment__option ${style}" data-do="team_offer" data-name="${name}" data-value="${key}" ${off && html`disabled`}>${label}</button>`;
  return talk(name, name, html`<span class="hq-moment__name">${name}</span><span class="leaving__age">${a.age}</span>${peekDot(name)}${overallBadge(st, name, a.overall_rating)}${moodFace(getMood(st, name))}`, text, null, answer ? stays ? "Stays" : "Stops" : null,
    html`${Object.entries(OFFERS).map(([key, o]) => offer(key, html`${o.label}${key === "pay" && coins(OFFER_PAY)}`, "", key === "pay" && !canPay(st)))}${offer("go", "Let them go", "leaving__go")}`);
}
/** An athlete of another team who would rather race for the player's nation. */
function guestCard(st: Career): Html | false {
  const guest = st.offseason!.team!.guest;
  if (!guest) return false;
  const { athlete: a, answer } = guest;
  return talk("guest", a.fullName, html`${flag(a.nation, 14)}${flag(st.nation, 14)}<span class="hq-moment__name">${a.fullName}</span>${a.age !== null && html`<span class="leaving__age">${a.age}</span>`}${ratingBadge(a.overall_rating)}`, guest.quote,
    mainSkills(a), answer && { yes: "Joins your team", no: guest.invite ? "Stays there" : "Turned down", refused: `Stays with ${countryName(a.nation)}` }[answer],
    html`${press("team_guest", "yes", "hq-moment__option", guest.invite ? "Ask them to join" : "Welcome")}${press("team_guest", "no", "hq-moment__option", "No, thanks")}`);
}
/** An athlete a rival would like to have. */
function wantedCard(st: Career): Html | false {
  const w = st.offseason!.team!.wanted, a = w && ownAthletes(st).find((x) => x.fullName === w.fullName);
  if (!a) return false;
  const { answer } = w, stays = !!answer && answer in OFFERS;
  return talk("wanted", a.fullName, html`${flag(st.nation, 14)}${flag(w.nation, 14)}<span class="hq-moment__name">${a.fullName}</span><span class="leaving__age">${a.age}</span>${peekDot(a.fullName)}${overallBadge(st, a.fullName, a.overall_rating)}${moodFace(getMood(st, a.fullName))}`,
    !answer ? w.quote : stays ? "Then I'll tell them no." : answer === "go" ? "Thank you. See you at the start." : "I'm sorry. I'll go.", null, answer && (stays ? "Stays" : `Races for ${countryName(w.nation)}`),
    html`${press("team_wanted", "place", "hq-moment__option", OFFERS.place.label)}${press("team_wanted", "pay", "hq-moment__option", html`${OFFERS.pay.label}${coins(OFFER_PAY)}`, html`${!canPay(st) && html`disabled`}`)}${press("team_wanted", "go", "hq-moment__option leaving__go", "Let them go")}`);
}
function teamDay(st: Career): Html {
  const team = st.offseason!.team!, s = st.scouting, g = view.gender, results = seenResults(s), stops = team.leaving.filter((l) => l.answer === "no" || l.answer === "go").map((l) => l.fullName), undecided = [...team.leaving, ...team.wanted ? [team.wanted] : []].filter((l) => !l.answer).map((l) => l.fullName), over = team.wanted?.answer ? wentOver(st)?.fullName : undefined;
  const own = unknownLast(st, ownAthletes(st).filter((a) => a.gender === g)), seen = new Set([...results.map((r) => r.fullName), ...Object.keys(s.tests)]);
  // The shortlist first, then by how they usually finished
  const usual = (name: string) => { const r = results.filter((x) => x.fullName === name); return r.length ? mean(r.map((x) => x.rank / x.starters)) : Infinity; };
  const known = sortBy(s.prospects.filter((p) => p.gender === g && seen.has(p.fullName)), (p) => s.starred.includes(p.fullName) ? 0 : 1, (p) => usual(p.fullName));
  const squads = nextSquads(st, g), places = ownPlaces(st, g), size = allOf(squads).length, limit = teamLimit(st, g);
  const ownRow = (a: Person) => {
    const name = a.fullName, gone = team.released.includes(name);
    return html`<div class="${cls("day-row", (gone || stops.includes(name) || name === over) && "is-gone")}">${overallBadge(st, name, a.overall_rating)}<span class="day-row__name">${name}<span class="scout-age">${a.age}</span></span>${peekDot(name)}${potentialBadge(st, a)}
      ${stops.includes(name) ? html`<span class="day-row__note">Stops</span>` : name === over ? html`<span class="day-row__note">Leaves</span>` : undecided.includes(name) ? html`<span class="day-row__note">Undecided</span>` : press("team_release", name, "day-btn", gone ? "Keep" : "Let go", html`aria-pressed="${String(gone)}"`)}</div>`;
  };
  const prospectRow = (a: Person) => {
    const name = a.fullName, signed = team.signed.includes(name), open = view.open === name;
    return html`<div class="${cls("day-row", signed && "is-signed")}">${starButton(s, name)}<div class="day-row__who">${press("team_prospect", name, "sheet__name day-row__name", [name, html`<span>${a.age}</span>`], html`aria-expanded="${String(open)}"`)}${keenChip(st, name)}</div>
      ${placesSeen(results, name)}${potentialBadge(st, a)}${press("team_sign", name, "day-btn", signed ? "\u2713 Signed" : s.keen[name]?.answer === "no" ? "Said no" : "Ask", html`aria-pressed="${String(signed)}" ${s.keen[name]?.answer === "no" && html`disabled`}`)}</div>${open && html`<div class="day-more">${prospectPanel(st, name, false)}</div>`}`;
  };
  return html`<div class="team-day">${wantedCard(st)}${guestCard(st)}${team.leaving.map((l) => leavingCard(st, l))}<div class="team-day__bar"><div class="day-tabs" role="tablist">
      ${GENDERS.map((x) => press("day_gender", x, cls("day-tab", x === g && "is-on", !teamFits(st, x, nextSquads(st, x)) && "is-over"), x === "M" ? "Men" : "Women", html`role="tab" aria-selected="${String(x === g)}"`))}</div>
    <div class="mt-places"><div class="${cls("mt-place mt-place--team", size > limit && "is-over")}"><span>Team</span><span class="mt-place__n">${size} / ${limit}</span></div>${SQUAD_KEYS.map((k) => html`<div class="${cls("mt-place", `mt-place--${k}`, squads[k].length > places[k] && "is-over")}">
      <span>${SQUADS[k]}</span><span class="mt-place__n">${squads[k].length}${Number.isFinite(places[k]) && ` / ${places[k]}`}</span></div>`)}</div>
    <div class="team-day__money">${squadRow(st)}<span class="budget__left">${coins(budgetLeft(st))}left</span></div></div>
    <div class="team-day__cols"><div class="season-panel"><div class="team-day__head"><span class="season-panel__title">Your Team</span><span class="day-head">Potential</span></div>${own.map(ownRow)}</div>
      <div class="season-panel"><div class="team-day__head"><span class="season-panel__title">Prospects</span>${pips(s.tryouts, scoutTryouts(st), "Tryouts")}</div>
        ${known.length > 0 && html`<div class="day-row day-row--head"><span class="day-row__name"></span><span>Potential</span><span class="day-btn"></span></div>`}${known.map(prospectRow)}</div></div></div>`;
}
