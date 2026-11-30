/**
 * What every screen gets to work with, and the shape of a screen.
 *
 * A screen owns its timers. `enter` draws it and starts what it needs; `exit` clears every timer it started. The app
 * calls `exit` on every way out: switching screens, quitting, and errors. Only one listener exists for the whole
 * app, and it hands input to the current screen.
 */

import type { Profile, Settings } from "../lib/settings.ts";
import type { Store } from "../lib/store.ts";
import type { Theme } from "../lib/theme.ts";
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

/** A text element on the back display (160×80 in gray; the firmware's status bar takes the right 12 px). */
export function backText(id: string, text: string, font: string, x: number, y: number, extra: Record<string, unknown> = {}): Element {
  return { id, type: "text", text, font, x, y, display: "back", color: "#FFFFFFFF", ...extra };
}

/** Width of the back display that apps draw on, left of the status bar. */
export const BACK_WIDTH = 148;
/** Horizontal middle of that area. */
export const BACK_MID = 74;

/** Two-line control legend at the bottom of the back display, the same place on every screen. */
export function legend(lines: [string, string]): Element[] {
  return [
    backText("b_leg1", lines[0] || " ", "small", 4, 59, { color: "#9A9A9AFF" }),
    backText("b_leg2", lines[1] || " ", "small", 4, 69, { color: "#9A9A9AFF" }),
  ];
}
