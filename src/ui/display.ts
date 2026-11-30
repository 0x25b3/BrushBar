/**
 * Draws screens on the bar by sending only what changed.
 *
 * Every draw is an HTTP request the bar's web server handles, so a screen is described as a full list of elements
 * and this module works out the difference to what is already shown: changed or new elements are sent, elements that
 * are gone are cleared. At most one request is in flight; a screen asked for meanwhile replaces any other waiting
 * one, so a burst of input costs at most one extra request.
 */

import { displayClear, displayDraw } from "@shared/api";

/** One display element in the bar's own words (POST /api/display/draw). */
export type Element = Record<string, unknown> & { id: string };

export interface Display {
  /** Shows exactly these elements (front and back). Never throws; failures are reported. */
  show(elements: Element[]): void;
  /** Forgets what is shown, so the next `show` sends everything. */
  forget(): void;
  /** Resolves once nothing is waiting or in flight. */
  idle(): Promise<void>;
  /** Removes everything the app drew. */
  clear(): Promise<void>;
}

export function createDisplay(app: string, report: (err: unknown) => void): Display {
  const shown = new Map<string, string>();
  let waiting: Element[] | null = null;
  let running: Promise<void> | null = null;

  async function apply(elements: Element[]): Promise<void> {
    const keys = new Map<string, string>();
    for (const e of elements) keys.set(e.id, JSON.stringify(e));
    const changed = elements.filter((e) => shown.get(e.id) !== keys.get(e.id));
    const gone: string[] = [];
    for (const id of shown.keys()) if (!keys.has(id)) gone.push(id);
    try {
      if (gone.length > 0) await displayClear(app, gone);
      if (changed.length > 0) await displayDraw(app, changed);
    } catch (err) {
      // An element cannot change its type under the same id, and a clear of an id that is already gone fails:
      // start over from an empty screen.
      report(err);
      shown.clear();
      try {
        await displayClear(app);
        if (elements.length > 0) await displayDraw(app, elements);
      } catch (again) {
        report(again);
        return;
      }
    }
    shown.clear();
    for (const [id, key] of keys) shown.set(id, key);
  }

  async function drain(): Promise<void> {
    while (waiting) {
      const next = waiting;
      waiting = null;
      await apply(next);
    }
    running = null;
  }

  return {
    show(elements) {
      waiting = elements;
      if (!running) running = drain();
    },
    forget() {
      shown.clear();
    },
    async idle() {
      while (running) await running;
    },
    async clear() {
      waiting = null;
      while (running) await running;
      shown.clear();
      try {
        await displayClear(app);
      } catch (err) {
        report(err);
      }
    },
  };
}
