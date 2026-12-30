// Who took the photos that come from Wikimedia Commons, and what they allow.
import credits from "../../data/photo_credits.json" with { type: "json" };
import { app, dialog, on } from "./app.ts";
import { html } from "./html.ts";

const FILES = "https://commons.wikimedia.org/wiki/File:";
on({
  photo_credits() {
    const back = app.modal;
    app.modal = dialog("Photo credits", html`<p class="credits-note">Photos from Wikimedia Commons, cropped. The licence of each one is linked.</p><ul class="credits">${credits.map((c) => html`<li><a href="${FILES + encodeURIComponent(c.file)}" target="_blank" rel="noopener">${c.name}</a><span>${c.by}, ${c.url ? html`<a href="${c.url}" target="_blank" rel="noopener">${c.licence}</a>` : c.licence}</span></li>`)}</ul>`,
      html`<button type="button" class="btn btn-default" data-do="credits_back">Back</button>`, "menu-modal settings-modal");
    returnTo = back;
  },
  credits_back() { app.modal = returnTo; },
});
let returnTo: typeof app.modal = null;
