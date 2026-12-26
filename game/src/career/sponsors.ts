// One sponsor a season. All of them pay something now and hope for two things; each one that is
// reached brings a bonus with the next budget. They are much alike in what they are worth, so the
// question is which two goals suit the team. A sponsor who got something comes back.
import { chance, pickOne, shuffle } from "../core/rng.ts";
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
/** Now, and for each of the two goals: one that is a little easier and one that is a little harder. */
const TERMS = [{ pay: 2, bonus: [2, 3] }, { pay: 3, bonus: [1, 2] }];
const AIMS = [{ aim: 0.45, limits: [0.33, 0.6] }, { aim: 0.3, limits: [0.18, 0.42] }] satisfies { aim: number; limits: [number, number] }[];
const LOYAL = 1; // more from someone who got all they wanted
const OFFERS = 3;

export const sponsorName = (st: Career): string => st.sponsor?.brand ?? "";
/** "overall_M" and "overall_two" are much the same thing to hope for. */
const theme = (g: Goal) => g.topic.split("_")[0];

/** Three offers for the coming season; the first is taken until the player chooses. */
export function findSponsors(st: Career, outlook: Season): void {
  const last = st.sponsor, happy = !!last?.done?.some(Boolean), names = shuffle(without(Object.keys(BRANDS), last?.brand ?? "")), used = (st.goals ?? []).map((g) => g.topic);
  const ideas = AIMS.map(({ aim, limits }) => {
    const { team, champs, home, other } = goalIdeas(st, outlook, limits, aim);
    return [...team, ...champs, ...home, ...other].filter((g) => g.from !== "Rivalry");
  });
  const offers = shuffle(Array.from({ length: OFFERS }, (_, i): Sponsor => {
    const again = i === 0 && happy, brand = again ? last!.brand : names[i], { pay, bonus } = TERMS[chance(0.5) ? 0 : 1], goals: Goal[] = [];
    AIMS.forEach(({ aim }, k) => {
      const fits = (g: Goal) => !goals.some((x) => (theme(x) === theme(g) && !g.topic.startsWith("best_")) || x.topic === g.topic || x.label === g.label);
      // Hardly anything fits the very smallest teams
      const few = () => {
        const all = bestPlaces(st, outlook, aim).filter(fits), fresh = all.filter((g) => !used.includes(g.topic));
        return pickOne(fresh.length ? fresh : all);
      };
      const goal = pickGoal(ideas[k].filter(fits), used)[0] ?? few();
      if (!goal) return;
      used.push(goal.topic);
      goals.push({ ...goal, from: brand, pay: bonus[k] });
    });
    return { brand, pay: pay + (again && last!.done!.every(Boolean) ? LOYAL : 0), goals };
  }));
  if (st.offseason) st.offseason.sponsors = offers;
  st.sponsor = offers[0];
  st.money.income.Sponsor = offers[0].pay;
}
export const canChoose = (st: Career, s: Sponsor): boolean => budgetLeft(st) - (st.sponsor?.pay ?? 0) + s.pay >= 0;
export function chooseSponsor(st: Career, brand: string): void {
  const s = st.offseason?.sponsors.find((s) => s.brand === brand);
  if (!s || !canChoose(st, s)) return;
  st.sponsor = s;
  st.money.income.Sponsor = s.pay;
}
