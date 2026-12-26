// One sponsor a season. All of them pay something now and hope for two things; each one that is
// reached brings a bonus with the next budget. They are worth about the same, but some pay more now
// and some more later, and not every goal is as hard as the next. A sponsor who got something comes back.
import { pickOne, shuffle } from "../core/rng.ts";
import { without } from "../core/util.ts";
import { budgetLeft } from "./budget.ts";
import { bestPlaces, goalIdeas, pickGoal } from "./goals.ts";
import type { Season } from "./outlook.ts";
import type { Career, Goal, Sponsor } from "./types.ts";

/** None of them exists. */
export const BRANDS: Record<string, { what: string; color: string; ink?: string }> = {
  "Fjellbank": { what: "Bank", color: "#1d4d7a" }, "Kvikk Coffee": { what: "Coffee", color: "#6b3f22" }, "Alpenkrone": { what: "Cheese", color: "#e3b23c", ink: "#2b2410" }, "Berg & Sohn": { what: "Tools", color: "#c4472f" },
  "Polar Socks": { what: "Socks", color: "#3d8fa8" }, "Tundra Tea": { what: "Tea", color: "#3f7a52" }, "Skadi Skis": { what: "Skis", color: "#22262e" }, "Hirsch Bakery": { what: "Bakery", color: "#a8642a" },
  "Nordlicht": { what: "Lamps", color: "#4b3f8f" }, "Vinterfell Homes": { what: "Homes", color: "#54616f" }, "Bjorn Honey": { what: "Honey", color: "#d99a1c", ink: "#2b2008" }, "Glacier Water": { what: "Water", color: "#2f7fc1" },
  "Trolltunga Tours": { what: "Tours", color: "#7a2f4a" }, "Snowline Radio": { what: "Radio", color: "#b0305c" }, "Wolf Batteries": { what: "Batteries", color: "#2c2c34" }, "Lingon Jam": { what: "Jam", color: "#b3202f" },
};
/** What they pay now, and for each of the two goals: the bonus and how likely it is. All of them are worth about 4. */
const DEALS: { pay: number; goals: { bonus: number; aim: number }[] }[] = [
  { pay: 3, goals: [{ bonus: 1, aim: 0.45 }, { bonus: 2, aim: 0.3 }] }, { pay: 3, goals: [{ bonus: 1, aim: 0.5 }, { bonus: 3, aim: 0.2 }] },
  { pay: 2, goals: [{ bonus: 2, aim: 0.45 }, { bonus: 3, aim: 0.3 }] }, { pay: 2, goals: [{ bonus: 2, aim: 0.5 }, { bonus: 2, aim: 0.45 }] }, { pay: 2, goals: [{ bonus: 1, aim: 0.6 }, { bonus: 5, aim: 0.25 }] },
  { pay: 1, goals: [{ bonus: 3, aim: 0.5 }, { bonus: 4, aim: 0.35 }] }, { pay: 1, goals: [{ bonus: 2, aim: 0.6 }, { bonus: 5, aim: 0.33 }] },
];
const NEAR = [0.7, 1.35] as const; // how far from that a goal may be
const LOYAL = 1; // more from someone who got all they wanted
const OFFERS = 3;

export const sponsorName = (st: Career): string => st.sponsor?.brand ?? "";
/** "overall_M" and "overall_two" are much the same thing to hope for. */
const theme = (g: Goal) => g.topic.split("_")[0];

/** Three different deals, not all with the same money now. */
function drawDeals(): typeof DEALS {
  for (;;) {
    const deals = shuffle([...DEALS]).slice(0, OFFERS);
    if (new Set(deals.map((d) => d.pay)).size > 1) return deals;
  }
}
/** Three offers for the coming season; the one with the most money now is taken until the player chooses. */
export function findSponsors(st: Career, outlook: Season): void {
  const last = st.sponsor, happy = !!last?.done?.some(Boolean), names = shuffle(without(Object.keys(BRANDS), last?.brand ?? "")), used = (st.goals ?? []).map((g) => g.topic);
  const ideas = (aim: number) => {
    const { team, champs, home, other } = goalIdeas(st, outlook, [NEAR[0] * aim, NEAR[1] * aim], aim);
    return [...team, ...champs, ...home, ...other].filter((g) => g.from !== "Rivalry");
  };
  const offers = shuffle(drawDeals().map((deal, i): Sponsor => {
    const again = i === 0 && happy, brand = again ? last!.brand : names[i], goals: Goal[] = [];
    deal.goals.forEach(({ bonus, aim }) => {
      const fits = (g: Goal) => !goals.some((x) => (theme(x) === theme(g) && !g.topic.startsWith("best_")) || x.topic === g.topic || x.label === g.label);
      // Hardly anything fits the very smallest teams
      const few = () => {
        const all = bestPlaces(st, outlook, aim).filter(fits), fresh = all.filter((g) => !used.includes(g.topic));
        return pickOne(fresh.length ? fresh : all);
      };
      const goal = pickGoal(ideas(aim).filter(fits), used)[0] ?? few();
      if (!goal) return;
      used.push(goal.topic);
      goals.push({ ...goal, from: brand, pay: bonus });
    });
    return { brand, pay: deal.pay + (again && last!.done!.every(Boolean) ? LOYAL : 0), goals };
  }));
  if (st.offseason) st.offseason.sponsors = offers;
  st.sponsor = offers.reduce((a, b) => b.pay > a.pay ? b : a);
  st.money.income.Sponsor = st.sponsor.pay;
}
export const canChoose = (st: Career, s: Sponsor): boolean => budgetLeft(st) - (st.sponsor?.pay ?? 0) + s.pay >= 0;
export function chooseSponsor(st: Career, brand: string): void {
  const s = st.offseason?.sponsors.find((s) => s.brand === brand);
  if (!s || !canChoose(st, s)) return;
  st.sponsor = s;
  st.money.income.Sponsor = s.pay;
}
