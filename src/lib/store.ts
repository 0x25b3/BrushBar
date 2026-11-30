/**
 * The app's own data, kept on the bar in `localStorage` under one key:
 *
 *   { v: 1, p: { "1": { slots, streak, streakDay, best, teeth, lost, undo, theme }, … } }
 *
 * Profiles are keyed by their settings slot (1–4), so renaming a profile keeps its streak and teeth. Every
 * `setItem` rewrites the whole store to flash, so changes are written once things have been quiet for a few seconds,
 * and right away when the app quits.
 */

import { isThemeId, type ThemeId } from "./settings.ts";
import { emptyStreak, HISTORY_DAYS, type StreakState } from "./streak.ts";
import { CHILD_SLOTS, emptyTeeth, isToothState, normalizeTeeth, type TeethState, type Undo } from "./teeth.ts";

export const STORAGE_KEY = "brushbar";
export const DATA_VERSION = 1;
export const SAVE_DELAY_MS = 3000;

export type ProfileData = StreakState &
  TeethState & {
    /** The theme chosen with the wheel while brushing; null: the settings page's theme. */
    theme: ThemeId | null;
  };

export interface AppData {
  v: typeof DATA_VERSION;
  /** By profile slot, "1"…"4". */
  p: Record<string, ProfileData>;
}

export function emptyProfile(): ProfileData {
  return { ...emptyStreak(), ...emptyTeeth(), theme: null };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === "number" && Math.floor(v) === v && isFinite(v);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

function parseSlots(v: unknown): [number, number][] {
  if (!Array.isArray(v)) return [];
  const out: [number, number][] = [];
  for (const e of v) {
    if (Array.isArray(e) && isInt(e[0]) && isInt(e[1]) && e[1] >= 0 && e[1] <= 3) out.push([e[0], e[1]]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out.slice(-HISTORY_DAYS);
}

function parseUndo(v: unknown): Undo | null {
  if (!isRecord(v) || !isInt(v.i) || v.i < 0 || v.i >= CHILD_SLOTS || typeof v.t !== "string" || !isToothState(v.t)) return null;
  return { i: v.i, t: v.t, d: isDate(v.d) ? v.d : null };
}

/** One profile's data, checked field by field; whatever is broken starts fresh, the rest is kept. */
export function parseProfile(v: unknown): ProfileData {
  const p = emptyProfile();
  if (!isRecord(v)) return p;
  p.slots = parseSlots(v.slots);
  if (isInt(v.streak) && v.streak >= 0) p.streak = v.streak;
  if (isInt(v.streakDay)) p.streakDay = v.streakDay;
  if (isInt(v.best) && v.best >= 0) p.best = Math.max(v.best, p.streak);
  p.teeth = normalizeTeeth(v.teeth);
  if (isRecord(v.lost)) {
    for (const [fdi, date] of Object.entries(v.lost)) if (/^([5-8][1-5]|[1-4]6)$/.test(fdi) && isDate(date)) p.lost[fdi] = date;
  }
  p.undo = parseUndo(v.undo);
  p.theme = isThemeId(v.theme) ? v.theme : null;
  return p;
}

/** The stored text, or a fresh store when there is none or it cannot be read. */
export function parseData(raw: string | null): AppData {
  const data: AppData = { v: DATA_VERSION, p: {} };
  if (!raw) return data;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return data;
  }
  if (!isRecord(parsed) || parsed.v !== DATA_VERSION || !isRecord(parsed.p)) return data;
  for (const [slot, value] of Object.entries(parsed.p)) {
    if (/^[1-4]$/.test(slot)) data.p[slot] = parseProfile(value);
  }
  return data;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface Store {
  /** A copy of one profile's data. */
  get(slot: number): ProfileData;
  /** Replaces one profile's data and schedules a write. */
  set(slot: number, data: ProfileData): void;
  /** Writes a pending change now and cancels the scheduled write. Call it on every way out of the app. */
  flush(): void;
  /** Whether a write is scheduled. */
  pending(): boolean;
}

/**
 * Debounced persistence: a write happens SAVE_DELAY_MS after the last change, so a burst of tooth taps costs one
 * flash write. A failed write is reported and retried with the next change.
 */
export function createStore(
  storage: KeyValueStorage,
  timers: Timers,
  report: (err: unknown) => void,
  delayMs: number = SAVE_DELAY_MS,
): Store {
  let data: AppData;
  try {
    data = parseData(storage.getItem(STORAGE_KEY));
  } catch (err) {
    report(err);
    data = parseData(null);
  }
  let timer: unknown = null;

  const copy = (p: ProfileData): ProfileData => ({
    ...p,
    slots: p.slots.map(([d, m]) => [d, m] as [number, number]),
    lost: { ...p.lost },
    undo: p.undo ? { ...p.undo } : null,
  });

  function write(): void {
    timer = null;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      report(err);
    }
  }

  return {
    get(slot) {
      return copy(data.p[String(slot)] ?? emptyProfile());
    },
    set(slot, value) {
      data.p[String(slot)] = copy(value);
      if (timer !== null) timers.clearTimeout(timer);
      timer = timers.setTimeout(write, delayMs);
    },
    flush() {
      if (timer === null) return;
      timers.clearTimeout(timer);
      write();
    },
    pending() {
      return timer !== null;
    },
  };
}
