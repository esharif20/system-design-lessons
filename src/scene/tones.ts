// Category tones for scene faces, built in OKLCH and converted to sRGB hex once at load.
// One hue, one meaning (redesign spec §5); each hue is at least 15° from the accent (262°) and status.
import type { Op, Tone } from "./types";

type Lch = [l: number, c: number, h: number];

// Top-face targets from the spec. The sides keep hue and chroma and step down in lightness.
const TOP: Record<Tone, Lch> = {
  neutral: [0.97, 0.005, 255],
  compute: [0.95, 0.035, 240],
  memory: [0.95, 0.045, 190],
  storage: [0.95, 0.04, 305],
  async: [0.96, 0.06, 95],
  model: [0.95, 0.045, 355],
};
const LEFT = 0.91 / 0.97;
const RIGHT = 0.85 / 0.97;
const FLOOR = 0.9 / 0.97; // footprint tile, one step darker than the left face

export type Faces = { top: string; left: string; right: string; bevelLeft: string; bevelRight: string; floor: string };

export function oklchToHex([l, c, h]: Lch): string {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return "#" + lin.map((v) => {
    const s = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, s)) * 255).toString(16).padStart(2, "0");
  }).join("");
}

const scaled = ([l, c, h]: Lch, k: number): Lch => [l * k, c, h];

export const TONES: Record<Tone, Faces> = Object.fromEntries(
  (Object.keys(TOP) as Tone[]).map((t) => {
    const top = TOP[t];
    return [t, {
      top: oklchToHex(top),
      left: oklchToHex(scaled(top, LEFT)),
      right: oklchToHex(scaled(top, RIGHT)),
      bevelLeft: oklchToHex(scaled(top, (1 + LEFT) / 2)),
      bevelRight: oklchToHex(scaled(top, (LEFT + RIGHT) / 2)),
      floor: oklchToHex(scaled(top, FLOOR)),
    }];
  }),
) as Record<Tone, Faces>;

export const INK = "#14181f";
export const BAD = "#c2410c";
export const WARN = "#b45309";

// Desaturated warm-coral faces for down, crashed, corrupted, or failing components.
const FAULT_TOP: Lch = [0.91, 0.045, 32];
export const FAULT_FACES: Faces = {
  top: oklchToHex(FAULT_TOP),
  left: oklchToHex(scaled(FAULT_TOP, LEFT)),
  right: oklchToHex(scaled(FAULT_TOP, RIGHT)),
  bevelLeft: oklchToHex(scaled(FAULT_TOP, (1 + LEFT) / 2)),
  bevelRight: oklchToHex(scaled(FAULT_TOP, (LEFT + RIGHT) / 2)),
  floor: oklchToHex(scaled(FAULT_TOP, FLOOR)),
};

export const SHARD_COLOUR = {
  shardA: oklchToHex([0.5, 0.11, 215]),
  shardB: oklchToHex([0.48, 0.14, 285]),
} as const;

// Packet fills per operation. Shape carries the meaning too (packets.ts), so colour is never alone.
export const OP_COLOUR: Record<Op, string> = {
  read: oklchToHex([0.5, 0.11, 220]),
  write: oklchToHex([0.47, 0.13, 305]),
  fanout: oklchToHex([0.6, 0.13, 80]),
  reply: INK,
  fail: BAD,
};

export const OP_LABEL: Record<Op, string> = { read: "Read", write: "Write", fanout: "Fan-out copy", reply: "Reply", fail: "Failed" };

// WCAG relative luminance contrast of two hex colours.
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
