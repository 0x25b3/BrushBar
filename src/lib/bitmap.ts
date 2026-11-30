/**
 * A small indexed-color pixel buffer, sent to the bar as an XPM2 `xpmbitmap` display element.
 *
 * The firmware takes up to 32 colors per bitmap and draws it in one go, so the whole chart costs one element and one
 * request. Index 0 is transparent.
 *
 * The bar's JavaScript is slow, so the buffer is built for small updates: colors are resolved to an index once, and
 * each row's XPM text is cached until a pixel in it changes.
 */

export const TRANSPARENT = "none";
const MAX_COLORS = 32;
/** One character per pixel; index 0 is '.', then letters. */
const CHARS = ".abcdefghijklmnopqrstuvwxyzABCDEF";
const CODES = Array.from(CHARS, (c) => c.charCodeAt(0));

export class Bitmap {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
  private readonly colors: string[] = [TRANSPARENT];
  private readonly lookup = new Map<string, number>([[TRANSPARENT, 0]]);
  private readonly rows: (string | null)[];

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height);
    this.rows = new Array<string | null>(height).fill(null);
  }

  /** Palette index for a color ("#RRGGBB", "#RRGGBBAA" or "none"), adding it on first use. */
  color(c: string): number {
    const hit = this.lookup.get(c);
    if (hit !== undefined) return hit;
    const key = c === TRANSPARENT ? c : c.slice(0, 7).toUpperCase();
    let index = this.lookup.get(key);
    if (index === undefined) {
      if (this.colors.length >= MAX_COLORS) throw new RangeError(`a bitmap takes at most ${MAX_COLORS} colors`);
      this.colors.push(key);
      index = this.colors.length - 1;
      this.lookup.set(key, index);
    }
    this.lookup.set(c, index);
    return index;
  }

  /** Sets a pixel to a palette index from `color()`. Outside the bitmap: ignored. */
  put(x: number, y: number, index: number): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const at = y * this.width + x;
    if (this.pixels[at] === index) return;
    this.pixels[at] = index;
    this.rows[y] = null;
  }

  set(x: number, y: number, c: string): void {
    this.put(x, y, this.color(c));
  }

  /** The color at a pixel, "none" when transparent or outside. */
  get(x: number, y: number): string {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return TRANSPARENT;
    return this.colors[this.pixels[y * this.width + x]!]!;
  }

  /** Makes every pixel transparent, at once. */
  clear(): void {
    this.pixels.fill(0);
    this.rows.fill(null);
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    const index = this.color(c);
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.put(i, j, index);
  }

  palette(): readonly string[] {
    return this.colors;
  }

  private row(y: number): string {
    const cached = this.rows[y];
    if (cached != null) return cached;
    // One native call per row: building the text a character at a time is slow on the bar.
    const codes = new Array<number>(this.width);
    const from = y * this.width;
    for (let x = 0; x < this.width; x++) codes[x] = CODES[this.pixels[from + x]!]!;
    const text = String.fromCharCode.apply(null, codes);
    this.rows[y] = text;
    return text;
  }

  /** XPM2 text: signature, header, color lines, then one line per pixel row. */
  toXpm(): string {
    const lines = ["! XPM2", `${this.width} ${this.height} ${this.colors.length} 1`];
    for (let i = 0; i < this.colors.length; i++) lines.push(`${CHARS[i]} c ${this.colors[i]}`);
    for (let y = 0; y < this.height; y++) lines.push(this.row(y));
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

/** Mixes an #RRGGBB(AA) color towards white by `t` (0…1). Returns #RRGGBB. */
export function lighten(c: string, t: number): string {
  const ch = (i: number) => {
    const v = parseInt(c.slice(i, i + 2), 16);
    const out = Math.round(v + (255 - v) * t);
    return (out < 16 ? "0" : "") + out.toString(16).toUpperCase();
  };
  return `#${ch(1)}${ch(3)}${ch(5)}`;
}
