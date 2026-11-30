/**
 * The brushing session as a pure state machine over timestamps.
 *
 * A session is a 3-2-1 count-in followed by four equal quarters (30 s each for 2 minutes, 45 s for 3). Nothing here
 * keeps time by itself: the app asks `view(session, now)` what to show and `nextChangeIn(session, now)` when to ask
 * again. Pausing freezes the clock; resuming continues where it stopped.
 */

import type { Quarter } from "./chart.ts";

export const COUNT_IN_MS = 3000;

export type Phase = "countin" | "brushing" | "done";

export interface Session {
  /** Brushing time without the count-in, ms. */
  readonly totalMs: number;
  /** When the count-in began. */
  readonly startedAt: number;
  /** Set while paused: when the pause began. */
  readonly pausedAt: number | null;
  /** Time spent in earlier pauses, ms. */
  readonly pausedMs: number;
}

export interface SessionView {
  phase: Phase;
  paused: boolean;
  /** 3, 2 or 1 during the count-in, else 0. */
  countIn: number;
  /** The active quarter; 3 once done. */
  quarter: Quarter;
  /** 0…1 through the active quarter (1 once done). */
  quarterProgress: number;
  /** 0…1 through the whole brushing time. */
  progress: number;
  /** Brushing time left, ms (count-in not included). */
  remainingMs: number;
}

export function startSession(totalMs: number, now: number): Session {
  return { totalMs, startedAt: now, pausedAt: null, pausedMs: 0 };
}

export function isPaused(s: Session): boolean {
  return s.pausedAt !== null;
}

/** Pauses a running session; a paused or finished one is returned unchanged. */
export function pause(s: Session, now: number): Session {
  if (s.pausedAt !== null || view(s, now).phase === "done") return s;
  return { ...s, pausedAt: now };
}

export function resume(s: Session, now: number): Session {
  if (s.pausedAt === null) return s;
  return { ...s, pausedAt: null, pausedMs: s.pausedMs + Math.max(0, now - s.pausedAt) };
}

export function togglePause(s: Session, now: number): Session {
  return s.pausedAt === null ? pause(s, now) : resume(s, now);
}

/** Time the session has run, count-in included, pauses excluded. */
export function elapsed(s: Session, now: number): number {
  const until = s.pausedAt ?? now;
  return Math.max(0, until - s.startedAt - s.pausedMs);
}

export function quarterMs(s: Session): number {
  return s.totalMs / 4;
}

export function view(s: Session, now: number): SessionView {
  const e = elapsed(s, now);
  const paused = s.pausedAt !== null;
  if (e < COUNT_IN_MS) {
    return {
      phase: "countin",
      paused,
      countIn: 3 - Math.floor(e / 1000),
      quarter: 0,
      quarterProgress: 0,
      progress: 0,
      remainingMs: s.totalMs,
    };
  }
  const brushed = e - COUNT_IN_MS;
  if (brushed >= s.totalMs) {
    return { phase: "done", paused: false, countIn: 0, quarter: 3, quarterProgress: 1, progress: 1, remainingMs: 0 };
  }
  const q = quarterMs(s);
  const quarter = Math.min(3, Math.floor(brushed / q)) as Quarter;
  return {
    phase: "brushing",
    paused,
    countIn: 0,
    quarter,
    quarterProgress: (brushed - quarter * q) / q,
    progress: brushed / s.totalMs,
    remainingMs: s.totalMs - brushed,
  };
}

/**
 * Milliseconds until the view next changes in a way the screen shows: the next whole second of the session (count-in
 * digit, plaque, progress bar, quarter change, the end). Null while paused or when done: nothing changes by itself.
 */
export function nextChangeIn(s: Session, now: number): number | null {
  if (s.pausedAt !== null) return null;
  const e = elapsed(s, now);
  if (e >= COUNT_IN_MS + s.totalMs) return null;
  return 1000 - (e % 1000);
}
