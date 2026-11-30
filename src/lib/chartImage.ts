/**
 * Draws the chart into a 72×16 bitmap: the brushing view (quarters, plaque, progress) and the tooth tracker view.
 * Pure functions of their inputs, so the app redraws only when the result would differ.
 */

import { Bitmap, shade } from "./bitmap.ts";
import { HEIGHT, LOWER_GUM_Y, toothTop, UPPER_GUM_Y, WIDTH, type Chart, type Quarter, type Tooth } from "./chart.ts";
import type { Palette } from "./theme.ts";
import type { ToothState } from "./teeth.ts";

/** What the brushing chart shows: the active quarter, how far it is brushed, and the whole session's progress. */
export interface BrushFrame {
  phase: "countin" | "brushing" | "done";
  quarter: Quarter;
  quarterProgress: number;
  progress: number;
}

export interface PlaquePixel {
  x: number;
  y: number;
  dark: boolean;
}

/** Small deterministic PRNG (mulberry32), so plaque lands in the same places every session. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function toothHeight(t: Tooth, state: ToothState): number {
  return state === "a" ? t.height + 1 : t.height;
}

/**
 * The plaque of one quarter, in the order it disappears. Each tooth gets about one plaque pixel per five of its
 * pixels, more of them near the gum line where plaque really sits.
 */
export function plaqueFor(c: Chart, quarter: Quarter, teeth: string | null): PlaquePixel[] {
  const out: PlaquePixel[] = [];
  for (const t of c.teeth) {
    if (t.quarter !== quarter) continue;
    const state = (teeth?.[t.index] ?? "p") as ToothState;
    if (state === "l") continue;
    const h = toothHeight(t, state);
    const top = toothTop(t, h);
    const rand = rng(t.fdi * 7919);
    const count = Math.max(2, Math.round((t.width * h) / 5));
    const taken = new Set<number>();
    for (let tries = 0; taken.size < count && tries < count * 8; tries++) {
      const x = t.x + Math.floor(rand() * t.width);
      // Square the random number to pull pixels towards the gum line.
      const fromGum = Math.floor(rand() * rand() * h);
      const y = t.jaw === "upper" ? top + fromGum : top + h - 1 - fromGum;
      const key = y * WIDTH + x;
      if (taken.has(key)) continue;
      taken.add(key);
      out.push({ x, y, dark: rand() < 0.35 });
    }
  }
  // Shuffle the whole quarter so the plaque goes away scattered, not tooth by tooth.
  const rand = rng(1000 + quarter);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

function drawTooth(b: Bitmap, t: Tooth, h: number, color: string): void {
  const top = toothTop(t, h);
  b.rect(t.x, top, t.width, h, color);
  if (t.molar) return;
  // Shape the biting edge: canines come to a point, incisors get softened corners.
  const tipY = t.jaw === "upper" ? top + h - 1 : top;
  if (t.kind === "canine") {
    b.set(t.x, tipY, "none");
    b.set(t.x + t.width - 1, tipY, "none");
  } else {
    const soft = shade(color, 0.7);
    b.set(t.x, tipY, soft);
    b.set(t.x + t.width - 1, tipY, soft);
  }
}

function drawGums(b: Bitmap, pal: Palette, progress: number): void {
  b.rect(0, UPPER_GUM_Y, WIDTH, 1, pal.gum);
  const filled = Math.round(Math.max(0, Math.min(1, progress)) * WIDTH);
  b.rect(0, LOWER_GUM_Y, WIDTH, 1, pal.gum);
  b.rect(0, LOWER_GUM_Y, filled, 1, pal.progress);
}

type QuarterLook = "clean" | "active" | "dim";

function look(f: BrushFrame, q: Quarter): QuarterLook {
  if (f.phase === "done" || (f.phase === "brushing" && q < f.quarter)) return "clean";
  if (f.phase === "brushing" && q === f.quarter) return "active";
  return "dim";
}

/** The chart of a running session, kept between frames so each second only touches the pixels that change. */
export interface BrushChart {
  readonly bitmap: Bitmap;
  /** Brings the bitmap to this frame. Returns whether any pixel changed. */
  update(f: BrushFrame): boolean;
}

/**
 * The brushing view. Quarters already brushed are clean, the active one is bright and loses its plaque as its time
 * runs, the ones still to come are dim with plaque; at the end, all of them shine. `teeth` is the baby-tooth state
 * string for child profiles (lost teeth are gaps, adult teeth stand taller), null for adults.
 *
 * A full redraw happens only when the quarter or phase changes. In between, plaque pixels that are brushed away get
 * the tooth back from a saved copy of the plain teeth, and the progress row is redrawn when it grows.
 */
export function brushChart(c: Chart, teeth: string | null, pal: Palette): BrushChart {
  const b = new Bitmap(WIDTH, HEIGHT);
  const plaque = ([0, 1, 2, 3] as Quarter[]).map((q) => plaqueFor(c, q, teeth));
  const light = b.color(pal.plaque);
  const dark = b.color(pal.plaqueDark);
  /** The teeth without plaque, for restoring brushed pixels. */
  let plain = new Uint8Array(0);
  let drawn: { key: string; gone: number; filled: number } | null = null;

  const filledOf = (f: BrushFrame) => Math.round(Math.max(0, Math.min(1, f.progress)) * WIDTH);
  const goneOf = (f: BrushFrame) => (f.phase === "brushing" ? Math.floor(f.quarterProgress * plaque[f.quarter]!.length) : 0);

  function full(f: BrushFrame): void {
    b.rect(0, 0, WIDTH, HEIGHT, "none");
    drawGums(b, pal, f.progress);
    for (const t of c.teeth) {
      const state = (teeth?.[t.index] ?? "p") as ToothState;
      if (state === "l") continue;
      const l = look(f, t.quarter);
      const color = f.phase === "done" || l === "active" ? pal.toothBright : l === "clean" ? pal.toothClean : pal.toothDim;
      drawTooth(b, t, toothHeight(t, state), color);
    }
    plain = b.pixels.slice();
    for (const q of [0, 1, 2, 3] as Quarter[]) {
      const l = look(f, q);
      if (l === "clean") continue;
      const list = plaque[q]!;
      for (let i = l === "active" ? goneOf(f) : 0; i < list.length; i++) {
        const p = list[i]!;
        b.put(p.x, p.y, p.dark ? dark : light);
      }
    }
  }

  return {
    bitmap: b,
    update(f) {
      const key = f.phase === "brushing" ? `q${f.quarter}` : f.phase;
      const gone = goneOf(f);
      const filled = filledOf(f);
      if (!drawn || drawn.key !== key || gone < drawn.gone) {
        full(f);
        drawn = { key, gone, filled };
        return true;
      }
      let changed = false;
      if (gone > drawn.gone) {
        const list = plaque[f.quarter]!;
        for (let i = drawn.gone; i < gone; i++) {
          const p = list[i]!;
          b.put(p.x, p.y, plain[p.y * WIDTH + p.x]!);
        }
        changed = true;
      }
      if (filled !== drawn.filled) {
        b.rect(0, LOWER_GUM_Y, WIDTH, 1, pal.gum);
        b.rect(0, LOWER_GUM_Y, filled, 1, pal.progress);
        changed = true;
      }
      drawn = { key, gone, filled };
      return changed;
    },
  };
}

/** One frame of the brushing view, drawn from scratch. */
export function drawBrushChart(c: Chart, teeth: string | null, f: BrushFrame, pal: Palette): Bitmap {
  const chartView = brushChart(c, teeth, pal);
  chartView.update(f);
  return chartView.bitmap;
}

/**
 * The tooth tracker view of the baby chart. Wobbly teeth are left out: the wobble animation draws them, jiggling.
 */
export function drawTrackerChart(c: Chart, teeth: string, pal: Palette): Bitmap {
  const b = new Bitmap(WIDTH, HEIGHT);
  drawGums(b, pal, 0);
  for (const t of c.teeth) {
    const state = (teeth[t.index] ?? "p") as ToothState;
    if (state === "l" || state === "w") continue;
    drawTooth(b, t, toothHeight(t, state), state === "a" ? pal.adultTooth : pal.babyTooth);
  }
  return b;
}

/** Where to place a tooth's selection outline (10×9 animation canvas, outline in its top-left corner). */
export function outlineAt(t: Tooth, state: ToothState): { x: number; y: number; section: string } {
  const h = toothHeight(t, state === "l" ? "p" : state);
  return { x: t.x - 1, y: toothTop(t, h) - 1, section: `sel_${t.width}x${h}` };
}

/** Where to place a wobbly tooth's animation (10×8 canvas, the tooth one pixel in from the left). */
export function wobbleAt(t: Tooth): { x: number; y: number; section: string } {
  return { x: t.x - 1, y: toothTop(t), section: `wob_${t.width}x${t.height}` };
}
