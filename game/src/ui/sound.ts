// Every sound is made here, out of noise and tones; there are no sound files.
let ctx: AudioContext | null = null, out: GainNode | null = null, volume = 0.6, noise: AudioBuffer | null = null;

function start(): boolean {
  if (volume <= 0) return false;
  if (!ctx) {
    ctx = new AudioContext();
    out = ctx.createGain();
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, 2 * ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = 2 * Math.random() - 1;
  }
  if (ctx.state === "suspended") void ctx.resume();
  out!.gain.value = volume;
  return true;
}
export function setVolume(v: number): void {
  volume = v;
  if (out) out.gain.value = v;
}

/** A burst of filtered noise that fades out. */
function burst(type: BiquadFilterType, frequency: number, loud: number, seconds: number, wait = 0, attack = 0.002): void {
  const at = ctx!.currentTime + wait, from = ctx!.createBufferSource(), filter = ctx!.createBiquadFilter(), gain = ctx!.createGain();
  from.buffer = noise;
  Object.assign(filter, { type });
  filter.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(loud, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + seconds);
  from.connect(filter).connect(gain).connect(out!);
  from.start(at, Math.random());
  from.stop(at + attack + seconds + 0.05);
}
function tone(frequency: number, loud: number, seconds: number, wait = 0, to = frequency, type: OscillatorType = "sine"): void {
  const at = ctx!.currentTime + wait, from = ctx!.createOscillator(), gain = ctx!.createGain();
  from.type = type;
  from.frequency.setValueAtTime(frequency, at);
  from.frequency.exponentialRampToValueAtTime(to, at + seconds);
  gain.gain.setValueAtTime(loud, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  from.connect(gain).connect(out!);
  from.start(at);
  from.stop(at + seconds + 0.05);
}

const SOUNDS = {
  shot() { burst("highpass", 1500, 0.5, 0.05); burst("lowpass", 900, 0.6, 0.16); burst("lowpass", 420, 0.16, 0.7, 0.05); },
  hit() { tone(1850, 0.14, 0.35, 0.09); tone(2790, 0.07, 0.22, 0.09); },
  miss() { burst("lowpass", 260, 0.35, 0.14, 0.09); },
  bolt() { burst("bandpass", 2600, 0.12, 0.03); burst("bandpass", 1900, 0.14, 0.04, 0.12); },
  heart() { tone(62, 0.4, 0.13, 0, 44); tone(54, 0.24, 0.12, 0.16, 40); },
  breathIn() { burst("bandpass", 900, 0.035, 0.7, 0, 0.5); },
  breathOut() { burst("bandpass", 560, 0.05, 0.8, 0, 0.3); },
  glide() { burst("bandpass", 1700, 0.13, 0.3, 0, 0.08); },
  power() { burst("bandpass", 2300, 0.22, 0.3, 0, 0.05); tone(90, 0.16, 0.1, 0, 60); },
  slip() { burst("bandpass", 700, 0.28, 0.2, 0, 0.02); },
  cheer() { burst("bandpass", 1050, 0.4, 2.6, 0, 0.35); burst("bandpass", 1900, 0.16, 2.1, 0.1, 0.4); },
  groan() { burst("bandpass", 420, 0.22, 0.9, 0.12, 0.15); },
  purr() { for (let i = 0; i < 16; i++) tone(48 + 6 * (i % 2), 0.16, 0.05, i * 0.075); },
  iron() { burst("highpass", 3200, 0.05, 1.1, 0, 0.3); },
};
export type Sound = keyof typeof SOUNDS;
export function play(name: Sound): void {
  if (start()) SOUNDS[name]();
}
/** A sound that goes on; the answer changes how loud it is, or stops it (null). */
export function loop(frequency: number, loud: number): (level: number | null) => void {
  if (!start()) return () => {};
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
