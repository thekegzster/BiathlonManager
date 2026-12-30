// Screens are functions that return HTML text. render() puts it on the page and only touches what
// changed, so scrolling, focus and animations survive.

export class Html {
  constructor(readonly text: string) {}
}
type Part = Html | string | number | false | null | undefined | Part[];

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const write = (x: Part): string => x instanceof Html ? x.text : Array.isArray(x) ? x.map(write).join("") : x === null || x === undefined || x === false ? "" : escape(String(x));

/** Values are escaped; lists are joined; null, undefined and false leave nothing. */
export const html = (parts: TemplateStringsArray, ...values: Part[]): Html => new Html(parts.reduce((out, p, i) => out + write(values[i - 1]) + p));
export const raw = (text: string): Html => new Html(text);
/** Class names, without the ones that don't apply. */
export const cls = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(" ");

/**
 * Makes `el` look like the HTML. `data-key`: a new key means a new element. `data-own`: a script
 * draws inside, so it is left alone once it is there.
 */
export function morph(el: Element, content: Html): void {
  const goal = document.createElement("template");
  goal.innerHTML = content.text;
  children(el, goal.content);
}
const same = (a: Node, b: Node) =>
  a.nodeType === b.nodeType && a.nodeName === b.nodeName && (!(a instanceof Element) || (a.getAttribute("data-key") === (b as Element).getAttribute("data-key") && a.id === (b as Element).id));

function children(now: Node, goal: Node): void {
  let at = now.firstChild;
  for (let next = goal.firstChild; next;) {
    const after: ChildNode | null = next.nextSibling;
    if (at && !same(at, next)) {
      // Something may have been taken out before it
      let found: ChildNode | null = at.nextSibling;
      while (found && !same(found, next)) found = found.nextSibling;
      const keyed = next instanceof Element && (next.id || next.hasAttribute("data-key"));
      if (found && keyed) while (at !== found) { const gone: ChildNode = at!; at = gone.nextSibling; gone.remove(); }
    }
    if (at && same(at, next)) {
      if (at instanceof Element) element(at, next as Element);
      else if (at.nodeValue !== next.nodeValue) at.nodeValue = next.nodeValue;
      at = at.nextSibling;
    } else {
      now.insertBefore(next, at);
      if (at && !(next instanceof Element && next.hasAttribute("data-key"))) { const gone: ChildNode = at; at = gone.nextSibling; gone.remove(); }
    }
    next = after;
  }
  while (at) { const gone: ChildNode = at; at = gone.nextSibling; gone.remove(); }
}
function element(now: Element, goal: Element): void {
  if (goal.hasAttribute("data-own")) return;
  if (now.isEqualNode(goal)) {
    for (const el of now.nodeName === "SELECT" ? [now] : now.getElementsByTagName("select")) chosen(el as HTMLSelectElement);
    return;
  }
  for (const { name, value } of goal.attributes) {
    if (name === "open" || now.getAttribute(name) === value) continue;
    now.setAttribute(name, value);
    if (name === "value" && now instanceof HTMLInputElement) now.value = value;
    if (name === "checked" && now instanceof HTMLInputElement) now.checked = true;
  }
  for (const { name } of [...now.attributes]) {
    if (name === "open" || goal.hasAttribute(name)) continue;
    now.removeAttribute(name);
    if (name === "checked" && now instanceof HTMLInputElement) now.checked = false;
  }
  children(now, goal);
  if (now instanceof HTMLSelectElement) chosen(now);
}
/** Which option is chosen is up to the game, not to the browser. */
function chosen(el: HTMLSelectElement): void { el.selectedIndex = Math.max(0, [...el.options].findIndex((o) => o.hasAttribute("selected"))); }
