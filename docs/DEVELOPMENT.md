# BrushBar: development

![BrushBar on the front display: profile, count-in, brushing quarter by quarter, celebration](media/demo.gif)

BrushBar is a JavaScript app for the BUSY Bar, written in TypeScript and built with
[busy-cli](https://www.npmjs.com/package/@busy-app/cli). It runs in the bar's JerryScript runtime, not in Node or a
browser. The project started from `npm create @busy-app/app`; `AGENTS.md` holds the platform rules.

## Requirements

- Node 24 (see `.nvmrc`; Node 26 is not supported by the toolchain).
- For the art pipeline only: Python 3 with Pillow, and a copy of the BUSY Bar firmware's `scripts/` folder (see below).
- A BUSY Bar on USB (`10.0.4.20`), or [BUSY Bar Emulator](https://github.com/busy-app/busybar-emulator).

## Commands

```sh
npm install
npm test                 # unit tests of the pure logic (node --test, no extra dependencies)
npm run typecheck
npm run build            # dist/io.github.0x25b3.brushbar.tgz, as the catalog builds it
npm run build:bar        # the same, archived without macOS file metadata: use this to install from a Mac
npm run app:install      # upload and install on the bar over USB
npm run app:run          # start it there
npm run sfx              # synthesize src/sounds/*.snd
npm run art:placeholder  # draw the placeholder frames into art/
npm run art              # pack art/ into src/animations/*.anim and the icons (needs FIRMWARE, see below)
```

With BUSY Bar Emulator: `busy-emulator dev . --once`, `busy-emulator screenshot`, `busy-emulator press start`,
`busy-emulator time advance 30s`, `busy-emulator logs --since-run`.

## Layout

```
src/
  main.ts            entry point: settings, store, screen switching, one input listener, clean exit
  lib/               pure logic, unit-tested, no device calls
    chart.ts         tooth layouts on 72x16: adult (28), baby (20) and mixed (a child's 24: the baby teeth and the
                     six-year molars); FDI numbers, quarters, arch order, stable state slots
    session.ts       count-in and four quarters over timestamps; pause and resume
    streak.ts        morning/evening slots (14:00), streak rules, seven days of history
    teeth.ts         present → wobbly → lost (dated) → adult tooth in; six-year molars not yet → coming in →
                     in (dated); one-step undo
    store.ts         the localStorage data: validation and debounced writes
    settings.ts      settings values → profiles and options, with safe defaults
    dates.ts         local days and hours from a UTC offset
    bitmap.ts        indexed pixels → XPM2 text for the `xpmbitmap` display element
    chartImage.ts    the chart as a bitmap: quarters, plaque, progress bar, tracker states
    avatar.ts        a profile's tooth in its color
    theme.ts         palette, animations and sounds of a theme
  screens/           picker, session, tracker: each draws its elements and owns its timers
  ui/display.ts      sends only changed elements, one request in flight
  ui/audio.ts        sounds, respecting the setting
  appmeta/           manifest, settings page, icons
  animations/        packed .anim files (generated, committed)
  sounds/            .snd files (generated, committed)
shared/api.ts        the handful of HTTP API calls, over fetch
art/                 source art: frame folders with meta.json, icons, the placeholder generator
sounds/              human-made replacements for the synthesized sounds (see sounds/README.md)
scripts/             build-art.py, sfx.mjs
test/                unit tests
```

## How it draws

The bar redraws the front screen from JavaScript only a few times a second, so motion lives in `.anim` files that
the firmware plays, and JavaScript sends what changes:

- **The chart** is one `xpmbitmap` element built in code (`chartImage.ts`). During a session it is kept between
  seconds: only the plaque pixels brushed away and the progress row change, and only changed rows are re-encoded. A
  full redraw happens at the five quarter and phase changes. On the bar that keeps a second's work to about 30 ms
  instead of about 430 ms for a redraw from scratch; unchanged elements are never resent.
- **Sparkles** over the quarter being brushed, the **celebration**, the **tooth fairy**, the **selection outline**
  and the **wobbling teeth** are `.anim` sections placed over the chart. One sparkle section serves all four
  quarters; outline and wobble have a section per tooth size.
- **On time:** a full redraw of a new phase or quarter takes a few hundred ms on the bar, so it is never done on the
  beat. The profile screen prepares the selected profile's count-in while it waits; the session draws the chart of
  the next phase or quarter a second or two early, once the current frame is on the screen; and every tick runs
  ahead of the clock by the measured time a draw takes to reach the screen (`Display.latency()`). The clock starts
  when the bar has drawn "3". On a real bar the 3-2-1 lands within about 0.15 s of each second.
- **The time left** on the back is a text element in big digits, sent with the per-second chart update. The firmware's
  `countdown` element would update itself, but it draws only in a small font.

## Data

`localStorage` key `brushbar`, keyed by profile slot so a rename keeps the data:

```json
{ "v": 1, "p": { "2": { "slots": [[20788, 3]], "streak": 4, "streakDay": 20788, "best": 9,
  "teeth": "ppwpplppppppppppppppawll", "lost": { "61": "2026-12-03" }, "undo": { "i": 5, "t": "w", "d": null } } } }
```

`slots` are `[local day number, mask]` pairs for the last seven days (1 = morning, 2 = evening). `teeth` has one
character per slot: the 20 baby teeth in baby-chart order (upper 55…51 61…65, lower 85…81 71…75), then the
six-year molars 16, 26, 36, 46. Child profiles draw the mixed chart, whose teeth find their state by `Tooth.slot`, so
a 20-character string from before the molars still reads correctly (the molars as not here yet). `theme` is the
theme the profile chose with the wheel. Every `setItem` rewrites the store to flash, so writes wait for 3 s of quiet;
a finished session, leaving the tracker and quitting write at once.

## Art pipeline

`art/<theme>/<animation>/` holds `frame_000.png …` and a `meta.json` with the frame rate and named sections. The
placeholder frames come from `art/make_placeholder.py`; hand-drawn frames (exported from Aseprite or any editor) can
replace them, keeping the canvas size and section names:

| Animation | Canvas | Sections |
| --- | --- | --- |
| sparkle | 36x8 | `sparkle` (loop) |
| celebrate | 72x16 | `burst` (once), `glow` (loop) |
| fairy | 24x16 | `fairy` (once); one for all themes, in `art/common/` |
| select | 10x9 | `sel_<w>x<h>` for widths 4, 5, 7, 8 and heights 5–7 (loop); one for all, in `art/common/` |
| wobble | 10x8 | `wob_<w>x<h>` for widths 4, 5, 7, 8 and heights 5–6 (loop) |
| sea (Pirate) | 72x16 | `sail` (loop): the background |
| hearts (Princess) | 72x16 | `float` (loop): the background |
| train (Toy blocks) | 72x16 | `chug` (loop): the background |
| meadow (Flower garden) | 72x16 | `sway` (loop): the background |
| snow (Christmas) | 72x16 | `fall` (loop): the background |

Still backgrounds are PNGs in `art/<theme>/images/` (Pearly's `mouth.png`, 72x16).

`scripts/build-art.py` packs them with the firmware's own encoder, `scripts/seq2anim.py` from
[busybar-firmware](https://github.com/busy-app/busybar-firmware) (GPLv2; used as a tool, not included here):

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/busy-app/busybar-firmware.git ../busybar-firmware
git -C ../busybar-firmware sparse-checkout set scripts
npm run art      # FIRMWARE defaults to ../busybar-firmware
```

busy-cli packs `animations/` and `sounds/` flat, so a theme's files are named `<theme>-<name>`.

## Sounds

`scripts/sfx.mjs` synthesizes the tick, quarter chime, finish jingle and tooth fairy deterministically, then
high-passes them at 250 Hz and normalizes their loudness. A WAV at `sounds/<theme>/<name>.wav` replaces the
synthesized sound on the next run. Output: raw PCM, signed 16-bit little-endian, mono, 44.1 kHz.

## Themes

A theme (`src/lib/theme.ts`) is a palette, a tooth style, an optional background, its animations and its sounds:

| Theme | Tooth style (`src/lib/toothStyles.ts`) | Background | Sounds |
| --- | --- | --- | --- |
| Pearly white (default) | rounded, shining | still: throat, uvula, tongue | glass |
| Toy blocks | wooden blocks, bevelled, a painted mark each | animated: a toy train on its track | xylophone, wood block |
| Princess | rounded, pink-white, heart gems on the upper front teeth | animated: hearts floating up | music box, harp |
| Pirate | uneven, chipped, decayed, a gold tooth, gaps (adult chart) | animated: night sea, a ship | ship's bell, squeezebox |
| Golden grills | gold lit from the right, diamonds | none | coins, "cha-ching" |
| Piano | equal keys, black keys between | none | a chord per quarter (I-IV-V-I) |
| Flower garden | pastel petals, yellow centres at the gum | animated: a meadow swaying, a butterfly | birdsong, flute |
| Christmas | snow-white, candy-cane canines, a garland of lights on the gum | animated: snow falling at night | sleigh bells, celesta |

The chart's transparent pixels (the mouth gap, the gaps between teeth) show the background, which sits under the chart
at z 0. A tooth style decides each tooth's box and pixels and can draw over the row (the piano's black keys); plaque
never covers the colors a style marks as solid. To add a theme: art under `art/<id>/`, a style or an existing one, a
sound set in `scripts/sfx.mjs`, an entry in `theme.ts`, and an option in `settings.json`. `test/themes.test.ts`
checks that every asset a theme names exists and that every theme draws correctly.

## Notes on the platform

- The app talks to the bar through `shared/api.ts` rather than busy-lib's client: loading that client took about a
  fifth of the default 128 KiB heap. With it gone, a whole session and the tracker peak at about 101–106 KiB depending on the theme (eight themes' code is loaded at start; each theme adds about 3 KiB). Keep that in mind before adding more: raising `heap_size_kib` is the next step if a theme pushes the peak much higher.
- The time left on the back screen was checked against a wall clock on a real bar: it stays within a second.
- `docs/media/demo.gif` (front display) and `docs/media/brushbar-post.mp4` (1080x1920) were recorded with
  `busy-emulator record`; the catalog screenshots are in `screenshots/` (1x for the catalog, 8x for the README).
- The catalog's description is `CATALOG.md` (`catalog.json`: `"description": "@CATALOG.md"`), because the catalog's
  Markdown takes no images; `README.md` shows the screenshots and repeats that text.
- Settings are read with `GET /api/apps/settings?app_id=…`; the template's `loadValues()` read a global the
  firmware does not provide.
- `DELETE /api/audio/play` answers 410 when nothing is playing; that is not an error here.
- To install from a Mac, build with `npm run build:bar`, not `npm run build`. busy-cli archives with the system `tar`,
  which on macOS stores each file's extended attributes (the protected `com.apple.provenance` among them); the bar
  unpacked those as `._*` files beside the app's own. `scripts/build-bar.mjs` archives without them. Stop the app
  before installing (`npm run app:stop`): installing over a running build sometimes stopped halfway and left a
  `/ext/user_assets/<id>/` with only `animations/` in it, which blocked every later install until it was removed.
  The catalog builds on Linux with busy-cli itself and is not affected.
- The local UTC offset comes from `GET /api/time`, falling back to `Date#getTimezoneOffset()`.

## Releasing

Pushing a tag equal to the manifest `version` (e.g. `1.0.0`) builds the app and attaches
`io.github.0x25b3.brushbar-<version>.tgz` to a GitHub release (`.github/workflows/release.yml`).
