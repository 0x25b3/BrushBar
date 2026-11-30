#!/usr/bin/env node
/**
 * Makes BrushBar's sound effects as `.snd` files: raw PCM, signed 16-bit little-endian, mono, 44.1 kHz, the format
 * the bar plays.
 *
 * Every effect is synthesized here from fixed numbers and a fixed seed, so the output is the same on every run and
 * the app owns every sound outright. Output: `src/sounds/<theme>-<name>.snd`. A human-made sound replaces a synthesized
 * one: put a WAV file (PCM 16/24-bit or
 * 32-bit float, mono or stereo, 44.1 kHz) at `sounds/<theme>/<name>.wav` and run this script again.
 *
 * Both kinds go through the same finishing: a 250 Hz high-pass (the bar's small speaker has no bass, and low end only
 * eats loudness), short fades against clicks, and normalization to a common loudness with a peak ceiling.
 *
 *     node scripts/sfx.mjs
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const RATE = 44_100;

// ------------------------------------------------------------------------------------------------ building blocks

/** Deterministic PRNG (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const buffer = (seconds) => new Float64Array(Math.round(seconds * RATE));

/** Adds a sine sweep from f0 to f1 (exponential), with a smooth envelope. */
function sweep(out, start, f0, f1, length, gain) {
  const from = Math.round(start * RATE);
  const n = Math.round(length * RATE);
  let phase = 0;
  for (let i = 0; i < n && from + i < out.length; i++) {
    const p = i / n;
    const f = f0 * Math.pow(f1 / f0, p);
    phase += (2 * Math.PI * f) / RATE;
    out[from + i] += gain * Math.sin(Math.PI * p) * Math.sin(phase);
  }
}

// ------------------------------------------------------------------------------------------ more instruments

/** Adds partials (frequency ratio, gain, decay seconds) of one struck tone, with a short attack. */
function partials(out, start, freq, length, gain, list) {
  const from = Math.round(start * RATE);
  const n = Math.round(length * RATE);
  for (let i = 0; i < n && from + i < out.length; i++) {
    const t = i / RATE;
    const attack = Math.min(1, t / 0.002);
    let v = 0;
    for (const [ratio, g, decay] of list) v += g * Math.exp(-t / decay) * Math.sin(2 * Math.PI * freq * ratio * t);
    out[from + i] += gain * attack * v;
  }
}

/** Glass: nearly pure, long ringing. */
const glass = (out, at, f, len, gain) => partials(out, at, f, len, gain, [[1, 1, 0.35], [2.02, 0.25, 0.18], [3.9, 0.08, 0.08]]);

/** Metal: bright, inharmonic, a coin or a cymbal-like tink. */
const metal = (out, at, f, len, gain) => partials(out, at, f, len, gain, [[1, 1, 0.12], [2.76, 0.6, 0.08], [5.4, 0.35, 0.05], [8.93, 0.2, 0.03]]);

/** A ship's bell: low, inharmonic, long. */
const shipBell = (out, at, f, len, gain) => partials(out, at, f, len, gain, [[1, 1, 0.9], [2.0, 0.5, 0.6], [2.76, 0.45, 0.45], [5.4, 0.25, 0.25], [0.5, 0.3, 1.2]]);

/** Piano: harmonics that die faster the higher they are, slightly stretched, plus a hammer knock. */
function pianoNote(out, at, f, len, gain) {
  const list = [];
  for (let k = 1; k <= 8; k++) list.push([k * Math.sqrt(1 + 0.0004 * k * k), 1 / k ** 1.3, 0.9 / k ** 0.7]);
  partials(out, at, f, len, gain, list);
  const rand = rng(Math.round(f));
  const from = Math.round(at * RATE);
  for (let i = 0; i < 300 && from + i < out.length; i++) out[from + i] += gain * 0.25 * (rand() * 2 - 1) * Math.exp(-i / 60);
}

/** Accordion-ish reed: odd and even harmonics, a little vibrato, a swell. */
function reed(out, at, f, len, gain) {
  const from = Math.round(at * RATE);
  const n = Math.round(len * RATE);
  let phase = 0;
  for (let i = 0; i < n && from + i < out.length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * f * (1 + 0.006 * Math.sin(2 * Math.PI * 5.5 * t))) / RATE;
    let v = 0;
    for (let k = 1; k <= 7; k++) v += Math.sin(k * phase) / k ** (k % 2 ? 0.9 : 1.4);
    const env = Math.min(1, t / 0.03) * Math.min(1, (len - t) / 0.06);
    out[from + i] += gain * 0.5 * env * v;
  }
}

/** A short burst of filtered noise: a knock on wood. */
function knock(out, at, gain, seed) {
  const rand = rng(seed);
  const from = Math.round(at * RATE);
  let y = 0;
  for (let i = 0; i < 2200 && from + i < out.length; i++) {
    y = 0.6 * y + 0.4 * (rand() * 2 - 1);
    out[from + i] += gain * y * Math.exp(-i / 350);
  }
}

const NOTE = (name) => {
  const m = /^([A-G])(#?)(\d)$/.exec(name);
  const semis = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) - 4) * 12;
  return 440 * 2 ** (semis / 12);
};

// --------------------------------------------------------------------------------------------------- themes

const PEARLY = {
  tick() {
    const out = buffer(0.12);
    glass(out, 0, NOTE("C7"), 0.12, 1);
    return out;
  },
  quarter() {
    const out = buffer(0.9);
    glass(out, 0, NOTE("G6"), 0.9, 0.8);
    glass(out, 0.12, NOTE("D7"), 0.78, 1);
    return out;
  },
  finish() {
    const out = buffer(1.8);
    ["C6", "E6", "G6", "B6", "D7", "G7"].forEach((n, i) => glass(out, i * 0.09, NOTE(n), 1.2, 0.7));
    const rand = rng(61);
    for (let i = 0; i < 10; i++) glass(out, 0.55 + i * 0.07, 3000 + rand() * 2500, 0.25, 0.18);
    return out;
  },
  fairy() {
    const out = buffer(1.0);
    sweep(out, 0, 1200, 3200, 0.3, 0.45);
    ["E7", "G7", "B7", "D8"].forEach((n, i) => glass(out, 0.2 + i * 0.08, NOTE(n), 0.6, 0.4));
    return out;
  },
};

const GOLD = {
  tick() {
    const out = buffer(0.12);
    metal(out, 0, 2400, 0.12, 1);
    return out;
  },
  /** "Cha-ching": a drawer slam and two bright coins. */
  quarter() {
    const out = buffer(0.7);
    knock(out, 0, 0.8, 71);
    metal(out, 0.06, 2637, 0.6, 0.9);
    metal(out, 0.16, 3520, 0.5, 0.8);
    return out;
  },
  /** A cascade of coins on a bell chord. */
  finish() {
    const out = buffer(1.9);
    ["C6", "E6", "G6", "C7"].forEach((n) => metal(out, 0, NOTE(n), 1.6, 0.35));
    const rand = rng(72);
    for (let i = 0; i < 22; i++) metal(out, 0.05 + i * 0.05 + rand() * 0.03, 2000 + rand() * 3000, 0.25, 0.3 * (1 - i / 30));
    return out;
  },
  /** A coin dropped, bouncing faster and faster. */
  fairy() {
    const out = buffer(1.0);
    let at = 0;
    let gap = 0.22;
    for (let i = 0; i < 8; i++) {
      metal(out, at, 3136, 0.2, 0.9 * (1 - i / 10));
      at += gap;
      gap *= 0.72;
    }
    return out;
  },
};

const PIRATE = {
  tick() {
    const out = buffer(0.1);
    knock(out, 0, 1, 81);
    return out;
  },
  /** Two strikes of the ship's bell. */
  quarter() {
    const out = buffer(1.2);
    shipBell(out, 0, 784, 1.2, 0.9);
    shipBell(out, 0.32, 784, 0.88, 0.9);
    return out;
  },
  /** A little shanty on the squeezebox, ending on a bell. */
  finish() {
    const out = buffer(2.0);
    const tune = [["D5", 0.16], ["F5", 0.16], ["A5", 0.16], ["G5", 0.12], ["F5", 0.12], ["E5", 0.16], ["D5", 0.4]];
    let at = 0;
    for (const [n, len] of tune) {
      reed(out, at, NOTE(n), len + 0.02, 0.8);
      reed(out, at, NOTE(n) / 2, len + 0.02, 0.3);
      at += len;
    }
    shipBell(out, at, 784, 2.0 - at, 0.6);
    return out;
  },
  /** A whistle up and down, like a parrot. */
  fairy() {
    const out = buffer(0.9);
    sweep(out, 0, 1400, 2600, 0.2, 0.6);
    sweep(out, 0.22, 2600, 1800, 0.18, 0.5);
    sweep(out, 0.45, 1600, 3000, 0.3, 0.6);
    return out;
  },
};

/** Each quarter a chord of a I-IV-V-I progression, so brushing the mouth plays a cadence. */
const chord = (notes) => () => {
  const out = buffer(1.3);
  notes.forEach((n, i) => pianoNote(out, i * 0.025, NOTE(n), 1.3 - i * 0.025, 0.55));
  return out;
};

const PIANO = {
  tick() {
    const out = buffer(0.25);
    pianoNote(out, 0, NOTE("C6"), 0.25, 0.8);
    return out;
  },
  quarter1: chord(["C5", "E5", "G5"]),
  quarter2: chord(["F5", "A5", "C6"]),
  quarter3: chord(["G5", "B5", "D6"]),
  quarter4: chord(["C6", "E6", "G6"]),
  /** A run up, then the final chord. */
  finish() {
    const out = buffer(2.2);
    ["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6"].forEach((n, i) => pianoNote(out, i * 0.07, NOTE(n), 0.4, 0.45));
    ["C5", "E5", "G5", "C6", "E6"].forEach((n, i) => pianoNote(out, 0.62 + i * 0.02, NOTE(n), 1.5, 0.4));
    return out;
  },
  /** A high twinkle. */
  fairy() {
    const out = buffer(1.0);
    ["C7", "E7", "G7", "C8", "G7", "C8"].forEach((n, i) => pianoNote(out, i * 0.08, NOTE(n), 0.5, 0.45));
    return out;
  },
};

/** A music box: a plucked steel comb, bright and short. */
const musicBox = (out, at, f, len, gain) => partials(out, at, f, len, gain, [[1, 1, 0.5], [2, 0.18, 0.2], [3, 0.22, 0.12], [4.16, 0.1, 0.06]]);

/** A harp string: warm, plucked, ringing. */
const harp = (out, at, f, len, gain) => partials(out, at, f, len, gain, [[1, 1, 0.7], [2, 0.45, 0.4], [3, 0.2, 0.25], [4, 0.1, 0.15]]);

const PRINCESS = {
  tick() {
    const out = buffer(0.3);
    musicBox(out, 0, NOTE("E7"), 0.3, 1);
    return out;
  },
  /** Three rising music-box notes. */
  quarter() {
    const out = buffer(1.0);
    ["C6", "E6", "G6"].forEach((n, i) => musicBox(out, i * 0.11, NOTE(n), 1.0 - i * 0.11, 0.8));
    return out;
  },
  /** A little music-box tune, then the high note rings. */
  finish() {
    const out = buffer(2.2);
    const tune = ["G6", "E6", "C7", "B6", "G6", "A6", "G6", "E7"];
    tune.forEach((n, i) => musicBox(out, i * 0.16, NOTE(n), 2.2 - i * 0.16, i === tune.length - 1 ? 0.9 : 0.7));
    return out;
  },
  /** A harp run up the pentatonic scale. */
  fairy() {
    const out = buffer(1.2);
    ["C6", "D6", "E6", "G6", "A6", "C7", "D7", "E7", "G7", "A7", "C8"].forEach((n, i) => harp(out, i * 0.045, NOTE(n), 1.2 - i * 0.045, 0.45));
    return out;
  },
};

/** A xylophone bar: wood, with the overtones at 4 and 10 times the note dying quickly. */
const xylophone = (out, at, f, len, gain) => partials(out, at, f, len, gain, [[1, 1, 0.28], [3.98, 0.35, 0.07], [9.8, 0.12, 0.025]]);

const TOYS = {
  tick() {
    const out = buffer(0.12);
    knock(out, 0, 1, 101);
    return out;
  },
  quarter() {
    const out = buffer(0.8);
    xylophone(out, 0, NOTE("G5"), 0.8, 0.9);
    xylophone(out, 0.12, NOTE("C6"), 0.68, 1);
    return out;
  },
  /** A run up the xylophone and a wood block to end it. */
  finish() {
    const out = buffer(1.8);
    ["C5", "E5", "G5", "C6", "E6", "G6", "C7"].forEach((n, i) => xylophone(out, i * 0.09, NOTE(n), 1.0, 0.75));
    ["C6", "E6", "G6"].forEach((n) => xylophone(out, 0.75, NOTE(n), 1.05, 0.5));
    knock(out, 0.75, 0.8, 102);
    return out;
  },
  /** A toy rattle, then a squeak. */
  fairy() {
    const out = buffer(0.9);
    for (let i = 0; i < 6; i++) knock(out, i * 0.06, 0.7, 103 + i);
    sweep(out, 0.4, 1800, 3200, 0.25, 0.6);
    return out;
  },
};

/** A bird's chirp: a quick rising sweep, flickering. */
function chirp(out, at, f0, f1, len, gain) {
  const from = Math.round(at * RATE);
  const n = Math.round(len * RATE);
  let phase = 0;
  for (let i = 0; i < n && from + i < out.length; i++) {
    const p = i / n;
    phase += (2 * Math.PI * (f0 + (f1 - f0) * Math.sin((Math.PI / 2) * p))) / RATE;
    const flicker = 0.6 + 0.4 * Math.sin(2 * Math.PI * 60 * (i / RATE));
    out[from + i] += gain * Math.sin(Math.PI * p) * flicker * Math.sin(phase);
  }
}

/** A flute: a pure tone with a little breath and vibrato. */
function flute(out, at, f, len, gain, seed = 7) {
  const rand = rng(seed);
  const from = Math.round(at * RATE);
  const n = Math.round(len * RATE);
  let phase = 0;
  for (let i = 0; i < n && from + i < out.length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * f * (1 + 0.004 * Math.sin(2 * Math.PI * 5 * t))) / RATE;
    const env = Math.min(1, t / 0.04) * Math.min(1, (len - t) / 0.08);
    out[from + i] += gain * env * (Math.sin(phase) + 0.15 * Math.sin(2 * phase) + 0.05 * (rand() * 2 - 1));
  }
}

const FLOWERS = {
  tick() {
    const out = buffer(0.1);
    chirp(out, 0, 3200, 4200, 0.07, 1);
    return out;
  },
  /** A robin: two chirps. */
  quarter() {
    const out = buffer(0.6);
    chirp(out, 0, 2600, 3800, 0.12, 0.9);
    chirp(out, 0.18, 3000, 4400, 0.16, 1);
    return out;
  },
  /** A little flute tune and a bird answering. */
  finish() {
    const out = buffer(2.2);
    [["G5", 0.2], ["A5", 0.2], ["B5", 0.2], ["D6", 0.3], ["B5", 0.2], ["G6", 0.6]].reduce((at, [n, len]) => {
      flute(out, at, NOTE(n), len + 0.03, 0.7);
      return at + len;
    }, 0);
    for (let i = 0; i < 5; i++) chirp(out, 1.6 + i * 0.09, 3400, 4600, 0.06, 0.5);
    return out;
  },
  /** A flute glissando upwards. */
  fairy() {
    const out = buffer(0.9);
    ["C6", "D6", "E6", "G6", "A6", "C7"].forEach((n, i) => flute(out, i * 0.07, NOTE(n), 0.3, 0.55, 20 + i));
    return out;
  },
};

/** Sleigh bells: a shake of small, bright bells. */
function sleighBells(out, at, len, gain, seed) {
  const rand = rng(seed);
  for (let i = 0; i < len * 40; i++) metal(out, at + i / 40 + rand() * 0.01, 4200 + rand() * 2200, 0.12, gain * (0.5 + rand() * 0.5));
}

/** A celesta: a bell-like keyboard, soft and high. */
const celesta = (out, at, f, len, gain) => partials(out, at, f, len, gain, [[1, 1, 0.6], [2, 0.3, 0.25], [4, 0.1, 0.1]]);

const CHRISTMAS = {
  tick() {
    const out = buffer(0.15);
    sleighBells(out, 0, 0.06, 0.6, 111);
    return out;
  },
  quarter() {
    const out = buffer(0.9);
    sleighBells(out, 0, 0.3, 0.45, 112);
    celesta(out, 0.05, NOTE("G6"), 0.85, 0.8);
    return out;
  },
  /** The opening of Jingle Bells (James Lord Pierpont, 1857, public domain) on the celesta, with sleigh bells. */
  finish() {
    const out = buffer(2.6);
    const tune = [["E6", 0.16], ["E6", 0.16], ["E6", 0.32], ["E6", 0.16], ["E6", 0.16], ["E6", 0.32], ["E6", 0.16], ["G6", 0.16], ["C6", 0.24], ["D6", 0.08], ["E6", 0.6]];
    let at = 0;
    for (const [n, len] of tune) {
      celesta(out, at, NOTE(n), Math.min(1.2, 2.6 - at), 0.75);
      at += len;
    }
    sleighBells(out, 0, 2.4, 0.18, 113);
    return out;
  },
  /** A celesta run up. */
  fairy() {
    const out = buffer(1.1);
    ["C6", "E6", "G6", "C7", "E7", "G7", "C8"].forEach((n, i) => celesta(out, i * 0.06, NOTE(n), 0.9, 0.5));
    return out;
  },
};

const THEMES = {
  pearly: PEARLY,
  gold: GOLD,
  pirate: PIRATE,
  piano: PIANO,
  princess: PRINCESS,
  toys: TOYS,
  flowers: FLOWERS,
  christmas: CHRISTMAS,
};

// ---------------------------------------------------------------------------------------------- WAV overrides

/** Reads a PCM WAV into mono float samples at 44.1 kHz. */
function readWav(path) {
  const b = readFileSync(path);
  if (b.toString("ascii", 0, 4) !== "RIFF" || b.toString("ascii", 8, 12) !== "WAVE") throw new Error(`${path}: not a WAV file`);
  let fmt = null;
  let data = null;
  for (let at = 12; at + 8 <= b.length; ) {
    const id = b.toString("ascii", at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === "fmt ") fmt = { format: b.readUInt16LE(at + 8), channels: b.readUInt16LE(at + 10), rate: b.readUInt32LE(at + 12), bits: b.readUInt16LE(at + 22) };
    if (id === "data") data = b.subarray(at + 8, at + 8 + size);
    at += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error(`${path}: no fmt or data chunk`);
  if (fmt.rate !== RATE) throw new Error(`${path}: ${fmt.rate} Hz; export it at ${RATE} Hz`);
  const format = fmt.format === 0xfffe ? (fmt.bits === 32 ? 3 : 1) : fmt.format;
  const bytes = fmt.bits / 8;
  const frames = Math.floor(data.length / (bytes * fmt.channels));
  const out = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let ch = 0; ch < fmt.channels; ch++) {
      const at = (i * fmt.channels + ch) * bytes;
      if (format === 3 && fmt.bits === 32) sum += data.readFloatLE(at);
      else if (format === 1 && fmt.bits === 16) sum += data.readInt16LE(at) / 32768;
      else if (format === 1 && fmt.bits === 24) sum += data.readIntLE(at, 3) / 8388608;
      else throw new Error(`${path}: ${fmt.bits}-bit format ${format} is not supported; use PCM 16/24-bit or 32-bit float`);
    }
    out[i] = sum / fmt.channels;
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- finishing

/** 2nd-order Butterworth high-pass, run twice (24 dB/octave). */
function highPass(x, cutoff) {
  const w = Math.tan((Math.PI * cutoff) / RATE);
  const q = Math.SQRT1_2;
  const norm = 1 / (1 + w / q + w * w);
  const b0 = norm, b1 = -2 * norm, b2 = norm;
  const a1 = 2 * (w * w - 1) * norm, a2 = (1 - w / q + w * w) * norm;
  let y = x;
  for (let pass = 0; pass < 2; pass++) {
    const out = new Float64Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = y[i]; y2 = y1; y1 = v;
      out[i] = v;
    }
    y = out;
  }
  return y;
}

function fades(x, ms = 4) {
  const n = Math.min(Math.round((ms / 1000) * RATE), Math.floor(x.length / 2));
  for (let i = 0; i < n; i++) {
    x[i] *= i / n;
    x[x.length - 1 - i] *= i / n;
  }
  return x;
}

/** Scales to a common RMS loudness, but never past the peak ceiling. */
function normalize(x, targetRmsDb = -14, ceilingDb = -1) {
  let sum = 0, peak = 0;
  for (const v of x) {
    sum += v * v;
    peak = Math.max(peak, Math.abs(v));
  }
  const rms = Math.sqrt(sum / x.length);
  if (rms === 0) return x;
  const gain = Math.min(Math.pow(10, targetRmsDb / 20) / rms, Math.pow(10, ceilingDb / 20) / peak);
  return x.map((v) => v * gain);
}

function toSnd(x) {
  const out = Buffer.alloc(x.length * 2);
  for (let i = 0; i < x.length; i++) out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), i * 2);
  return out;
}

// ------------------------------------------------------------------------------------------------------- main

// busy-cli packs sounds/ flat, so the theme goes into the file name.
const target = join(ROOT, "src", "sounds");
mkdirSync(target, { recursive: true });
for (const [theme, effects] of Object.entries(THEMES)) {
  for (const [name, make] of Object.entries(effects)) {
    const human = join(ROOT, "sounds", theme, `${name}.wav`);
    const source = existsSync(human) ? readWav(human) : make();
    const snd = toSnd(normalize(fades(highPass(source, 250))));
    const file = join(target, `${theme}-${name}.snd`);
    writeFileSync(file, snd);
    const from = existsSync(human) ? relative(ROOT, human) : "synthesized";
    console.log(`  ${relative(ROOT, file)}: ${(snd.length / 2 / RATE).toFixed(2)} s, ${snd.length} bytes (${from})`);
  }
}
