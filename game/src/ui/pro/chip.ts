// Music and sounds of an old console: two square waves, a triangle and some noise.
import { audio } from "../sound.ts";

type Wave = "square" | "thin" | "triangle" | "noise";
let hiss: AudioBuffer | null = null, pulse: PeriodicWave | null = null;
const pitch = (n: number) => 440 * 2 ** ((n - 69) / 12);
function note(wave: Wave, n: number, at: number, seconds: number, loud: number, music: boolean, to = n): void {
  const a = audio();
  if (!a) return;
  const { ctx } = a, gain = ctx.createGain(), out = music ? a.song : a.fx;
  let from: OscillatorNode | AudioBufferSourceNode;
  if (wave === "noise") {
    if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate); const d = hiss.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { if (i % 3 === 0) v = Math.random() > 0.5 ? 1 : -1; d[i] = v; } }
    from = ctx.createBufferSource();
    from.buffer = hiss;
    from.playbackRate.value = 2 ** ((n - 60) / 24);
  } else {
    from = ctx.createOscillator();
    if (wave === "thin") {
      if (!pulse) { const re = new Float32Array(24), im = new Float32Array(24); for (let k = 1; k < 24; k++) re[k] = 2 / (k * Math.PI) * Math.sin(k * Math.PI * 0.25); pulse = ctx.createPeriodicWave(re, im); }
      from.setPeriodicWave(pulse);
    } else from.type = wave;
    from.frequency.setValueAtTime(pitch(n), at);
    if (to !== n) from.frequency.linearRampToValueAtTime(pitch(to), at + seconds);
  }
  gain.gain.setValueAtTime(loud, at);
  gain.gain.setValueAtTime(loud * 0.75, at + seconds * 0.5);
  gain.gain.linearRampToValueAtTime(0, at + seconds);
  from.connect(gain).connect(out);
  from.start(at);
  from.stop(at + seconds + 0.02);
}

// ---- Tunes -------------------------------------------------------------------
// Chords by name, melodies in steps of an eighth: a number is a note of the scale, "-" holds, "." rests.

interface Tune { beat: number; root: number; minor?: boolean; chords: number[]; lead: string; drums: string; bass: string }
const TUNES = {
  title: { beat: 0.19, root: 60, chords: [0, 4, 5, 3, 0, 4, 3, 4], lead: "4 - 2 4 7 - 6 4 | 6 - 4 1 6 - 4 - | 7 - 5 7 9 - 8 7 | 5 - 3 5 7 - - . | 4 - 2 4 7 - 6 7 | 8 - 6 4 8 - - . | 7 6 5 3 5 - 3 - | 6 5 4 6 8 - - .", drums: "k.h.s.h.", bass: "0.0.4.0." },
  map: { beat: 0.17, root: 65, chords: [0, 3, 0, 4, 5, 3, 1, 4], lead: "0 . 2 . 4 2 0 . | 3 . 5 . 7 5 3 . | 4 4 . 2 0 . 2 4 | 6 - . 4 6 . 8 . | 7 . 5 . 9 7 5 . | 5 . 3 . 7 5 3 . | 1 3 5 3 8 - 7 5 | 6 - 4 - 1 - . .", drums: "k.h.k.s.", bass: "0.4.7.4." },
  race: { beat: 0.125, root: 57, minor: true, chords: [0, 0, 5, 6, 0, 0, 3, 4], lead: "0 . 0 2 . 4 . 2 | 4 . 7 . 6 4 2 . | 5 . 5 7 . 9 . 7 | 8 . 6 . 8 . 10 . | 7 - . 4 2 . 4 . | 7 - 9 - 7 6 4 . | 3 . 5 . 7 . 5 3 | 4 . 6 . 8 - - .", drums: "k.hks.hh", bass: "00700070" },
  boss: { beat: 0.115, root: 52, minor: true, chords: [0, 5, 3, 4, 0, 5, 6, 4], lead: "7 . 7 6 7 . 4 . | 5 . 5 4 5 . 9 . | 3 . 5 . 7 . 10 9 | 8 - 6 - 4 - . . | 7 . 7 6 7 . 11 . | 9 . 7 . 5 . 9 . | 10 . 8 . 6 . 8 . | 11 - 9 8 - - . .", drums: "k.kks.hk", bass: "0070.070" },
  range: { beat: 0.28, root: 57, minor: true, chords: [0, 0, 3, 3], lead: ". . . . 4 . . . | . . . . 2 . . . | . . . . 5 . . . | . . . . 3 . . .", drums: "k.......", bass: "0......." },
  end: { beat: 0.24, root: 60, chords: [0, 5, 3, 4, 0, 5, 3, 0], lead: "4 - - 2 4 - 7 - | 7 - 5 - 9 - - . | 5 - 3 - 7 - 5 - | 4 - 6 - 8 - - . | 7 - - 6 4 - 2 - | 5 - 7 - 9 - 7 - | 5 4 3 - 5 - 3 - | 2 - 0 - - - - .", drums: "....h...", bass: "0...4..." },
} satisfies Record<string, Tune>;
export type TuneName = keyof typeof TUNES;
const MAJOR = [0, 2, 4, 5, 7, 9, 11], MINOR = [0, 2, 3, 5, 7, 8, 10];
let playing: TuneName | null = null, step = 0, next = 0;
export function tune(name: TuneName | null): void {
  if (name === playing) return;
  playing = name;
  step = 0;
  next = 0;
}
const scale = (t: Tune, n: number) => { const s = t.minor ? MINOR : MAJOR; return t.root + s[((n % 7) + 7) % 7] + 12 * Math.floor(n / 7); };
const bars = new Map<string, string[]>();
/** Called in every frame: puts the next few notes in line. */
export function keepPlaying(): void {
  const a = playing && audio();
  if (!a || a.ctx.state !== "running") return;
  const t: Tune = TUNES[playing!], now = a.ctx.currentTime;
  if (next < now) next = now + 0.05;
  if (!bars.has(playing!)) bars.set(playing!, t.lead.split("|").flatMap((b) => b.trim().split(/\s+/)));
  const lead = bars.get(playing!)!;
  while (next < now + 0.25) {
    const i = step % lead.length, in8 = i % 8, chord = t.chords[Math.floor(i / 8) % t.chords.length], round2 = Math.floor(step / lead.length) % 2, l = lead[i];
    if (l !== "." && l !== "-") {
      let long = 1;
      while (lead[i + long] === "-" ) long++;
      note(round2 ? "thin" : "square", scale(t, +l) + 12, next, t.beat * long * 0.92, 0.045, true);
      if (round2) note("square", scale(t, +l), next + t.beat * 0.5, t.beat * 0.6, 0.014, true);
    }
    const b = t.bass[in8];
    if (b !== "." ) note("triangle", scale(t, chord + (+b === 7 ? 7 : +b)) - 24, next, t.beat * 0.9, 0.13, true);
    if (playing !== "range" && playing !== "end") note("thin", scale(t, chord + [0, 2, 4, 2][in8 % 4]), next, t.beat * 0.45, 0.016, true);
    const d = t.drums[in8];
    if (d === "k") note("triangle", 45, next, 0.09, 0.18, true, 24); else if (d === "s") note("noise", 62, next, 0.09, 0.045, true); else if (d === "h") note("noise", 84, next, 0.03, 0.022, true);
    step++;
    next += t.beat;
  }
}

// ---- Sounds ------------------------------------------------------------------

const SFX = {
  move: [["square", 79, 0, 0.025, 0.03]], press: [["square", 72, 0, 0.05, 0.05], ["square", 79, 0.05, 0.06, 0.05]],
  card: [["noise", 80, 0, 0.05, 0.05], ["square", 67, 0.03, 0.07, 0.05, 76]], gain: [["square", 76, 0, 0.06, 0.05], ["square", 83, 0.06, 0.1, 0.05]], best: [["square", 72, 0, 0.06, 0.05], ["square", 76, 0.06, 0.06, 0.05], ["square", 79, 0.12, 0.06, 0.05], ["square", 84, 0.18, 0.18, 0.05]],
  calm: [["triangle", 76, 0, 0.25, 0.12, 69]], junk: [["square", 48, 0, 0.16, 0.06, 41]], ski: [["noise", 72, 0, 0.12, 0.02]], coin: [["square", 83, 0, 0.06, 0.05], ["square", 88, 0.06, 0.25, 0.05]], no: [["square", 50, 0, 0.09, 0.05], ["square", 46, 0.1, 0.13, 0.05]],
  shot: [["noise", 48, 0, 0.13, 0.16], ["triangle", 50, 0, 0.1, 0.2, 28]], hit: [["square", 88, 0.05, 0.07, 0.05], ["square", 95, 0.12, 0.16, 0.05]], miss: [["square", 52, 0.06, 0.12, 0.05, 45], ["square", 45, 0.2, 0.2, 0.05, 38]], heart: [["triangle", 40, 0, 0.07, 0.16, 30]],
  pass: [["square", 74, 0, 0.05, 0.05], ["square", 81, 0.05, 0.12, 0.05]], win: [0, 4, 7, 12, 7, 12, 16].map((n, i) => ["square", 67 + n, i * 0.11, i === 6 ? 0.6 : 0.1, 0.06]), lose: [7, 5, 3, 0].map((n, i) => ["square", 57 + n, i * 0.2, i === 3 ? 0.7 : 0.18, 0.05]), start: [["square", 69, 0, 0.12, 0.05], ["square", 69, 0.5, 0.12, 0.05], ["square", 81, 1, 0.4, 0.06]],
} as unknown as Record<string, [Wave, number, number, number, number, number?][]>;
export function sfx(name: string): void {
  const a = audio();
  if (a) for (const [wave, n, wait, seconds, loud, to] of SFX[name]) note(wave, n, a.ctx.currentTime + wait, seconds, 2.2 * loud, false, to);
}
