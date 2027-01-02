// The game on port 8019 with throwaway saves, for testing. Never touches game_saves.
// Each start puts a fresh copy of test_base.json there as the career "zz_test". In the page, __now is the state of the race.
const home = Deno.env.get("USERPROFILE")!.replaceAll("\\", "/") + "/BiathlonManager", saves = `${home}/test_saves`;
Deno.mkdirSync(saves, { recursive: true });
const base = JSON.parse(Deno.readTextFileSync(`${home}/test_base.json`));
base.meta.save_name = "zz_test";
Deno.writeTextFileSync(`${saves}/zz_test.json`, JSON.stringify(base));
Deno.env.set("BIATHLON_SAVES", saves);
// deno-lint-ignore no-explicit-any
const serve = Deno.serve as any;
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (o: any, h: any) => serve(o, async (req: Request, ...a: any[]) => {
  const res = await h(req, ...a);
  if (!new URL(req.url).pathname.endsWith("game.js")) return res;
  const text = await res.text() + "\nObject.defineProperty(globalThis,'__now',{get:()=>now,set(){}});";
  return new Response(text, { headers: { "content-type": "text/javascript", "cache-control": "no-store" } });
});
await import("../serve.ts");
