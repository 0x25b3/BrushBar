/**
 * A profile's avatar: a tooth in the profile's color, lit from the top right like the app icon. Drawn in code so
 * any color from the settings works.
 */

import { Bitmap, shade } from "./bitmap.ts";

const TOOTH = [
  ".###...###.",
  "#####.#####",
  "###########",
  "###########",
  "###########",
  "###########",
  ".#########.",
  ".#########.",
  ".####.####.",
  ".###...###.",
  ".##.....##.",
  "..#.....#..",
];

export const AVATAR_WIDTH = 11;
export const AVATAR_HEIGHT = TOOTH.length;

/** Mixes an #RRGGBB(AA) color towards white by `t` (0…1). */
export function lighten(c: string, t: number): string {
  const ch = (i: number) => {
    const v = parseInt(c.slice(i, i + 2), 16);
    const out = Math.round(v + (255 - v) * t);
    return (out < 16 ? "0" : "") + out.toString(16).toUpperCase();
  };
  return `#${ch(1)}${ch(3)}${ch(5)}`;
}

export function avatar(color: string): Bitmap {
  const b = new Bitmap(AVATAR_WIDTH, AVATAR_HEIGHT);
  const filled = (x: number, y: number) => TOOTH[y]?.[x] === "#";
  const base = shade(color, 1);
  const light = lighten(color, 0.55);
  const dark = shade(color, 0.5);
  for (let y = 0; y < AVATAR_HEIGHT; y++) {
    for (let x = 0; x < AVATAR_WIDTH; x++) {
      if (!filled(x, y)) continue;
      const lit = !filled(x, y - 1) || !filled(x + 1, y);
      const shadow = !filled(x, y + 1) || !filled(x - 1, y);
      b.set(x, y, lit && !shadow ? light : shadow && !lit ? dark : lit ? light : base);
    }
  }
  return b;
}
