// The athlete page of the race screens: the race so far, their season and ratings.
import { isUnseen } from "../career/potential.ts";
import { flowerCeremonies, stagesOf } from "../career/history.ts";
import type { Career } from "../career/types.ts";
import { athletes } from "../core/data.ts";
import type { Athlete } from "../core/types.ts";
import { clamp, count, formatMS, mean, ordinal, round, sortBy } from "../core/util.ts";
import { FORMATS } from "../race/formats.ts";
import type { RaceType } from "../core/types.ts";
import { checkpointName } from "../race/live.ts";
import type { SoloResult, TeamResult } from "../race/results.ts";
import type { RaceEvent } from "../race/simulate.ts";
import { ultimateStats } from "../ultimate/stats.ts";
import { app } from "./app.ts";
import { type Html, html } from "./html.ts";
import { flag, headshot, missesText, overallBadge, skillRatings } from "./parts.ts";
import { justRaced, skiToday } from "./race_state.ts";
import { byHandLine } from "./record.ts";

/**
 * Share of the field this athlete out-skied in the season's individual races, and their hit rates
 * in all races, spare rounds and a race that was only just finished included. Null without any yet. Quick races (`st` is null) go by the
 * real season behind the data.
 */
export function seasonStats(st: Career | null, a: Athlete): { ski: number | null; prone: number | null; stand: number | null } {
  const fresh = st || app.ultimate ? justRaced() : null;
  if (app.ultimate) return ultimateStats(app.ultimate, a.fullName, fresh ? [fresh] : []);
  if (!st) {
    const peers = athletes.filter((x) => x.gender === a.gender);
    return { ski: clamp(round(100 * count(peers, (x) => x.skiSpeedKPH <= a.skiSpeedKPH) / peers.length), 1, 99), prone: a.prone, stand: a.stand };
  }
  const hits = { prone: 0, stand: 0 }, shots = { prone: 0, stand: 0 }, ski: number[] = [];
  for (const { race_type, results: race } of [...st.history.races.map((r) => ({ race_type: r.race_type, results: st.history.results[r.key] })), ...fresh ? [fresh] : []]) {
    const me = (race as SoloResult[]).find((r) => r.fullName === a.fullName);
    if (me) {
      if (me.ski_seconds != null) ski.push(mean((race as SoloResult[]).filter((r) => r !== me).map((r) => (r.ski_seconds ?? Infinity) > me.ski_seconds! ? 1 : 0)));
      for (const { misses, stance } of stagesOf(me.shooting, race_type)) {
        hits[stance] += 5 - misses;
        shots[stance] += 5;
      }
    } else if (race[0] && "legs" in race[0]) {
      // In a relay: "penalties+spare rounds" for every stage of their legs
      const stages = (race as TeamResult[]).filter((t) => t.nation === a.nation).flatMap((t) => t.legs.filter((l) => l.fullName === a.fullName)).flatMap((l) => l.shooting.split("  ").filter(Boolean));
      const { shoots } = FORMATS[race_type as RaceType];
      stages.forEach((s, i) => {
        const [misses, spare] = s.split("+").map(Number), stance = shoots[i % shoots.length];
        hits[stance] += 5 - misses;
        shots[stance] += 5 + spare;
      });
    }
  }
  const share = (s: "prone" | "stand") => shots[s] ? hits[s] / shots[s] : null;
  return { ski: ski.length ? clamp(round(100 * mean(ski)), 1, 99) : null, prone: share("prone"), stand: share("stand") };
}
/** For the screen; a dash without any races yet. */
export const percentText = (x: number | null | undefined): string => x == null ? "\u2013" : `${round(100 * x)}%`;

/** Place and gap after every shooting and at the finish by time `t`, latest first. Before that comes where they are now: the last checkpoint they passed. */
function checkpointPlaces(events: RaceEvent[], name: string, t: number) {
  const done = events.filter((e) => e.tEnd <= t && !e.lapped), mine = sortBy(done.filter((e) => e.fullName === name), (e) => -e.checkpointIndex);
  return mine.filter((e, i) => e.checkpointType === "SHOOT" || e.isFinish || i === 0).map((e) => {
    const times = done.filter((x) => x.checkpointIndex === e.checkpointIndex).map((x) => x.raceTime);
    return { name: checkpointName(events, e.checkpointIndex), place: count(times, (x) => x < e.raceTime) + 1, gap: e.raceTime - Math.min(...times), misses: e.checkpointType === "SHOOT" ? e.misses : null };
  });
}

export function athletePanel(a: Athlete, st: Career | null, events: RaceEvent[] | null, t: number): Html {
  const face = headshot(a.fullName), stats = seasonStats(st, a), passed = events ? checkpointPlaces(events, a.fullName, t) : [];
  const tile = (value: string, label: string) => html`<div class="sp-medal"><div class="sp-medal__n">${value}</div><div class="sp-medal__lbl">${label}</div></div>`;
  const standing = (series: string, label: string) => {
    const s = st?.standings[`${series}_${a.gender.toLowerCase()}`]?.find((s) => s.fullName === a.fullName);
    return s && html`<div class="ath-row"><span class="ath-row__name">${label}</span><span class="ath-row__note">${s.points} pts</span><span class="ath-row__place">${ordinal(s.rank)}</span></div>`;
  };
  return html`<div class="bio-wrap"><div class="bio-header">${face && html`<div class="bio-headshot-wrap"><img src="${face}" class="bio-headshot" alt=""></div>`}
      <div class="bio-header__info"><div class="bio-header__name-row">${flag(a.nation, 20)}<div class="bio-name">${a.fullName}</div></div><div class="bio-sub">${a.nation} \u2022 ${a.gender === "M" ? "Men" : "Women"}</div></div>
      ${overallBadge(st, a.fullName, a.overall_rating)}</div>
    ${passed.length > 0 && html`<div class="ath-part"><h4>This race</h4>${passed.map((p) => html`<div class="ath-row"><span class="ath-row__name">${p.name}</span>${p.misses !== null && html`<span class="ath-row__note">${missesText(p.misses)}</span>`}
      <span class="ath-row__note">${p.place === 1 ? "Leader" : `+${formatMS(p.gap)}`}</span><span class="ath-row__place">${ordinal(p.place)}</span></div>`)}</div>`}
    <div class="ath-part"><h4>This season</h4>${standing("world_cup", "World Cup overall")}${standing("ibu_cup", "IBU Cup overall")}
      <div class="sp-medals">${tile(stats.ski === null ? "\u2013" : ordinal(stats.ski), "Ski Percentile")}${tile(percentText(stats.prone), "Prone")}${tile(percentText(stats.stand), "Standing")}</div>${st && html`<div class="ath-row"><span class="ath-row__name">Flower ceremonies in their career</span><span class="ath-row__place">${flowerCeremonies(st, a.fullName)}</span></div>`}${byHandLine(st, a.fullName)}</div>
    <div class="ath-part"><h4>Ratings</h4>${skillRatings(a, false, !st || !isUnseen(st, a.fullName), skiToday(a))}</div></div>`;
}
