// What the screens of an Ultimate Team have in common: which tab is open, and changing something.
import type { Ultimate } from "../../ultimate/types.ts";
import { checkMilestones } from "../../ultimate/goals.ts";
import { PACKS } from "../../ultimate/packs.ts";
import { round } from "../../core/util.ts";
import { app, notify, ultimate } from "../app.ts";
import { coins } from "../career/shared.ts";
import { type Html, html } from "../html.ts";
import { save } from "../saves.ts";
import { play } from "../sound.ts";

export type Tab = "Club" | "Squad" | "The Lab" | "Packs" | "Trades" | "Auction" | "League" | "History";
/** `meet`: the new team is on the screen for the first time. */
export const nav = { tab: "Club" as Tab, meet: false };
export function openTab(tab: Tab): void {
  nav.tab = tab;
  nav.meet = false;
  app.modal = null;
}
/** Goals that came true while something happened. */
export function settle(st: Ultimate, f: () => void): void {
  const before = new Set([...st.tasks, ...st.goals].filter((t) => t.done));
  f();
  const met = [...st.tasks, ...st.goals].filter((t) => t.done && !before.has(t)), fresh = checkMilestones(st);
  for (const t of [...met, ...fresh]) notify(html`${t.text} ${reward(t)}`, "message", 7);
  if (met.length + fresh.length) play("call");
}
export const reward = (g: { coins?: number; pack?: keyof typeof PACKS }): Html =>
  html`<span class="ult-reward">${!!g.coins && coins(g.coins, true)}${g.pack && html`<span class="ult-reward__pack is-${g.pack}">${PACKS[g.pack].label}</span>`}</span>`;
/** An action that changes the team and saves it. */
export const change = (f: (st: Ultimate, data: Record<string, string>) => void) => (data: Record<string, string>): void => {
  const st = ultimate();
  settle(st, () => f(st, data));
  save();
};
export const money = (n: number): Html => coins(round(n));
/** What came in or went out: with a plus or minus in front of the coin. */
export const flow = (n: number): Html => html`<b class="flow">${n > 0 ? "+" : n < 0 ? "\u2212" : ""}${coins(Math.abs(round(n)))}</b>`;
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const section = (title: string | Html, content: Html | Html[], style = ""): Html => html`<div class="hq-section ${style}"><h2>${title}</h2>${content}</div>`;
