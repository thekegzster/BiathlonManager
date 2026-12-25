// The second half of convert_saves.R: careers as the R version kept them, put into the shape of the
// new game.   deno run -A tools/convert_saves.ts <folder with raw careers> <new folder>
import { upgrade } from "../src/career/upgrade.ts";
import { newTeamLife } from "../src/career/mood.ts";
import { newScouting } from "../src/career/scouting.ts";
import { withPotential } from "../src/career/potential.ts";
import type { Career, Consequence, Moment, Person } from "../src/career/types.ts";
import { sum } from "../src/core/util.ts";

// deno-lint-ignore no-explicit-any
type Raw = any;
/** R has no difference between one thing and a list of one. */
const list = (x: Raw): Raw[] => x == null ? [] : Array.isArray(x) ? x : typeof x === "object" && !Object.keys(x).length ? [] : [x];
const table = <T>(x: Raw): Record<string, T> => x == null || Array.isArray(x) ? {} : x;
const map = <T>(x: Raw, f: (value: Raw, key: string) => T): Record<string, T> => Object.fromEntries(Object.entries(table<Raw>(x)).map(([k, v]) => [k, f(v, k)]));
/** Without the columns that have no value. */
const filled = (row: Raw): Raw => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null));

function person(a: Raw): Person {
  const { talent: _, ...rest } = a, shots = (stance: string, what: string) => [1, 2, 3, 4, 5].map((i) => a[`${stance}_shot${i}_${what}`]);
  for (const key of Object.keys(rest)) if (/_shot[1-5]_/.test(key)) delete rest[key];
  const all = { ...rest, prone_shots: shots("prone", "avgSpeed"), prone_shots_sd: shots("prone", "sdSpeed"), stand_shots: shots("stand", "avgSpeed"), stand_shots_sd: shots("stand", "sdSpeed") };
  return all.potential == null ? withPotential(all) : all;
}
const squads = (x: Raw) => ({ wc: list(x?.wc), ibu: list(x?.ibu), junior: list(x?.junior), practice: list(x?.practice) });
const goal = (g: Raw) => {
  const out = { ...g };
  if ("names" in g) out.names = list(g.names);
  if (out.names === undefined) delete out.names;
  return out;
};
const effect = (e: Raw): Consequence => {
  const out = { ...e };
  if (["mood", "form", "base", "energy"].includes(e.do)) out.name = list(e.name);
  if (e.skills) out.skills = list(e.skills);
  for (const key of ["yes", "no", "effects"]) if (Array.isArray(e[key]) || e[key] && typeof e[key] === "object") out[key] = list(e[key]).map(effect);
  return out;
};
const moment = (m: Raw): Moment | null => m && { ...m, other: m.other ?? null, ...m.options && { options: list(m.options).map((o: Raw) => ({ ...o, effects: list(o.effects).map(effect) })) } };
function history(h: Raw) {
  const loops = (text: string, i: number) => sum(text.trim().split(/\s+/).map((stage) => +stage.split("+")[i]));
  return {
    races: list(h?.races),
    results: map(h?.results, (rows) => list(rows).map((r: Raw) => !("legs" in r) ? { ...r, race_seconds: r.race_seconds ?? null, ski_seconds: r.ski_seconds ?? null }
      : { ...r, penalty_loops: r.penalty_loops ?? loops(r.shooting, 0), extra_rounds: r.extra_rounds ?? loops(r.shooting, 1), finish_time_abs: r.finish_time_abs ?? null, legs: list(r.legs) })),
  };
}
const offseason = (o: Raw): Career["offseason"] => o == null ? null : {
  first: !!o.first, moves: list(o.moves), retired: list(o.retired), stars: list(o.stars), juniors: list(o.juniors),
  team: o.team ? {
    leaving: list(o.team.leaving).map((l: Raw) => ({ ...l, answer: l.answer ?? null })), released: list(o.team.released), signed: list(o.team.signed),
    guest: o.team.guest ? { ...o.team.guest, answer: o.team.guest.answer ?? null, athlete: person(list(o.team.guest.athlete)[0]) } : null,
  } : null,
  coaches: map(o.coaches, list), coach_offer: o.coach_offer ?? null, coach_left: list(o.coach_left), sponsors: [],
};

function career(o: Raw): Career {
  const life = o.team_life ?? {}, s = o.scouting ?? {}, job = o.job ?? {}, cal = o.calendar, away = life.away;
  return {
    meta: { ...o.meta, version: 3 },
    nation: o.roster.nation, season: o.progress.season, week: o.time.week,
    squads: { M: squads(o.roster.assignments.M), W: squads(o.roster.assignments.W) },
    devs: map(o.athlete_development, (d) => ({ ...filled(d), base: d.base, form: d.form, energy: d.energy, setback: d.setback ?? null, ...d.luck && { luck: list(d.luck) as [number, number] } })),
    plans: table(o.training?.assignments),
    world: { athletes: o.world.athletes.map(person), nations: o.world.nations },
    calendar: {
      races: cal.race_calendar, world_cup_stops: list(cal.world_cup_stops), ibu_cup_stops: list(cal.ibu_cup_stops), junior_stops: list(cal.junior_stops), championships: list(cal.championships)[0] ?? null,
      progress: map(cal.progress, (p) => map(p, (n) => n ?? null)), weather: table(cal.weather),
    },
    history: history(o.history), standings: map(o.standings, list), previous_standings: map(o.previous_standings, list), medals: list(o.medals),
    goals: o.goals ? list(o.goals).map(goal) : null,
    objectives: map(o.objectives, (all) => list(all).map((g: Raw) => ({ ...goal(g), given: !!g.given }))),
    last_topics: list(o.last_topics), first_strength: o.first_strength ?? null, budgets: table(o.budgets), money: { income: table(o.money?.income), saved: o.money?.saved ?? 0 },
    staff: map(o.staff, (c) => c) as Career["staff"], jobs: table(o.jobs), pupils: {}, bonds: {}, alumni: [], sponsor: null, skis: { today: null, past: [] },
    scouting: {
      ...newScouting(), season: s.season ?? null, week: s.week ?? null, trips: s.trips ?? 0, tryouts: s.tryouts ?? 0, events: table(s.events),
      prospects: list(s.prospects).map((p: Raw) => ({ ...person(p), region: p.region })),
      races: list(s.races).map((r: Raw) => ({ ...r, week: r.week ?? null, results: list(r.results) })),
      tests: map(s.tests, (all) => list(all).map((t: Raw) => ({ ...t, result: list(t.result) }))),
      starred: list(s.starred), tips: list(s.tips), skier_season: s.skier_season ?? null,
      skier: s.skier ? { ...s.skier, tried: !!s.skier.tried, answer: s.skier.answer ?? null, athlete: person(list(s.skier.athlete)[0]) } : null,
    },
    looks: table(o.looks), unseen: table(o.unseen), roots: table(o.roots), peaks: table(o.peaks),
    team_life: {
      ...newTeamLife(), ...life.squads && { squads: { M: squads(life.squads.M), W: squads(life.squads.W) } }, moment: moment(life.moment),
      seen: list(life.seen), asked: list(life.asked), coach_asked: list(life.coach_asked), promises: list(life.promises),
      // An older version kept the names and one week for all
      away: away?.names ? Object.fromEntries(list(away.names).map((n: string) => [n, away.week])) : table(away),
      later: list(life.later).map((l: Raw) => ({ ...l, effects: list(l.effects).map(effect) })), farewell: list(life.farewell), staying: list(life.staying),
      comebacks: table(life.comebacks), cheered: list(life.cheered), news: list(life.news),
    },
    moments_seen: table(o.moments_seen), offseason: offseason(o.offseason),
    job: { ...job, talks: job.talks ? { ...job.talks, asked: job.talks.asked ?? null, offers: list(job.talks.offers) } : null },
    record: list(o.record).map((r: Raw) => ({ ...r, globes: list(r.globes), athletes: list(r.athletes) })), found: list(o.found), stayed: table(o.stayed),
    past_seasons: map(o.past_seasons, (p) => ({ globes: list(p.globes), goals: list(p.goals).map(goal), history: history(p.history) })),
    careers: list(o.careers).map(filled), records: list(o.records),
  };
}

if (import.meta.main) {
  const [from, to] = Deno.args;
  for (const { name } of Deno.readDirSync(from)) {
    const st = upgrade(career(JSON.parse(Deno.readTextFileSync(`${from}/${name}`))));
    Deno.writeTextFileSync(`${to}/${name}`, JSON.stringify(st), { createNew: true });
    console.log(`${name.replace(/\.json$/, "")}: ${st.nation}, season ${st.season}, week ${st.week}`);
  }
}
