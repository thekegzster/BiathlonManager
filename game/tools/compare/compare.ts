// Deep comparison of what R wrote with what the game works out. Names count as the same with
// or without underscores and capitals, tables may come as rows, and numbers may differ by rounding.
let checked = 0;
export const total = () => checked;
const plain = (k: string) => k.toLowerCase().replaceAll("_", "");
const empty = (x: unknown) => x === null || x === undefined || (Array.isArray(x) && !x.length) || (typeof x === "object" && !Object.keys(x!).length);

/** The first difference, or null. Only looks at what R wrote. */
export function difference(r: unknown, ts: unknown, path = "", within = 1e-6): string | null {
  checked++;
  if (empty(r) && empty(ts)) return null;
  // Tables of one line and vectors of one value are the same as the value itself
  if (Array.isArray(ts) && !Array.isArray(r)) r = [r];
  if (Array.isArray(r)) {
    if (!Array.isArray(ts)) return `${path}: a list in R, not here (${JSON.stringify(ts)?.slice(0, 80)})`;
    if (r.length !== ts.length) return `${path}: ${r.length} in R, ${ts.length} here`;
    for (let i = 0; i < r.length; i++) {
      const d = difference(r[i], ts[i], `${path}[${i}]`, within);
      if (d) return d;
    }
    return null;
  }
  if (typeof r === "object" && r !== null) {
    if (typeof ts !== "object" || ts === null) return `${path}: something in R, nothing here`;
    const mine = new Map(Object.entries(ts).map(([k, v]) => [plain(k), v]));
    for (const [k, v] of Object.entries(r)) {
      if (!mine.has(plain(k)) && !empty(v)) return `${path}.${k}: missing here`;
      const d = difference(v, mine.get(plain(k)), `${path}.${k}`, within);
      if (d) return d;
    }
    return null;
  }
  if (typeof r === "number" && typeof ts === "number") {
    return Math.abs(r - ts) <= within * Math.max(1, Math.abs(r)) ? null : `${path}: ${r} in R, ${ts} here`;
  }
  if (typeof r === "number" && typeof ts === "string") r = String(r);
  if ((r === "Inf" || r === null) && ts === Infinity) return null;
  return r === ts || (empty(r) && empty(ts)) ? null : `${path}: ${JSON.stringify(r)} in R, ${JSON.stringify(ts)} here`;
}
