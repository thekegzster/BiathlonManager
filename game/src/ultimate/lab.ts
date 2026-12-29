// The Lab: one athlete who doesn't race and gets better at one thing instead. They keep their
// contract and their wage, but don't take up a place in the squad.
import { sortBy } from "../core/util.ts";
import { baseOf, canUpgrade, cardOf, mine, MOST_UPGRADES, nextUpgrade, SKILLS, squadOf, upgradeCard, upgradesOf } from "./cards.ts";
import { SQUAD, WEEKENDS } from "./clubs.ts";
import type { League, Skill, Ultimate } from "./types.ts";

/** On the way to an upgrade every weekend: about what somebody earns who races for a decent club. */
const WORK: Record<League, number> = { ibu: 9, wc: 13.5 };

export function skillsOf(st: Ultimate, name: string): Record<Skill, number> {
  const a = cardOf(st, name);
  return { ski: a.ski_rating, prone: a.prone_rating, stand: a.stand_rating, speed: a.shoot_speed_rating };
}
export const weakest = (st: Ultimate, name: string): Skill => { const now = skillsOf(st, name); return sortBy([...SKILLS], (s) => now[s])[0]; };
const learned = (st: Ultimate, name: string) => upgradesOf(st.cards[name]) >= MOST_UPGRADES;
/** Weekends until the next upgrade; null when there is none left. */
export const weekendsLeft = (st: Ultimate, name: string): number | null => learned(st, name) ? null : Math.max(1, Math.ceil((nextUpgrade(st.cards[name]) - st.cards[name].xp) / WORK[mine(st).league]));

const people = (st: Ultimate, name: string) => baseOf(st, name).gender === "M" ? "men" : "women";
const teamOf = (st: Ultimate, name: string) => squadOf(st, st.me, baseOf(st, name).gender).length;
/** Nobody races and works in The Lab on the same weekend. */
const racing = (st: Ultimate) => st.weekend <= WEEKENDS && st.slot > 0 && "This weekend has started. Change it before the next one.";
const noRoom = (st: Ultimate, name: string) => teamOf(st, name) >= SQUAD.most && `No place for ${name} in the team: ${SQUAD.most} ${people(st, name)} at most`;
/** Why somebody can't go in, in place of whoever is there now; null when they can. */
export function cantEnter(st: Ultimate, name: string): string | null {
  const now = st.lab?.name, swap = !!now && baseOf(st, now).gender === baseOf(st, name).gender;
  if (st.cards[name].loan) return "On loan. Only your own athletes can go in.";
  if (learned(st, name)) return "Already has every upgrade there is";
  return racing(st) || (!swap && teamOf(st, name) <= SQUAD.least && `You need at least ${SQUAD.least} ${people(st, name)} to race`) || (!!now && !swap && noRoom(st, now)) || null;
}
export const cantLeave = (st: Ultimate): string | null => racing(st) || noRoom(st, st.lab!.name) || null;
export function enterLab(st: Ultimate, name: string): string | null {
  if (st.cards[name]?.club !== st.me || st.lab?.name === name) return null;
  const why = cantEnter(st, name);
  if (why) return why;
  st.lab = { name, skill: weakest(st, name) };
  st.offers = st.offers.filter((o) => !o.mine.includes(name));
  return null;
}
export function leaveLab(st: Ultimate): string | null {
  const why = st.lab ? cantLeave(st) : null;
  if (!why) delete st.lab;
  return why;
}
/** A weekend of work. Says who got better at what. */
export function workInLab(st: Ultimate): { name: string; skill: Skill; ups: number } | undefined {
  if (!st.lab) return undefined;
  const { name, skill } = st.lab, c = st.cards[name], before = upgradesOf(c);
  if (!learned(st, name)) c.xp += WORK[mine(st).league];
  while (canUpgrade(c)) upgradeCard(c, skill);
  return { name, skill, ups: upgradesOf(c) - before };
}
