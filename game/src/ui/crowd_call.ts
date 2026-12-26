// A home crowd calling out together: "eyy!" at a hit, "ahh" at a miss. Every person in it is made on their own, with their
// own voice, distance and moment to start, and what the mouth does moves from vowel to vowel.
export type Call = "eyy" | "ahh";
export const CALL_RATE = 24000;

interface Shape {
  people: number;
  /** Seconds before the first can react, how far the others spread and how long they hold it. */
  react: number; spread: number; hold: number;
  /** Seconds to open up and to let go. */
  rise: number; fade: number;
  /** The first four resonances of the mouth, at the start and at the end. */
  from: number[]; to: number[];
  /** The pitch through the call, against the own voice. */
  pitch: number[];
  /** How much of a breath it starts with, and how strained the voice is. */
  breath: number; strain: number;
}
const SHAPES: Record<Call, Shape> = {
  eyy: { people: 80, react: 0.16, spread: 0.055, hold: 0.5, rise: 0.035, fade: 0.2, from: [660, 1750, 2550, 3500], to: [430, 2180, 2850, 3600], pitch: [0.92, 1.14, 1.1, 0.96, 0.8], breath: 0.5, strain: 4200 },
  ahh: { people: 70, react: 0.22, spread: 0.1, hold: 0.8, rise: 0.11, fade: 0.45, from: [800, 1230, 2500, 3400], to: [640, 1020, 2400, 3300], pitch: [1.02, 1.06, 0.94, 0.8, 0.68], breath: 0.25, strain: 2000 },
};
const WIDTHS = [95, 120, 190, 280];
const bell = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5;

/** One call, left and right. It stops after every person, so that it can be made a little at a time. */
export function* crowdCall(call: Call): Generator<void, [Float32Array, Float32Array]> {
  const s = SHAPES[call], n = Math.ceil((s.react + 5 * s.spread + 1.3 * s.hold + s.fade + 0.9) * CALL_RATE), dry = [new Float32Array(n), new Float32Array(n)] as const;
  for (let person = 0; person < s.people; person++) {
    voice(s, dry);
    yield;
  }
  const wet = dry.map((x) => {
    // The stands and the trees behind them give some of it back
    const y = Float32Array.from(x);
    for (let k = 0; k < 26; k++) {
      const late = 0.025 + 0.65 * Math.random() ** 1.6, wait = Math.round(late * CALL_RATE), loud = 0.24 * Math.exp(-late / 0.2) * (Math.random() < 0.5 ? -1 : 1);
      for (let i = wait, low = 0; i < n; i++) y[i] += loud * (low += 0.35 * (x[i - wait] - low));
    }
    return y;
  }) as [Float32Array, Float32Array];
  const most = wet.reduce((top, x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), top), 0);
  for (const x of wet) for (let i = 0; i < n; i++) x[i] /= most;
  return wet;
}

function voice(s: Shape, out: readonly [Float32Array, Float32Array]): void {
  const woman = Math.random() < 0.38, own = (woman ? 330 : 195) * 2 ** (0.22 * bell()), size = (woman ? 1.16 : 1) * (1 + 0.04 * bell());
  // A few stand close to the range, most are further up
  const near = Math.random() ** 2.2, loud = 0.12 + 0.88 * near, side = Math.random(), left = Math.sqrt(1 - side), right = Math.sqrt(side), air = 0.55 + 0.4 * near;
  const start = Math.max(0, s.react + s.spread * (1 + bell())), hold = s.hold * (1 + 0.22 * bell()), length = hold + s.fade, count = Math.floor(length * CALL_RATE), begin = Math.floor(start * CALL_RATE);
  const lilt = 1 + 0.05 * bell(), wobble = 4.5 + 2 * Math.random(), deep = 0.006 + 0.012 * Math.random(), soft = 1 - Math.exp(-2 * Math.PI * s.strain * (1 + 0.25 * bell()) / CALL_RATE);
  const a = [0, 0, 0, 0], b = [0, 0, 0, 0], c = [0, 0, 0, 0], y1 = [0, 0, 0, 0], y2 = [0, 0, 0, 0];
  let phase = Math.random(), step = 0, rough = 0, tilt = 0, far = 0, before = 0;
  for (let i = 0; i < count && begin + i < out[0].length; i++) {
    const t = i / CALL_RATE;
    if (i % 48 === 0) {
      const at = Math.min(1, t / length), k = 4 * at, j = Math.min(3, Math.floor(k)), bend = s.pitch[j] + (k - j) * (s.pitch[j + 1] - s.pitch[j]);
      rough += 0.25 * (0.02 * bell() - rough);
      step = own * (1 + (bend - 1) * lilt) * (1 + deep * Math.sin(2 * Math.PI * wobble * t) + rough) / CALL_RATE;
      const glide = at * at * (3 - 2 * at);
      for (let f = 0; f < 4; f++) {
        const r = Math.exp(-Math.PI * WIDTHS[f] * size / CALL_RATE);
        c[f] = -r * r;
        b[f] = 2 * r * Math.cos(2 * Math.PI * size * (s.from[f] + glide * (s.to[f] - s.from[f])) / CALL_RATE);
        a[f] = 1 - b[f] - c[f];
      }
    }
    phase += step;
    if (phase >= 1) phase -= 1;
    // The vocal cords: they open slowly and snap shut, with some air through them
    const u = phase / 0.62, open = u < 1 ? 6.75 * u * u * (1 - u) : 0, hiss = 2 * Math.random() - 1;
    tilt += soft * (open - tilt);
    let x = tilt - before + 0.02 * hiss * (0.3 + open) + s.breath * 0.06 * hiss * Math.exp(-t / 0.03);
    before = tilt;
    for (let f = 0; f < 4; f++) {
      x = a[f] * x + b[f] * y1[f] + c[f] * y2[f];
      y2[f] = y1[f];
      y1[f] = x;
    }
    const level = Math.min(1, t / s.rise) * (t > hold ? (1 - (t - hold) / s.fade) ** 1.5 : 1 - 0.25 * t / hold);
    far += air * (x * level * loud - far);
    out[0][begin + i] += left * far;
    out[1][begin + i] += right * far;
  }
}
