/**
 * The baby-tooth tracker's state machine.
 *
 * Each of the 20 baby teeth is one character, in the order of `chart("baby").teeth` (upper row 55…51 61…65, then
 * lower row 85…81 71…75):
 *
 *   p  present
 *   w  wobbly
 *   l  lost (the date is kept in `lost`, keyed by FDI number)
 *   a  adult tooth in
 *
 * OK cycles a tooth present → wobbly → lost → adult tooth in → present. A long press undoes the last change, once.
 */

import { chart } from "./chart.ts";

export type ToothState = "p" | "w" | "l" | "a";

export const BABY_TEETH = 20;
export const ALL_PRESENT = "p".repeat(BABY_TEETH);

const NEXT: Record<ToothState, ToothState> = { p: "w", w: "l", l: "a", a: "p" };

export const STATE_NAMES: Record<ToothState, string> = {
  p: "present",
  w: "wobbly",
  l: "lost",
  a: "adult tooth in",
};

export interface Undo {
  /** Chart index of the tooth that changed. */
  i: number;
  /** Its state before the change. */
  t: ToothState;
  /** Its lost date before the change; null when it had none. */
  d: string | null;
}

export interface TeethState {
  teeth: string;
  /** Lost dates "YYYY-MM-DD" by FDI number. */
  lost: Record<string, string>;
  undo: Undo | null;
}

export function emptyTeeth(): TeethState {
  return { teeth: ALL_PRESENT, lost: {}, undo: null };
}

export function isToothState(c: string | undefined): c is ToothState {
  return c === "p" || c === "w" || c === "l" || c === "a";
}

/** A valid 20-character state string; anything else becomes "all present", unknown characters become present. */
export function normalizeTeeth(raw: unknown): string {
  if (typeof raw !== "string") return ALL_PRESENT;
  let out = "";
  for (let i = 0; i < BABY_TEETH; i++) {
    const c = raw[i];
    out += isToothState(c) ? c : "p";
  }
  return out;
}

export function stateAt(t: TeethState, index: number): ToothState {
  const c = t.teeth[index];
  return isToothState(c) ? c : "p";
}

export function nextState(s: ToothState): ToothState {
  return NEXT[s];
}

function fdiAt(index: number): string {
  const tooth = chart("baby").teeth[index];
  if (!tooth) throw new RangeError(`no baby tooth at index ${index}`);
  return String(tooth.fdi);
}

function withTooth(teeth: string, index: number, s: ToothState): string {
  return teeth.slice(0, index) + s + teeth.slice(index + 1);
}

/** Moves one tooth to its next state. `today` ("YYYY-MM-DD") dates a tooth that becomes lost. */
export function cycle(t: TeethState, index: number, today: string): TeethState {
  const fdi = fdiAt(index);
  const before = stateAt(t, index);
  const after = nextState(before);
  const lost = { ...t.lost };
  if (after === "l") lost[fdi] = today;
  if (after === "p") delete lost[fdi];
  return {
    teeth: withTooth(t.teeth, index, after),
    lost,
    undo: { i: index, t: before, d: t.lost[fdi] ?? null },
  };
}

/** Takes back the last change. Without one, the state is returned unchanged. */
export function undo(t: TeethState): TeethState {
  const u = t.undo;
  if (!u) return t;
  const fdi = fdiAt(u.i);
  const lost = { ...t.lost };
  if (u.d === null) delete lost[fdi];
  else lost[fdi] = u.d;
  return { teeth: withTooth(t.teeth, u.i, u.t), lost, undo: null };
}

/** Baby teeth lost so far: those marked lost, plus those whose adult tooth has come in. */
export function lostCount(t: TeethState): number {
  let n = 0;
  for (let i = 0; i < BABY_TEETH; i++) {
    const s = stateAt(t, i);
    if (s === "l" || s === "a") n++;
  }
  return n;
}
