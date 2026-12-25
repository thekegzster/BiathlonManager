// One sponsor a season. The player chooses between safe money and more of it for a target that has
// to be reached; the bonus comes with the next budget. A sponsor who got what they wanted comes
// back with a better offer.
import { pickOne, shuffle } from "../core/rng.ts";
import { without } from "../core/util.ts";
import { budgetLeft, SPONSOR_PAY } from "./budget.ts";
import { bestPlaces, goalIdeas, pickGoal } from "./goals.ts";
import type { Season } from "./outlook.ts";
import type { Career, Sponsor } from "./types.ts";

/** None of them exists. */
export const BRANDS: Record<string, { what: string; color: string; ink?: string }> = {
  "Fjellbank": { what: "Bank", color: "#1d4d7a" }, "Kvikk Coffee": { what: "Coffee", color: "#6b3f22" }, "Alpenkrone": { what: "Cheese", color: "#e3b23c", ink: "#2b2410" }, "Berg & Sohn": { what: "Tools", color: "#c4472f" },
  "Polar Socks": { what: "Socks", color: "#3d8fa8" }, "Tundra Tea": { what: "Tea", color: "#3f7a52" }, "Skadi Skis": { what: "Skis", color: "#22262e" }, "Hirsch Bakery": { what: "Bakery", color: "#a8642a" },
  "Nordlicht": { what: "Lamps", color: "#4b3f8f" }, "Vinterfell Homes": { what: "Homes", color: "#54616f" }, "Bjorn Honey": { what: "Honey", color: "#d99a1c", ink: "#2b2008" }, "Glacier Water": { what: "Water", color: "#2f7fc1" },
  "Trolltunga Tours": { what: "Tours", color: "#7a2f4a" }, "Snowline Radio": { what: "Radio", color: "#b0305c" }, "Wolf Batteries": { what: "Batteries", color: "#2c2c34" }, "Lingon Jam": { what: "Jam", color: "#b3202f" },
};
/** `aim`: chance to reach the target. */
const DEALS = { target: { pay: 2, bonus: 4, aim: 0.45, limits: [0.33, 0.6] }, bold: { pay: 1, bonus: 9, aim: 0.22, limits: [0.1, 0.32] } } as const;
const LOYAL = 1; // more from someone who is happy

export const sponsorName = (st: Career): string => st.sponsor?.brand ?? "";

/** Three offers for the coming season; the safe one is taken until the player chooses. */
export function findSponsors(st: Career, outlook: Season): void {
  const last = st.sponsor, happy = last && (last.done || last.kind === "safe") ? last : null, names = shuffle(without(Object.keys(BRANDS), last?.brand ?? "")), used = (st.goals ?? []).map((g) => g.topic);
  const offers = (["safe", "target", "bold"] as const).map((kind, i): Sponsor => {
    const brand = happy?.kind === kind ? happy.brand : names[i], more = happy?.kind === kind && happy.done ? LOYAL : 0;
    if (kind === "safe") return { brand, kind, pay: SPONSOR_PAY, bonus: 0, goal: null };
    const { pay, bonus, aim, limits } = DEALS[kind], ideas = goalIdeas(st, outlook, [...limits], aim), all = [...ideas.team, ...ideas.champs, ...ideas.home, ...ideas.other].filter((g) => g.from !== "Rivalry");
    const goal = pickGoal(all, used)[0] ?? pickOne(bestPlaces(st, outlook, aim));
    used.push(goal?.topic ?? "");
    return { brand, kind, pay: pay + more, bonus, goal: goal ? { ...goal, from: brand, pay: bonus } : null };
  });
  // Nothing fits the very smallest teams
  const found = offers.filter((o) => o.kind === "safe" || o.goal);
  if (st.offseason) st.offseason.sponsors = found;
  st.sponsor = found[0];
  st.money.income.Sponsor = found[0].pay;
}
export const canChoose = (st: Career, s: Sponsor): boolean => budgetLeft(st) - (st.sponsor?.pay ?? 0) + s.pay >= 0;
export function chooseSponsor(st: Career, brand: string): void {
  const s = st.offseason?.sponsors.find((s) => s.brand === brand);
  if (!s || !canChoose(st, s)) return;
  st.sponsor = s;
  st.money.income.Sponsor = s.pay;
}
