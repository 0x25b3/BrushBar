/**
 * BrushBar: a two-minute toothbrush timer for the whole family, with streaks and a baby-tooth tracker.
 *
 * The entry point. It reads the settings, opens the app's data, and runs one screen at a time (profiles, brushing,
 * tooth tracker). A single input listener keeps the app alive and hands input to the current screen. Quitting
 * releases everything: the screen's timers, a pending data write, the sound, and finally the listener.
 */

import { appSettings, deviceTime } from "@shared/api";
import { parseOffset } from "./lib/dates.ts";
import manifest from "./appmeta/manifest.json";
import { parseSettings } from "./lib/settings.ts";
import { createStore } from "./lib/store.ts";
import { theme } from "./lib/theme.ts";
import { useProfileTheme, type Context, type Screen, type ScreenName } from "./screens/context.ts";
import { picker } from "./screens/picker.ts";
import { session } from "./screens/session.ts";
import { tracker } from "./screens/tracker.ts";
import { createAudio } from "./ui/audio.ts";
import { createDisplay } from "./ui/display.ts";

/** The name the app draws under; the device clears elements by this id. */
const APP = manifest.id;

const SCREENS: Record<ScreenName, (ctx: Context) => Screen> = { picker, session, tracker };

function main(): void {
  let current: Screen | null = null;
  let stopped = false;

  const report = (err: unknown) => console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

  const unbind = listen("input", (event) => {
    if (stopped || !current) return;
    try {
      current.input(event);
    } catch (err) {
      report(err);
    }
  });

  function stop(ctx: Context | null): void {
    if (stopped) return;
    stopped = true;
    try {
      current?.exit();
    } catch (err) {
      report(err);
    }
    current = null;
    ctx?.store.flush();
    // The stop request keeps the app alive until the bar answers; then nothing is left and the app ends.
    if (ctx) void ctx.audio.stop();
    // Not detached from inside the input handler itself: the unbind would end the app while it still runs.
    setTimeout(unbind, 0);
  }

  // The local offset decides the day and the morning/evening slot. The runtime's Date knows it on current firmware;
  // the bar's own clock (GET /api/time) is asked as well, at start and on every return to the profiles, so a time
  // zone or daylight saving change is picked up without restarting the app.
  let offsetMin = -new Date().getTimezoneOffset();
  const refreshOffset = () => {
    void deviceTime()
      .then((iso) => {
        const parsed = parseOffset(iso);
        if (parsed !== null) offsetMin = parsed;
      })
      .catch(report);
  };

  void (async () => {
    refreshOffset();
    let values: Record<string, unknown> | null = null;
    try {
      values = await appSettings(APP);
    } catch (err) {
      report(err);
    }
    if (stopped) return;
    const settings = parseSettings(values);
    const ctx: Context = {
      settings,
      store: createStore(
        localStorage,
        { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) },
        report,
      ),
      display: createDisplay(APP, report),
      audio: createAudio(APP, settings.sound, report),
      theme: theme(settings.theme),
      selected: 0,
      now: () => Date.now(),
      offset: () => offsetMin,
      go(name) {
        if (stopped) return;
        try {
          current?.exit();
          if (name === "picker" && current) refreshOffset();
          useProfileTheme(ctx);
          current = SCREENS[name](ctx);
          current.enter();
        } catch (err) {
          report(err);
          stop(ctx);
        }
      },
      quit: () => stop(ctx),
      report,
    };
    ctx.go("picker");
  })().catch((err: unknown) => {
    report(err);
    stop(null);
  });
}

main();
