// Serves the game on this computer and keeps the careers as files.
//   deno run -A tools/serve.ts [port] [--open]
const root = new URL("../", import.meta.url), www = new URL("../../www/", import.meta.url);
const home = (Deno.env.get("USERPROFILE") ?? Deno.env.get("HOME")!).replaceAll("\\", "/"), saves = Deno.env.get("BIATHLON_SAVES") ?? `${home}/BiathlonManager/game_saves`;
const port = Number(Deno.args.find((a) => /^\d+$/.test(a)) ?? 8017), address = `http://localhost:${port}/`;
const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", json: "application/json", png: "image/png", jpg: "image/jpeg", svg: "image/svg+xml", woff2: "font/woff2" };
Deno.mkdirSync(saves, { recursive: true });

async function file(url: URL): Promise<Response | null> {
  try {
    const { size, mtime } = await Deno.stat(url), type = TYPES[url.pathname.split(".").pop()!];
    // Pictures stay with the browser; the game itself is always the latest
    return new Response((await Deno.open(url)).readable, { headers: { "content-type": type ?? "application/octet-stream", "content-length": String(size), "cache-control": type?.startsWith("image") ? "max-age=86400" : "no-cache", "last-modified": mtime?.toUTCString() ?? "" } });
  } catch { return null; }
}
/** Names come from the player: only a plain file name gets through. */
const isName = (name: string) => /^[\p{L}\p{N}_\- .]{1,60}$/u.test(name) && !name.startsWith(".");

async function onSaves(req: Request, name: string): Promise<Response> {
  if (!name) {
    const list = [];
    for await (const f of Deno.readDir(saves)) {
      if (!f.name.endsWith(".json")) continue;
      const { mtime } = await Deno.stat(`${saves}/${f.name}`);
      list.push({ name: f.name.slice(0, -5), changed: mtime?.getTime() ?? 0 });
    }
    return Response.json(list);
  }
  if (!isName(name)) return new Response("Bad name", { status: 400 });
  const path = `${saves}/${name}.json`;
  if (req.method === "PUT") {
    // Written next to it first, so that a crash never leaves half a career
    await Deno.writeFile(`${path}.new`, new Uint8Array(await req.arrayBuffer()));
    await Deno.rename(`${path}.new`, path);
    return new Response("ok");
  }
  if (req.method === "DELETE") {
    await Deno.remove(path);
    return new Response("ok");
  }
  return await file(new URL(`file:///${path.replace(/^\//, "").split("/").map(encodeURIComponent).join("/").replace("%3A", ":")}`)) ?? new Response("Not found", { status: 404 });
}

async function answer(req: Request): Promise<Response> {
  // Other sites may not read or change the careers
  const from = req.headers.get("origin");
  if (from && from !== address.slice(0, -1)) return new Response("Forbidden", { status: 403 });
  const path = decodeURIComponent(new URL(req.url).pathname).slice(1);
  if (path === "saves" || path.startsWith("saves/")) return await onSaves(req, path.slice(6));
  if (path.includes("..")) return new Response("Not found", { status: 404 });
  if (path === "headshots.js") {
    const names = [...Deno.readDirSync(new URL("Headshots/", www))].map((f) => f.name);
    return new Response(`HEADSHOTS=${JSON.stringify(names)}`, { headers: { "content-type": TYPES.js, "cache-control": "no-cache" } });
  }
  const at = encodeURI(path || "index.html");
  return await file(new URL(at, new URL("web/", root))) ?? await file(new URL(at, new URL("dist/", root))) ?? await file(new URL(at, www)) ?? new Response("Not found", { status: 404 });
}

const open = () => { if (Deno.args.includes("--open")) new Deno.Command("cmd", { args: ["/c", "start", "", address] }).spawn(); };
try {
  Deno.serve({ port, hostname: "127.0.0.1", onListen() { console.log(`\n  Biathlon Manager is running at ${address}\n  Close this window to stop.\n`); open(); } }, answer);
} catch (e) {
  if (!(e instanceof Deno.errors.AddrInUse)) throw e;
  open(); // it is running already
}
