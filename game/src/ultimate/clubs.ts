// The clubs of the Ultimate league: all made up, each with a home, a boss and a way of doing business.
import type { League, Style } from "./types.ts";

export const WEEKENDS = 6;
/** After this weekend, the last of the groups, no more trades until the summer. */
export const DEADLINE = 3;
export const LEAGUES: Record<League, string> = { wc: "World Cup", ibu: "IBU Cup" };
export const CLUBS_PER_LEAGUE = 12;
export const MOVES = 2; // clubs that go up and down
/** The most a club may pay in wages every weekend. */
export const WAGE_LIMIT: Record<League, number> = { ibu: 1200, wc: 3600 };
export const SQUAD = { least: 4, most: 6 }; // of each gender

export const STYLES: Record<Style, { label: string; about: string }> = {
  spender: { label: "Big spenders", about: "Want stars, and pay for them" },
  young: { label: "Young talents", about: "Love anyone under 24" },
  bargain: { label: "Bargain hunters", about: "Never pay the full price" },
  loyal: { label: "Home-grown", about: "Prefer their countrymen" },
  steady: { label: "Steady hands", about: "Fair, and hard to impress" },
};
type Made = [string, string, string, string, string, string, string, Style, string];
// Name, code, colours, symbol, home, country, style, boss; the strongest first
export const RIVAL_CLUBS: Made[] = [
  ["Fjord Kings", "FJK", "#b3162b", "#f3e9d2", "crown", "OSL", "NOR", "spender", "Magnus Thorsrud"],
  ["Alpine Eagles", "ALP", "#1d3f8f", "#ffffff", "peak", "LGB", "FRA", "spender", "Camille Roussel"],
  ["Iron Wolves", "IRW", "#2b2f36", "#e8b321", "bolt", "OBE", "GER", "steady", "Jochen Adler"],
  ["Northern Crown", "NCR", "#0f5fa8", "#ffd33d", "star", "OST", "SWE", "loyal", "Elin Sandgren"],
  ["Bavarian Bullseyes", "BBE", "#2f8ec9", "#ffffff", "target", "RUH", "GER", "steady", "Rosi Hartinger"],
  ["Dolomite Falcons", "DOF", "#0e7a4b", "#ffffff", "arrow", "ANT", "ITA", "young", "Matteo Ferraris"],
  ["Moravian Lions", "MOL", "#8e1f2f", "#ffc64a", "flame", "NMS", "CZE", "loyal", "Radek Sobotka"],
  ["Sauna Brothers", "SBR", "#ffffff", "#1b4f9c", "wave", "KON", "FIN", "bargain", "Pekka Rautio"],
  ["Tyrol Thunder", "TYT", "#d8372b", "#1c1c1f", "bolt", "HOC", "AUT", "bargain", "Franz Oberlechner"],
  ["Julian Bears", "JUB", "#2f5d3a", "#d9e6c8", "pine", "POK", "SLO", "young", "Nejc Kobal"],
  ["Rocky Mountain Rifles", "RMR", "#7a2f1b", "#f1d9a8", "peak", "CAN", "CAN", "spender", "Dale Whitaker"],
  ["Edelweiss Racing", "EDW", "#f2f2ea", "#b32a3a", "flake", "LEN", "SUI", "steady", "Urs Ammann"],
  ["Wasatch Outlaws", "WOL", "#c9581e", "#202225", "star", "SOL", "USA", "bargain", "Hank Delgado"],
  ["Baltic Amber", "BAM", "#d98a16", "#3a2208", "flame", "MAD", "LAT", "young", "Ilze Krastina"],
  ["Polar Owls", "POW", "#253a5e", "#cfe6f7", "moon", "IDR", "SWE", "steady", "Birgitta Holm"],
  ["Tatra Goats", "TGO", "#3f6f8f", "#f5f2e8", "peak", "BRZO", "SVK", "loyal", "Juraj Kollar"],
  ["Silver Spruce", "SSP", "#5f7f78", "#eef4f1", "pine", "OTE", "EST", "bargain", "Tarmo Kask"],
  ["Hanok Tigers", "HTI", "#e0701a", "#1b1d22", "flame", "PYE", "KOR", "young", "Min-jae Seo"],
  ["Frost Giants", "FRG", "#1f7f95", "#e6fbff", "flake", "SJU", "NOR", "loyal", "Gunnar Brekke"],
  ["Glacier Foxes", "GFX", "#c84a2a", "#f7ead9", "arrow", "GOM", "SUI", "young", "Nina Zurbriggen"],
  ["Black Forest Owls", "BFO", "#23412f", "#c7b06a", "moon", "ARB", "GER", "bargain", "Uwe Dornhalter"],
  ["Lake Effect", "LKE", "#3b3f9a", "#a9d8ff", "wave", "LKP", "USA", "steady", "Marcy Kowalczyk"],
  ["Silesian Storm", "SIS", "#9a1f45", "#f4e3ea", "bolt", "JAK", "POL", "loyal", "Zofia Wrona"],
];
export const SYMBOLS = ["target", "peak", "pine", "flake", "star", "bolt", "crown", "flame", "moon", "wave", "arrow"];
export const COLORS = ["#b3162b", "#d8372b", "#e0701a", "#e8b321", "#2f8f4e", "#0e7a6b", "#2f8ec9", "#1d3f8f", "#5a3fa0", "#a83279", "#2b2f36", "#f2f2ea"];
export const cleanCode = (text: string): string => text.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);
/** A first try at the three letters for a name. */
export function codeFor(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z ]/g, "").split(" ").filter(Boolean), [a = "", b = "", c = ""] = words;
  return (c ? a[0] + b[0] + c[0] : b ? a.slice(0, 2) + b[0] : a.slice(0, 3)).slice(0, 3);
}
