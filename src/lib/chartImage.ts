/**
 * Draws the chart into a 72×16 bitmap: the brushing view (quarters, plaque, progress) and the tooth tracker view.
 * Pure functions of their inputs, so the app redraws only when the result would differ. The theme's tooth style
 * (`toothStyles.ts`) decides how each tooth looks; transparent pixels let the theme's background show through.
 */

import { Bitmap } from "./bitmap.ts";
import { HEIGHT, LOWER_GUM_Y, UPPER_GUM_Y, WIDTH, type Chart, type Quarter, type Tooth } from "./chart.ts";
import { rng } from "./random.ts";
import type { ToothState } from "./teeth.ts";
import type { Palette } from "./theme.ts";
import { STYLES, type Look, type StyleId, type ToothBox } from "./toothStyles.ts";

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

/** A tooth's state in a child's tooth string, by its slot; adults have none (every tooth present). */
const stateOf = (teeth: string | null, t: Tooth): ToothState => {
  if (teeth === null) return "p";
  const c = teeth[t.slot];
  return c === "p" || c === "w" || c === "l" || c === "a" ? c : t.permanent ? "l" : "p";
};

/**
 * The plaque of one quarter, in the order it disappears. Each tooth gets about one plaque pixel per five of its
 * pixels, more of them near the gum line where plaque really sits.
 */
export function plaqueFor(c: Chart, quarter: Quarter, teeth: string | null, style: StyleId = "pearly"): PlaquePixel[] {
  const out: PlaquePixel[] = [];
  for (const t of c.teeth) {
    if (t.quarter !== quarter) continue;
    const box = STYLES[style].box(t, stateOf(teeth, t), c.dentition);
    if (!box) continue;
    const { top, h } = box;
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

function drawGums(b: Bitmap, pal: Palette, progress: number): void {
  b.rect(0, UPPER_GUM_Y, WIDTH, 1, pal.gum);
  const filled = Math.round(Math.max(0, Math.min(1, progress)) * WIDTH);
  b.rect(0, LOWER_GUM_Y, WIDTH, 1, pal.gum);
  b.rect(0, LOWER_GUM_Y, filled, 1, pal.progress);
}

/**
 * A quarter's plaque packed into 16 bits per pixel (x | y << 7 | dark << 11), in the order it disappears. Objects
 * would cost the bar's small heap dozens of bytes each.
 */
export type QuarterPlaque = Uint16Array;

const DARK_BIT = 2048;

/** The last plaque worked out, by chart, teeth and style: it takes a few hundred ms on the bar. */
let plaqueCache: { key: string; plaque: QuarterPlaque[] } | null = null;

/** The plaque of all four quarters for a session's chart. Deterministic, so it is kept for the next session. */
export function sessionPlaque(c: Chart, teeth: string | null, style: StyleId = "pearly"): QuarterPlaque[] {
  const key = `${c.dentition}|${style}|${teeth ?? ""}`;
  if (plaqueCache?.key === key) return plaqueCache.plaque;
  const plaque = ([0, 1, 2, 3] as Quarter[]).map((q) =>
    Uint16Array.from(plaqueFor(c, q, teeth, style), (p) => p.x | (p.y << 7) | (p.dark ? DARK_BIT : 0)),
  );
  plaqueCache = { key, plaque };
  return plaque;
}

/**
 * Frames with the same key share one full drawing; between them only plaque and progress change. A new key (another
 * phase or quarter) means a full redraw, which is slow on the bar: worth preparing ahead of time.
 */
export function frameKey(f: BrushFrame): string {
  return f.phase === "brushing" ? `q${f.quarter}` : f.phase;
}

function look(f: BrushFrame, q: Quarter): Look {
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
export function brushChart(
  c: Chart,
  teeth: string | null,
  pal: Palette,
  styleId: StyleId = "pearly",
  plaque: QuarterPlaque[] = sessionPlaque(c, teeth, styleId),
): BrushChart {
  const style = STYLES[styleId];
  const b = new Bitmap(WIDTH, HEIGHT);
  const light = b.color(pal.plaque);
  const dark = b.color(pal.plaqueDark);
  const solid = new Set((style.solid?.(pal) ?? []).map((color) => b.color(color)));
  /** The teeth without plaque, for restoring brushed pixels. */
  let plain = new Uint8Array(0);
  let drawn: { key: string; gone: number; filled: number } | null = null;

  const filledOf = (f: BrushFrame) => Math.round(Math.max(0, Math.min(1, f.progress)) * WIDTH);
  const goneOf = (f: BrushFrame) => (f.phase === "brushing" ? Math.floor(f.quarterProgress * plaque[f.quarter]!.length) : 0);

  function full(f: BrushFrame): void {
    b.clear();
    drawGums(b, pal, f.progress);
    for (const t of c.teeth) {
      const box = style.box(t, stateOf(teeth, t), c.dentition);
      if (!box) continue;
      const l = look(f, t.quarter);
      const color = f.phase === "done" || l === "active" ? pal.toothBright : l === "clean" ? pal.toothClean : pal.toothDim;
      style.paint(b, t, box, color, f.phase === "done" ? "active" : l, pal);
    }
    style.overlay?.(b, c, pal);
    plain = b.pixels.slice();
    for (const q of [0, 1, 2, 3] as Quarter[]) {
      const l = look(f, q);
      if (l === "clean") continue;
      const list = plaque[q]!;
      for (let i = l === "active" ? goneOf(f) : 0; i < list.length; i++) {
        const v = list[i]!;
        const x = v & 127;
        const y = (v >> 7) & 15;
        // Plaque sits on teeth only: not in a chipped corner, not on a black key.
        const under = plain[y * WIDTH + x]!;
        if (under === 0 || solid.has(under)) continue;
        b.put(x, y, v & DARK_BIT ? dark : light);
      }
    }
  }

  return {
    bitmap: b,
    update(f) {
      const key = frameKey(f);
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
          const x = list[i]! & 127;
          const y = (list[i]! >> 7) & 15;
          b.put(x, y, plain[y * WIDTH + x]!);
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
export function drawBrushChart(c: Chart, teeth: string | null, f: BrushFrame, pal: Palette, style: StyleId = "pearly"): Bitmap {
  const chartView = brushChart(c, teeth, pal, style);
  chartView.update(f);
  return chartView.bitmap;
}

/**
 * The tooth tracker view of the baby chart. Wobbly teeth are left out: the wobble animation draws them, jiggling.
 */
export function drawTrackerChart(c: Chart, teeth: string, pal: Palette, styleId: StyleId = "pearly"): Bitmap {
  const style = STYLES[styleId];
  const b = new Bitmap(WIDTH, HEIGHT);
  drawGums(b, pal, 0);
  for (const t of c.teeth) {
    const state = stateOf(teeth, t);
    // A wobbly baby tooth is the wobble animation's to draw; a six-year molar coming in is drawn here, short.
    if (state === "w" && !t.permanent) continue;
    const box = style.box(t, state, c.dentition);
    if (!box) continue;
    style.paint(b, t, box, state === "a" || t.permanent ? pal.adultTooth : pal.babyTooth, "active", pal);
  }
  style.overlay?.(b, c, pal);
  return b;
}

function boxFor(t: Tooth, state: ToothState, styleId: StyleId): ToothBox {
  // A missing tooth is outlined at its full size: a six-year molar as if in, a baby tooth as if present.
  return STYLES[styleId].box(t, state, "mixed") ?? STYLES[styleId].box(t, t.permanent ? "a" : "p", "mixed")!;
}

/** Where to place a tooth's selection outline (10×9 animation canvas, outline in its top-left corner). */
export function outlineAt(t: Tooth, state: ToothState, styleId: StyleId = "pearly"): { x: number; y: number; section: string } {
  const box = boxFor(t, t.permanent ? state : state === "l" || state === "w" ? "p" : state, styleId);
  return { x: t.x - 1, y: box.top - 1, section: `sel_${t.width}x${box.h}` };
}

/** Where to place a wobbly tooth's animation (10×8 canvas, the tooth one pixel in from the left). */
export function wobbleAt(t: Tooth, styleId: StyleId = "pearly"): { x: number; y: number; section: string } {
  const box = boxFor(t, "p", styleId);
  return { x: t.x - 1, y: box.top, section: `wob_${t.width}x${box.h}` };
}
