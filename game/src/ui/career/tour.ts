// The tutorial of a new career: the team's best athlete shows the player around, one stop per
// screen, with the rest of the page dimmed. Every stop has a button that skips all of it.
import { inSummer } from "../../career/summer.ts";
import { ownTeam } from "../../career/squads.ts";
import { openJobs } from "../../career/staff.ts";
import type { Career } from "../../career/types.ts";
import { clamp, top } from "../../core/util.ts";
import { afterRender, app, on, render } from "../app.ts";
import { html, morph } from "../html.ts";
import { flag } from "../parts.ts";
import { openTab, picture, type Tab } from "./shared.ts";

interface Stop {
  tab: Tab;
  /** What it is about; the whole page stays dim without it. */
  show?: string;
  say: string;
  next?: string;
}
const stops = (st: Career): Stop[] => [
  { tab: "HQ", say: "Good to have you here, coach. Want a quick look around?", next: "Show me" },
  { tab: "My Team", show: ".mt-assign", say: "This is all of us. Drag us around to pick who races where." },
  { tab: "Training", show: ".setup, .plan", say: "Pick two weekends where we want to be at our best, and one where we take it easy. Then tell each of us what to work on." },
  { tab: "Scouting", show: ".scout-map", say: "Juniors race all over the country. Go and watch, and you'll find our next star." },
  { tab: "Calendar", show: ".globe-panel, .career-content__body > *", say: "In a race you tell us who to ski with. You can even take the rifle yourself." },
  inSummer(st) ? { tab: "HQ", show: ".summer", say: "First comes the summer. Send us to camp, and we'll be ready for the snow." }
    : { tab: "HQ", show: ".hq-week", say: "This is where you always see what comes next." },
  { tab: "Staff", show: ".hire, .sponsors", say: openJobs(st).length ? "One thing first: nobody coaches us yet. You have the money, you pick the people." : "Sponsors pay for everything. Good coaches make us better.", next: "Let's go" },
];

let at = -1, seen = -1, box: HTMLElement | null = null;
const running = () => at >= 0 && app.screen === "career" && !!app.career;
export function startTour(): void {
  app.modal = null;
  at = 0;
  openTab("HQ");
}
function move(to: number): void {
  const st = app.career!, all = stops(st);
  at = to < all.length ? Math.max(0, to) : -1;
  openTab(at >= 0 ? all[at].tab : openJobs(st).length && inSummer(st) ? "Staff" : "HQ");
}
const skip = () => move(Infinity);
on({
  tour_start: startTour,
  tour_next() { move(at + 1); },
  tour_back() { move(at - 1); },
  tour_skip: skip,
});

const GAP = 18, EDGE = 6;
type Hole = { x: number; y: number; w: number; h: number };
/** The part of an element that can be seen, with a little room around it. */
function hole(el: Element | null, inside: DOMRect): Hole | null {
  if (!el) return null;
  const r = el.getBoundingClientRect(), x = Math.max(inside.left, r.left - EDGE), y = Math.max(inside.top, r.top - EDGE);
  const w = Math.min(inside.right, r.right + EDGE) - x, h = Math.min(inside.bottom, r.bottom + EDGE) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
/** Beside what is shown if there is room, otherwise in its corner. */
function place(card: HTMLElement, about: Hole | null): void {
  const w = card.offsetWidth, h = card.offsetHeight;
  let x = (innerWidth - w) / 2, y = (innerHeight - h) / 2;
  if (about) {
    const right = about.x + about.w, bottom = about.y + about.h;
    [x, y] = right + GAP + w < innerWidth ? [right + GAP, about.y] : bottom + GAP + h < innerHeight ? [about.x, bottom + GAP]
      : about.y - GAP - h > 0 ? [about.x, about.y - GAP - h] : [right - w - GAP, bottom - h - GAP];
  }
  card.style.left = `${clamp(x, 8, Math.max(8, innerWidth - w - 8))}px`;
  card.style.top = `${clamp(y, 8, Math.max(8, innerHeight - h - 8))}px`;
}
function draw(): void {
  const page = document.getElementById("app")!, there = running();
  page.inert = there;
  if (!there) {
    at = seen = -1;
    box?.remove();
    box = null;
    return;
  }
  const st = app.career!, all = stops(st), stop = all[at], [who] = top(ownTeam(st), 1, (a) => a.overall_rating);
  if (!box) {
    box = document.createElement("div");
    box.className = "tour";
    document.body.append(box);
  }
  const el = stop.show ? document.querySelector(stop.show) : null, body = document.querySelector(".career-content__body")!;
  if (seen !== at) el?.scrollIntoView({ block: "nearest" });
  const about = hole(el, body.getBoundingClientRect()), tab = about && hole(document.querySelector(".career-nav-item.active"), new DOMRect(0, 0, innerWidth, innerHeight));
  const cut = ({ x, y, w, h }: Hole) => `M${x} ${y}h${w}v${h}h${-w}z`;
  morph(box, html`<svg class="tour__dim" aria-hidden="true"><path fill-rule="evenodd" d="M0 0h${innerWidth}v${innerHeight}h${-innerWidth}z${[about, tab].map((r) => r ? cut(r) : "")}"/></svg>
    <section class="tour__card" role="dialog" aria-modal="true" aria-label="Tutorial" data-key="${at}"><div class="tour__who">${who && picture({ face: who.fullName })}<div><div class="tour__name">${flag(st.nation, 13)}${who?.fullName}</div><div class="tour__text" aria-live="polite">\u201c${stop.say}\u201d</div></div></div>
      <div class="tour__go"><button type="button" class="tour__skip" data-do="tour_skip">Skip tutorial</button><span class="tour__at">${at > 0 && `${at} / ${all.length - 1}`}</span>
        ${at > 0 && html`<button type="button" class="btn bm-btn bm-btn--sm bm-btn--ghost" data-do="tour_back">Back</button>`}<button type="button" class="btn bm-btn bm-btn--sm bm-btn--primary" data-do="tour_next">${stop.next ?? "Next"}</button></div></section>`);
  place(box.querySelector(".tour__card")!, about);
  if (seen !== at) box.querySelector<HTMLElement>("[data-do=tour_next]")!.focus();
  seen = at;
}
afterRender(draw);
addEventListener("resize", () => { if (running()) draw(); });
document.addEventListener("keydown", (e) => {
  if (!running() || !["Escape", "ArrowRight", "ArrowLeft"].includes(e.key)) return;
  if (e.key === "Escape") skip();
  else move(at + (e.key === "ArrowRight" ? 1 : -1));
  render();
});
