/**
 * A small indexed-color pixel buffer, sent to the bar as an XPM2 `xpmbitmap` display element.
 *
 * The firmware takes up to 32 colors per bitmap and draws it in one go, so the whole chart costs one element and one
 * request. Index 0 is transparent.
 */

export const TRANSPARENT = "none";
const MAX_COLORS = 32;
/** One character per pixel; index 0 is '.', then letters. */
const CHARS = ".abcdefghijklmnopqrstuvwxyzABCDEF";

export class Bitmap {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
  private readonly colors: string[] = [TRANSPARENT];
  private readonly lookup = new Map<string, number>([[TRANSPARENT, 0]]);

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height);
  }

  /** Palette index for a color ("#RRGGBB" or "none"), adding it on first use. */
  color(c: string): number {
    const key = c.length === 9 ? c.slice(0, 7).toUpperCase() : c === TRANSPARENT ? c : c.toUpperCase();
    const hit = this.lookup.get(key);
    if (hit !== undefined) return hit;
    if (this.colors.length >= MAX_COLORS) throw new RangeError(`a bitmap takes at most ${MAX_COLORS} colors`);
    this.colors.push(key);
    this.lookup.set(key, this.colors.length - 1);
    return this.colors.length - 1;
  }

  set(x: number, y: number, c: string): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.pixels[y * this.width + x] = this.color(c);
  }

  /** The color at a pixel, "none" when transparent or outside. */
  get(x: number, y: number): string {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return TRANSPARENT;
    return this.colors[this.pixels[y * this.width + x]!]!;
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
  }

  palette(): readonly string[] {
    return this.colors;
  }

  /** XPM2 text: signature, header, color lines, then one line per pixel row. */
  toXpm(): string {
    const lines = ["! XPM2", `${this.width} ${this.height} ${this.colors.length} 1`];
    this.colors.forEach((c, i) => lines.push(`${CHARS[i]} c ${c}`));
    for (let y = 0; y < this.height; y++) {
      let row = "";
      for (let x = 0; x < this.width; x++) row += CHARS[this.pixels[y * this.width + x]!];
      lines.push(row);
    }
    return lines.join("\n");
  }
}

/** Scales an #RRGGBB(AA) color's brightness by `f` (0…1+), clamped. Returns #RRGGBB. */
export function shade(c: string, f: number): string {
  const ch = (i: number) => {
    const v = Math.round(parseInt(c.slice(i, i + 2), 16) * f);
    const clamped = Math.max(0, Math.min(255, v));
    return (clamped < 16 ? "0" : "") + clamped.toString(16).toUpperCase();
  };
  return `#${ch(1)}${ch(3)}${ch(5)}`;
}
