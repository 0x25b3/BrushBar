/**
 * Brushing slots and streaks.
 *
 * Each day has two slots, morning (before 14:00) and evening. A finished session credits the slot it ends in. A day
 * "counts" when it has enough slots for the streak rule: one brushing, or both. The streak is the number of
 * consecutive counting days, kept as a number and the day it last grew, so it survives any length; the last seven
 * days of slots are kept for the back screen's dots.
 */

import { localDay, slotAt } from "./dates.ts";

export type StreakRule = 1 | 2;

/** Days of slot history kept, today included. */
export const HISTORY_DAYS = 7;

export interface StreakState {
  /** [day number, slot mask] pairs, oldest first, at most HISTORY_DAYS. Mask bit 1 = morning, 2 = evening. */
  slots: [number, number][];
  /** Length of the run of counting days that ends on `streakDay`. */
  streak: number;
  /** Day number of the last counting day; -1 when there is none. */
  streakDay: number;
  /** Longest streak so far. */
  best: number;
}

export function emptyStreak(): StreakState {
  return { slots: [], streak: 0, streakDay: -1, best: 0 };
}

/** Whether a day with these slots counts towards the streak. */
export function counts(mask: number, rule: StreakRule): boolean {
  return rule === 1 ? (mask & 3) !== 0 : (mask & 3) === 3;
}

export function maskOn(s: StreakState, day: number): number {
  for (const [d, m] of s.slots) if (d === day) return m;
  return 0;
}

export interface Credit {
  state: StreakState;
  /** True when this brushing made today count and the streak grew (or restarted at 1). */
  dayCompleted: boolean;
}

/** Credits a finished session at `nowMs` (UTC ms) with the device's offset. */
export function credit(s: StreakState, nowMs: number, offsetMin: number, rule: StreakRule): Credit {
  const today = localDay(nowMs, offsetMin);
  const before = maskOn(s, today);
  const after = before | slotAt(nowMs, offsetMin);

  const slots = s.slots.filter(([d]) => d !== today && d > today - HISTORY_DAYS && d < today);
  slots.push([today, after]);

  let { streak, streakDay, best } = s;
  let dayCompleted = false;
  if (counts(after, rule) && streakDay !== today) {
    streak = streakDay === today - 1 ? streak + 1 : 1;
    streakDay = today;
    best = Math.max(best, streak);
    dayCompleted = true;
  }
  return { state: { slots, streak, streakDay, best }, dayCompleted };
}

/**
 * The streak as it stands now: it is still alive while today is not over (last counting day today or yesterday),
 * and 0 once a whole day was missed.
 */
export function currentStreak(s: StreakState, nowMs: number, offsetMin: number): number {
  const today = localDay(nowMs, offsetMin);
  return s.streakDay === today || s.streakDay === today - 1 ? s.streak : 0;
}

/** Slot masks for the last seven days, oldest first, today last. */
export function week(s: StreakState, nowMs: number, offsetMin: number): number[] {
  const today = localDay(nowMs, offsetMin);
  const out: number[] = [];
  for (let d = today - HISTORY_DAYS + 1; d <= today; d++) out.push(maskOn(s, d));
  return out;
}
