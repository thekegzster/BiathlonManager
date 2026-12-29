// Skiers as the player's athlete sees them: the others from behind, and their own skis and poles.
import { clamp, sortBy } from "../core/util.ts";
import { flagColors } from "./theme.ts";

/** Nobody races in white. */
export const suitOf = (nation: string): string[] => sortBy(flagColors(nation), (c) => c === "#ffffff" ? 1 : 0);

/** How somebody is doing: `tired` from 0 to 1, `gone` when they have given up, `going` when they attack. */
export interface Shape {
  tired: number;
  gone?: boolean;
  going?: boolean;
  /** Their breath shows in the cold. */
  breath?: boolean;
}
/** Somebody else, from behind. `k`: pixels a metre. */
export function skier(c: CanvasRenderingContext2D, p: { x: number; y: number; k: number }, r: { name: string; nation: string }, t: number, image?: HTMLImageElement, shape: Shape = { tired: 0 }): void {
  const k = p.k, [suit, trim] = suitOf(r.nation), { tired, gone, going } = shape, turn = t * 5.2 + r.name.length;
  // Fresh, both sides are the same; tired, they get ragged and sway, and the head hangs
  const swing = clamp(Math.sin(turn) + tired * 0.45 * Math.sin(turn * 0.63 + 1), -1.3, 1.3) * (gone ? 0.5 : going ? 1.35 : 1), x = p.x + swing * k * 0.12, y = p.y, sway = tired * 0.17 * Math.sin(turn * 0.5), low = (gone ? 0.2 : 0.11 * tired) + (going ? 0.08 : 0);
  c.lineCap = "round";
  const line = (color: string, wide: number, ...at: [number, number][]) => {
    c.strokeStyle = color;
    c.lineWidth = Math.max(1, k * wide);
    c.beginPath();
    // The body bends from the hips up
    for (const [a, b] of at) { const up = clamp((b - 0.5) / 1.1, 0, 1); c.lineTo(x + (a + sway * up) * k, y - (b - low * up) * k); }
    c.stroke();
  };
  c.fillStyle = "rgba(40,60,80,0.18)";
  c.beginPath();
  c.ellipse(x, y, k * 0.6, k * 0.09, 0, 0, 7);
  c.fill();
  line("#1c222a", 0.05, [-0.12, 0.02], [-0.5 - 0.2 * swing, 0.12]);
  line("#1c222a", 0.05, [0.12, 0.02], [0.5 - 0.2 * swing, 0.12]);
  line(suit, 0.17, [-0.12, 0.06], [-0.15 - 0.05 * swing, 0.45], [-0.07, 0.86]);
  line(suit, 0.17, [0.12, 0.06], [0.15 - 0.05 * swing, 0.45], [0.07, 0.86]);
  line(suit, 0.36, [0, 0.92], [0, 1.32]);
  line(trim ?? "#fff", 0.09, [-0.12, 1.04], [0.12, 1.04]);
  // The rifle on the back
  line("#20262d", 0.07, [-0.13, 0.95], [0.14, 1.55]);
  for (const side of [-1, 1]) {
    line(suit, 0.1, [side * 0.18, 1.35], [side * (0.36 + 0.08 * swing), 1.08 + 0.12 * swing]);
    line("#39424d", 0.025, [side * (0.36 + 0.08 * swing), 1.12 + 0.12 * swing], [side * 0.52, 0.02]);
  }
  c.fillStyle = suit;
  c.beginPath();
  const headX = x + 1.15 * sway * k, headY = y - k * (1.62 - low * 1.1 - 0.06 * tired);
  c.arc(headX, headY, k * 0.135, 0, 7);
  c.fill();
  if (shape.breath && k > 12) {
    // The worse they are, the bigger the cloud
    const age = (t * (0.7 + 0.5 * tired)) % 1, r = k * (0.1 + (0.2 + 0.25 * tired) * age), mx = headX + k * (0.18 + 0.25 * age), my = headY - k * 0.12 * age, mist = c.createRadialGradient(mx, my, 0, mx, my, r);
    mist.addColorStop(0, `rgba(255,255,255,${(0.15 + 0.5 * tired) * (1 - age)})`);
    mist.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = mist;
    c.fillRect(mx - r, my - r, 2 * r, 2 * r);
  }
  if (k < 15) return;
  const high = Math.min(22, Math.max(11, k * 0.2)), top = y - k * 1.9 - high;
  if (image?.complete && image.naturalWidth) c.drawImage(image, x - high * 0.75, top - high * 0.4, high * 1.5, high);
  c.fillStyle = "#fff";
  c.strokeStyle = "rgba(8,12,18,0.85)";
  c.lineWidth = high * 0.24;
  c.lineJoin = "round";
  c.font = `700 ${high * 0.82}px Inter, "Segoe UI", sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.strokeText(r.name, x, top - high * 0.6);
  c.fillText(r.name, x, top - high * 0.6);
}

/** The athlete's own skis and poles. `at`: how far into the stroke they are; `plant`: 1 when the poles have just hit the snow. */
export function ownSkis(c: CanvasRenderingContext2D, w: number, h: number, bob: number, nation: string, side: "left" | "right" | null, at: number, plant: number): void {
  const cx = w / 2;
  for (const way of [-1, 1]) {
    const working = (side === "left") === (way < 0) && side !== null, out = working ? 0.05 + 0.1 * at : 0.15 - 0.06 * at, x = cx + way * w * 0.055;
    c.save();
    c.translate(x, h * 1.03 + bob * 90);
    c.rotate(way * (0.1 + out));
    const g = c.createLinearGradient(0, -h * 0.3, 0, 0);
    g.addColorStop(0, "#1d2733");
    g.addColorStop(1, "#0f1720");
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-w * 0.0085, 0);
    c.lineTo(-w * 0.0055, -h * 0.27);
    c.quadraticCurveTo(0, -h * 0.315, w * 0.0055, -h * 0.27);
    c.lineTo(w * 0.0085, 0);
    c.fill();
    c.fillStyle = suitOf(nation)[0];
    c.fillRect(-w * 0.0045, -h * 0.2, w * 0.009, h * 0.08);
    c.restore();
    // Poles swing forward and are planted with every stroke
    const reach = plant, hx = cx + way * w * (0.2 - 0.02 * reach), hy = h * (0.86 - 0.13 * reach), px = cx + way * w * 0.17, py = h * (0.98 - 0.26 * (1 - reach) * (at < 1 ? 1 - at : 0) - 0.06);
    c.strokeStyle = "#2a333e";
    c.lineWidth = 5;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(hx, hy);
    c.lineTo(px - way * w * 0.012, Math.min(py, h * 0.97) + h * 0.03);
    c.stroke();
    c.strokeStyle = suitOf(nation)[0];
    c.lineWidth = h * 0.075;
    c.beginPath();
    c.moveTo(cx + way * w * 0.33, h * 1.1);
    c.lineTo(hx, hy);
    c.stroke();
    c.fillStyle = "#161c24";
    c.beginPath();
    c.arc(hx, hy, h * 0.043, 0, 7);
    c.fill();
  }
}
