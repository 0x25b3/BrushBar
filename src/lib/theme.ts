/**
 * Themes: how the mouth looks and sounds. A theme is a palette, a tooth style (`toothStyles.ts`), an optional
 * background that shows between the teeth, its animations and its sounds.
 *
 * Assets are named `<theme>-<name>` because busy-cli packs `animations/`, `images/` and `sounds/` flat. Themes share
 * the `common-*` files: the selection outline and the tooth fairy.
 */

import { DEFAULT_THEME, type ThemeId } from "./settings.ts";
import type { StyleColors, StyleId } from "./toothStyles.ts";

export interface Palette extends StyleColors {
  gum: string;
  /** The lower gum as the progress bar. */
  progress: string;
  /** Teeth of quarters still to brush. */
  toothDim: string;
  /** Teeth of quarters already brushed. */
  toothClean: string;
  /** Teeth of the quarter being brushed, and all teeth at the end. */
  toothBright: string;
  plaque: string;
  plaqueDark: string;
  /** Baby chart: a present baby tooth. */
  babyTooth: string;
  /** Baby chart: an adult tooth that has come in. */
  adultTooth: string;
}

/** Shown behind the chart, through the mouth gap and between the teeth: a still image or a looping animation. */
export type Background = { image: string } | { animation: string; section: string };

export interface Theme {
  id: ThemeId;
  style: StyleId;
  palette: Palette;
  background: Background | null;
  /** Animation files, relative to the app folder. */
  anim: {
    /** 36×8, section "sparkle": over the quarter being brushed. */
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
  sounds: {
    tick: string;
    /** One per quarter, in brushing order; most themes use the same sound four times. */
    quarter: readonly [string, string, string, string];
    finish: string;
    fairy: string;
  };
}

const anims = (id: string): Theme["anim"] => ({
  sparkle: `animations/${id}-sparkle.anim`,
  celebrate: `animations/${id}-celebrate.anim`,
  fairy: "animations/common-fairy.anim",
  select: "animations/common-select.anim",
  wobble: `animations/${id}-wobble.anim`,
});

const sounds = (id: string, perQuarter = false): Theme["sounds"] => {
  const q = (n: number) => `sounds/${id}-quarter${perQuarter ? n : ""}.snd`;
  return {
    tick: `sounds/${id}-tick.snd`,
    quarter: [q(1), q(2), q(3), q(4)],
    finish: `sounds/${id}-finish.snd`,
    fairy: `sounds/${id}-fairy.snd`,
  };
};

const THEMES: Record<ThemeId, Theme> = {
  /** Very white teeth in a mouth: a dark throat with its uvula behind them, the tongue below. */
  pearly: {
    id: "pearly",
    style: "pearly",
    palette: {
      gum: "#D8506A",
      progress: "#7FE3FF",
      toothDim: "#B4C0CE",
      toothClean: "#E6F0FA",
      toothBright: "#FFFFFF",
      plaque: "#D8B040",
      plaqueDark: "#9A7A20",
      babyTooth: "#E6EEF6",
      adultTooth: "#FFFFFF",
      detail: "#BFF4FF",
      accent: "#FFFFFF",
    },
    background: { image: "images/pearly-mouth.png" },
    anim: anims("pearly"),
    sounds: sounds("pearly"),
  },
  /** Gold grills with diamonds; grime instead of plaque. */
  gold: {
    id: "gold",
    style: "gold",
    palette: {
      gum: "#6A1830",
      progress: "#FFD040",
      toothDim: "#6E5A30",
      toothClean: "#D49A28",
      toothBright: "#F4B828",
      plaque: "#4A5A22",
      plaqueDark: "#22280E",
      babyTooth: "#D49A28",
      adultTooth: "#F4C040",
      detail: "#9AF0FF",
      accent: "#F4B828",
    },
    background: null,
    anim: anims("gold"),
    sounds: sounds("gold"),
  },
  /** Ugly, ugly pirate teeth, a gold one among them, and a ship sailing by behind them. */
  pirate: {
    id: "pirate",
    style: "pirate",
    palette: {
      gum: "#7A3A2A",
      progress: "#3FA0D0",
      toothDim: "#5A4A28",
      toothClean: "#A8946A",
      toothBright: "#D8C48A",
      plaque: "#6AA020",
      plaqueDark: "#2F5A10",
      babyTooth: "#C8B47E",
      adultTooth: "#E0D098",
      detail: "#2A1A08",
      accent: "#F0B020",
    },
    background: { animation: "animations/pirate-sea.anim", section: "sail" },
    anim: anims("pirate"),
    sounds: sounds("pirate"),
  },
  /** Teeth as piano keys, black keys between them; each quarter plays its own note. */
  piano: {
    id: "piano",
    style: "piano",
    palette: {
      gum: "#3A1C0C",
      progress: "#C82030",
      toothDim: "#7E7C72",
      toothClean: "#E4E0D0",
      toothBright: "#FFFFF4",
      plaque: "#A8A496",
      plaqueDark: "#66645A",
      babyTooth: "#E4E0D0",
      adultTooth: "#FFFFF4",
      detail: "#161616",
      accent: "#C8A040",
    },
    background: null,
    anim: anims("piano"),
    sounds: sounds("piano", true),
  },
  /** Pink and sparkly: pink-white teeth, heart gems, hearts floating behind, a music box. */
  princess: {
    id: "princess",
    style: "princess",
    palette: {
      gum: "#FF7EB0",
      progress: "#C86BFF",
      toothDim: "#C8A8BA",
      toothClean: "#FFE0EE",
      toothBright: "#FFF6FA",
      plaque: "#E0C040",
      plaqueDark: "#A88A20",
      babyTooth: "#FFE8F2",
      adultTooth: "#FFFFFF",
      detail: "#FF2A8A",
      accent: "#FFC8E0",
    },
    background: { animation: "animations/princess-hearts.anim", section: "float" },
    anim: anims("princess"),
    sounds: sounds("princess"),
  },
  /** Wooden toy blocks with painted letters, a toy train chugging by behind them, a xylophone. */
  toys: {
    id: "toys",
    style: "toys",
    palette: {
      gum: "#C84A30",
      progress: "#3C8CE8",
      toothDim: "#7A6448",
      toothClean: "#D8B888",
      toothBright: "#F0D4A0",
      plaque: "#6A7A3A",
      plaqueDark: "#3A4420",
      babyTooth: "#E4C894",
      adultTooth: "#FFE4B4",
      detail: "#C8A070",
      accent: "#FFFFFF",
    },
    background: { animation: "animations/toys-train.anim", section: "chug" },
    anim: anims("toys"),
    sounds: sounds("toys"),
  },
  /** Petal teeth in pastels with yellow centres, a meadow swaying behind them, birdsong. */
  flowers: {
    id: "flowers",
    style: "flowers",
    palette: {
      gum: "#3E8A34",
      progress: "#F4D040",
      toothDim: "#9A9A8A",
      toothClean: "#E8E8DC",
      toothBright: "#FFFFFF",
      plaque: "#8A6A3A",
      plaqueDark: "#5A4020",
      babyTooth: "#F4F4EA",
      adultTooth: "#FFFFFF",
      detail: "#F4C020",
      accent: "#FFFFFF",
    },
    background: { animation: "animations/flowers-meadow.anim", section: "sway" },
    anim: anims("flowers"),
    sounds: sounds("flowers"),
  },
  /** Snow-white teeth, candy-cane canines, a garland of lights, snow falling behind, sleigh bells. */
  christmas: {
    id: "christmas",
    style: "xmas",
    palette: {
      gum: "#1E6A34",
      progress: "#F4C430",
      toothDim: "#9AA4B0",
      toothClean: "#E8F0F8",
      toothBright: "#FFFFFF",
      plaque: "#A8743A",
      plaqueDark: "#6A4420",
      babyTooth: "#EEF4FA",
      adultTooth: "#FFFFFF",
      detail: "#E02828",
      accent: "#FFFFFF",
    },
    background: { animation: "animations/christmas-snow.anim", section: "fall" },
    anim: anims("christmas"),
    sounds: sounds("christmas"),
  },
};

export function theme(id: ThemeId): Theme {
  return THEMES[id] ?? THEMES[DEFAULT_THEME];
}

export function allThemes(): Theme[] {
  return Object.values(THEMES);
}
