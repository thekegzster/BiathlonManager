// What the day does to a shooting: the sun that blinds, long shadows, fog that comes and goes, the
// lamps at night, and snow in the air and on the sights. It is in the way of the eye, as at a real
// range; where the bullets land is up to aiming.ts.
import type { Mood } from "./places.ts";
import { scatter } from "./stage.ts";

type Draw = CanvasRenderingContext2D;
/** Slow and never the same, from 0 to 1: clouds before the sun, banks of fog. */
const drifting = (t: number) => 0.5 + 0.28 * Math.sin(t * 0.31) + 0.22 * Math.sin(t * 0.73 + 1.7);
const soft = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };

export interface Air {
  mood: Mood;
  snow: number;
  wind: number;
  t: number;
  /** The first target, how far it is to the next one, and the size of everything around them. */
  x: number;
  y: number;
  gap: number;
  size: number;
}
/** Over the targets, before the sights. */
export function overTheRange(c: Draw, w: number, h: number, { mood, snow, wind, t, x, y, gap, size }: Air): void {
  c.save();
  if (mood === "bright") {
    // The sun over the targets. When a cloud passes there is time for a good shot
    const sun = soft(1.5 * drifting(t) - 0.15), sx = x + 4.6 * gap, sy = y - size * 9;
    c.fillStyle = `rgba(38,58,86,${0.2 * (1 - sun)})`;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = "lighter";
    const glare = c.createRadialGradient(sx, sy, 0, sx, sy, Math.max(w, h) * 0.95);
    glare.addColorStop(0, `rgba(255,250,232,${0.95 * sun})`);
    glare.addColorStop(0.16, `rgba(255,244,214,${0.5 * sun})`);
    glare.addColorStop(0.5, `rgba(255,240,208,${0.27 * sun})`);
    glare.addColorStop(1, `rgba(255,240,210,${0.1 * sun})`);
    c.fillStyle = glare;
    c.fillRect(0, 0, w, h);
    // Rings of light in the glass
    const mx = w / 2 - sx, my = h * 0.47 - sy;
    for (const [at, r, a] of [[0.55, 0.5, 0.07], [0.8, 0.9, 0.05], [1.2, 0.35, 0.09]]) {
      c.fillStyle = `rgba(190,225,255,${a * sun})`;
      c.beginPath();
      c.arc(sx + mx * at, sy + my * at, size * 2 * r, 0, 7);
      c.fill();
    }
  } else if (mood === "late") {
    // The low sun from the side: the shadows of the trees lie across some of the targets and sway in the wind
    for (let i = 0; i < 3; i++) {
      const at = x + gap * (4.6 * scatter(Math.floor(t / 97) + 7 * i) - 0.3) + size * 0.5 * Math.abs(wind) * Math.sin(t * 1.3 + i), wide = size * (1.7 + 1.5 * scatter(i + 31)), lean = size * 3.2;
      const g = c.createLinearGradient(at - wide, 0, at + wide, 0);
      g.addColorStop(0, "rgba(36,44,84,0)");
      g.addColorStop(0.25, "rgba(36,44,84,0.42)");
      g.addColorStop(0.75, "rgba(36,44,84,0.42)");
      g.addColorStop(1, "rgba(36,44,84,0)");
      c.save();
      c.transform(1, 0, -lean / (size * 6), 1, lean * y / (size * 6), 0);
      c.fillStyle = g;
      c.fillRect(at - wide, y - size * 2.6, wide * 2, h - y + size * 2.6);
      c.restore();
    }
    c.globalCompositeOperation = "lighter";
    const warm = c.createLinearGradient(0, 0, w, h * 0.5);
    warm.addColorStop(0, "rgba(255,170,80,0.3)");
    warm.addColorStop(0.6, "rgba(255,160,90,0.07)");
    c.fillStyle = warm;
    c.fillRect(0, 0, w, h);
  } else if (mood === "dusk" || mood === "night") {
    // Dark all around, and pools of light from the masts on the targets
    const dark = mood === "night" ? 0.62 : 0.42, mid = x + 2 * gap, pool = c.createRadialGradient(mid, y + size, size * 2, mid, y + size, Math.max(4.2 * gap, size * 9));
    pool.addColorStop(0, "rgba(6,10,26,0.04)");
    pool.addColorStop(0.55, `rgba(6,10,26,${0.35 * dark})`);
    pool.addColorStop(1, `rgba(6,10,26,${dark})`);
    c.fillStyle = pool;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = "lighter";
    for (const side of [-1, 1]) {
      const lx = mid + side * 3.4 * gap, ly = y - size * 8.5, hum = 0.94 + 0.06 * Math.sin(t * 11 + side), lamp = c.createRadialGradient(lx, ly, 0, lx, ly, size * 5);
      lamp.addColorStop(0, `rgba(240,246,255,${0.95 * hum})`);
      lamp.addColorStop(0.08, `rgba(200,220,255,${0.4 * hum})`);
      lamp.addColorStop(1, "rgba(150,185,255,0)");
      c.fillStyle = lamp;
      c.fillRect(lx - size * 5, ly - size * 5, size * 10, size * 10);
    }
  }
  // What hangs in the air: fog in banks that drift with the wind, and the veil of heavy snow
  const veil = mood === "fog" ? 0.34 : mood === "flat" ? 0.1 : snow >= 0.3 ? 0.07 + 0.11 * snow : 0;
  if (veil) {
    c.globalCompositeOperation = "source-over";
    const color = mood === "night" ? "120,138,170" : "214,221,229";
    c.fillStyle = `rgba(${color},${veil * (0.62 + 0.38 * drifting(t * 1.2))})`;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < (mood === "flat" ? 0 : 5); i++) {
      const wide = w * (0.3 + 0.25 * scatter(i + 3)), way = Math.sign(wind) || 1, run = w + 2 * wide, at = ((scatter(i + 9) * run + way * t * (16 + 60 * Math.abs(wind)) * (0.6 + scatter(i))) % run + run) % run - wide, up = y + size * (3.4 * scatter(i + 17) - 1.9);
      const bank = c.createRadialGradient(0, 0, 0, 0, 0, wide);
      bank.addColorStop(0, `rgba(${color},${veil * 0.95})`);
      bank.addColorStop(1, `rgba(${color},0)`);
      c.save();
      c.translate(at, up);
      c.scale(1, 0.24);
      c.fillStyle = bank;
      c.fillRect(-wide, -wide, 2 * wide, 2 * wide);
      c.restore();
    }
  }
  c.restore();
}

/** Snow that has piled up along the top of something. */
export function drifted(c: Draw, x: number, y: number, wide: number, high: number, seed: number): void {
  c.fillStyle = "#f7fafd";
  c.beginPath();
  c.moveTo(x - high * 0.3, y + high * 0.25);
  const steps = 18;
  for (let i = 0; i <= steps; i++) c.lineTo(x + wide * i / steps, y - high * (0.45 + 0.6 * scatter(i + 40 * seed + 77)) * Math.sin(Math.PI * Math.min(1, 0.12 + 0.76 * i / steps + 0.06)) ** 0.5);
  c.lineTo(x + wide + high * 0.3, y + high * 0.25);
  c.fill();
}

interface Near { ring: number; size: number; snow: number; near: number; wind: number; t: number; w: number; h: number; kick: number }
/** Snow that settles on the ring in front, and big flakes right before the eye. */
export function onTheSights(c: Draw, x: number, y: number, { ring, size, snow, near, wind, t, w, h, kick }: Near): void {
  if (near < 0.3) return;
  const lumps = 26, r = ring + size * 0.3;
  c.fillStyle = "#f4f8fc";
  for (let i = 0; i < lumps; i++) {
    const own = scatter(i + 5), grown = soft((snow - 0.55 * own) * 2.2);
    if (!grown) continue;
    // Mostly on top of the ring, and inside at the bottom
    const inside = i % 3 === 0, a = inside ? Math.PI * (0.22 + 0.56 * scatter(i + 60)) : Math.PI * (1.08 + 0.84 * scatter(i + 90)), at = inside ? ring + size * 0.02 : r;
    c.beginPath();
    c.arc(x + Math.cos(a) * at, y + Math.sin(a) * at, size * (0.1 + 0.13 * scatter(i + 120)) * grown, 0, 7);
    c.fill();
  }
  // A shot shakes it off
  if (kick > 0.04) for (let i = 0; i < 12; i++) {
    const a = Math.PI * (1.1 + 0.8 * scatter(i + 200)), fall = 1 - kick;
    c.globalAlpha = kick;
    c.beginPath();
    c.arc(x + Math.cos(a) * r * (1 + 0.5 * fall), y + Math.sin(a) * r + size * 3.4 * fall * fall, size * 0.09, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
  for (let i = 0; i < Math.round(5 * near); i++) {
    const run = 1.6 + 1.4 * scatter(i + 300), part = (t / run + scatter(i + 310)) % 1, turn = Math.floor(t / run + scatter(i + 310)), big = Math.min(w, h) * (0.012 + 0.02 * scatter(i + 7 * turn));
    const fx = w * scatter(i + 13 * turn + 400) + (wind * 900 + 40) * (part - 0.5), fy = -60 + (h + 120) * part, blur = c.createRadialGradient(fx, fy, 0, fx, fy, big);
    blur.addColorStop(0, "rgba(255,255,255,0.5)");
    blur.addColorStop(0.6, "rgba(255,255,255,0.3)");
    blur.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = blur;
    c.beginPath();
    c.arc(fx, fy, big, 0, 7);
    c.fill();
  }
}
