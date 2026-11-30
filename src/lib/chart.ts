/**
 * The "unrolled mouth" on the 72×16 front display: upper and lower teeth as two rows, like a dentist's chart.
 *
 * The chart is drawn as you face the person, so the patient's right side is on the viewer's left. Rows:
 *
 *   y 0       upper gum
 *   y 1–6     upper teeth (they hang from the gum)
 *   y 7–8     mouth gap
 *   y 9–14    lower teeth (they stand on the gum)
 *   y 15      lower gum, which doubles as the session's progress bar
 *
 * Teeth are numbered in FDI notation: the first digit is the quadrant (1–4 adult, 5–8 baby; upper right, upper left,
 * lower left, lower right of the patient), the second the position counted from the midline.
 */

export const WIDTH = 72;
export const HEIGHT = 16;

export const UPPER_GUM_Y = 0;
export const LOWER_GUM_Y = 15;
export const UPPER_TEETH_Y = 1;
export const LOWER_TEETH_BOTTOM_Y = 14;

/** Screen quarters in brushing order: clockwise on screen, starting top left. */
export type Quarter = 0 | 1 | 2 | 3;
export const QUARTERS: readonly Quarter[] = [0, 1, 2, 3];
export const QUARTER_NAMES = ["Top left", "Top right", "Bottom right", "Bottom left"] as const;

export type Dentition = "baby" | "adult";
export type Jaw = "upper" | "lower";

export interface Tooth {
  /** FDI number, e.g. 51 or 36. */
  fdi: number;
  /** Index in the chart's `teeth` list: upper row left to right, then lower row left to right. */
  index: number;
  jaw: Jaw;
  quarter: Quarter;
  /** Position counted from the midline, 1 = central incisor. */
  position: number;
  /** Left column on screen. */
  x: number;
  width: number;
  /** Rows the tooth covers in its normal state. */
  height: number;
  /** Plain-English kind, e.g. "central incisor". */
  kind: string;
  molar: boolean;
}

export interface Chart {
  dentition: Dentition;
  /** Upper row left to right, then lower row left to right. */
  teeth: readonly Tooth[];
}

interface Spec {
  /** Widths from the midline outward. */
  widths: readonly number[];
  kinds: readonly string[];
  /** Positions (1-based) drawn one pixel shorter, sitting on the gum line. */
  shortFrom: number;
  /** Margin left and right of the whole chart. */
  margin: number;
  /** FDI quadrant digits for top-left, top-right, bottom-right and bottom-left on screen. */
  quadrants: readonly [number, number, number, number];
}

const GAP = 1;
const MIDLINE_GAP = 2;
const TALL = 6;
const SHORT = 5;

const SPECS: Record<Dentition, Spec> = {
  baby: {
    widths: [5, 4, 5, 7, 8],
    kinds: ["central incisor", "lateral incisor", "canine", "first molar", "second molar"],
    shortFrom: 4,
    margin: 2,
    quadrants: [5, 6, 7, 8],
  },
  adult: {
    widths: [4, 3, 4, 4, 4, 5, 5],
    kinds: ["central incisor", "lateral incisor", "canine", "first premolar", "second premolar", "first molar", "second molar"],
    shortFrom: 4,
    margin: 0,
    quadrants: [1, 2, 3, 4],
  },
};

/** Width of one side of the chart, from the edge margin to the midline gap. */
export function sideWidth(dentition: Dentition): number {
  const { widths } = SPECS[dentition];
  return widths.reduce((sum, w) => sum + w, 0) + (widths.length - 1) * GAP;
}

/** Total width the layout takes: both sides, the midline gap and both margins. Always 72. */
export function totalWidth(dentition: Dentition): number {
  return 2 * sideWidth(dentition) + MIDLINE_GAP + 2 * SPECS[dentition].margin;
}

function buildRow(spec: Spec, jaw: Jaw, startIndex: number): Tooth[] {
  const n = spec.widths.length;
  const leftQuarter: Quarter = jaw === "upper" ? 0 : 3;
  const rightQuarter: Quarter = jaw === "upper" ? 1 : 2;
  const teeth: Tooth[] = [];
  let x = spec.margin;
  const make = (quarter: Quarter, position: number): Tooth => {
    const width = spec.widths[position - 1]!;
    const molar = position >= spec.shortFrom;
    const tooth: Tooth = {
      fdi: spec.quadrants[quarter] * 10 + position,
      index: startIndex + teeth.length,
      jaw,
      quarter,
      position,
      x,
      width,
      height: molar ? SHORT : TALL,
      kind: spec.kinds[position - 1]!,
      molar,
    };
    teeth.push(tooth);
    return tooth;
  };
  // Viewer's left half: the patient's right side, from the outermost tooth in to the midline.
  for (let p = n; p >= 1; p--) {
    const t = make(leftQuarter, p);
    x = t.x + t.width + (p > 1 ? GAP : MIDLINE_GAP);
  }
  // Viewer's right half: from the midline out.
  for (let p = 1; p <= n; p++) {
    const t = make(rightQuarter, p);
    x = t.x + t.width + GAP;
  }
  return teeth;
}

const cache: Partial<Record<Dentition, Chart>> = {};

/** The chart layout for baby (20 teeth) or adult (28 teeth, no wisdom teeth) dentition. */
export function chart(dentition: Dentition): Chart {
  const hit = cache[dentition];
  if (hit) return hit;
  const spec = SPECS[dentition];
  const upper = buildRow(spec, "upper", 0);
  const lower = buildRow(spec, "lower", upper.length);
  const built: Chart = { dentition, teeth: [...upper, ...lower] };
  cache[dentition] = built;
  return built;
}

/** Top row of a tooth drawn `height` pixels tall: upper teeth hang from the gum, lower teeth stand on it. */
export function toothTop(tooth: Tooth, height: number = tooth.height): number {
  return tooth.jaw === "upper" ? UPPER_TEETH_Y : LOWER_TEETH_BOTTOM_Y - height + 1;
}

/** "upper central incisor". */
export function toothName(tooth: Tooth): string {
  return `${tooth.jaw} ${tooth.kind}`;
}

/** The tooth with this FDI number, if the chart has it. */
export function byFdi(c: Chart, fdi: number): Tooth | undefined {
  return c.teeth.find((t) => t.fdi === fdi);
}

/**
 * Chart indices in the order the wheel walks "around the arch": along the upper row left to right, then back along
 * the lower row right to left. Turning on past the end wraps around.
 */
export function archOrder(c: Chart): number[] {
  const half = c.teeth.length / 2;
  const order: number[] = [];
  for (let i = 0; i < half; i++) order.push(i);
  for (let i = c.teeth.length - 1; i >= half; i--) order.push(i);
  return order;
}
