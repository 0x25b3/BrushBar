/**
 * Themes: a palette, the animations (sparkles, celebration, tooth fairy, selection and wobble) and a sound set.
 * Version 1 ships "Classic"; "Monsters" and "Space" are planned and only need a new entry here plus their assets
 * as `src/animations/<id>-*.anim` and `src/sounds/<id>-*.snd` (busy-cli packs those folders flat).
 */

import type { ThemeId } from "./settings.ts";

export interface Palette {
  gum: string;
  /** The lower gum as the progress bar. */
  progress: string;
  /** Teeth of quarters still to brush. */
  toothDim: string;
  /** Teeth of quarters already brushed. */
  toothClean: string;
  /** Teeth of the quarter being brushed. */
  toothBright: string;
  plaque: string;
  plaqueDark: string;
  /** Baby chart: a present baby tooth. */
  babyTooth: string;
  /** Baby chart: an adult tooth that has come in. */
  adultTooth: string;
  wobbly: string;
}

export type SoundName = "tick" | "quarter" | "finish" | "fairy";

export interface Theme {
  id: ThemeId;
  palette: Palette;
  /** Animation files, relative to the app folder. */
  anim: {
    /** 36×8, section "sparkle": glints over the quarter being brushed. */
    sparkle: string;
    /** 72×16, sections "burst" (once) and "glow" (loop): the end of a session. */
    celebrate: string;
    /** 24×16, section "fairy": a tooth was marked lost. */
    fairy: string;
    /** 10×9, sections "sel_<w>x<h>": the blinking outline around the selected tooth. */
    select: string;
    /** 10×8, sections "wob_<w>x<h>": a wobbly tooth, jiggling. */
    wobble: string;
  };
  sounds: Record<SoundName, string>;
}

const CLASSIC: Theme = {
  id: "classic",
  palette: {
    gum: "#7A1E2E",
    progress: "#2FD67A",
    toothDim: "#5A5A52",
    toothClean: "#A8B4B0",
    toothBright: "#FFFFFF",
    plaque: "#C8961E",
    plaqueDark: "#7A5410",
    babyTooth: "#B4B4AA",
    adultTooth: "#FFFFFF",
    wobbly: "#FF7A00",
  },
  anim: {
    sparkle: "animations/classic-sparkle.anim",
    celebrate: "animations/classic-celebrate.anim",
    fairy: "animations/classic-fairy.anim",
    select: "animations/classic-select.anim",
    wobble: "animations/classic-wobble.anim",
  },
  sounds: {
    tick: "sounds/classic-tick.snd",
    quarter: "sounds/classic-quarter.snd",
    finish: "sounds/classic-finish.snd",
    fairy: "sounds/classic-fairy.snd",
  },
};

const THEMES: Record<ThemeId, Theme> = { classic: CLASSIC };

export function theme(id: ThemeId): Theme {
  return THEMES[id] ?? CLASSIC;
}
