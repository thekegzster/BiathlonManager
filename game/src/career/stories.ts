// In most seasons something goes on with an athlete for weeks: a rhythm that is lost, a last try, a
// young one who pushes from below, a last winter. It comes in parts, each with a decision. What was
// decided adds up, and the end shows it.
import { chance, pickOne, shuffle } from "../core/rng.ts";
import { sortBy } from "../core/util.ts";
import { away, base, type Context, energy, form, type Found, type Member, moment, mood, option, perhaps } from "./moments.ts";
import { changeTrust } from "./memory.ts";
import { firstName } from "./names.ts";
import { isJunior } from "./squads.ts";
import type { Career, Consequence, Moment, Skill, Story, StoryKind } from "./types.ts";

const SHOOTING: Skill[] = ["prone", "stand"];
const by = (n: number): Consequence => ({ do: "story", by: n });
interface End { text: string; effects: Consequence[] }
interface Plot {
  title: string;
  /** Whom it could be about. */
  who: (ctx: Context) => Member[];
  other?: (ctx: Context, a: Member) => Member | undefined;
  parts: ((a: string, other: string, ctx: Context) => Found)[];
  /** If it went badly, all right, and well. */
  ends: (a: string, other: string, ctx: Context) => [End, End, End];
}
const racing = (ctx: Context) => ctx.fit.filter((a) => ["wc", "ibu"].includes(a.squad));
const everyone = (ctx: Context) => ctx.team.map((a) => a.fullName);
export const PLOTS: Record<StoryKind, Plot> = {
  rhythm: {
    title: "The lost rhythm",
    who: (ctx) => racing(ctx).filter((a) => a.age <= 32 && a.prone_form + a.stand_form < 1),
    parts: [
      (a) => moment(a, "I don't trust my rifle any more. Every shot feels like the first one of my life.",
        option("Back to paper targets", "Ten meters, no clock. Like when I was twelve.", form(a, -1, SHOOTING), energy(a, -6), by(1)),
        option("Shoot through it", "", perhaps(0.5, [form(a, 1.5, SHOOTING), by(1)], [mood(a, -6), by(-1)], "Two clean ones today. Maybe it was nothing.", "Four misses. Again."))),
      (a) => moment(a, "The others have stopped asking how it went. That's worse than the questions.",
        option("Tell them how it is", "", perhaps(0.65, [mood(a, 10), by(1)], [mood(a, -5), by(-1)], "Three of them have been through the same. Three!", "Now everybody is so careful around me.")),
        option("Work with me alone", "Just you, me and five targets.", form(a, 1, SHOOTING), energy(a, -14), by(1))),
      (a) => moment(a, "Something is different. Do I dare race this week, or do we wait?",
        option("Race", "", perhaps(0.55, [form(a, 2, SHOOTING), mood(a, 8), by(2)], [mood(a, -8), by(-1)], "I didn't think. I just shot.", "My finger froze on the third one.")),
        option("One more week", "Then I'll be sure.", away(a, 1), energy(a, 12), by(1))),
    ],
    ends: (a) => [
      { text: "I'll finish the winter. Then we have to start all over with my shooting.", effects: [base(a, -0.6, SHOOTING), mood(a, -10)] },
      { text: "It isn't gone. But I know how to live with it now.", effects: [base(a, 0.7, SHOOTING), mood(a, 6)] },
      { text: "Five shots, five hits. I had forgotten how that sounds. Thank you for not giving up on me.", effects: [base(a, 2, SHOOTING), mood(a, 16)] },
    ],
  },
  way_back: {
    title: "The way back",
    who: (ctx) => ctx.fit.filter((a) => ["ibu", "practice"].includes(a.squad) && a.age >= 27 && a.overall_rating >= 60),
    parts: [
      (a) => moment(a, "Everyone thinks I'm finished. I want one more real try. Are you with me?",
        option("I'm with you", "Then I'm getting up at five tomorrow.", mood(a, 10), energy(a, -8), by(1)),
        option("Show me first", "", perhaps(0.5, [form(a, 2), by(2)], [mood(a, -9), by(-1)], "I hoped you would say that.", "I should have known."))),
      (a) => moment(a, "There are fifteen winters in these knees. Do I train like the young ones, or like myself?",
        option("Like the young ones", "", perhaps(0.45, [base(a, 1, "ski"), energy(a, -14), by(2)], [form(a, -1.5, "ski"), energy(a, -24), by(-1)], "They asked me to slow down. Me!", "I couldn't get down the stairs this morning.")),
        option("Like yourself", "Less, but every session counts.", form(a, 0.8), energy(a, 8), by(1))),
      (a, _, ctx) => {
        const young = ctx.team.filter(isJunior).map((x) => x.fullName).filter((n) => n !== a);
        return moment(a, "I'm as good as I'll get this winter. I can feel it. What do we do with it?",
          option("Give it everything", "", perhaps(0.55, [form(a, 3), mood(a, 6), by(2)], [form(a, -1), energy(a, -18), by(-1)], "Nobody expected me there. Except you.", "I wanted it too much.")),
          option("Teach the others, too", "You should see them listen.", mood(a, 5), ...young.length ? [base(young, 0.4)] : [], by(1)));
      },
    ],
    ends: (a) => [
      { text: "I tried. Now I know, and that's better than wondering.", effects: [mood(a, -8), form(a, -1)] },
      { text: "It wasn't a fairy tale. But I belong here, and nobody doubts it any more.", effects: [base(a, 0.7), mood(a, 9)] },
      { text: "I'm back. And this time I know what it's worth.", effects: [base(a, 1.7), mood(a, 16)] },
    ],
  },
  newcomer: {
    title: "The next one",
    who: (ctx) => ctx.fit.filter((a) => a.squad !== "wc" && a.age <= 22 && !(a.fullName in ctx.st.unseen) && !!PLOTS.newcomer.other!(ctx, a)),
    other: (ctx, a) => sortBy(ctx.fit.filter((o) => o.gender === a.gender && ["wc", "ibu"].includes(o.squad) && o.age >= 26 && o.overall_rating > a.overall_rating), (o) => o.overall_rating)[0],
    parts: [
      (a, o) => moment(a, `I trained with ${firstName(o)} today. I was faster on every climb. When is it my turn?`,
        option("Train together every day", "I'll be the first one out there.", base(a, 0.5), energy([a, o], -8), mood(o, -5), by(1)),
        option("Your turn will come", "", perhaps(0.5, [form(a, 1.5), by(1)], [mood(a, -8), by(-1)], "Then I'll make it come sooner.", "That's what they always say.")), o),
      (a, o) => moment(o, `${firstName(a)} wants my place. And now I'm supposed to show them how to take it?`,
        option("Yes, show them", "All right. But I won't make it easy.", base(a, 0.7), mood(o, -6), by(1)),
        option("Then defend it", "Gladly.", form(o, 2.5), ...[perhaps(0.5, [form(a, 1.5), by(1)], [mood(a, -7), by(-1)], "Gladly. The kid isn't bad, though.", "Gladly. That was a lesson.")]), a),
      (a) => moment(a, "They call me the next big thing. The interviews, the messages. I can't sleep.",
        option("No more interviews", "Quiet. At last.", energy(a, 10), mood(a, -2), by(1)),
        option("Enjoy it", "", perhaps(0.5, [mood(a, 12), form(a, 1.5), by(2)], [form(a, -2), energy(a, -14), by(-1)], "They asked me to sign a baby!", "I read all of it. Every word."))),
    ],
    ends: (a, o) => [
      { text: "Maybe I'm not the next one. Maybe I'm just one of many.", effects: [mood(a, -12), form(a, -1.5)] },
      { text: "I still have a lot to learn. But now I know from whom.", effects: [base(a, 0.9), mood([a, o], 6)] },
      { text: `${firstName(o)} shook my hand today and said: now it's you. I nearly cried.`, effects: [base(a, 2.2), mood([a, o], 12)] },
    ],
  },
  last_winter: {
    title: "The last winter",
    who: (ctx) => racing(ctx).filter((a) => a.age >= 33 && ![...ctx.st.team_life.farewell, ...ctx.st.team_life.staying].includes(a.fullName)),
    parts: [
      (a, _, ctx) => moment(a, "I've decided. This is my last winter. Nobody knows yet, only you.",
        option("Tell the team", "They sang for me. Badly.", { do: "farewell", name: a }, mood(everyone(ctx), 4), by(1)),
        option("Keep it between us", "", { do: "farewell", name: a }, perhaps(0.55, [form(a, 1.8), by(1)], [mood(a, -7), by(-1)], "No fuss. Just racing.", "It got out. I wanted to tell them myself."))),
      (a) => moment(a, "Everybody wants a goodbye. Every venue, every evening, one more photo.",
        option("Give it to them", "", perhaps(0.5, [mood(a, 12), by(2)], [energy(a, -22), by(-1)], "They held up my very first bib.", "I've shaken a thousand hands. My arm hurts.")),
        option("Pick one evening", "One big one. Then I race.", energy(a, 6), form(a, 0.8), by(1))),
      (a, _, ctx) => {
        const young = ctx.team.filter(isJunior).map((x) => x.fullName);
        return moment(a, "I could spend these last weeks passing on what I know. Or be selfish, just once.",
          option("Be selfish", "", perhaps(0.55, [form(a, 3), mood(a, 6), by(2)], [form(a, -1), mood(a, -6), by(-1)], "One more time like when I was twenty.", "The legs don't care that it's the last time.")),
          option("Pass it on", "They'll be better than I was.", ...young.length ? [base(young, 0.5)] : [], mood(a, 5), by(1)));
      },
    ],
    ends: (a, _, ctx) => [
      { text: "I thought it would feel different. I'm just tired.", effects: [mood(a, -8)] },
      { text: "A good winter. Not a perfect one. That's all right.", effects: [mood(a, 8), mood(everyone(ctx), 3)] },
      { text: "That's how I wanted it to end. I'll never forget this winter, and neither will they.", effects: [form(a, 3), mood(everyone(ctx), 9)] },
    ],
  },
};
const FIRST = [1, 3], SOON = 0.3; // weeks in which one begins, and how likely it is in each of them
const GAP = [2, 2, 3];

const show = (s: Story, found: NonNullable<Found>): Moment => ({ id: `story_${s.kind}`, ...found, story: { title: PLOTS[s.kind].title, part: s.part + 1, of: PLOTS[s.kind].parts.length + 1 } });
/** The next part of a story, if there is one this week. `ctx` with everybody in it. */
export function nextPart(st: Career, ctx: Context): Moment | null {
  const life = st.team_life;
  if (life.story === undefined) {
    if (ctx.week < FIRST[0] || ctx.week > FIRST[1] || !chance(SOON)) return null;
    // What was told longest ago
    for (const kind of sortBy(shuffle(Object.keys(PLOTS) as StoryKind[]), (k) => st.moments_seen[`story_${k}`] ?? 0)) {
      const all = PLOTS[kind].who(ctx);
      if (!all.length) continue;
      const a = pickOne(all, all.map((x) => Math.max(1, x.overall_rating - 50))), other = PLOTS[kind].other?.(ctx, a);
      life.story = { kind, who: a.fullName, other: other?.fullName ?? "", part: 0, week: ctx.week, sum: 0 };
      st.moments_seen[`story_${kind}`] = st.season;
      break;
    }
  }
  const s = life.story;
  if (!s) return null;
  const plot = PLOTS[s.kind], there = (n: string) => !n || ctx.fit.some((a) => a.fullName === n);
  if (![s.who, s.other].every((n) => !n || ctx.team.some((a) => a.fullName === n))) { life.story = null; return null; }
  const last = ctx.left <= 0; // whatever is still open ends with the season
  if (ctx.week < s.week && !last) return null;
  if (s.part >= plot.parts.length || last) {
    // The end
    life.story = null;
    const how = s.sum <= 0 ? 0 : s.sum <= 3 ? 1 : 2, end = plot.ends(s.who, s.other, ctx)[how];
    changeTrust(st, s.who, [-10, 6, 18][how]);
    return { ...show(s, { who: s.who, other: null, text: end.text }), story: { title: plot.title, part: plot.parts.length + 1, of: plot.parts.length + 1 }, reply: end.text, did: end.effects };
  }
  // Nobody ill is asked anything: it waits
  if (!there(s.who) || !there(s.other)) return null;
  const found = plot.parts[s.part](s.who, s.other, ctx);
  if (!found) return null;
  const now = show(s, found);
  s.part++;
  s.week = ctx.week + pickOne(GAP);
  return now;
}
