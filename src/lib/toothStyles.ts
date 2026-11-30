/**
 * How each theme draws a tooth: its box (which rows it covers, or none), its pixels, and anything drawn over the
 * whole row of teeth (the piano's black keys). The chart code calls these; the palette supplies the colors.
 *
 *   pearly   rounded, shining white teeth
 *   princess rounded, pink-white teeth, a heart gem on each upper front tooth
 *   toys     wooden blocks with a bevelled edge and a coloured letter mark
 *   flowers  pastel petals with a yellow centre at the gum
 *   xmas     snow-white teeth, candy-cane canines, a garland of lights along the upper gum
 *   gold     gold grills lit from the right, a diamond in each upper lateral incisor
 *   pirate   ugly teeth: uneven shades, chipped and crooked tips, decay, a gold tooth, gaps (adult chart)
 *   piano    every tooth a key of the same length, black keys between them
 */

import { lighten, shade, type Bitmap } from "./bitmap.ts";
import { toothTop, type Chart, type Dentition, type Tooth } from "./chart.ts";
import { rng } from "./random.ts";
import type { ToothState } from "./teeth.ts";

export const STYLE_IDS = ["pearly", "gold", "pirate", "piano", "princess", "toys", "flowers", "xmas"] as const;
export type StyleId = (typeof STYLE_IDS)[number];

/** How a tooth looks right now: brushed, being brushed, or still to brush. */
export type Look = "clean" | "active" | "dim";

export interface ToothBox {
  top: number;
  h: number;
}

/** Colors a style needs besides the tooth colors. */
export interface StyleColors {
  /**
   * pirate: decay; piano: black keys; gold: diamond; pearly: shine; princess: the heart gem; toys: wood grain;
   * flowers: the yellow centre; xmas: candy-cane red.
   */
  detail: string;
  /** pirate: the gold tooth. */
  accent: string;
}

export interface ToothStyle {
  /** The rows a tooth covers, or null when it is not drawn (lost, or a pirate's missing tooth). */
  box(t: Tooth, state: ToothState, dentition: Dentition): ToothBox | null;
  paint(b: Bitmap, t: Tooth, box: ToothBox, color: string, look: Look, colors: StyleColors): void;
  /** Drawn over all teeth, under the plaque. */
  overlay?(b: Bitmap, c: Chart, colors: StyleColors): void;
  /** Colors the plaque never covers. */
  solid?(colors: StyleColors): string[];
}

/** A six-year molar that is coming in shows this many rows above the gum. */
export const COMING_IN_HEIGHT = 3;

/** Rows of a six-year molar: none until it comes in, a few while it does, its full height once in. */
function molarBox(t: Tooth, state: ToothState, full: number): ToothBox | null {
  if (state === "l") return null;
  const h = state === "w" ? COMING_IN_HEIGHT : full;
  return { top: toothTop(t, h), h };
}

function standardBox(t: Tooth, state: ToothState): ToothBox | null {
  if (t.permanent) return molarBox(t, state, t.height);
  if (state === "l") return null;
  const h = state === "a" ? t.height + 1 : t.height;
  return { top: toothTop(t, h), h };
}

const tipRow = (t: Tooth, box: ToothBox) => (t.jaw === "upper" ? box.top + box.h - 1 : box.top);
const gumRow = (t: Tooth, box: ToothBox) => (t.jaw === "upper" ? box.top : box.top + box.h - 1);

const pearly: ToothStyle = {
  box: standardBox,
  paint(b, t, box, color, look, colors) {
    b.rect(t.x, box.top, t.width, box.h, color);
    // Rounded biting edge on every tooth, and a shine near the gum on the right, where the light comes from.
    const tip = tipRow(t, box);
    b.set(t.x, tip, "none");
    b.set(t.x + t.width - 1, tip, "none");
    const shine = look === "dim" ? lighten(color, 0.45) : colors.detail;
    const y = t.jaw === "upper" ? box.top + 1 : box.top + box.h - 2;
    b.set(t.x + t.width - 2, y, shine);
  },
};

/** A heart, 3×3, with its point towards the biting edge. */
const HEART = ["#.#", "###", ".#."];

const princess: ToothStyle = {
  box: standardBox,
  paint(b, t, box, color, look, colors) {
    // Pearly's teeth with a white shine; the pink is kept for the gems.
    pearly.paint(b, t, box, color, look, { ...colors, detail: "#FFFFFF" });
    // A heart gem on each upper central incisor, sparkling once brushed or being brushed.
    if (t.jaw !== "upper" || t.position !== 1 || t.width < 4) return;
    const gem = look === "dim" ? shade(colors.detail, 0.55) : colors.detail;
    const x0 = t.x + Math.floor((t.width - 3) / 2);
    const y0 = box.top + 1;
    HEART.forEach((row, j) => {
      for (let i = 0; i < 3; i++) if (row[i] === "#") b.set(x0 + i, y0 + j, gem);
    });
    if (look !== "dim") b.set(x0, y0, colors.accent);
  },
  solid: (colors) => [colors.detail, shade(colors.detail, 0.55), colors.accent],
};

const gold: ToothStyle = {
  box: standardBox,
  paint(b, t, box, color, look, colors) {
    b.rect(t.x, box.top, t.width, box.h, color);
    // Lit from the right: a shadow column on the left, a highlight column on the right.
    b.rect(t.x, box.top, 1, box.h, shade(color, 0.6));
    b.rect(t.x + t.width - 1, box.top, 1, box.h, lighten(color, 0.5));
    if (!t.molar) {
      const tip = tipRow(t, box);
      b.set(t.x, tip, "none");
      b.set(t.x + t.width - 1, tip, shade(color, 0.8));
    }
    // A diamond set into each upper lateral incisor; it only sparkles once brushed or being brushed.
    if (t.jaw === "upper" && t.position === 2) {
      const x = t.x + Math.floor(t.width / 2);
      const y = box.top + Math.floor(box.h / 2) - 1;
      b.set(x, y, look === "dim" ? shade(colors.detail, 0.6) : colors.detail);
      b.set(x, y + 1, look === "dim" ? shade(colors.detail, 0.45) : "#FFFFFF");
    }
  },
};

/** Adult teeth a pirate has lost long ago. */
const PIRATE_GAPS = new Set([21, 35, 46]);
/** The pirate's gold teeth. */
const PIRATE_GOLD = new Set([13, 53, 33, 73]);

const pirate: ToothStyle = {
  box(t, state, dentition) {
    if (dentition === "adult" && PIRATE_GAPS.has(t.fdi)) return null;
    const box = standardBox(t, state);
    if (!box || state === "a" || t.molar) return box;
    // Some front teeth are chipped short.
    const chipped = rng(t.fdi * 31)() < 0.35 ? 1 : 0;
    const h = box.h - chipped;
    return { top: toothTop(t, h), h };
  },
  paint(b, t, box, color, look, colors) {
    const rand = rng(t.fdi * 13);
    if (PIRATE_GOLD.has(t.fdi)) {
      const g = look === "dim" ? shade(colors.accent, 0.55) : colors.accent;
      b.rect(t.x, box.top, t.width, box.h, g);
      b.rect(t.x + t.width - 1, box.top, 1, box.h, lighten(g, 0.5));
      b.rect(t.x, box.top, 1, box.h, shade(g, 0.6));
      return;
    }
    // Every tooth its own dingy shade.
    const tint = [1, 0.84, 0.7][Math.floor(rand() * 3)]!;
    const body = shade(color, tint);
    b.rect(t.x, box.top, t.width, box.h, body);
    // Crooked, broken tips.
    const tip = tipRow(t, box);
    if (rand() < 0.6) b.set(t.x + (rand() < 0.5 ? 0 : t.width - 1), tip, "none");
    if (!t.molar && rand() < 0.3) b.set(t.x + 1 + Math.floor(rand() * (t.width - 2)), tip, "none");
    // Decay: a dark spot or two that no brushing removes.
    if (rand() < 0.45) {
      const x = t.x + Math.floor(rand() * t.width);
      const y = box.top + 1 + Math.floor(rand() * Math.max(1, box.h - 2));
      b.set(x, y, colors.detail);
      if (rand() < 0.4) b.set(Math.min(t.x + t.width - 1, x + 1), y, colors.detail);
    }
    // A brown line at the gum.
    b.rect(t.x, gumRow(t, box), t.width, 1, shade(body, 0.65));
  },
  solid: (colors) => [colors.detail],
};

/** White keys C D E F G A B: a black key follows C, D, F, G and A. */
const BLACK_AFTER = new Set([0, 1, 3, 4, 5]);
const KEY_DEPTH = 4;

const piano: ToothStyle = {
  box(t, state) {
    if (t.permanent) return molarBox(t, state, 6);
    if (state === "l") return null;
    // Keys are all the same length.
    const h = state === "a" ? 7 : 6;
    return { top: toothTop(t, h), h };
  },
  paint(b, t, box, color) {
    b.rect(t.x, box.top, t.width, box.h, color);
    // The front edge of the key, where a finger presses.
    b.rect(t.x, tipRow(t, box), t.width, 1, shade(color, 0.82));
  },
  overlay(b, c, colors) {
    const half = c.teeth.length / 2;
    for (const row of [c.teeth.slice(0, half), c.teeth.slice(half)]) {
      for (let i = 0; i < row.length - 1; i++) {
        if (!BLACK_AFTER.has(i % 7)) continue;
        const left = row[i]!;
        const right = row[i + 1]!;
        const x = left.x + left.width - 1;
        const width = right.x - x + 1;
        const upper = left.jaw === "upper";
        const top = upper ? 1 : 15 - KEY_DEPTH;
        b.rect(x, top, width, KEY_DEPTH, colors.detail);
        // A glint at the key's front end.
        b.rect(x + 1, upper ? top + KEY_DEPTH - 1 : top, width - 2, 1, lighten(colors.detail, 0.3));
      }
    }
  },
  solid: (colors) => [colors.detail, lighten(colors.detail, 0.3)],
};

/** Mixes two #RRGGBB colors: `t` 0 is `a`, 1 is `b`. */
function mix(a: string, b: string, t: number): string {
  const ch = (i: number) => {
    const v = Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t);
    return (v < 16 ? "0" : "") + v.toString(16).toUpperCase();
  };
  return `#${ch(1)}${ch(3)}${ch(5)}`;
}

/** The colours of the letters painted on toy blocks, one per block in turn. */
const BLOCK_MARKS = ["#E8483C", "#3C8CE8", "#F4C430", "#4CB860"];

const toys: ToothStyle = {
  box: standardBox,
  paint(b, t, box, color, look, colors) {
    // A wooden block: bevelled with a darker edge and a lit top-right corner, a line of grain, a coloured mark.
    b.rect(t.x, box.top, t.width, box.h, color);
    b.rect(t.x, box.top, 1, box.h, shade(color, 0.72));
    b.rect(t.x, box.top + box.h - 1, t.width, 1, shade(color, 0.72));
    b.rect(t.x + t.width - 1, box.top, 1, box.h - 1, lighten(color, 0.35));
    if (t.width >= 5) b.rect(t.x + 1, box.top + 1, t.width - 3, 1, look === "dim" ? shade(colors.detail, 0.6) : colors.detail);
    const mark = BLOCK_MARKS[t.index % BLOCK_MARKS.length]!;
    const ink = look === "dim" ? shade(mark, 0.5) : mark;
    const cx = t.x + Math.floor((t.width - 1) / 2);
    const cy = box.top + Math.floor(box.h / 2);
    // A plus on wide blocks, a dot on narrow ones: a letter's worth of paint.
    b.set(cx, cy, ink);
    if (t.width >= 5) {
      b.set(cx - 1, cy, ink);
      b.set(cx + 1, cy, ink);
      b.set(cx, cy - 1, ink);
      b.set(cx, cy + 1, ink);
    } else {
      b.set(cx, cy - 1, ink);
    }
  },
};

/** Pastel petal tints, one per tooth in turn. */
const PETALS = ["#FFFFFF", "#FFC8DC", "#FFF2A0", "#D8C8FF"];

const flowers: ToothStyle = {
  box: standardBox,
  paint(b, t, box, color, look, colors) {
    const petal = mix(color, PETALS[t.index % PETALS.length]!, look === "dim" ? 0.25 : 0.45);
    b.rect(t.x, box.top, t.width, box.h, petal);
    // Rounded at both ends, like a petal.
    for (const y of [box.top, box.top + box.h - 1]) {
      b.set(t.x, y, "none");
      b.set(t.x + t.width - 1, y, "none");
    }
    // The flower's centre sits at the gum.
    const gum = t.jaw === "upper" ? box.top + 1 : box.top + box.h - 2;
    const cx = t.x + Math.floor((t.width - 1) / 2);
    const centre = look === "dim" ? shade(colors.detail, 0.6) : colors.detail;
    b.set(cx, gum, centre);
    if (t.width >= 5) b.set(cx + 1, gum, shade(centre, 0.8));
  },
  solid: (colors) => [colors.detail, shade(colors.detail, 0.8), shade(colors.detail, 0.6), shade(colors.detail, 0.48)],
};

/** The garland's bulbs along the upper gum, in turn. */
const BULBS = ["#FF3030", "#30D050", "#FFC830", "#3090FF"];

const xmas: ToothStyle = {
  box: standardBox,
  paint(b, t, box, color, look, colors) {
    pearly.paint(b, t, box, color, look, { ...colors, detail: "#FFFFFF" });
    if (t.kind !== "canine") return;
    // Candy-cane canines: red stripes running diagonally.
    const red = look === "dim" ? shade(colors.detail, 0.55) : colors.detail;
    for (let y = box.top; y < box.top + box.h; y++) {
      for (let x = t.x; x < t.x + t.width; x++) {
        if ((x + y) % 3 === 0 && b.get(x, y) !== "none") b.set(x, y, red);
      }
    }
  },
  overlay(b) {
    // A garland of lights on the upper gum: a bulb every third pixel.
    for (let x = 1; x < 72; x += 3) b.set(x, 0, BULBS[Math.floor(x / 3) % BULBS.length]!);
  },
  solid: (colors) => [colors.detail, shade(colors.detail, 0.55)],
};

export const STYLES: Record<StyleId, ToothStyle> = { pearly, gold, pirate, piano, princess, toys, flowers, xmas };
