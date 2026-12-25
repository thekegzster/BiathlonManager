// Drawn people: the staff have no photos. A name always gets the same face.
import { isNordic } from "../career/wax.ts";
import { hash } from "../career/staff.ts";
import { headshot } from "./parts.ts";
import { type Html, html, raw } from "./html.ts";

export interface Looks {
  skin: string;
  hair: string;
  /** 0 none, 1 stubble, 2 full, 3 long. */
  beard: number;
  woman: boolean;
  style: number;
  hat: string;
}
const HAIR = ["#2a211c", "#4a3323", "#7a5230", "#a8763a", "#d6b06a", "#b5562c"], NORDIC_HAIR = ["#d6b06a", "#c99b52", "#a8763a", "#b5562c", "#7a5230"], HATS = ["#b5342f", "#24507e", "#2f7050", "#c28a2b", "#4a4f5c", "#7c3b63"];
const pick = <T>(from: readonly T[], name: string, what: string): T => from[Math.floor(hash(name + what) * from.length)];
export function looksOf(name: string, nation: string, woman: boolean, age: number, waxer = false): Looks {
  const grey = hash(`${name}grey`) < (age - 44) / 16, bearded = !woman && hash(`${name}beard`) < (isNordic(nation) ? waxer ? 0.85 : 0.55 : waxer ? 0.35 : 0.25);
  return {
    skin: pick(["#f0c9a8", "#e8b992", "#f3d3b8", "#dda980"], name, "skin"), hair: grey ? pick(["#c9ccd1", "#9ea3ab"], name, "g") : pick(isNordic(nation) ? NORDIC_HAIR : HAIR, name, "hair"),
    beard: bearded ? hash(`${name}long`) < (waxer ? 0.6 : 0.2) ? 3 : 2 : !woman && hash(`${name}st`) < 0.3 ? 1 : 0, woman, style: Math.floor(hash(`${name}style`) * 3), hat: pick(HATS, name, "hat"),
  };
}
/** A head around the point 0,0, about 40 wide. `hat`: a woolly one, for the wax cabin. */
export function head(l: Looks, hat = false): Html {
  const { hair, skin } = l, dark = `color-mix(in srgb, ${hair} 78%, #000)`;
  const back = l.woman ? l.style === 0 ? `<path d="M-19 -4C-22 14 -19 25 -15 28L15 28C19 25 22 14 19 -4Z" fill="${dark}"/>` : l.style === 1 ? `<circle cx="13" cy="15" r="7" fill="${dark}"/>` : `<path d="M-19 -4C-20 8 -18 15 -15 17L15 17C18 15 20 8 19 -4Z" fill="${dark}"/>` : "";
  const beard = l.beard === 3 ? `<path d="M-15 3C-16 16 -9 31 0 34C9 31 16 16 15 3C10 8 5 7 0 7C-5 7 -10 8 -15 3Z" fill="${hair}"/><path d="M-6 14Q-4 24 -1 29M6 14Q4 24 1 29" stroke="${dark}" fill="none" opacity=".5"/>`
    : l.beard === 2 ? `<path d="M-15.500 1C-16 13 -10 21 0 21.500C10 21 16 13 15.500 1C11 7 5 7 0 7C-5 7 -11 7 -15.500 1Z" fill="${hair}"/>` : l.beard === 1 ? `<path d="M-14 5C-13 14 -8 18.500 0 19C8 18.500 13 14 14 5C9 9 5 9 0 9C-5 9 -9 9 -14 5Z" fill="${hair}" opacity=".3"/>` : "";
  const mouth = l.beard >= 2 ? '<path d="M-4.500 10.500Q0 14 4.500 10.500Z" fill="#8f3b34"/>' : `<path d="M-4.500 10.500Q0 14 4.500 10.500" stroke="${l.woman ? "#b5474a" : "#8a4a3c"}" stroke-width="1.700" fill="none" stroke-linecap="round"/>`;
  const top = hat ? `<path d="M-17.500 -5C-18 -23 -8 -27 0 -27C8 -27 18 -23 17.500 -5Z" fill="${l.hat}"/><rect x="-19" y="-10" width="38" height="8" rx="4" fill="color-mix(in srgb, ${l.hat} 70%, #fff)"/><circle cy="-28" r="4.500" fill="color-mix(in srgb, ${l.hat} 55%, #fff)"/>`
    : l.woman ? `<path d="M-18 0C-20 -16 -10 -22 0 -22C10 -22 20 -16 18 0C14 -4 12 -9 8 -12C0 -7 -12 -7 -18 0Z" fill="${hair}"/>`
    : l.style === 0 ? `<path d="M-16.500 -3C-18 -17 -9 -22 0 -22C9 -22 18 -17 16.500 -3C15 -8 13 -11 10 -12C3 -10 -6 -10 -10 -12C-13 -11 -15 -8 -16.500 -3Z" fill="${hair}"/>`
    : l.style === 1 ? `<path d="M-16.500 -3C-19 -15 -10 -21 -3 -22C6 -24 19 -18 16.500 -3C15 -8 12 -10 9 -14C2 -9 -8 -9 -12 -10C-14 -8 -15.500 -6 -16.500 -3Z" fill="${hair}"/>` : `<path d="M-16.800 0C-18 -8 -16 -12 -14 -14C-14 -8 -15 -5 -16.800 0ZM16.800 0C18 -8 16 -12 14 -14C14 -8 15 -5 16.800 0Z" fill="${hair}"/>`;
  return raw(`${back}<ellipse cx="-16.500" cy="1" rx="3.200" ry="4.500" fill="${skin}"/><ellipse cx="16.500" cy="1" rx="3.200" ry="4.500" fill="${skin}"/><path d="M-16.500 -6C-16.500 -17 -8 -20 0 -20C8 -20 16.500 -17 16.500 -6C16.500 8 9 18.500 0 18.500C-9 18.500 -16.500 8 -16.500 -6Z" fill="${skin}"/>${beard}
    <g fill="#22262d"><circle cx="-6.200" cy="-1" r="1.900"/><circle cx="6.200" cy="-1" r="1.900"/></g><path d="M-9.500 -5.600Q-6.200 -7.600 -3.200 -5.800M9.500 -5.600Q6.200 -7.600 3.200 -5.800" stroke="${dark}" stroke-width="${l.woman ? 1.2 : 1.9}" fill="none" stroke-linecap="round"/>
    <path d="M0 0Q2.800 4.500 -0.500 5" stroke="color-mix(in srgb, ${skin} 72%, #7a3a20)" stroke-width="1.500" fill="none" stroke-linecap="round"/>${mouth}${top}`);
}
/** Head and shoulders in a circle, or the photo of a former athlete. */
export function portrait(c: { name: string; nation: string; gender: string; age: number }, waxer = false): Html {
  const photo = headshot(c.name);
  if (photo) return html`<img class="portrait" src="${photo}" alt="">`;
  const l = looksOf(c.name, c.nation, c.gender === "W", c.age, waxer);
  return html`<svg class="portrait" viewBox="-32 -34 64 64" aria-hidden="true"><path d="M-30 40C-28 20 -14 17 0 17C14 17 28 20 30 40Z" fill="var(--nation)"/><path d="M-7 14H7V20Q0 25 -7 20Z" fill="${l.skin}"/>${head(l, waxer)}</svg>`;
}
