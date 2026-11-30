/**
 * Settings, as the person edits them on the bar's web page (Apps → BrushBar). The app can only read them, once at
 * its start. Every value is checked here: anything missing or malformed falls back to a default, so the app always
 * starts.
 */

import type { StreakRule } from "./streak.ts";

export const PROFILE_SLOTS = [1, 2, 3, 4] as const;
export type ProfileSlot = (typeof PROFILE_SLOTS)[number];

export type ProfileKind = "child" | "adult";

export interface Profile {
  /** Settings slot 1–4; the app's data is stored under it, so a rename keeps the streak. */
  slot: ProfileSlot;
  name: string;
  kind: ProfileKind;
  /** #RRGGBBAA. */
  color: string;
}

export const THEMES = ["pearly", "gold", "pirate", "piano", "princess", "toys", "flowers", "christmas"] as const;
export type ThemeId = (typeof THEMES)[number];

/** Short names, as the back display shows them. */
export const THEME_NAMES: Record<ThemeId, string> = {
  pearly: "Pearly white",
  gold: "Golden grills",
  pirate: "Pirate",
  piano: "Piano",
  princess: "Princess",
  toys: "Toy blocks",
  flowers: "Flower garden",
  christmas: "Christmas",
};

/** The theme for profiles that have not chosen one, when the settings page names none. */
export const DEFAULT_THEME: ThemeId = "pearly";

export function isThemeId(v: unknown): v is ThemeId {
  return (THEMES as readonly unknown[]).includes(v);
}

/** A profile's theme: the one it chose with the wheel, else the theme from the settings page. */
export function profileTheme(chosen: unknown, fallback: ThemeId): ThemeId {
  return isThemeId(chosen) ? chosen : fallback;
}

/** The theme `delta` steps away, wrapping around. */
export function nextTheme(id: ThemeId, delta: number): ThemeId {
  const i = THEMES.indexOf(id);
  return THEMES[(((i + delta) % THEMES.length) + THEMES.length) % THEMES.length]!;
}

export interface Settings {
  /** The profiles with a name, in slot order. Never empty: without any, there is one guest profile. */
  profiles: Profile[];
  /** True when no profile has a name and the guest stands in. */
  guest: boolean;
  minutes: 2 | 3;
  streakRule: StreakRule;
  sound: boolean;
  theme: ThemeId;
}

/** Longest name shown; the front display has room for about this much in the small font. */
export const MAX_NAME = 10;

export const DEFAULT_COLORS: Record<ProfileSlot, string> = {
  1: "#3FA9F5FF",
  2: "#FF6FA8FF",
  3: "#7BD84AFF",
  4: "#FFB020FF",
};

const FOLD: Record<string, string> = {
  ä: "ae", ö: "oe", ü: "ue", Ä: "Ae", Ö: "Oe", Ü: "Ue", ß: "ss",
  á: "a", à: "a", â: "a", å: "a", ã: "a", Á: "A", À: "A", Â: "A", Å: "A",
  é: "e", è: "e", ê: "e", ë: "e", É: "E", È: "E", Ê: "E",
  í: "i", ì: "i", î: "i", ï: "i", Í: "I",
  ó: "o", ò: "o", ô: "o", õ: "o", ø: "o", Ó: "O", Ø: "O",
  ú: "u", ù: "u", û: "u", Ú: "U",
  ñ: "n", Ñ: "N", ç: "c", Ç: "C", ý: "y", ÿ: "y", æ: "ae", Æ: "Ae", œ: "oe", Œ: "Oe",
};

/**
 * A name the bar's fonts can draw: printable ASCII only. Common accented letters are folded ("Zoë" → "Zoe",
 * "Jürgen" → "Juergen"), anything else is dropped, spaces are collapsed, and the result is cut to MAX_NAME.
 */
export function displayName(raw: string): string {
  let out = "";
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) out += ch;
    else if (FOLD[ch]) out += FOLD[ch];
  }
  return out.replace(/\s+/g, " ").trim().slice(0, MAX_NAME).trim();
}

type Values = Record<string, unknown>;

const isRecord = (v: unknown): v is Values => typeof v === "object" && v !== null && !Array.isArray(v);

/** A color value as the display takes it: #RRGGBBAA, or the fallback. */
export function parseColor(v: unknown, fallback: string): string {
  if (typeof v !== "string" || !/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(v)) return fallback;
  return (v.length === 7 ? `${v}FF` : v).toUpperCase();
}

function profileAt(values: Values, slot: ProfileSlot): Profile | null {
  const group = values[`profile_${slot}`];
  if (!isRecord(group)) return null;
  const name = typeof group.name === "string" ? displayName(group.name) : "";
  if (!name) return null;
  return {
    slot,
    name,
    kind: group.type === "child" ? "child" : "adult",
    color: parseColor(group.color, DEFAULT_COLORS[slot]),
  };
}

export const GUEST: Profile = { slot: 1, name: "Guest", kind: "adult", color: DEFAULT_COLORS[1] };

/** Reads the stored values (`GET /api/apps/settings` → `values`), which may be null when the bar did not answer. */
export function parseSettings(raw: unknown): Settings {
  const values: Values = isRecord(raw) ? raw : {};
  const profiles: Profile[] = [];
  for (const slot of PROFILE_SLOTS) {
    const p = profileAt(values, slot);
    if (p) profiles.push(p);
  }
  const guest = profiles.length === 0;
  return {
    profiles: guest ? [GUEST] : profiles,
    guest,
    minutes: values.minutes === "3" ? 3 : 2,
    streakRule: values.streak_rule === "1" ? 1 : 2,
    sound: typeof values.sound === "boolean" ? values.sound : true,
    theme: isThemeId(values.theme) ? values.theme : DEFAULT_THEME,
  };
}
