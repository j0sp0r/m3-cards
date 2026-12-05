// The label ages with the album: white paper for this year's record, yellowed
// and spotted for one from sixty years ago. The pattern is drawn from a seed
// made of the artist and the album, so the same record always wears the same
// stains — on every device, every time it plays.

export const AGE_SPAN_YEARS = 60;

/** 0 for a new record, 1 for one sixty years old or more; 0 without a year. */
export function ageOf(year: number | undefined, now = new Date().getFullYear()): number {
  if (!year || !Number.isFinite(year)) return 0;
  return Math.min(1, Math.max(0, (now - year) / AGE_SPAN_YEARS));
}

/** A 32-bit hash of the text (FNV-1a). */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small, fast, seeded generator, 0 ≤ x < 1. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NEW_PAPER = [247, 243, 234];
const OLD_PAPER = [226, 205, 152];

/** The paper's colour at an age: off-white to yellowed. */
export function paperColor(age: number): string {
  const a = Math.min(1, Math.max(0, age));
  const c = NEW_PAPER.map((n, i) => Math.round(n + (OLD_PAPER[i] - n) * a));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Ink stays dark enough to read on the darkest paper: it fades by at most 15 %. */
export function inkOpacity(age: number): number {
  return 1 - 0.15 * Math.min(1, Math.max(0, age));
}

/** The cover under the label: a little bleached, a little warmer. */
export function coverFilter(age: number): string {
  const a = Math.min(1, Math.max(0, age));
  if (a === 0) return "none";
  return `sepia(${(a * 0.45).toFixed(2)}) saturate(${(1 - a * 0.35).toFixed(2)})`;
}

export interface Stain {
  x: number;
  y: number;
  r: number;
  opacity: number;
}

/** Stains on a w×h strip: none on a new label, up to seven on an old one. */
export function stains(seed: number, age: number, w: number, h: number): Stain[] {
  const a = Math.min(1, Math.max(0, age));
  const next = rng(seed ^ 0x5bd1e995);
  const count = Math.round(a * 7);
  const out: Stain[] = [];
  for (let i = 0; i < count; i++) {
    out.push({
      x: next() * w,
      y: next() * h,
      r: 1.5 + next() * 5,
      opacity: 0.06 + a * 0.22 * next(),
    });
  }
  return out;
}

/**
 * The strip's outline as a path, its top and bottom edges a little uneven as
 * the label ages (worn paper), straight when new.
 */
export function paperPath(seed: number, age: number, x: number, y: number, w: number, h: number): string {
  const a = Math.min(1, Math.max(0, age));
  const next = rng(seed ^ 0x9e3779b9);
  const steps = 12;
  const amp = a * 1.1;
  const top: string[] = [];
  const bottom: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const px = x + (w * i) / steps;
    top.push(`${px.toFixed(1)} ${(y + (next() - 0.5) * 2 * amp).toFixed(1)}`);
  }
  for (let i = steps; i >= 0; i--) {
    const px = x + (w * i) / steps;
    bottom.push(`${px.toFixed(1)} ${(y + h + (next() - 0.5) * 2 * amp).toFixed(1)}`);
  }
  return `M ${top.join(" L ")} L ${bottom.join(" L ")} Z`;
}
