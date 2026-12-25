// The wax cabin. The wax tech prepares the skis: some days they run, some days they don't, and
// fresh snow is a craft of its own. It is worth seconds, not minutes.
import type { Gender } from "../core/types.ts";
import { normal, pickOne } from "../core/rng.ts";
import { sortBy, unique } from "../core/util.ts";
import { AVERAGE_LEVEL, teamLevels } from "./budget.ts";
import { raceKey, raceWeather } from "./calendar.ts";
import { atLevel, skillLevel } from "./staff.ts";
import type { Career, RaceInfo } from "./types.ts";

const SPEED_PER_LEVEL = 0.0016; // share of ski speed
const GOOD_AND_BAD_DAYS = [1.3, 1.1, 0.8, 0.5, 0.3]; // levels up or down, by consistency
const SKI_DAYS = 12; // that are remembered

/** How much faster or slower each nation's skis are in this race, as a share of ski speed. */
export function prepareSkis(st: Career, info: RaceInfo): Map<string, number> {
  const tech = st.staff.wax, snow = raceWeather(st, info)?.snow.some((s) => s > 0) ?? false;
  const skis = new Map(unique(st.world.athletes.map((a) => a.nation)).map((nation) => {
    const own = nation === st.nation, level = own ? skillLevel(tech, "glide") * (snow ? 0.35 : 1) + (snow ? 0.65 * skillLevel(tech, "fresh") : 0) : teamLevels(st, nation).wax;
    return [nation, SPEED_PER_LEVEL * (level - AVERAGE_LEVEL + normal(0, own ? atLevel(GOOD_AND_BAD_DAYS, skillLevel(tech, "steady")) : 0.8))] as const;
  }));
  // Only the nations with a real team count for the ranking
  const ranked = sortBy([...skis].filter(([n]) => n === st.nation || st.world.nations.some((x) => x.nat === n && x.wc_spots > 0)), ([, x]) => -x);
  st.skis.today = { key: raceKey(info), place: 1 + ranked.findIndex(([n]) => n === st.nation), of: ranked.length };
  return skis;
}
/** After a race with the player's team. */
export function noteSkis(st: Career, info: RaceInfo, raced: boolean): void {
  const { today } = st.skis;
  if (raced && today?.key === raceKey(info)) st.skis.past = [today, ...st.skis.past.filter((d) => d.key !== today.key)].slice(0, SKI_DAYS);
  st.skis.today = null;
}

// ---- Names -------------------------------------------------------------------

// They all sound a little like the job
const NAMES: Record<string, { M: string[]; W: string[]; often: number }> = {
  NOR: { often: 6, M: ["Olaf Klisterud", "Torstein Glidahl", "Halvard Smorevik", "Sverre Skisaale", "Birger Voksrud", "Gunnar Parafjell", "Knut Rillestad", "Oddvar Tjaerevik"], W: ["Solveig Blankski", "Ragnhild Korkeland"] },
  SWE: { often: 5, M: ["Sven Paraffinsson", "Bertil Glidlund", "Gosta Vallaberg", "Torbjorn Klisterstrom", "Hasse Skrapman", "Ingvar Valladin"], W: ["Greta Glanslund", "Ulla Borstberg"] },
  FIN: { often: 5, M: ["Jukka Luistonen", "Pekka Voitelainen", "Reijo Tervanen", "Veikko Suksila", "Seppo Pitolainen", "Kalevi Harjanen"], W: ["Aino Liukkonen-Voide", "Helmi Tervakoski"] },
  GER: { often: 3, M: ["Hans Wachsmann", "Uwe Gleitmeier", "Detlef Buegeleis", "Rudi Schabinger", "Ernst Klisterhuber"], W: ["Heidi Buerstenbinder"] },
  AUT: { often: 3, M: ["Sepp Gleitner", "Alois Wachsleitner", "Franz Brettlmoser", "Toni Spurhofer"], W: ["Resi Wachsenegger"] },
  ITA: { often: 2, M: ["Beppe Sciolini", "Gino Scivoletti", "Aldo Paraffini"], W: ["Carla Lisciotti"] },
  FRA: { often: 2, M: ["Gaston Fartier", "Marcel Glissard", "Yves Lafarte"], W: ["Odile Raclette"] },
  SUI: { often: 1, M: ["Ueli Wachsli", "Reto Gleitiger"], W: ["Vreni Skischmid"] },
  CZE: { often: 2, M: ["Bohumil Voskar", "Zdenek Klouzal", "Jarda Skluzavka"], W: ["Vlasta Parafinova"] },
  SLO: { often: 1, M: ["Janez Drsnik", "Lojze Mazalnik"], W: ["Metka Voskovec"] },
  SVK: { often: 1, M: ["Jozo Klzak", "Milan Voskovic"], W: [] },
  POL: { often: 1, M: ["Zbyszek Smarowski", "Wojtek Poslizg"], W: ["Halina Parafinska"] },
  EST: { often: 1, M: ["Tonu Libisemaa", "Urmas Maardepuu"], W: [] },
  USA: { often: 1, M: ["Chip Scraper", "Hank Waxford", "Buck Glidewell"], W: ["Dolly Wickwax"] },
  CAN: { often: 1, M: ["Gord Slickerman", "Doug Klisterson"], W: [] },
  UKR: { often: 1, M: ["Taras Voskovenko", "Mykola Lyzhvar"], W: [] },
};
export function waxName(home: string, taken: ReadonlySet<string>): { name: string; nation: string; gender: Gender } {
  const all = Object.entries(NAMES).flatMap(([nation, n]) => (["M", "W"] as const).flatMap((gender) => n[gender].filter((name) => !taken.has(name)).map((name) => ({ name, nation, gender, often: n.often * (nation === home ? 3 : 1) / (n.M.length + n.W.length) }))));
  const found = pickOne(all, all.map((x) => x.often));
  return { name: found.name, nation: found.nation, gender: found.gender };
}
const NORDIC = ["NOR", "SWE", "FIN"];
export const waxNation = (name: string): string => Object.keys(NAMES).find((n) => NAMES[n].M.includes(name) || NAMES[n].W.includes(name)) ?? "NOR";
export const isNordic = (nation: string): boolean => NORDIC.includes(nation);
