// Athletes who have stopped, for the cards of an Ultimate Team. Those in the record book are
// ranked by what they won and scored a season; the others never got into it. The ratings are
// estimates: nobody measured them on today's scale.
import { athletes as real } from "../core/data.ts";
import type { Athlete, Gender } from "../core/types.ts";
import { hash, interpolate, sortBy } from "../core/util.ts";
import realBook from "../../data/book.json" with { type: "json" };
import { shiftRatings } from "../career/scouting.ts";
import type { BookLine } from "../career/types.ts";

export interface Past {
  /** Seasons in the World Cup; the book begins with 2005, so that can mean earlier. */
  first?: number;
  last?: number;
  legend: boolean;
}
type Skills = [ski: number, prone: number, stand: number, speed: number];

/** One of each, hard to get. */
const LEGENDS: Record<string, Skills> = {
  "Johannes Thingnes Boe": [99, 90, 92, 93], "Martin Fourcade": [97, 96, 96, 90], "Ole Einar Bjoerndalen": [98, 90, 90, 92], "Emil Hegle Svendsen": [96, 92, 90, 90], "Raphael Poiree": [94, 94, 93, 88], "Tarjei Boe": [95, 93, 91, 86],
  "Magdalena Neuner": [99, 84, 74, 84], "Darya Domracheva": [97, 90, 87, 82], "Kaisa Makarainen": [98, 86, 83, 82], "Laura Dahlmeier": [95, 97, 96, 88], "Tora Berger": [95, 96, 92, 88], "Marte Olsbu Roeiseland": [96, 94, 91, 87],
};
/** Who was known for what. The others are rated evenly, give or take. */
const KNOWN_FOR: Record<string, Partial<Record<"ski" | "shoot" | "speed", number>>> = {
  "Lars Berger": { ski: 12, shoot: -16 }, "Bjoern Ferry": { ski: 3, shoot: -4 }, "Dominik Landertinger": { ski: 3, shoot: -4 }, "Denise Herrmann-Wick": { ski: 7, shoot: -12 }, "Tiril Eckhoff": { ski: 5, shoot: -8 }, "Miriam Goessner": { ski: 10, shoot: -20 }, "Stina Nilsson": { ski: 9, shoot: -18 }, "Julian Eberhard": { ski: 6, shoot: -12, speed: 4 },
  "Erik Lesser": { ski: -5, shoot: 9, speed: 8 }, "Michal Slesingr": { ski: -3, shoot: 7, speed: 6 }, "Benjamin Weger": { ski: -2, shoot: 5 }, "Simon Fourcade": { ski: -2, shoot: 5 }, "Andrea Henkel": { ski: 0, shoot: 5 }, "Vita Semerenko": { ski: -3, shoot: 7 }, "Susan Dunklee": { ski: 5, shoot: -9 }, "Evi Sachenbacher-Stehle": { ski: 6, shoot: -8 },
  "Halvard Hanevold": { ski: -2, shoot: 5 }, "Lowell Bailey": { ski: -4, shoot: 8 }, "Paavo Puurunen": { ski: -3, shoot: 6 }, "Nadezhda Skardino": { ski: -7, shoot: 14 }, "Helena Ekholm": { ski: -1, shoot: 5 }, "Benedikt Doll": { ski: 4, shoot: -5 }, "Frode Andresen": { ski: 8, shoot: -14 }, "Simon Desthieux": { ski: 1, shoot: 2 },
};
// Regulars of the World Cup and the IBU Cup without a place in the record book, about as good as they were
const OTHERS: Record<string, string> = {
  "AUS M": "Alexei Almoukov 52, Cameron Morton 46", "AUS W": "Lucy Glanville 45",
  "AUT M": "Lorenz Waeger 64",
  "BIH W": "Tanja Karisik 46",
  "BUL M": "Miroslav Kenanov 56, Dimitar Gerdzhikov 60, Anton Sinapov 60", "BUL W": "Emilia Yordanova 62, Desislava Stoyanova 57, Nina Klenovska 60",
  "CAN M": "Robin Clegg 62, David Leoni 60, Macx Davies 66, Marc-Andre Bedard 64", "CAN W": "Megan Imrie 66, Sarah Beaudry 63, Sandra Keith 59, Audrey Vaillancourt 61, Megan Bankes 63",
  "CHN W": "Jialin Tang 66, Zhaohan Zhang 62",
  "CZE M": "Tomas Vojik 60", "CZE W": "Veronika Zvaricova 58",
  "ESP M": "Victor Lobo Escolar 53",
  "EST M": "Daniil Steptsenko 62, Priit Viks 60, Dimitri Borovik 62, Janno Prants 58, Martten Kaldvee 57", "EST W": "Grete Gaim 57, Meril Beilmann 60, Daria Yurlova 62, Kristel Viigipuu 55",
  "FIN M": "Timo Antila 63, Ahti Toivanen 62, Jarkko Kauppinen 63", "FIN W": "Sanna Markkanen 63, Laura Toivanen 62",
  "GBR M": "Lee-Steve Jackson 53, Jason Sklenar 47, Michael Dixon 58", "GBR W": "Amanda Lightfoot 53, Fay Potton 45",
  "GRE M": "Athanassios Tsakiris 48", "GRE W": "Panagiota Tsakiri 46",
  "GRL M": "Oeystein Slettemark 52",
  "ITA M": "Nicola Romanin 60, Pietro Dutto 61",
  "JPN M": "Hidenori Isa 60, Junji Nagai 53", "JPN W": "Rina Mitsuhashi 55, Yurie Tanaka 57, Sari Furuya 57, Megumi Izumi 54, Tamami Tanaka 58",
  "KAZ M": "Alexandr Chervyakov 60, Dias Keneshev 54, Sergey Naumik 58, Maxim Braun 57, Roman Yeremin 61", "KAZ W": "Olga Poltoranina 60, Alina Raikova 60, Darya Klimina 58, Anna Kistanova 59, Darya Usanova 57",
  "KOR W": "Ji-Hee Mun 52",
  "LAT M": "Edgars Piksons 60, Kristaps Libietis 56", "LAT W": "Zanna Juskane 56, Gerda Krumina 52",
  "LTU M": "Aleksejs Novoselskis 53", "LTU W": "Gabriele Lescinskaite 55",
  "MDA M": "Victor Pinzaru 52",
  "NED M": "Herbert Cool 47",
  "POL M": "Lukasz Szczurek 59, Krzysztof Plywaczyk 58, Adam Kwak 54, Wieslaw Ziemianin 63, Mateusz Janik 58", "POL W": "Paulina Bobak 58, Karolina Piton 58, Katarzyna Leja 53",
  "ROU M": "Roland Gerbacea 52", "ROU W": "Dana Plotogea 58, Mihaela Purdea 53, Reka Ferencz 50, Luminita Piscoran 56",
  "SLO M": "Peter Dokl 62, Vasja Rupnik 59, Lenart Oblak 54, Mitja Drinovec 58, Rok Trsan 55", "SLO W": "Urska Poje 58, Lili Drcar 53, Anja Erzen 57",
  "SRB M": "Milanko Petrovic 56, Damir Rastic 53",
  "SUI M": "Claudio Boeckli 61, Jeremy Finello 67, Gaspard Cuenot 58", "SUI W": "Patricia Jost 62, Irene Cadurisch 64",
  "SVK M": "Marek Matiasko 68, Dusan Simocko 57, Miroslav Matiasko 56, Tomas Hasilla 61", "SVK W": "Terezia Poliakova 57, Lubomira Kalinova 53",
  "SWE M": "Tobias Arwidson 70, Ted Armgren 67, Christofer Eriksson 66", "SWE W": "Ingela Andersson 67, Emma Nilsson 66, Chardine Sloof 63",
  "UKR M": "Dmytro Rusinov 62, Oleg Berezhnoy 63, Vitaliy Kilchytskyy 65", "UKR W": "Nadiia Bielkina 65, Inna Suprun 66",
  "USA M": "Russell Currier 67, Brian Olsen 56, Wynn Roberts 55, Alex Howe 54", "USA W": "Annelies Cook 68, Lanny Barnes 63, Tracy Barnes 61, Haley Johnson 61, Emily Dreissigacker 65, Laura Spector 58, Rachel Steer 65, Denise Teela 53, Maddie Phaneuf 62",
};
/** From their place among all in the book to a rating: a few stars, many who were good, some just in the points. */
const BOOK = { place: [0, 0.03, 0.1, 0.25, 0.5, 0.75, 1], rating: [96, 94, 90, 84.5, 78, 72, 65] };
/** What a season of theirs was worth: points, podiums and wins, fitted to athletes whose ratings are known. */
const worth = (b: BookLine): number => { const n = b.last - b.first + 1; return 5.2 * Math.log1p(b.points / n) + 1.8 * Math.sqrt(b.podiums / n) + 0.4 * Math.log1p(b.points); };

const past = new Map<string, Past>(), who = new Map<string, Athlete>(), here = new Set(real.map((a) => a.fullName));
/** Somebody real of about that strength lends the rhythm of their shots. */
function add(fullName: string, nation: string, gender: Gender, rating: number, about: Past, exact?: Skills): void {
  if (here.has(fullName) || who.has(fullName)) return;
  const own = (what: string) => 2 * hash(`${fullName} ${what}`) - 1, near = sortBy(real.filter((a) => a.gender === gender), (a) => Math.abs(a.overall_rating - rating) + Math.abs(a.ski_rating - a.shoot_accuracy_rating) / 6).slice(0, 8), from = near[Math.floor(hash(fullName) * near.length)];
  const base = { ...from, fullName, nation, age: null } as Parameters<typeof shiftRatings>[0], known = KNOWN_FOR[fullName] ?? {}, lean = 4 * own("lean");
  const to: Skills = exact ?? [rating + (known.ski ?? lean * 0.5), rating + (known.shoot ?? -lean) + 2 * own("prone"), rating + (known.shoot ?? -lean) - 2 * own("prone"), Math.min(97, rating - 2 + (known.speed ?? 8 * own("speed")))];
  const by = (off: number): Athlete => shiftRatings(base, { ski: to[0] + off - from.ski_rating, prone: to[1] + off - from.prone_rating, stand: to[2] + off - from.stand_rating }, to[3] - from.shoot_speed_rating) as Athlete;
  // As good overall as their rating says, whatever their sides are
  let a = by(0);
  if (!exact) for (let i = 0, off = 0; i < 3; i++) a = by(off += rating - a.overall_rating);
  who.set(fullName, exact ? { ...a, overall_rating: rating } : a);
  past.set(fullName, about);
}
const RATED: Record<string, number> = { "Johannes Thingnes Boe": 99, "Martin Fourcade": 99, "Ole Einar Bjoerndalen": 98, "Magdalena Neuner": 98, "Darya Domracheva": 98, "Laura Dahlmeier": 98, "Tora Berger": 98 };
for (const g of ["M", "W"] as Gender[]) {
  const book = sortBy((realBook as BookLine[]).filter((b) => b.gender === g && !here.has(b.fullName)), (b) => -worth(b));
  book.forEach((b, i) => {
    const legend = LEGENDS[b.fullName];
    add(b.fullName, b.nation, g, legend ? RATED[b.fullName] ?? 97 : interpolate(BOOK.place, BOOK.rating, i / (book.length - 1)), { first: b.first, last: b.last, legend: !!legend }, legend);
  });
}
for (const [key, list] of Object.entries(OTHERS)) {
  const [nation, g] = key.split(" ");
  for (const x of list.split(", ")) { const cut = x.lastIndexOf(" "); add(x.slice(0, cut), nation, g as Gender, +x.slice(cut + 1), { legend: false }); }
}

export const retired: readonly Athlete[] = [...who.values()];
export const retiredByName = (name: string): Athlete | undefined => who.get(name);
export const pastOf = (name: string): Past | undefined => past.get(name);
export const isLegend = (name: string): boolean => !!past.get(name)?.legend;
/** When they raced, as far as the book knows. */
export function yearsOf(name: string): string {
  const { first, last } = past.get(name) ?? {};
  return !last ? "Retired" : first === 2005 ? `Until ${last}` : first === last ? `${last}` : `${first}\u2013${last}`;
}
