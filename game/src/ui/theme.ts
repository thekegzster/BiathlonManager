// Career mode in the colours of the player's nation: [main, accent, flag]. `main` fills the HQ
// header and buttons, `accent` marks the player's own team in text, and `flag` is a thin stripe.
// Accents stay clear of plain red, green and yellow, which mean something in the game.
import { realNation, round } from "../core/util.ts";
import { crest } from "./crest.ts";

const NATION_COLORS: Record<string, [string, string, string[]]> = {
  AND: ["#1b2f9c", "#a1b4fb", ["#10069f", "#fedd00", "#d50032"]],
  ARG: ["#2b74ad", "#93ccf2", ["#74acdf", "#ffffff", "#74acdf"]],
  ARM: ["#b3202c", "#ffc2ae", ["#d90012", "#0033a0", "#f2a800"]],
  AUS: ["#1b3a8c", "#9ab4fa", ["#012169", "#ffffff", "#e4002b"]],
  AUT: ["#c0202e", "#ffbab4", ["#ed2939", "#ffffff", "#ed2939"]],
  BEL: ["#a81f29", "#ffcf9e", ["#3a3a3a", "#fae042", "#ed2939"]],
  BIH: ["#1f3f9c", "#a1b9fb", ["#002f6c", "#fecb00"]],
  BRA: ["#0b7a3b", "#9cc3ff", ["#009739", "#fedd00", "#002776"]],
  BRT: ["#4a4f57", "#dfe5ec", ["#3a3a3a", "#ffffff"]],
  BUL: ["#0a7d5a", "#b5e3d2", ["#ffffff", "#00966e", "#d62612"]],
  CAN: ["#c0202e", "#ffbab4", ["#d80621", "#ffffff", "#d80621"]],
  CHI: ["#1c4aa0", "#a1bffc", ["#0039a6", "#ffffff", "#d52b1e"]],
  CHN: ["#bd181d", "#ffcaa8", ["#ee1c25", "#ffff00"]],
  CRO: ["#bd2230", "#adc7ff", ["#e2001a", "#ffffff", "#171796"]],
  CZE: ["#1c4f96", "#9fc6f5", ["#ffffff", "#d7141a", "#11457e"]],
  DEN: ["#b81e34", "#ffbac2", ["#c8102e", "#ffffff", "#c8102e"]],
  ESP: ["#ae1f29", "#ffd0a6", ["#aa151b", "#f1bf00", "#aa151b"]],
  EST: ["#1c6cb6", "#94cdfd", ["#0072ce", "#3a3a3a", "#ffffff"]],
  FIN: ["#1d4fa3", "#a9c8fc", ["#ffffff", "#003580", "#ffffff"]],
  FRA: ["#1f3f9e", "#a2b9fb", ["#0055a4", "#ffffff", "#ef4135"]],
  GBR: ["#1d3475", "#a8baee", ["#012169", "#ffffff", "#c8102e"]],
  GER: ["#a61c28", "#ffd9a8", ["#3a3a3a", "#dd0000", "#ffce00"]],
  GRE: ["#1c5fa8", "#9bc7f5", ["#0d5eaf", "#ffffff", "#0d5eaf"]],
  GRL: ["#bb2038", "#ffbcc5", ["#ffffff", "#c8102e"]],
  HUN: ["#9c2a3b", "#ffc0bd", ["#ce2939", "#ffffff", "#477050"]],
  ITA: ["#0d7a48", "#aadfc3", ["#008c45", "#ffffff", "#cd212a"]],
  JPN: ["#bb1a38", "#ffc3cc", ["#ffffff", "#bc002d", "#ffffff"]],
  KAZ: ["#0b7f96", "#96e0ec", ["#00afca", "#fec50c", "#00afca"]],
  KOR: ["#1d4b9e", "#a8c2f7", ["#cd2e3a", "#ffffff", "#0047a0"]],
  LAT: ["#8f2436", "#f2b8c1", ["#9e3039", "#ffffff", "#9e3039"]],
  LTU: ["#0b6b45", "#acdac5", ["#fdb913", "#006a44", "#c1272d"]],
  MAR: ["#b3232c", "#ffbcb3", ["#c1272d", "#006233", "#c1272d"]],
  MDA: ["#1f4fa8", "#a6c0ff", ["#0046ae", "#ffd200", "#cc092f"]],
  MEX: ["#0b6b4a", "#abdcc7", ["#006847", "#ffffff", "#ce1126"]],
  MGL: ["#1f5aa8", "#a3c5f7", ["#c4272f", "#015197", "#c4272f"]],
  MKD: ["#bd1e27", "#ffd0a6", ["#d20000", "#ffe600", "#d20000"]],
  NED: ["#bd4b12", "#ffc4a0", ["#ae1c28", "#ffffff", "#21468b"]],
  NOR: ["#b01e33", "#adc6ff", ["#ba0c2f", "#ffffff", "#00205b"]],
  POL: ["#ba1d3a", "#ffc0cb", ["#ffffff", "#dc143c"]],
  ROU: ["#1d3f94", "#a6bbf5", ["#002b7f", "#fcd116", "#ce1126"]],
  SLO: ["#1a5bb0", "#a0c9f8", ["#ffffff", "#005da4", "#ed1c24"]],
  SRB: ["#1d4583", "#a8c4ee", ["#c6363c", "#0c4076", "#ffffff"]],
  SUI: ["#ba1f24", "#ffbeb7", ["#d52b1e", "#ffffff", "#d52b1e"]],
  SVK: ["#1a53a0", "#a3c4f6", ["#ffffff", "#0b4ea2", "#ee1c25"]],
  SWE: ["#14609e", "#94cdf5", ["#006aa7", "#fecc00", "#006aa7"]],
  THA: ["#2b3a83", "#b4bcf0", ["#a51931", "#ffffff", "#2d2a4a"]],
  TUR: ["#b8101c", "#ffc1b9", ["#e30a17", "#ffffff"]],
  UKR: ["#1560b5", "#94c6ff", ["#0057b7", "#ffd700"]],
  USA: ["#26408f", "#a9bbf5", ["#b22234", "#ffffff", "#3c3b6e"]],
  UZB: ["#0b7a98", "#94dcef", ["#0099b5", "#ffffff", "#1eb53a"]],
};

const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
/** `share` of colour `a` in `b`. */
function mix(a: string, b: string, share: number): string {
  const base = channels(b);
  return "#" + channels(a).map((x, i) => Math.round(x * share + base[i] * (1 - share)).toString(16).padStart(2, "0")).join("");
}

// Made-up clubs take the place of a nation in the Ultimate Team: a crest for a flag
interface Colored {
  code: string;
  colors: [string, string];
  symbol: string;
}
const clubs = new Map<string, { crest: string; colors: string[]; main: string; accent: string }>();
const light = (color: string) => { const [r, g, b] = channels(color); return (0.3 * r + 0.59 * g + 0.11 * b) / 255; };
export function useClubs(all: Colored[]): void {
  clubs.clear();
  for (const c of all) {
    // Buttons with white text need a dark enough colour that still stands out from the page, text a light one
    const strong = c.colors.find((x) => light(x) < 0.62 && light(x) > 0.1) ?? c.colors[0], main = light(strong) > 0.42 ? mix(strong, "#000000", 0.42 / light(strong)) : light(strong) < 0.2 ? mix(strong, "#ffffff", 0.78) : strong;
    clubs.set(c.code, { crest: `data:image/svg+xml,${encodeURIComponent(crest(c))}`, colors: c.colors, main, accent: mix(strong, "#ffffff", 0.42) });
  }
}

/** CSS variables for a nation or a club; none keeps the usual look. */
export function nationTheme(nation: string): Record<string, string> {
  const club = clubs.get(nation);
  if (!NATION_COLORS[nation] && !club) return {};
  const [main, accent, flag] = club ? [club.main, club.accent, club.colors] : NATION_COLORS[nation], tint = (base: string, share: number) => mix(main, base, share), edge = (i: number) => round(100 * i / flag.length, 1);
  return {
    "--accent": accent, "--accent-dark": main, "--nation": tint("#0b0f18", 0.62),
    "--nation-stripe": `linear-gradient(90deg, ${flag.map((c, i) => `${c} ${edge(i)}% ${edge(i + 1)}%`).join(", ")})`,
    // The dark surfaces take on a hint of it
    "--bg-darkest": tint("#07090d", 0.03), "--bg-dark": tint("#0d1017", 0.06), "--bg-card": tint("#11151d", 0.07), "--bg-panel": tint("#161a23", 0.09),
    "--bg-hover": tint("#1c212b", 0.13), "--bg-active": tint("#1c212b", 0.26), "--border": tint("#2a303b", 0.12), "--border-light": tint("#3a414e", 0.14),
  };
}
export const flagFile = (nation: string): string => clubs.get(nation)?.crest ?? `CountryFlags/${realNation(nation)}.png`;
/** The colours of a flag, for race suits. */
export const flagColors = (nation: string): string[] => clubs.get(nation)?.colors ?? NATION_COLORS[realNation(nation)]?.[2] ?? ["#7d8a9c", "#ffffff"];
