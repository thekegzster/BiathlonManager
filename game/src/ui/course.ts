// What a course is like, on screen: a few words, and the lap from the side.
import { terrainOf, traits } from "../race/terrain.ts";
import { type Html, html } from "./html.ts";

export const courseTraits = (id: string): Html | false => {
  const all = traits(terrainOf(id));
  return all.length > 0 && html`<div class="course-traits">${all.map((t) => html`<span title="${t.means}">${t.label}</span>`)}</div>`;
};
