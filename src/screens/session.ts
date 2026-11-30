/**
 * The brushing session.
 *
 * Front: the chart. The quarter being brushed is bright with sparkles (an animation the firmware plays) and loses
 * its plaque over its time; the lower gum fills up as the progress bar. 3-2-1 before, a celebration after.
 * Back: the time left in big digits, the quarter to brush, the profile, the controls.
 *
 * One timer, set to the next whole second of the session: the chart is redrawn at most once a second, and only the
 * elements that changed are sent. Drawing a new phase or quarter from scratch takes a few hundred ms on the bar, so
 * that chart is prepared a second ahead, and the clock starts only once the count-in is drawn: the 3-2-1, the start
 * and every quarter change land on the second.
 *
 * Start/OK: pause and resume. Wheel: switch the theme (kept for the profile). Back: stop without credit.
 */

import { chart, QUARTER_NAMES, type Quarter } from "../lib/chart.ts";
import { brushChart, frameKey, sessionPlaque, type BrushChart, type QuarterPlaque } from "../lib/chartImage.ts";
import { slotAt, MORNING } from "../lib/dates.ts";
import { nextChangeIn, startSession, togglePause, view, type Session, type SessionView } from "../lib/session.ts";
import { nextTheme, THEME_NAMES } from "../lib/settings.ts";
import { counts, credit, currentStreak } from "../lib/streak.ts";
import { theme } from "../lib/theme.ts";
import type { Element } from "../ui/display.ts";
import { BACK_MID, backgroundElements, backText, currentProfile, days, legend, type Context, type InputEvent, type Screen } from "./context.ts";

/** Where the 36×8 sparkle animation sits for each quarter. */
const SPARKLE_AT: Record<Quarter, [number, number]> = { 0: [0, 0], 1: [36, 0], 2: [36, 8], 3: [0, 8] };
/** Length of the celebration's "burst" section (40 frames at 25 fps), then it glows. */
const BURST_MS = 1600;
/** Wheel clicks closer together than this switch the theme once: a full redraw costs a few hundred ms on the bar. */
const THEME_SETTLE_MS = 150;
/** After a finished session, back to the profiles if nobody presses anything. */
const IDLE_RETURN_MS = 45_000;

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

/** "1:45". */
export function clock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

interface Result {
  lines: [string, string];
}

/** A session's count-in, prepared ahead: its chart and XPM text, and what they were prepared for. */
interface Warm {
  key: string;
  plaque: QuarterPlaque[];
  live: BrushChart;
  xpm: string;
}

let warm: Warm | null = null;

function warmKey(ctx: Context): string {
  const p = currentProfile(ctx);
  return `${p.slot}|${p.kind}|${ctx.theme.id}|${p.kind === "child" ? ctx.store.get(p.slot).teeth : ""}|${ctx.settings.minutes}`;
}

function warmUp(ctx: Context): Warm {
  const p = currentProfile(ctx);
  const layout = chart(p.kind === "child" ? "mixed" : "adult");
  const teeth = p.kind === "child" ? ctx.store.get(p.slot).teeth : null;
  const plaque = sessionPlaque(layout, teeth, ctx.theme.style);
  const live = brushChart(layout, teeth, ctx.theme.palette, ctx.theme.style, plaque);
  live.update(view(startSession(ctx.settings.minutes * 60_000, 0), 0));
  return { key: warmKey(ctx), plaque, live, xpm: live.bitmap.toXpm() };
}

/**
 * Prepares the selected profile's session while the profile screen waits, so Start begins the count-in at once.
 * Called by the picker when it has been idle for a moment; does nothing when it is already prepared.
 */
export function prepareSession(ctx: Context): void {
  if (warm?.key !== warmKey(ctx)) warm = warmUp(ctx);
}

export function session(ctx: Context): Screen {
  const profile = currentProfile(ctx);
  const layout = chart(profile.kind === "child" ? "mixed" : "adult");
  const teeth = profile.kind === "child" ? ctx.store.get(profile.slot).teeth : null;
  const totalMs = ctx.settings.minutes * 60_000;

  /** Plaque positions for the current theme, shared by the live chart and the one prepared ahead. */
  let plaque: QuarterPlaque[] = [];
  /** The chart, updated pixel by pixel; its XPM text is rebuilt only when a pixel changed. */
  let live: BrushChart;
  let xpm = "";
  /** The chart of the next phase or quarter, drawn ahead of time, with the frame key it was drawn for. */
  let ahead: { key: string; chart: BrushChart; xpm: string } | null = null;
  let s: Session;
  let last: SessionView | null = null;
  let result: Result | null = null;
  let glowing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let prep: ReturnType<typeof setTimeout> | undefined;
  let after: ReturnType<typeof setTimeout> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let switching: ReturnType<typeof setTimeout> | undefined;
  /** The theme the wheel has turned to, applied once the wheel rests. */
  let wanted = ctx.theme.id;
  /** Counts starts, so a start that is superseded (restart, exit) before the bar answers does nothing. */
  let starts = 0;
  let stopped = false;
  /** False from Start until the bar has drawn "3": the clock is not running yet, so there is nothing to pause. */
  let running = false;

  const newChart = () => brushChart(layout, teeth, ctx.theme.palette, ctx.theme.style, plaque);

  /**
   * Shows the count-in at once (with the chart the picker prepared, if any) and starts the clock only when the bar
   * has drawn it, so "3" stays up a full second like "2" and "1".
   */
  function start(): void {
    begin();
    const first = view(s, s.startedAt);
    last = first;
    draw(first);
    ctx.audio.play(ctx.theme.sounds.tick);
    const shown = ++starts;
    running = false;
    void ctx.display.idle().then(() => {
      if (shown !== starts || stopped) return;
      s = startSession(totalMs, ctx.now());
      running = true;
      tick();
    });
  }

  /** Draws the count-in's chart first (or takes the one the picker prepared), then sets the clock. */
  function begin(): void {
    const ready = warm?.key === warmKey(ctx) ? warm : warmUp(ctx);
    // A chart is used by one session only: the next one is prepared fresh.
    warm = null;
    plaque = ready.plaque;
    live = ready.live;
    xpm = ready.xpm;
    ahead = null;
    s = startSession(totalMs, ctx.now());
  }

  function clearTimers(): void {
    if (timer !== undefined) clearTimeout(timer);
    if (prep !== undefined) clearTimeout(prep);
    if (after !== undefined) clearTimeout(after);
    if (idle !== undefined) clearTimeout(idle);
    if (switching !== undefined) clearTimeout(switching);
    timer = prep = after = idle = switching = undefined;
  }

  /** Puts on the theme the wheel turned to, remembers it for the profile, and redraws everything in it. */
  function applyTheme(): void {
    switching = undefined;
    if (wanted === ctx.theme.id) return;
    ctx.theme = theme(wanted);
    ctx.store.set(profile.slot, { ...ctx.store.get(profile.slot), theme: wanted });
    plaque = sessionPlaque(layout, teeth, ctx.theme.style);
    live = newChart();
    xpm = "";
    ahead = null;
    ctx.audio.play(ctx.theme.sounds.tick);
    if (last) draw(last);
  }

  function front(v: SessionView): Element[] {
    if (ahead && ahead.key === frameKey(v)) {
      live = ahead.chart;
      xpm = ahead.xpm;
      ahead = null;
    }
    if (live.update(v) || !xpm) xpm = live.bitmap.toXpm();
    const elements: Element[] = [...backgroundElements(ctx), { id: "chart", type: "xpmbitmap", data: xpm, x: 0, y: 0, z_index: 1 }];
    if (v.phase === "countin") {
      elements.push({ id: "ci_box", type: "rectangle", x: 27, y: 0, width: 18, height: 16, border_width: 0, fill: "solid", fill_colors: ["#000000E0"], z_index: 2 });
      elements.push({ id: "ci", type: "text", text: String(v.countIn), font: "extra_large", color: "#FFFFFFFF", x: 36, y: 8, align: "center", z_index: 3 });
    } else if (v.phase === "brushing" && !v.paused) {
      const [x, y] = SPARKLE_AT[v.quarter];
      elements.push({ id: "fx", type: "animation", path: ctx.theme.anim.sparkle, section: "sparkle", loop: true, x, y, z_index: 2 });
    } else if (v.phase === "done") {
      elements.push({
        id: "party", type: "animation", path: ctx.theme.anim.celebrate, section: glowing ? "glow" : "burst", loop: glowing, x: 0, y: 0, z_index: 3,
      });
    }
    if (v.paused) {
      elements.push({ id: "p_box", type: "rectangle", x: 18, y: 2, width: 36, height: 12, radius: 2, border_width: 1, border_color: "#FFB020FF", fill: "solid", fill_colors: ["#000000FF"], z_index: 4 });
      elements.push({ id: "p_txt", type: "text", text: "Paused", font: "small", color: "#FFB020FF", x: 36, y: 8, align: "center", z_index: 5 });
    }
    return elements;
  }

  function back(v: SessionView): Element[] {
    const state = v.phase === "countin" ? "GET READY" : v.phase === "done" ? "DONE" : v.paused ? "PAUSED" : "BRUSHING";
    const elements: Element[] = [backText("b_who", `${profile.name.toUpperCase()}  -  ${state}`, "small", 4, 2, { color: "#9A9A9AFF" })];
    const wheel = `WHEEL theme: ${THEME_NAMES[ctx.theme.id]}`;
    // The time left in big digits. A firmware countdown element would update itself, but it only draws in a small
    // font; the chart is redrawn every second anyway, so the time rides along in the same request.
    if (v.phase === "done") {
      elements.push(backText("b_time", `Well done, ${profile.name}!`, "large", BACK_MID, 16, { align: "top_mid" }));
      const [one, two] = result?.lines ?? ["", ""];
      elements.push(backText("b_q1", one || " ", "bold", BACK_MID, 33, { align: "top_mid" }));
      elements.push(backText("b_q2", two || " ", "small", BACK_MID, 45, { align: "top_mid" }));
      elements.push(...legend(["START again   BACK profiles", wheel]));
      return elements;
    }
    elements.push(backText("b_time", clock(v.remainingMs), "extra_large", BACK_MID, 13, { align: "top_mid" }));
    elements.push(backText("b_q1", QUARTER_NAMES[v.quarter], "bold", BACK_MID, 33, { align: "top_mid" }));
    elements.push(backText("b_q2", "outside and inside", "small", BACK_MID, 45, { align: "top_mid" }));
    elements.push(...legend([v.paused ? "START go on   BACK stop" : "START pause   BACK stop", wheel]));
    return elements;
  }

  function draw(v: SessionView): void {
    ctx.display.show([...front(v), ...back(v)]);
  }

  /** Credits the slot, updates the streak and says what it means. */
  function finish(): void {
    const now = ctx.now();
    const offset = ctx.offset();
    const data = ctx.store.get(profile.slot);
    const { state, dayCompleted } = credit(data, now, offset, ctx.settings.streakRule);
    ctx.store.set(profile.slot, { ...data, ...state });
    // One write per session, right away: a force-quit (long Back) must not lose the brushing.
    ctx.store.flush();
    const streak = currentStreak(state, now, offset);
    const today = state.slots[state.slots.length - 1]?.[1] ?? 0;
    if (counts(today, ctx.settings.streakRule)) {
      const best = dayCompleted && streak > 1 && streak >= state.best;
      result = { lines: [`Streak ${days(streak)}`, best ? "New best!" : dayCompleted ? "Today counts" : "Already counted today"] };
    } else {
      result = slotAt(now, offset) === MORNING
        ? { lines: ["Morning done", "Again this evening!"] }
        : { lines: ["Evening done", "Tomorrow: morning too"] };
    }
    ctx.audio.play(ctx.theme.sounds.finish);
    after = setTimeout(() => {
      after = undefined;
      glowing = true;
      if (last) draw(last);
    }, BURST_MS);
    idle = setTimeout(() => {
      idle = undefined;
      ctx.go("picker");
    }, IDLE_RETURN_MS);
  }

  /**
   * The session's heartbeat: works out the view, plays the cues, draws, and sets itself for the next second. It runs
   * ahead of the clock by the time a draw takes to reach the screen, and draws what will be true when it gets there.
   */
  function tick(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (stopped) return;
    const lead = ctx.display.latency();
    const v = view(s, ctx.now() + lead);
    if (last && !v.paused) {
      if (v.phase === "countin" && v.countIn !== last.countIn) ctx.audio.play(ctx.theme.sounds.tick);
      if (v.phase === "brushing" && (last.phase === "countin" || v.quarter !== last.quarter)) ctx.audio.play(ctx.theme.sounds.quarter[v.quarter]);
    }
    if (v.phase === "done" && last?.phase !== "done") finish();
    last = v;
    draw(v);
    // Measured after drawing, so the time the drawing took does not make the next tick late.
    const wait = nextChangeIn(s, ctx.now() + lead);
    if (wait === null) return;
    timer = setTimeout(tick, wait + 15);
    // When one of the next two seconds brings a new phase or quarter, draw that chart ahead of time: once this
    // frame is on the screen, so the work cannot hold it up, and a second early, so it is ready in time.
    const at = ctx.now() + lead + wait + 15;
    const next = view(s, at);
    const then = view(s, at + 1000);
    const target = frameKey(next) !== frameKey(v) ? next : frameKey(then) !== frameKey(next) ? then : null;
    if (target && ahead?.key !== frameKey(target)) {
      void ctx.display.idle().then(() => {
        if (stopped) return;
        if (prep !== undefined) clearTimeout(prep);
        prep = setTimeout(() => prepare(target), 0);
      });
    }
  }

  function prepare(f: SessionView): void {
    prep = undefined;
    if (stopped || ahead?.key === frameKey(f)) return;
    const chartAhead = newChart();
    chartAhead.update(f);
    ahead = { key: frameKey(f), chart: chartAhead, xpm: chartAhead.bitmap.toXpm() };
  }

  function restart(): void {
    clearTimers();
    result = null;
    glowing = false;
    start();
  }

  return {
    enter: start,
    input(e: InputEvent) {
      const done = last?.phase === "done";
      if ((e.key === "start" || e.key === "ok") && e.action === "short") {
        if (done) {
          restart();
          return;
        }
        // In the moment between Start and the clock starting there is nothing to pause yet.
        if (!running) return;
        s = togglePause(s, ctx.now());
        tick();
      } else if (e.key === "encoder") {
        wanted = nextTheme(wanted, e.delta);
        if (switching !== undefined) clearTimeout(switching);
        switching = setTimeout(applyTheme, THEME_SETTLE_MS);
      } else if (e.key === "back" && e.action === "short") {
        ctx.go("picker");
      }
    },
    exit() {
      stopped = true;
      starts++;
      clearTimers();
    },
  };
}
