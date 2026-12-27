// The quiet side of the sound: slow music that is made up as it goes, and what there is to hear
// around the player: wind and people at a race, the fire in the wax cabin.
import { clamp } from "../core/util.ts";
import { windAt } from "../race/wind.ts";
import { app } from "./app.ts";
import { atHome, crowded, now, racing } from "./race_state.ts";
import { type Audio, audio, crackle, loop, play } from "./sound.ts";
import { stageOpen } from "./stage.ts";

// Chords that follow each other in any order, as notes of a piano (60 is the middle C)
const CHORDS = [[38, 57, 61, 64, 66], [35, 54, 57, 61, 62], [43, 55, 59, 62, 66], [40, 55, 59, 62, 66], [42, 57, 61, 64, 69], [45, 57, 59, 62, 64]];
const TUNE = [66, 69, 71, 74, 76, 78, 81]; // goes with all of them
const CHORD_SEC = 11, SWELL = 4.5;
const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12);

let chord = -1, nextChord = 0, nextNote = 0, step = 3, rest = 0;
function pad({ ctx, music }: Audio, note: number, at: number, loud: number): void {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(loud, at + SWELL);
  gain.gain.setValueAtTime(loud, at + CHORD_SEC - 1);
  gain.gain.linearRampToValueAtTime(0, at + CHORD_SEC + SWELL);
  gain.connect(music);
  for (const off of [-4, 4]) { // two that are not quite in tune sound warmer than one
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = hertz(note);
    o.detune.value = off;
    o.connect(gain);
    o.start(at);
    o.stop(at + CHORD_SEC + SWELL + 0.1);
  }
}
function pluck({ ctx, music }: Audio, note: number, at: number, loud: number): void {
  for (const [times, share, seconds] of [[1, 1, 3.4], [2, 0.22, 1.8], [3, 0.06, 0.8]]) {
    const o = ctx.createOscillator(), gain = ctx.createGain();
    o.frequency.value = hertz(note) * times;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loud * share, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.00005, at + seconds);
    o.connect(gain).connect(music);
    o.start(at);
    o.stop(at + seconds + 0.05);
  }
}
/** Writes the next seconds of the music. `busy`: with a tune, otherwise only the chords. */
function compose(a: Audio, busy: boolean): void {
  const t = a.ctx.currentTime;
  if (nextChord < t) nextChord = nextNote = t + 0.2; // at the start, and after a break
  if (nextChord < t + 2) {
    chord = (chord + 1 + Math.floor(Math.random() * (CHORDS.length - 1))) % CHORDS.length;
    CHORDS[chord].forEach((note, i) => pad(a, note, nextChord, i === 0 ? 0.05 : 0.022));
    nextChord += CHORD_SEC;
  }
  while (nextNote < t + 2) {
    // Up and down the scale in small steps, with a rest after every few notes
    step = clamp(step + Math.floor(Math.random() * 5) - 2, 0, TUNE.length - 1);
    if (busy) pluck(a, TUNE[step], nextNote, 0.03 + 0.03 * Math.random());
    nextNote += rest-- > 0 ? [0.7, 1.4, 1.4, 2.1][Math.floor(Math.random() * 4)] : 5 + 5 * Math.random();
    if (rest < 0) rest = 2 + Math.floor(Math.random() * 4);
  }
}

type Loop = ReturnType<typeof loop>;
const around: { wind: Loop | null; crowd: Loop | null } = { wind: null, crowd: null };
function surround(what: keyof typeof around, frequency: number, level: number): void {
  if (level > 0) (around[what] ??= loop(frequency, 1))?.(level);
  else if (around[what]) {
    around[what]!(null);
    around[what] = null;
  }
}
let begun = false;
function listen(): void {
  const a = begun ? audio() : null;
  if (!a) {
    surround("wind", 0, 0);
    surround("crowd", 0, 0);
    return;
  }
  if (app.screen === "pro") { // plays its own
    a.music.gain.setTargetAtTime(0, a.ctx.currentTime, 0.2);
    surround("wind", 0, 0);
    surround("crowd", 0, 0);
    return;
  }
  const stage = stageOpen(), cabin = !!document.querySelector(".shack"), race = !stage && racing();
  const t = a.ctx.currentTime;
  // In a race the music steps back; at the range and on the last metres there is none
  a.music.gain.setTargetAtTime(stage ? 0 : race ? 0.4 : cabin ? 0.6 : 1, t, stage ? 0.4 : 1.5);
  a.tone.frequency.setTargetAtTime(cabin ? 500 : race ? 1100 : 1900, t, 0.8);
  if (!stage) compose(a, !race);
  const range = race && now.running && now.race!.events.some((e) => e.nation === now.nation && e.tStart <= now.time && e.tEnd > now.time && (e.checkpointType === "SHOOT" || (e.isFinish && e.tEnd - now.time < 25)));
  surround("wind", 380, race ? 0.012 + 0.03 * Math.abs(windAt(now.race!.engine.wind, now.time)) : 0);
  surround("crowd", 680, race && crowded() ? (range ? 0.03 : 0.01) * (atHome() ? 2 : 1) : 0);
  if (cabin) crackle();
}
setInterval(listen, 500);
// A page may only make a sound once somebody has clicked in it
const begin = () => { begun = true; };
addEventListener("pointerdown", begin, { once: true });
addEventListener("keydown", begin, { once: true });
document.addEventListener("visibilitychange", () => {
  const a = begun && audio();
  if (a) void (document.hidden ? a.ctx.suspend() : a.ctx.resume());
});
document.addEventListener("click", (e) => { if ((e.target as Element).closest?.("button, [role=button], summary") && !stageOpen() && app.screen !== "pro") play("tap"); });
