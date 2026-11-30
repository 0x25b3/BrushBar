/**
 * The baby-tooth tracker, for child profiles: the 20 baby teeth and the four six-year molars behind them.
 *
 * Front: the baby chart. Lost teeth are gaps, adult teeth stand brighter and taller, wobbly teeth jiggle in an
 * orange outline, and a blinking outline marks the selected tooth (all three motions are animations the firmware
 * plays). Marking a tooth lost brings the tooth fairy.
 * Back: the selected tooth's FDI number, name and state, and how many teeth are lost so far.
 *
 * Wheel: move around the arch. OK: next state. Long OK: undo the last change. Back: the profiles.
 */

import { archOrder, chart, toothName } from "../lib/chart.ts";
import { drawTrackerChart, outlineAt, wobbleAt } from "../lib/chartImage.ts";
import { formatDate, isoDate, localDay } from "../lib/dates.ts";
import { cycle, lostCount, stateAt, undo, type TeethState } from "../lib/teeth.ts";
import type { Element } from "../ui/display.ts";
import { backgroundElements, backText, currentProfile, legend, type Context, type InputEvent, type Screen } from "./context.ts";

/** Length of the fairy animation (40 frames at 25 fps). */
const FAIRY_MS = 1600;

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function tracker(ctx: Context): Screen {
  const profile = currentProfile(ctx);
  const layout = chart("mixed");
  const order = archOrder(layout);
  const stored = ctx.store.get(profile.slot);
  let teeth: TeethState = { teeth: stored.teeth, lost: stored.lost, undo: stored.undo };
  // Start on the first wobbly tooth, where the news usually is; else at the first tooth of the upper row.
  let pos = Math.max(0, order.findIndex((i) => !layout.teeth[i]!.permanent && stateAt(teeth, layout.teeth[i]!.slot) === "w"));
  let fairyAt: number | null = null;
  let fairyTimer: ReturnType<typeof setTimeout> | undefined;
  let note = "";
  /** The chart's XPM text and the tooth states it shows: rebuilt only when a tooth changes, not when the wheel turns. */
  let chartXpm = "";
  let chartTeeth = "";

  function front(): Element[] {
    if (chartTeeth !== teeth.teeth) {
      chartXpm = drawTrackerChart(layout, teeth.teeth, ctx.theme.palette, ctx.theme.style).toXpm();
      chartTeeth = teeth.teeth;
    }
    const elements: Element[] = [...backgroundElements(ctx), { id: "tchart", type: "xpmbitmap", data: chartXpm, x: 0, y: 0, z_index: 1 }];
    for (const t of layout.teeth) {
      if (t.permanent || stateAt(teeth, t.slot) !== "w") continue;
      const w = wobbleAt(t, ctx.theme.style);
      elements.push({ id: `wob${t.index}`, type: "animation", path: ctx.theme.anim.wobble, section: w.section, loop: true, x: w.x, y: w.y, z_index: 2 });
    }
    const selected = layout.teeth[order[pos]!]!;
    const o = outlineAt(selected, stateAt(teeth, selected.slot), ctx.theme.style);
    elements.push({ id: "sel", type: "animation", path: ctx.theme.anim.select, section: o.section, loop: true, x: o.x, y: o.y, z_index: 3 });
    if (fairyAt !== null) {
      elements.push({ id: "fairy", type: "animation", path: ctx.theme.anim.fairy, section: "fairy", loop: false, x: fairyAt, y: 0, z_index: 4 });
    }
    return elements;
  }

  function back(): Element[] {
    const t = layout.teeth[order[pos]!]!;
    const state = stateAt(teeth, t.slot);
    const date = teeth.lost[String(t.fdi)];
    const headline = t.permanent
      ? state === "l" ? "Not here yet" : state === "w" ? "Coming in" : `In since ${date ? formatDate(date) : ""}`.trim()
      : state === "p" ? "Present" : state === "w" ? "Wobbly" : state === "l" ? `Lost ${date ? formatDate(date) : ""}`.trim() : "Adult tooth in";
    const detail =
      note ||
      (t.permanent
        ? "Grows in behind the baby teeth"
        : state === "a" && date ? `Baby tooth lost ${formatDate(date)}` : " ");
    const lost = lostCount(teeth);
    return [
      backText("b_fdi", String(t.fdi), "bold", 4, 1),
      backText("b_name", capitalize(toothName(t)), "small", 26, 3),
      backText("b_state", headline, "large", 4, 16),
      backText("b_detail", detail, "small", 4, 33, { color: "#BDBDBDFF" }),
      backText("b_lost", lost === 0 ? "No teeth lost yet" : lost === 1 ? "1 tooth lost so far" : `${lost} teeth lost so far`, "small", 4, 44, { color: "#9A9A9AFF" }),
      ...legend(["WHEEL move   OK change", "HOLD OK undo   BACK done"]),
    ];
  }

  function draw(): void {
    ctx.display.show([...front(), ...back()]);
  }

  function save(): void {
    ctx.store.set(profile.slot, { ...ctx.store.get(profile.slot), ...teeth });
  }

  function fairy(x: number): void {
    if (fairyTimer !== undefined) clearTimeout(fairyTimer);
    fairyAt = Math.max(0, Math.min(72 - 24, x - 12));
    fairyTimer = setTimeout(() => {
      fairyTimer = undefined;
      fairyAt = null;
      draw();
    }, FAIRY_MS);
  }

  return {
    enter: draw,
    input(e: InputEvent) {
      if (e.key === "encoder") {
        pos = (pos + e.delta + order.length) % order.length;
        note = "";
      } else if (e.key === "ok" && e.action === "short") {
        const t = layout.teeth[order[pos]!]!;
        const today = isoDate(localDay(ctx.now(), ctx.offset()));
        teeth = cycle(teeth, t.slot, today);
        save();
        note = "";
        if (!t.permanent && stateAt(teeth, t.slot) === "l") {
          fairy(t.x + Math.floor(t.width / 2));
          ctx.audio.play(ctx.theme.sounds.fairy);
        } else {
          ctx.audio.play(ctx.theme.sounds.tick);
        }
      } else if (e.key === "ok" && e.action === "long") {
        if (teeth.undo) {
          // Jump to the tooth that changes back, so the undo is visible.
          const slot = teeth.undo.i;
          teeth = undo(teeth);
          save();
          pos = Math.max(0, order.findIndex((i) => layout.teeth[i]!.slot === slot));
          note = "Change undone";
          ctx.audio.play(ctx.theme.sounds.tick);
        } else {
          note = "Nothing to undo";
        }
      } else if (e.key === "back" && e.action === "short") {
        ctx.go("picker");
        return;
      } else {
        return;
      }
      draw();
    },
    exit() {
      if (fairyTimer !== undefined) clearTimeout(fairyTimer);
      fairyTimer = undefined;
      // Write the teeth now rather than in 3 s: a force-quit (long Back) right after must not lose them.
      ctx.store.flush();
    },
  };
}
