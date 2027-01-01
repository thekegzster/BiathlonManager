// Every sound is made here, out of noise and tones; there are no sound files.
import { CALL_RATE, type Call, crowdCall } from "./crowd_call.ts";

let ctx: AudioContext | null = null, out: GainNode | null = null, song: GainNode | null = null, volume = 0.6, songVolume = 0.6, noise: AudioBuffer | null = null;
/** Where the sound that is being made goes: straight out, or through something that makes it quieter. */
let target: AudioNode;

export interface Audio {
  ctx: AudioContext;
  music: GainNode;
  /** How bright the music is. */
  tone: BiquadFilterNode;
}
let all: Audio | null = null;
function open(): Audio {
  ctx = new AudioContext();
  out = ctx.createGain();
  // Several sounds at once never get harsh
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -9;
  limit.ratio.value = 12;
  limit.attack.value = 0.002;
  out.connect(limit).connect(ctx.destination);
  noise = ctx.createBuffer(1, 2 * ctx.sampleRate, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;
  // The music goes through a big, soft room
  const music = ctx.createGain(), tone = ctx.createBiquadFilter(), room = ctx.createConvolver(), echo = ctx.createBuffer(2, 3.5 * ctx.sampleRate, ctx.sampleRate), wet = ctx.createGain();
  for (const side of [0, 1]) {
    const x = echo.getChannelData(side);
    for (let i = 0; i < x.length; i++) x[i] = (2 * Math.random() - 1) * (1 - i / x.length) ** 3;
  }
  room.buffer = echo;
  wet.gain.value = 0.7;
  tone.type = "lowpass";
  tone.frequency.value = 1900;
  music.gain.value = 0;
  song = ctx.createGain();
  music.connect(tone).connect(song).connect(ctx.destination);
  tone.connect(room).connect(wet).connect(song);
  out.gain.value = volume;
  song.gain.value = 1.4 * songVolume;
  setTimeout(gather, 300);
  return { ctx, music, tone };
}
/** Everything that plays; null when it is all turned off. */
export function audio(): Audio | null {
  if (volume <= 0 && songVolume <= 0) {
    if (ctx?.state === "running") void ctx.suspend();
    return null;
  }
  all ??= open();
  if (ctx!.state === "suspended" && !document.hidden) void ctx!.resume();
  return all;
}
export function setVolume(sounds: number, music: number): void {
  volume = sounds;
  songVolume = music;
  if (!all || !audio()) return;
  // Slides there, without a click
  out!.gain.setTargetAtTime(volume, ctx!.currentTime, 0.03);
  song!.gain.setTargetAtTime(1.4 * songVolume, ctx!.currentTime, 0.1);
}

/** A burst of filtered noise that fades out. */
function burst(type: BiquadFilterType, frequency: number, loud: number, seconds: number, wait = 0, attack = 0.002): void {
  const at = ctx!.currentTime + wait, from = ctx!.createBufferSource(), filter = ctx!.createBiquadFilter(), gain = ctx!.createGain();
  from.buffer = noise;
  from.loop = true;
  Object.assign(filter, { type });
  filter.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(loud, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + seconds);
  from.connect(filter).connect(gain).connect(target);
  from.start(at, Math.random());
  from.stop(at + attack + seconds + 0.05);
}
const calls: Record<Call, AudioBuffer[]> = { eyy: [], ahh: [] }, last: Record<Call, number> = { eyy: -1, ahh: -1 };
const CALLS = 4;
/** Makes the crowd ready a voice at a time, so that nothing on screen has to wait for it. */
function gather(call: Call = "eyy", making = crowdCall(call)): void {
  const made = making.next();
  if (!made.done) return void setTimeout(gather, 8, call, making);
  const buffer = ctx!.createBuffer(2, made.value[0].length, CALL_RATE);
  made.value.forEach((x, i) => buffer.copyToChannel(x as Float32Array<ArrayBuffer>, i));
  calls[call].push(buffer);
  if (calls.ahh.length < CALLS) gather(call === "eyy" ? "ahh" : "eyy");
}
/** The crowd calls out, never twice in a row the same way. */
function shout(call: Call, loud: number): void {
  const all = calls[call];
  if (!all.length) return;
  const from = ctx!.createBufferSource(), gain = ctx!.createGain();
  let i = Math.floor(Math.random() * all.length);
  if (i === last[call]) i = (i + 1) % all.length;
  last[call] = i;
  from.buffer = all[i];
  from.playbackRate.value = 0.96 + 0.08 * Math.random();
  gain.gain.value = loud;
  from.connect(gain).connect(target);
  from.start();
}
function tone(frequency: number, loud: number, seconds: number, wait = 0, to = frequency, type: OscillatorType = "sine"): void {
  const at = ctx!.currentTime + wait, from = ctx!.createOscillator(), gain = ctx!.createGain();
  from.type = type;
  from.frequency.setValueAtTime(frequency, at);
  from.frequency.exponentialRampToValueAtTime(to, at + seconds);
  gain.gain.setValueAtTime(loud, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  from.connect(gain).connect(target);
  from.start(at);
  from.stop(at + seconds + 0.05);
}

const SOUNDS = {
  shot() { burst("highpass", 1500, 0.5, 0.05); burst("lowpass", 900, 0.6, 0.16); burst("lowpass", 420, 0.16, 0.7, 0.05); },
  hit() { tone(1850, 0.14, 0.35, 0.09); tone(2790, 0.07, 0.22, 0.09); },
  miss() { burst("lowpass", 260, 0.35, 0.14, 0.09); },
  bolt() { burst("bandpass", 2600, 0.12, 0.03); burst("bandpass", 1900, 0.14, 0.04, 0.12); },
  boltOpen() { burst("bandpass", 2400, 0.13, 0.03); burst("bandpass", 1500, 0.1, 0.12, 0.03, 0.03); burst("bandpass", 2000, 0.16, 0.04, 0.14); },
  boltShut() { burst("bandpass", 1300, 0.1, 0.1, 0, 0.03); burst("bandpass", 2300, 0.2, 0.04, 0.09); burst("lowpass", 500, 0.16, 0.06, 0.1); },
  /** A round against metal. */
  round() { tone(2300, 0.03, 0.09); burst("highpass", 3000, 0.05, 0.03); },
  heart() { tone(62, 0.4, 0.13, 0, 44); tone(54, 0.24, 0.12, 0.16, 40); },
  breathIn() { burst("bandpass", 900, 0.035, 0.7, 0, 0.5); },
  breathOut() { burst("bandpass", 560, 0.05, 0.8, 0, 0.3); },
  glide() { burst("bandpass", 1700, 0.13, 0.3, 0, 0.08); },
  power() { burst("bandpass", 2300, 0.22, 0.3, 0, 0.05); tone(90, 0.16, 0.1, 0, 60); },
  slip() { burst("bandpass", 700, 0.28, 0.2, 0, 0.02); },
  cheer() { burst("bandpass", 1050, 0.4, 2.6, 0, 0.35); burst("bandpass", 1900, 0.16, 2.1, 0.1, 0.4); },
  /** What a home crowd does at every hit, and at every miss. */
  roar() { shout("eyy", 0.6); },
  groan() { shout("ahh", 0.35); },
  purr() { for (let i = 0; i < 16; i++) tone(48 + 6 * (i % 2), 0.16, 0.05, i * 0.075); },
  tap() { tone(520, 0.035, 0.05, 0, 400); },
  /** Somebody waits for the coach. */
  call() { tone(587, 0.07, 0.9); tone(880, 0.05, 1.2, 0.14); },
  bells() { for (let i = 0; i < 5; i++) tone(640 + 90 * (i % 3), 0.03, 0.22, i * 0.17 + 0.05 * Math.random(), 620, "triangle"); },
  /** Somebody skis past: the ski on the snow, the poles, and how they breathe. */
  ski() { burst("bandpass", 1350 + 500 * Math.random(), 0.3, 0.26, 0, 0.08); burst("highpass", 4200, 0.04, 0.2, 0.03, 0.08); },
  pole() { burst("highpass", 2700, 0.11, 0.03); burst("lowpass", 260, 0.3, 0.05); },
  puff() { burst("bandpass", 780, 0.2, 0.24, 0, 0.07); burst("bandpass", 1700, 0.05, 0.18, 0, 0.06); },
  /** The same on wheels and tarmac. */
  wheels() { burst("bandpass", 480 + 120 * Math.random(), 0.34, 0.28, 0, 0.08); },
  tip() { tone(3100, 0.025, 0.03); burst("highpass", 3400, 0.06, 0.02); },
  cowbell() {
    const own = 520 + 380 * Math.random(), beat = 0.12 + 0.06 * Math.random();
    for (let i = 0, n = 3 + Math.floor(4 * Math.random()); i < n; i++) for (const [by, loud, sec] of [[1, 0.05, 0.16], [1.51, 0.035, 0.11], [2.74, 0.016, 0.06]]) tone(own * by, loud * (0.7 + 0.3 * Math.random()), sec, i * beat + 0.02 * Math.random(), own * by * 0.99, "triangle");
  },
  iron() { burst("highpass", 3200, 0.05, 1.1, 0, 0.3); },
};
export type Sound = keyof typeof SOUNDS;
/** Long sounds don't pile up on themselves. */
const PAUSE: Partial<Record<Sound, number>> = { cheer: 1.5, call: 0.5, bells: 0.8 }, heard: Partial<Record<Sound, number>> = {};
/** `loud`: against the usual, for things further away. `side`: from the left (-1) to the right (1). */
export function play(name: Sound, loud = 1, side = 0): void {
  if (volume <= 0 || !audio()) return;
  const now = ctx!.currentTime;
  if (now - (heard[name] ?? -9) < (PAUSE[name] ?? 0)) return;
  heard[name] = now;
  target = out!;
  if (loud !== 1 || side) {
    const far = ctx!.createGain();
    far.gain.value = loud;
    if (side) { const pan = ctx!.createStereoPanner(); pan.pan.value = side; far.connect(pan).connect(out!); } else far.connect(out!);
    target = far;
  }
  SOUNDS[name]();
}
/** Half a second of a wood fire. */
export function crackle(): void {
  if (volume <= 0 || !audio()) return;
  target = out!;
  burst("lowpass", 180, 0.05, 0.6, 0, 0.3);
  for (let i = Math.floor(Math.random() * 4); i > 0; i--) burst("bandpass", 900 + 2200 * Math.random(), 0.03 + 0.05 * Math.random(), 0.02, 0.5 * Math.random());
}
/** A sound that goes on; the answer changes how loud it is, or stops it (null). Nothing while the sound is off. */
export function loop(frequency: number, loud: number): ((level: number | null) => void) | null {
  if (volume <= 0 || !audio()) return null;
  const from = ctx!.createBufferSource(), filter = ctx!.createBiquadFilter(), gain = ctx!.createGain();
  from.buffer = noise;
  from.loop = true;
  filter.type = "bandpass";
  filter.frequency.value = frequency;
  filter.Q.value = 0.6;
  gain.gain.value = 0.0001;
  from.connect(filter).connect(gain).connect(out!);
  from.start();
  gain.gain.linearRampToValueAtTime(loud, ctx!.currentTime + 1);
  return (level) => {
    gain.gain.cancelScheduledValues(ctx!.currentTime);
    gain.gain.setTargetAtTime(level === null ? 0.0001 : loud * level, ctx!.currentTime, 0.25);
    if (level === null) from.stop(ctx!.currentTime + 1.5);
  };
}
