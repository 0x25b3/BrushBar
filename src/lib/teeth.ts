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
 *
 * Four more characters follow for the six-year molars 16, 26, 36, 46, which replace no baby tooth:
 *
 *   l  not here yet
 *   w  coming in
 *   a  in (the day it came in is kept in `lost`, keyed by FDI number)
 *
 * OK cycles them not yet → coming in → in → not yet.
 */

import { chart, SIX_YEAR_MOLARS } from "./chart.ts";

export type ToothState = "p" | "w" | "l" | "a";

export const BABY_TEETH = 20;
/** Slots in a child's tooth string: the baby teeth, then the six-year molars. */
export const CHILD_SLOTS = BABY_TEETH + SIX_YEAR_MOLARS.length;
/** A young child: all baby teeth, no six-year molar yet. */
export const ALL_PRESENT = "p".repeat(BABY_TEETH) + "l".repeat(SIX_YEAR_MOLARS.length);

const NEXT: Record<ToothState, ToothState> = { p: "w", w: "l", l: "a", a: "p" };
/** Six-year molars: not yet → coming in → in → not yet. */
const NEXT_MOLAR: Record<ToothState, ToothState> = { l: "w", w: "a", a: "l", p: "w" };

export function isMolarSlot(slot: number): boolean {
  return slot >= BABY_TEETH;
}

export const STATE_NAMES: Record<ToothState, string> = {
  p: "present",
  w: "wobbly",
  l: "lost",
  a: "adult tooth in",
};

export const MOLAR_STATE_NAMES: Record<ToothState, string> = {
  p: "in",
  w: "coming in",
  l: "not here yet",
  a: "in",
};

export interface Undo {
  /** Slot of the tooth that changed (see `Tooth.slot`). */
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

/**
 * A valid state string of all slots. Anything else becomes ALL_PRESENT; unknown baby teeth become present, unknown
 * six-year molars "not here yet". A string from before the molars (20 characters) gets them as not here yet.
 */
export function normalizeTeeth(raw: unknown): string {
  if (typeof raw !== "string") return ALL_PRESENT;
  let out = "";
  for (let i = 0; i < CHILD_SLOTS; i++) {
    const c = raw[i];
    out += isToothState(c) ? c : ALL_PRESENT[i];
  }
  return out;
}

export function stateAt(t: TeethState, index: number): ToothState {
  const c = t.teeth[index];
  return isToothState(c) ? c : isMolarSlot(index) ? "l" : "p";
}

export function nextState(s: ToothState, slot = 0): ToothState {
  return isMolarSlot(slot) ? NEXT_MOLAR[s] : NEXT[s];
}

/** The FDI number of a slot: a baby tooth (0–19) or a six-year molar (20–23). */
export function fdiAt(slot: number): string {
  if (isMolarSlot(slot)) {
    const fdi = SIX_YEAR_MOLARS[slot - BABY_TEETH];
    if (fdi === undefined) throw new RangeError(`no tooth in slot ${slot}`);
    return String(fdi);
  }
  const tooth = chart("baby").teeth[slot];
  if (!tooth) throw new RangeError(`no tooth in slot ${slot}`);
  return String(tooth.fdi);
}

function withTooth(teeth: string, index: number, s: ToothState): string {
  return teeth.slice(0, index) + s + teeth.slice(index + 1);
}

/**
 * Moves one tooth to its next state. `today` ("YYYY-MM-DD") dates a baby tooth that becomes lost, or a six-year molar
 * that is in.
 */
export function cycle(t: TeethState, index: number, today: string): TeethState {
  const fdi = fdiAt(index);
  const before = stateAt(t, index);
  const after = nextState(before, index);
  const lost = { ...t.lost };
  if (isMolarSlot(index)) {
    if (after === "a") lost[fdi] = today;
    if (after === "l") delete lost[fdi];
  } else {
    if (after === "l") lost[fdi] = today;
    if (after === "p") delete lost[fdi];
  }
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
