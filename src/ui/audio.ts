/** Plays the theme's sounds from the app's package, unless the person turned sound off in the settings. */

import { audioPlay, audioStop } from "@shared/api";

export interface Audio {
  /** Plays a sound file from the app's package, e.g. "sounds/classic-tick.snd". Fire and forget. */
  play(path: string): void;
  /** Stops whatever the app is playing. Resolves when the bar has answered. */
  stop(): Promise<void>;
}

export function createAudio(app: string, enabled: boolean, report: (err: unknown) => void): Audio {
  let played = false;
  return {
    play(path) {
      if (!enabled) return;
      played = true;
      void audioPlay(app, path).catch(report);
    },
    async stop() {
      if (!played) return;
      try {
        await audioStop();
      } catch (err) {
        report(err);
      }
    },
  };
}
