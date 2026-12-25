// Every bit of chance in the game comes from here, so that a seed gives the same game again.

let a = 0, b = 0, c = 0, d = 0;
let spare: number | null = null; // the normal distribution gives two numbers at a time

/** A number from 0 up to (not including) 1. */
export function random(): number {
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  return (t >>> 0) / 4294967296;
}

export function setSeed(seed: number): void {
  a = seed | 0;
  b = (seed ^ 0x9e3779b9) | 0;
  c = (seed ^ 0x243f6a88) | 0;
  d = 1;
  spare = null;
  for (let i = 0; i < 20; i++) random();
}
setSeed((Date.now() ^ (Math.random() * 0x7fffffff)) | 0);

export const uniform = (from = 0, to = 1): number => from + (to - from) * random();

export function normal(mean = 0, sd = 1): number {
  if (spare !== null) {
    const z = spare;
    spare = null;
    return mean + sd * z;
  }
  const r = Math.sqrt(-2 * Math.log(1 - random())), angle = 2 * Math.PI * random();
  spare = r * Math.sin(angle);
  return mean + sd * r * Math.cos(angle);
}

export const chance = (p: number): boolean => random() < p;

/** One of these, each as likely as its weight says (all the same without weights). */
export function pickOne<T>(from: readonly T[], weights?: readonly number[]): T {
  if (!weights) return from[Math.floor(random() * from.length)];
  let left = random() * weights.reduce((s, w) => s + w, 0);
  for (let i = 0; i < from.length; i++) if ((left -= weights[i]) < 0) return from[i];
  return from[from.length - 1];
}

export function shuffle<T>(from: readonly T[]): T[] {
  const out = [...from];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** `n` different ones, each as likely as its weight says. */
export function pickSome<T>(from: readonly T[], n: number, weights?: readonly number[]): T[] {
  if (!weights) return shuffle(from).slice(0, n);
  const left = from.map((x, i) => ({ x, w: weights[i] })), out: T[] = [];
  while (out.length < n && left.length) {
    const one = pickOne(left, left.map((l) => l.w));
    out.push(one.x);
    left.splice(left.indexOf(one), 1);
  }
  return out;
}

/** Usually small, now and then large; 1 / rate on average. */
export const exponential = (rate = 1): number => -Math.log(1 - random()) / rate;

/** How many of `n` tries work out. */
export function binomial(n: number, p: number): number {
  let out = 0;
  for (let i = 0; i < n; i++) if (random() < p) out++;
  return out;
}
