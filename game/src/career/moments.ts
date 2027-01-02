// Now and then an athlete comes to the player with something, and the player gives one of two
// answers. Moments grow out of the season: who is tired, who did well, what is on this week. A
// kind comes at most once a season, and not again while there are others. A moment is plain data,
// so it can wait in the save.
import { chance, pickOne, shuffle } from "../core/rng.ts";
import { ordinal, sortBy, top, unique, without } from "../core/util.ts";
import type { Gender } from "../core/types.ts";
import { CHAMPS, champsName, JUNIOR, JUNIOR_WORLDS, racesThisWeek, seasonWeeks, weeksToChamps } from "./calendar.ts";
import { coachQuestion, coachSquads, runsJob } from "./coach_jobs.ts";
import { addNews, awayNow, changeMood, getMood } from "./mood.ts";
import { lastTold, letDown, remember, whatBecame, withTrust } from "./memory.ts";
import { firstName } from "./names.ts";
import { dayForm } from "./peaks.ts";
import { isUnseen } from "./potential.ts";
import { canRebuild, firstWords, startRebuild } from "./rebuild.ts";
import { GENDERS, isJunior, ownPlaces, ownSpots, ownTeam, squadKeyOf, trialOf } from "./squads.ts";
import { isPupil, setPupil } from "./staff.ts";
import { soloOf } from "./standings.ts";
import { nextPart } from "./stories.ts";
import { yearsTalkedRound } from "./team_day.ts";
import { addEnergy, getDev, limitForm, SKILLS } from "./training.ts";
import type { CalendarRace, Career, Choice, Consequence, Current, Moment, RebuildPart, Skill, Squad } from "./types.ts";

const MOMENT_CHANCE = 0.65, SO_SOON = 0.2; // the same right after a week with one
const WEIGHT = 1.35; // there are fewer of them than there once were, so each counts for more
const IGNORED = -4; // mood of an athlete who gets no answer
const SHOOTING: Skill[] = ["prone", "stand"];

// ---- Writing them ------------------------------------------------------------

type Who = string | string[];
export const mood = (name: Who, by: number, why?: string): Consequence => ({ do: "mood", name: [name].flat(), by, ...(why ? { why } : {}) });
const list = (skills: Skill | Skill[]) => [skills].flat();
export const form = (name: Who, by: number, skills: Skill | Skill[] = SKILLS): Consequence => ({ do: "form", name: [name].flat(), by, skills: list(skills) });
export const base = (name: Who, by: number, skills: Skill | Skill[] = SKILLS): Consequence => ({ do: "base", name: [name].flat(), by, skills: list(skills) });
export const energy = (name: Who, by: number): Consequence => ({ do: "energy", name: [name].flat(), by });
export const away = (name: string, weeks: number): Consequence => ({ do: "away", name, weeks });
export const swap = (name: string, other: string): Consequence => ({ do: "swap", name, other });
const join = (name: string, squad: Squad): Consequence => ({ do: "join", name, squad });
const later = (weeks: number, text: string, who: string, ...effects: Consequence[]): Consequence => ({ do: "later", weeks, who, text, effects });
/** Either of two outcomes, each with a reply of its own. */
export const perhaps = (p: number, yes: Consequence[], no: Consequence[], reply_yes: string, reply_no: string): Consequence => (
  { do: "chance", p, yes, no, reply_yes, reply_no }
);
export const option = (label: string, reply: string, ...effects: Consequence[]): Choice => ({ label, reply, effects });
export type Found = Omit<Moment, "id"> | null;
export const moment = (who: string, text: string, first: Choice, second: Choice, other: string | null = null): Found => ({ who, other, text, options: [first, second] });

// ---- What is going on --------------------------------------------------------

export type Member = Current & { squad: Squad; age: number };
interface Raced {
  fullName: string;
  rank: number;
  total_misses: number;
  series: string;
  race_type: string;
}
export interface Context {
  st: Career;
  nation: string;
  team: Member[];
  /** Everyone healthy. */
  fit: Member[];
  /** Last week's results. */
  raced: Raced[];
  week: number;
  now: CalendarRace[];
  /** Weeks after this one, and until the championships. */
  left: number;
  toChamps: number;
  champs: string;
}
/** `rested`: without those who have just been asked something. */
export function momentContext(st: Career, rested = true): Context {
  const team = ownTeam(st).flatMap((a): Member[] => {
    const squad = squadKeyOf(st, a.fullName);
    return squad && !(rested && st.team_life.asked.includes(a.fullName)) ? [{ ...a, squad, age: a.age ?? 27 }] : [];
  });
  const raced = st.history.races.filter((r) => r.week === st.week - 1).flatMap((race) => soloOf(st.history.results[race.key]).filter((r) => r.nation === st.nation)
    .map((r) => ({ fullName: r.fullName, rank: r.rank, total_misses: r.total_misses, series: race.series, race_type: race.race_type })));
  return {
    st, nation: st.nation, team, fit: team.filter((a) => !a.setback), raced, week: st.week, now: racesThisWeek(st),
    left: seasonWeeks(st) - st.week, toChamps: weeksToChamps(st), champs: champsName(st.season),
  };
}

export const anyOf = <T>(from: T[]): T | null => from.length ? pickOne(from) : null;
/** The World Cup athlete with the weakest claim to their place. */
export function weakest(ctx: Context, g: Gender): string | undefined {
  return sortBy(ctx.team.filter((a) => a.squad === "wc" && a.gender === g), (a) => a.overall_rating + a.form)[0]?.fullName;
}
/** This week's relay the athletes can start in, of the World Cup or the championships. */
const relayNow = (ctx: Context) => anyOf(ctx.now.filter((r) => r.race_type === "RL" && r.series !== "IBU Cup" && ownSpots(ctx.st, r.gender as Gender) > 1 &&
  ctx.team.filter((a) => a.gender === r.gender && !a.out).length >= 5));
const strongest = (ctx: Context, n: number, test: (a: Member) => boolean = () => true) => top(ctx.fit.filter((a) => a.squad === "wc" && test(a)), n, (a) => a.overall_rating);
/** Someone fit with one of these results last week, along with the best of them. */
function withResult(ctx: Context, test: (a: Member) => boolean, good: (r: Raced) => boolean, value: (r: Raced) => number = (r) => r.rank) {
  return anyOf(ctx.fit.filter(test).flatMap((a) => {
    const r = sortBy(ctx.raced.filter((r) => r.fullName === a.fullName && good(r)), value)[0];
    return r ? [{ ...a, rank: r.rank, misses: r.total_misses }] : [];
  }));
}
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
/** One of several ways to put it. */
const say = (...ways: string[]) => pickOne(ways);
const raceOf = (r: CalendarRace, week: number) => ({ series: r.series, round: r.round, gender: r.gender, until: week });

// ---- The moments -------------------------------------------------------------

// Nobody ill or injured is ever in one: they get their rest without asking.
const MOMENTS: Record<string, (ctx: Context) => Found> = {
  // ---- Racing or not ----
  heavy_legs(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.squad === "wc" && a.energy < 65))?.fullName;
    return a ? moment(a, say("My legs are gone. Can I stay home this week?", "I'm skiing on empty. One week without a bib would help."),
      option("Stay home", "Thank you. I'll be back next week.", energy(a, 18), mood(a, 8), away(a, 1)),
      option("We need you", "All right. If you say so.", mood(a, -8))) : null;
  },
  altitude(ctx) {
    if (inBuildUp(ctx) || ctx.left < 4) return null;
    const a = anyOf(ctx.fit.filter((a) => a.squad === "wc" && a.energy >= 55))?.fullName;
    return a ? moment(a, say("Two weeks up in the mountains now, and I'd fly in the second half of the season.", "I always came back from altitude a different skier. Give me two weeks."),
      option("Pack your bags", "You'll see me on the glacier.", away(a, 2), later(2, "The air down here feels like cheating.", a, form(a, 4, "ski"), base(a, 0.5, "ski"))),
      option("Race here", "Then I'll race.", mood(a, -4))) : null;
  },
  champs_focus(ctx) {
    if (![1, 2].includes(ctx.toChamps) || !ctx.now.some((r) => r.series === "World Cup")) return null;
    const a = anyOf(strongest(ctx, 4))?.fullName;
    return a ? moment(a, `I want to skip this World Cup. All I think about is the ${ctx.champs}.`,
      option("Skip it", "I'll be ready.", away(a, 1), energy(a, 6), later(ctx.toChamps, "I've never been this ready.", a, form(a, 2.5))),
      option("We need the points", "Every race, then.", mood(a, -6))) : null;
  },
  never_rest(ctx) {
    if (ctx.week < 4) return null;
    const { world_cup_m = [], world_cup_w = [] } = ctx.st.standings, high = [...world_cup_m, ...world_cup_w].filter((s) => s.rank <= 10 && s.points > 0);
    const s = anyOf(high.filter((s) => ctx.fit.some((a) => a.squad === "wc" && a.fullName === s.fullName)));
    return s ? moment(s.fullName, `${say("I'm ", "Me, ")}${ordinal(s.rank)} in the overall. ${say("No more easy weeks for me. I want it.", "Let me go all in for it.")}`,
      option("Go for it", "Watch the standings.", mood(s.fullName, 6), form(s.fullName, 2), energy(s.fullName, -16)),
      option("Save something", "You'd better be right.", energy(s.fullName, 10), mood(s.fullName, -5))) : null;
  },
  home_race(ctx) {
    const home = ctx.now.find((r) => r.country === ctx.nation && r.series === "World Cup"), who = home && anyOf(ctx.fit.filter((a) => a.squad === "ibu"));
    const out = who && weakest(ctx, who.gender), a = who?.fullName;
    return a && out ? moment(a, `My whole village is coming to ${home!.venue}. Please let me race.`,
      option(`Take ${firstName(out)} out`, "They made a banner!", swap(a, out), mood(a, 6), form(a, 1.2)),
      option("The team is set", "I'll have to tell them.", mood(a, -8)), out) : null;
  },
  old_coach(ctx) {
    const day = dayForm(ctx.st)(ctx.nation), a = anyOf(ctx.fit.filter((a) => a.squad !== "practice" && a.form - day < 0.5 && a.age >= 22))?.fullName;
    return a ? moment(a, say("My first coach saw me on TV and noticed something. Can I train at home for a week?", "I'd like a week with the coach who taught me to shoot. Just the two of us."),
      option("Go", "I'd forgotten how simple it can be.", away(a, 1), base(a, 0.4), mood(a, 8)),
      option("Stay with us", "I'll call instead.", mood(a, -4), form(a, 0.4))) : null;
  },

  // ---- Their place in the team ----
  wants_up(ctx) {
    const who = ctx.now.some((r) => r.series === "World Cup") ? withResult(ctx, (a) => a.squad === "ibu" && !trialOf(ctx.st, a.gender), (r) => r.series === "IBU Cup" && r.rank <= 6) : null;
    const out = who && weakest(ctx, who.gender), a = who?.fullName;
    return a && out ? moment(a, `${capital(ordinal(who!.rank))} last week. ${say("I'm ready for the World Cup.", "What else do I have to show you?")}`,
      option(`Take ${firstName(out)} out`, "You won't regret it.", swap(a, out), mood(a, 4)),
      option("Not yet", "Then I'll have to win next time.", mood(a, -7)), out) : null;
  },
  dropped(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.squad === "ibu" && getMood(ctx.st, a.fullName) < 50 && a.overall_rating >= 65 && ownSpots(ctx.st, a.gender) > 0 && !trialOf(ctx.st, a.gender)))?.fullName;
    return a ? moment(a, say("Back in the IBU Cup. Was that it for me?", "Do you still see me in the World Cup? Be honest."),
      option("You'll get your chance", "I'll hold you to that.", mood(a, 14), { do: "promise", kind: "chance", name: a, until: ctx.week + 3 }),
      option("Earn it", "", perhaps(0.5, [form(a, 2.5), mood(a, 4)], [mood(a, -10)], "Watch me.", "So that's how it is."))) : null;
  },
  last_leg(ctx) {
    const race = relayNow(ctx), a = race && anyOf(strongest(ctx, 3, (a) => a.gender === race.gender))?.fullName;
    return a ? moment(a, say("Give me the last leg of the relay. I want to be the one who brings it home.", "When the relay comes down to the last shooting, I want it to be me out there."),
      option("It's yours", "I won't look back once.", mood(a, 7), form(a, 0.8), { do: "promise", kind: "anchor", name: a, ...raceOf(race!, ctx.week) }),
      option("I decide on the day", "Fair enough. I'm ready anyway.", mood(a, -4))) : null;
  },
  skip_relay(ctx) {
    const race = relayNow(ctx), a = race && strongest(ctx, 1, (a) => a.gender === race.gender)[0]?.fullName;
    return a ? moment(a, "I'd like to skip the relay and save my legs for my own races.",
      option("Skip it", "Thanks. I'll make it count.", mood(a, 6), form(a, 0.8, "ski"), { do: "promise", kind: "no_relay", name: a, ...raceOf(race!, ctx.week) }),
      option("The team comes first", "Fine. I'll be there.", mood(a, -6))) : null;
  },
  grown_ups(ctx) {
    const who = withResult(ctx, (a) => a.squad === "junior", (r) => r.series === JUNIOR && r.rank <= 10), a = who?.fullName;
    return a ? moment(a, `${capital(ordinal(who!.rank))} among the juniors. I want to find out how good the others are.`,
      option("Race the IBU Cup", "I'll start behind someone fast and hang on.", join(a, "ibu"), mood(a, 9), energy(a, -8)),
      option("Win there first", "", perhaps(0.6, [base(a, 0.5), mood(a, 2)], [mood(a, -8)], "Then I will.", "I thought I had shown enough."))) : null;
  },
  junior_worlds(ctx) {
    if (!ctx.now.some((r) => r.series === JUNIOR && r.round === JUNIOR_WORLDS)) return null;
    const a = anyOf(ctx.fit.filter((a) => a.squad === "ibu" && isJunior(a)))?.fullName;
    return a ? moment(a, "The Junior Worlds are this week. I could win a medal there, or keep fighting for places here.",
      option("Go for the medal", "I'll bring one back.", join(a, "junior"), mood(a, 9), form(a, 0.8)),
      option("Stay in the IBU Cup", "The big ones teach me more anyway.", base(a, 0.4), mood(a, -4))) : null;
  },
  helper(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.age >= 30 && ["ibu", "practice"].includes(a.squad)))?.fullName, young = ctx.team.filter(isJunior).map((a) => a.fullName);
    return a && young.length ? moment(a, "I know my best races are behind me. Let me teach the juniors what I know.",
      option("They're all yours", "They already ask more questions than I can answer.", base(young, 0.4), energy(a, -20), mood(a, 6)),
      option("I need you racing", "Really? Then let's go.", form(a, 2), mood(a, 4))) : null;
  },

  // ---- On the range ----
  fast_hands(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.squad !== "practice" && a.stand_rating >= 55))?.fullName;
    return a ? moment(a, say("I lose ten seconds on the mat in every standing. Let me shoot faster.", "The best are gone from the mat while I'm still breathing. I want to be that quick."),
      option("Shoot faster", "", perhaps(0.5, [form(a, 3.5, "stand"), mood(a, 4)], [form(a, -3, "stand")], "Bang, bang, bang. Gone.", "I'm fast. The targets just don't fall.")),
      option("Hits first", "Slow is fine, as long as they fall.", form(a, 0.8, "stand"), mood(a, -2))) : null;
  },
  new_position(ctx) {
    const a = rebuilder(ctx, (a) => a.stand_rating < a.prone_rating - 3 || a.stand_rating < 68);
    return a ? moment(a, say("I want to rebuild my standing position from scratch. It'll be ugly for a while.", "I've been standing wrong for ten years. I want to take it apart and start again."),
      rebuildIt(a, "stand"), option("Not this winter", "In spring, then.", mood(a, -2))) : null;
  },
  new_prone(ctx) {
    const a = rebuilder(ctx, (a) => a.prone_rating < a.stand_rating + 2 || a.prone_rating < 70);
    return a ? moment(a, say("I've never been comfortable lying down. I'd like to build my prone position again from nothing.", "My elbows slide, my sling slips. Let me start over with my prone."),
      rebuildIt(a, "prone"), option("Leave it as it is", "I'll lie as I always did.", mood(a, -2))) : null;
  },
  new_rhythm(ctx) {
    const a = rebuilder(ctx, (a) => a.shoot_speed_rating < 68);
    return a ? moment(a, say("I'm the last one off the mat every single time. I want to learn another rhythm.", "Everyone else is skiing again while I'm on shot three. I'd like to learn it from scratch."),
      rebuildIt(a, "speed"), option("Keep your rhythm", "Slow and steady, then.", mood(a, -2))) : null;
  },
  bad_shooting(ctx) {
    const bad = (r: Raced) => ["SP", "IN", "SI", "PU", "MS"].includes(r.race_type) && r.total_misses >= (["SP", "SI"].includes(r.race_type) ? 4 : 6);
    const who = withResult(ctx, () => true, bad, (r) => -r.total_misses), a = who?.fullName;
    return a ? moment(a, `${who!.misses} ${say("misses. I see them when I close my eyes.", "misses. I counted every one of them on the penalty loop.")}`,
      option("Back to the range", "Two hundred shots a day, then.", form(a, 2, SHOOTING), energy(a, -14)),
      option("Forget it", "", perhaps(0.55, [mood(a, 9), form(a, 1)], [form(a, -1.5, SHOOTING)], "Forget what?", "I tried. They're still there."))) : null;
  },
  windy_range(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.squad !== "practice" && a.energy >= 60))?.fullName;
    return a ? moment(a, say("As soon as the flags move, I'm lost. What do I do?", "I had the wind from the left, then the right, then the left. I'm guessing out there."),
      option("Train in the wind", "I'll wait for the worst days.", energy(a, -12), base(a, 0.5, SHOOTING)),
      option("Trust your sights", "One thing less to think about.", form(a, 1.3, "prone"), form(a, -0.5, "stand"))) : null;
  },
  new_rifle(ctx) {
    const a = anyOf(ctx.fit.filter((a) => (a.prone_form + a.stand_form) / 2 < 0.5))?.fullName;
    return a ? moment(a, say("I tried a new rifle stock. It feels different. Better, I think.", "A rifle maker built me a new stock. Do I dare race with it?"),
      option("Use it", "", perhaps(0.55, [form(a, 2.5, SHOOTING), mood(a, 4)], [form(a, -2, SHOOTING)], "It fits like a glove.", "I can't find my position.")),
      option("Not mid-season", "Next summer, then.", mood(a, -3))) : null;
  },
  better_barrel(ctx) {
    const a = ctx.st.money.saved >= 1 ? anyOf(ctx.fit.filter((a) => a.squad === "wc"))?.fullName : null;
    return a ? moment(a, "There's a barrel that groups better in the cold than mine. It isn't cheap.",
      option("Buy it for 1 coin", "Five shots, one hole.", { do: "money", by: -1 }, base(a, 1.2, SHOOTING)),
      option("Yours is fine", "It's the shooter, not the barrel. I know.", mood(a, -3))) : null;
  },
  trembling(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.squad === "wc" && a.age <= 25))?.fullName;
    return a ? moment(a, say("At the last standing the whole stadium goes quiet and my knees start shaking.", "In training I hit everything. With ten thousand people behind me I can't feel my finger."),
      option("Take your time", "Breathe. Then shoot.", form(a, 2, "stand"), form(a, -1.2, "ski")),
      option("Learn to love it", "", perhaps(0.5, [base(a, 1.2, "stand"), mood(a, 8)], [mood(a, -7), form(a, -1, "stand")], "They were cheering for me!", "I wanted to disappear."))) : null;
  },
  only_a_skier(ctx) {
    const a = ctx.left < 4 ? null : anyOf(ctx.fit.filter((a) => a.ski_rating > (a.prone_rating + a.stand_rating) / 2 + 8))?.fullName;
    return a ? moment(a, say("Everyone calls me the skier who can't shoot. Give me a month on the range.", "I ski past them all and then they pass me on the loop. I want to change that."),
      option("Shoot, shoot, shoot", "I'll bring my own mat.", base(a, -0.6, "ski"), later(3, "Now they'll have to find another nickname.", a, base(a, 1.6, SHOOTING))),
      option("Ski even faster", "Then I'll need a big lead.", base(a, 0.6, "ski"), energy(a, -8))) : null;
  },

  // ---- On skis ----
  only_a_shooter(ctx) {
    const a = anyOf(ctx.fit.filter((a) => (a.prone_rating + a.stand_rating) / 2 > a.ski_rating + 6 && a.energy >= 60))?.fullName;
    return a ? moment(a, say("I hit everything and they still beat me. I have to ski more.", "Ten out of ten, and I was a minute behind. It's my legs."),
      option("More kilometers", "See you at dawn.", base(a, 1, "ski"), base(a, -0.5, SHOOTING), energy(a, -18)),
      option("Shooting is your weapon", "Then let them miss.", form(a, 1.8, SHOOTING), mood(a, 2))) : null;
  },
  new_technique(ctx) {
    const a = rebuilder(ctx, (a) => a.age <= 30);
    return a ? moment(a, say("I waste power on every climb. I'd like to change my technique, but I'll be slower before I'm faster.", "I watched myself on video. Half of what I do on skis goes nowhere. I want to learn it again."),
      rebuildIt(a, "ski"), option("Keep skiing your way", "It got me this far.", mood(a, -2))) : null;
  },
  first_lap(ctx) {
    const a = anyOf(ctx.fit.filter((a) => ["wc", "ibu"].includes(a.squad) && a.energy >= 60))?.fullName;
    return a ? moment(a, say("I always have something left at the finish. Let me go out hard this week.", "I'm tired of being sensible. I want to ski the first lap like the last."),
      option("Go out hard", "", perhaps(0.5, [form(a, 3, "ski"), energy(a, -8)], [form(a, -1.5, "ski"), energy(a, -14)], "I found another gear.", "The last climb had no end.")),
      option("Stay patient", "I'll be there on the last lap.", energy(a, 5), form(a, 0.4, "ski"))) : null;
  },
  sprint_finish(ctx) {
    const who = withResult(ctx, () => true, (r) => ["PU", "MS"].includes(r.race_type) && r.rank >= 4 && r.rank <= 8), a = who?.fullName;
    return a ? moment(a, `${capital(ordinal(who!.rank))} again. When it comes to a sprint, I'm always the one who loses.`,
      option("Train your sprint", "Twenty times up the finish straight.", base(a, 0.5, "ski"), form(a, 1.2, "ski"), energy(a, -15)),
      option("Leave them earlier", "", perhaps(0.5, [form(a, 2.2, "ski"), mood(a, 5)], [form(a, -1, "ski"), mood(a, -3)], "They never saw me go.", "They were on my skis the whole way."))) : null;
  },
  extra_hours(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.age <= 23 && a.energy >= 65))?.fullName;
    return a ? moment(a, say("Let me do extra hours. I want to get there faster.", "The older ones train twice as much as I do. I can take it, too."),
      option("Do it", "", perhaps(0.7, [base(a, 0.8), energy(a, -15), mood(a, 5)], [base(a, 0.2), form(a, -2), energy(a, -25)], "I can feel it already.", "I fell asleep in my ski boots.")),
      option("Be patient", "Everyone tells me that.", mood(a, -5))) : null;
  },

  // ---- Head and heart ----
  slump(ctx) {
    const day = dayForm(ctx.st)(ctx.nation), a = anyOf(ctx.fit.filter((a) => a.form - day <= -1.5 && a.squad !== "practice"))?.fullName;
    return a ? moment(a, say("Nothing works at the moment. I don't know why.", "I train like I always do and I'm slower every week."),
      option("Take a week off", "Maybe that's what I need.", away(a, 1), energy(a, 12), mood(a, 8), form(a, 1.5)),
      option("Race through it", "", perhaps(0.45, [form(a, 3), mood(a, 8)], [form(a, -0.8), mood(a, -7)], "Something clicked today.", "It's getting worse."))) : null;
  },
  honest_answer(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.squad === "wc" && a.overall_rating >= 76 && a.overall_rating <= 91 && a.age <= 31))?.fullName;
    return a ? moment(a, "Tell me honestly. Can I win a World Cup race?",
      option("Yes, you can", "", perhaps(0.6, [mood(a, 10), form(a, 1.8)], [mood(a, 3), form(a, -1.5)], "Then I will.", "Now I think about nothing else.")),
      option("Not yet", "", perhaps(0.5, [base(a, 0.7), mood(a, 2)], [mood(a, -9)], "Thanks. What do I have to work on?", "I shouldn't have asked."))) : null;
  },
  big_nerves(ctx) {
    const a = [0, 1].includes(ctx.toChamps) ? anyOf(strongest(ctx, 5))?.fullName : null;
    return a ? moment(a, `What if I'm not ready for the ${ctx.champs}? I could still do a few hard sessions.`,
      option("Do them", "One last push.", form(a, 1.8), energy(a, -16)),
      option("You are ready", "", perhaps(0.6, [mood(a, 10), form(a, 1.2)], [mood(a, -6)], "You're right. I am.", "I didn't sleep last night."))) : null;
  },
  all_in(ctx) {
    const a = [0, -1].includes(ctx.toChamps) ? anyOf(strongest(ctx, 5, (a) => a.energy >= 45))?.fullName : null;
    return a ? moment(a, "I've waited for this week all year. I want to leave everything out there.",
      option("Leave it all", "Nothing left to save.", form(a, 2.8), energy(a, -22)),
      option("Keep a cool head", "One race at a time.", form(a, 0.8, SHOOTING), energy(a, 8))) : null;
  },
  in_demand(ctx) {
    const a = anyOf(ctx.fit.filter((a) => ctx.raced.some((r) => r.fullName === a.fullName && r.rank <= 3 && ["World Cup", CHAMPS].includes(r.series))))?.fullName;
    return a ? moment(a, "Since the podium my phone doesn't stop. Ski makers, television, everybody. It would bring in money.",
      option("Take the calls", "I've smiled for three days.", { do: "money", by: 1 }, form(a, -1.2), energy(a, -14)),
      option("Turn the phone off", "Silence. Lovely.", form(a, 1), energy(a, 5))) : null;
  },
  homesick(ctx) {
    const a = ctx.week >= 3 ? anyOf(ctx.fit.filter((a) => a.squad !== "practice" && a.age <= 25 && a.mood < 62))?.fullName : null;
    return a ? moment(a, "Another hotel, another range. I haven't slept in my own bed since November.",
      option("Go home for a week", "I'll be back with clean socks.", away(a, 1), mood(a, 14), energy(a, 12)),
      option("Hang in there", "", perhaps(0.45, [mood(a, 5), base(a, 0.3)], [mood(a, -9), form(a, -1)], "It's not so bad once I'm on skis.", "I count the days."))) : null;
  },
  harder_or_softer(ctx) {
    const a = anyOf(ctx.fit.filter((a) => a.age >= 28 && a.energy >= 50))?.fullName;
    return a ? moment(a, "I know my body by now. Let me write my own training plan.",
      option("Write it", "", perhaps(0.6, [form(a, 2.2), mood(a, 8), energy(a, 6)], [form(a, -1.5), energy(a, -10)], "I should have asked years ago.", "I did too much. As always.")),
      option("Stick to ours", "You're the coach.", base(a, 0.3), mood(a, -5))) : null;
  },
  too_strict(ctx) {
    const coach = Object.values(ctx.st.staff).find((c) => c.trait === "strict"), a = coach && anyOf(ctx.fit.filter((a) => a.squad !== "practice"))?.fullName;
    const all = ctx.team.map((a) => a.fullName);
    return a ? moment(a, `${coach!.name} has us out there before sunrise every day. Can you talk to them?`,
      option("I'll talk to them", "We got to sleep in today!", energy(all, 8), mood(all, 4), base(all, -0.2)),
      option("It makes you better", "It had better.", base(all, 0.25), energy(all, -4), mood(a, -6))) : null;
  },
  last_season(ctx) {
    const { farewell, staying } = ctx.st.team_life, a = ctx.week >= 6 ? anyOf(ctx.team.filter((a) => a.age >= 32 && ![...farewell, ...staying].includes(a.fullName)))?.fullName : null;
    return a ? moment(a, say("I think this is my last season.", "My skis are ready for another ten years. I'm not so sure about me."),
      option("One more year", "", perhaps(0.55 * 0.4 ** yearsTalkedRound(ctx.st, a), [mood(a, 8), { do: "staying", name: a }], [mood(a, -4)], "You're right. I'm not done.", "I'll think about it.")),
      option("Make it a good one", "Then I'll go out with a bang.", mood(a, 15), form(a, 2), { do: "farewell", name: a })) : null;
  },
};
const inBuildUp = (ctx: Context) => ctx.toChamps >= 0 && ctx.toChamps <= 3;
/** Someone who could learn it anew: not just before the championships, and not at the end of the season. */
function rebuilder(ctx: Context, test: (a: Member) => boolean): string | undefined {
  if (inBuildUp(ctx) || ctx.left < 4) return undefined;
  return anyOf(ctx.fit.filter((a) => a.squad !== "practice" && a.age <= 32 && test(a) && canRebuild(ctx.st, a.fullName) && !isUnseen(ctx.st, a.fullName)))?.fullName;
}
const rebuildIt = (a: string, what: RebuildPart) => option("Rebuild it", firstWords(what), { do: "rebuild", name: a, what });

// ---- Playing them ------------------------------------------------------------

const heavier = (e: Consequence): Consequence => e.do === "chance" ? { ...e, yes: e.yes.map(heavier), no: e.no.map(heavier) } : e.do === "later" ? { ...e, effects: e.effects.map(heavier) }
  : e.do === "mood" || e.do === "form" || e.do === "base" || e.do === "energy" ? { ...e, by: WEIGHT * e.by } : e;

/** Maybe a moment for the week that starts now. An unanswered one from last week is over. */
export function nextMoment(st: Career): void {
  const life = st.team_life, old = life.moment;
  if (old && old.reply === undefined && !old.coach) {
    changeMood(st, old.who, IGNORED, `${old.text}\u201d You never answered.`);
    if (old.story && life.story) life.story.sum--;
  }
  life.moment = null;
  // What was started some weeks ago shows now
  const due = life.later.filter((x) => x.week <= st.week);
  life.later = life.later.filter((x) => x.week > st.week);
  for (const x of due) {
    addNews(st, x.who, x.text, x.effects);
    for (const e of x.effects) applyEffect(st, e);
  }
  whatBecame(st);
  const show = (m: Moment) => {
    const told = m.coach ? undefined : lastTold(st, m.who);
    life.moment = told?.right === undefined ? m : { ...m, last: { said: told.said, right: told.right } };
    life.asked = [m.who, ...(m.other ? [m.other] : [])];
  };
  const races = racesThisWeek(st).length > 0, part = races ? nextPart(st, momentContext(st, false)) : null;
  if (part) {
    // The end of a story needs no answer
    for (const e of part.did ?? []) applyEffect(st, e);
    return show(part);
  }
  const asked = coachQuestion(st);
  if (asked) {
    life.coach_asked.push(asked.id);
    return show(asked);
  }
  if (!races || !chance(old ? SO_SOON : MOMENT_CHANCE)) return;
  const ctx = momentContext(st);
  if (!ctx.team.length) return;
  // The ones the player hasn't seen for longest come first
  for (const id of sortBy(shuffle(without(Object.keys(MOMENTS), ...life.seen)), (id) => st.moments_seen[id] ?? 0)) {
    const found = MOMENTS[id](ctx);
    if (!found) continue;
    life.seen.push(id);
    st.moments_seen[id] = st.season;
    return show({ id, ...found, options: found.options?.map((o) => ({ ...o, effects: o.effects.map(heavier) })) });
  }
}

export function answerMoment(st: Career, choice: number): void {
  const m = st.team_life.moment, chosen = m?.options?.[choice];
  if (!m || m.reply !== undefined || !chosen) return;
  const gone = awayNow(st), todo = [...chosen.effects], did: Consequence[] = [];
  let { reply } = chosen;
  while (todo.length) {
    let e = todo.shift()!;
    if (e.do === "chance") {
      const lucky = chance(m.coach ? e.p : withTrust(st, m.who, e.p));
      todo.push(...lucky ? e.yes : e.no);
      reply = lucky ? e.reply_yes : e.reply_no;
      continue;
    }
    // What they asked for and what they were told
    if (e.do === "mood" && e.by < 0 && !m.coach) e = { ...e, by: e.by * letDown(st, m.who) };
    if (e.do === "mood" && !e.why && !m.coach) e = { ...e, why: `${m.text}\u201d You said \u201c${chosen.label}` };
    applyEffect(st, e);
    did.push(e);
  }
  // A coach who picks the squads finds someone for a free place
  const now = awayNow(st);
  if (runsJob(st, "squads") && (now.length !== gone.length || now.some((n) => !gone.includes(n)))) coachSquads(st);
  remember(st, m, choice, chosen);
  // Only the answer is kept, not what the other one would have done
  st.team_life.moment = { id: m.id, story: m.story, last: m.last, coach: m.coach, who: m.who, other: m.other, text: m.text, answer: chosen.label, reply, did };
}

function applyEffect(st: Career, e: Consequence): void {
  const life = st.team_life;
  switch (e.do) {
    case "mood": return changeMood(st, e.name, e.by, e.why);
    case "energy": return e.name.forEach((n) => addEnergy(st, n, e.by));
    case "form": return e.name.forEach((n) => e.skills.forEach((s) => { const { form } = getDev(st, n); form[s] = limitForm(form[s] + e.by); }));
    case "base": return e.name.forEach((n) => e.skills.forEach((s) => { getDev(st, n).base[s] += e.by; }));
    case "swap":
      for (const g of GENDERS) {
        const s = st.squads[g];
        if (!s.wc.includes(e.other) || !s.ibu.includes(e.name) || trialOf(st, g)) continue;
        st.squads[g] = { ...s, wc: s.wc.map((n) => n === e.other ? e.name : n), ibu: s.ibu.map((n) => n === e.name ? e.other : n) };
      }
      return; // their moods follow with the new squads next week
    case "away":
      life.away[e.name] = st.week + e.weeks - 1;
      return;
    case "join":
      for (const g of GENDERS) {
        if (!squadKeyOfGender(st, g, e.name) || (trialOf(st, g) && (e.squad === "wc" || trialOf(st, g) === e.name))) continue;
        const s = { ...st.squads[g] };
        for (const k of Object.keys(s) as Squad[]) s[k] = without(s[k], e.name);
        if (s[e.squad].length >= ownPlaces(st, g)[e.squad]) {
          // The weakest makes room
          const out = sortBy(ownTeam(st).filter((a) => s[e.squad].includes(a.fullName)), (a) => a.overall_rating)[0].fullName;
          s[e.squad] = without(s[e.squad], out);
          s.practice = [...s.practice, out];
        }
        s[e.squad] = [...s[e.squad], e.name];
        st.squads[g] = s;
      }
      return;
    case "later":
      life.later.push({ week: st.week + e.weeks, who: e.who, text: e.text, effects: e.effects });
      return;
    case "promise": {
      const { do: _, ...promise } = e;
      life.promises.push(promise);
      return;
    }
    case "farewell":
    case "staying":
      life[e.do] = unique([...life[e.do], e.name]);
      return;
    case "pupil":
      if (!isPupil(st, e.job, e.name)) setPupil(st, e.job, e.name);
      return;
    case "rebuild": return startRebuild(st, e.name, e.what);
    case "story":
      if (life.story) life.story.sum += e.by;
      return;
    case "money":
      st.money.saved = Math.max(0, st.money.saved + e.by);
  }
}
const squadKeyOfGender = (st: Career, g: Gender, name: string) => Object.values(st.squads[g]).some((s) => s.includes(name));
