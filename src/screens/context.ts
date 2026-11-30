/**
 * What every screen gets to work with, and the shape of a screen.
 *
 * A screen owns its timers. `enter` draws it and starts what it needs; `exit` clears every timer it started. The app
 * calls `exit` on every way out: switching screens, quitting, and errors. Only one listener exists for the whole
 * app, and it hands input to the current screen.
 */

import { profileTheme, type Profile, type Settings } from "../lib/settings.ts";
import type { Store } from "../lib/store.ts";
import { theme, type Theme } from "../lib/theme.ts";
import type { Audio } from "../ui/audio.ts";
import type { Display, Element } from "../ui/display.ts";

export type InputEvent = BusyInputEvent;

export interface Screen {
  enter(): void;
  input(event: InputEvent): void;
  exit(): void;
}

export type ScreenName = "picker" | "session" | "tracker";

export interface Context {
  settings: Settings;
  store: Store;
  display: Display;
  audio: Audio;
  /** The selected profile's theme; `useProfileTheme` keeps it in step with the profile. */
  theme: Theme;
  /** Index into `settings.profiles` of the selected profile; kept across screens. */
  selected: number;
  /** UTC ms. */
  now(): number;
  /** Local offset east of UTC in minutes, for local days and the morning/evening slot. */
  offset(): number;
  go(screen: ScreenName): void;
  quit(): void;
  report(err: unknown): void;
}

export function currentProfile(ctx: Context): Profile {
  return ctx.settings.profiles[ctx.selected] ?? ctx.settings.profiles[0]!;
}

/** Switches to the selected profile's theme: the one it chose with the wheel, else the settings page's. */
export function useProfileTheme(ctx: Context): void {
  ctx.theme = theme(profileTheme(ctx.store.get(currentProfile(ctx).slot).theme, ctx.settings.theme));
}

/** A text element on the back display (160×80 in gray; the firmware's status bar takes the right 12 px). */
export function backText(id: string, text: string, font: string, x: number, y: number, extra: Record<string, unknown> = {}): Element {
  return { id, type: "text", text, font, x, y, display: "back", color: "#FFFFFFFF", ...extra };
}

/** Horizontal middle of the back display's area left of the status bar (148 px wide). */
export const BACK_MID = 74;

/** "1 day", "7 days". */
export function days(n: number): string {
  return n === 1 ? "1 day" : `${n} days`;
}

/** Two-line control legend at the bottom of the back display, the same place on every screen. */
export function legend(lines: [string, string]): Element[] {
  return [
    backText("b_leg1", lines[0] || " ", "small", 4, 59, { color: "#9A9A9AFF" }),
    backText("b_leg2", lines[1] || " ", "small", 4, 69, { color: "#9A9A9AFF" }),
  ];
}

/** The theme's background, behind the chart (z 0): it shows through the mouth gap and between the teeth. */
export function backgroundElements(ctx: Context): Element[] {
  const bg = ctx.theme.background;
  if (!bg) return [];
  // Separate ids: an element cannot change its type, and themes switch between an image and an animation.
  return "image" in bg
    ? [{ id: "bg_img", type: "image", path: bg.image, x: 0, y: 0, z_index: 0 }]
    : [{ id: "bg_anim", type: "animation", path: bg.animation, section: bg.section, loop: true, x: 0, y: 0, z_index: 0 }];
}
