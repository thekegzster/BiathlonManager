// The season of one athlete as a picture: a dot for every race, the higher the better, with the
// stops of their cup below. What is still to come stays open.
import { venue } from "../../race/venues.ts";
import { raceLabel } from "../../race/formats.ts";
import type { SoloResult } from "../../race/results.ts";
import { ordinal, range, unique } from "../../core/util.ts";
import { CHAMPS, JUNIOR } from "../../career/calendar.ts";
import type { Career } from "../../career/types.ts";
import { cls, type Html, html } from "../html.ts";
import { flag, medalClass } from "../parts.ts";
import { press } from "./shared.ts";

interface Run { key: string; series: string; race_type: string; me: SoloResult }
const LINES = [1, 10, 20, 40, 60, 80, 100];
const LOWEST = 40; // the scale goes at least down to this place

export function seasonChart(st: Career, runs: Run[], squad?: string | null): Html {
  const weeks = new Map(st.history.races.map((r) => [r.key, r])), series = squad === "junior" ? JUNIOR : squad === "ibu" ? "IBU Cup" : "World Cup";
  const planned = st.calendar.races, count = Math.max(...planned.map((r) => r.week), ...runs.map((r) => weeks.get(r.key)!.week), 1);
  // Where they raced, or where their cup is
  const stops = range(count).map((i) => {
    const own = runs.filter((r) => weeks.get(r.key)!.week === i + 1), at = own.length ? weeks.get(own[0].key)!.venue_id : planned.find((r) => r.week === i + 1 && r.series === series)?.venue_id ?? (series === "World Cup" ? planned.find((r) => r.week === i + 1 && r.series === CHAMPS)?.venue_id : undefined);
    return { own, place: at ? venue(at) : undefined };
  });
  const worst = Math.max(...runs.map((r) => r.me.rank), 0), low = Math.max(LOWEST, LINES.find((l) => l >= worst) ?? worst);
  const y = (rank: number) => 100 * ((rank - 1) / (low - 1)) ** 0.7, dots = stops.flatMap(({ own }, i) => own.map((r, k) => ({ ...r, x: 100 * (i + (k + 1) / (own.length + 1)) / count, y: y(r.me.rank) })));
  return html`<div class="season-chart"><div class="season-chart__plot">${unique([...LINES.filter((l) => l <= low), low]).map((l) => html`<div class="season-chart__line" style="top:${y(l)}%"><span>${l}</span></div>`)}
      ${stops.map((_, i) => i > 0 && html`<i class="season-chart__week" style="left:${100 * i / count}%"></i>`)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="${dots.map((d) => `${d.x.toFixed(2)},${d.y.toFixed(2)}`).join(" ")}"/></svg>
      ${dots.map((d) => press("open_race", d.key, cls("season-chart__dot", d.me.rank <= 3 && `is-${medalClass(d.me.rank)}`), html`<span>${d.me.rank}</span>`, html`style="left:${d.x}%;top:${d.y}%" title="${ordinal(d.me.rank)}, ${raceLabel(d.race_type)}, ${venue(weeks.get(d.key)!.venue_id)?.name}" aria-label="${ordinal(d.me.rank)}, ${raceLabel(d.race_type)}"`))}</div>
    <div class="season-chart__stops">${stops.map(({ own, place }) => html`<span class="${cls(!own.length && "is-open")}" title="${place?.name ?? ""}">${place && flag(place.country, 13)}</span>`)}</div></div>`;
}
