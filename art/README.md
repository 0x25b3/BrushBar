# Art

Source art for BrushBar. Each animation is a folder of PNG frames plus `meta.json`:

```
art/
  pearly/               a theme (gold, pirate, piano, princess alike)
    sparkle/            frame_000.png …, meta.json
    celebrate/
    wobble/
    images/             still backgrounds
  common/               shared by every theme: fairy/, select/
  icons/                icon_front_8x8.png, icon_back_11x11.png
  make_placeholder.py   draws the current placeholder art
```

`meta.json` names the frame rate and the sections the app plays:

```json
{ "fps": 25, "color_mode": "argb8888", "sections": [{ "name": "burst", "start": 0, "end": 39 }] }
```

To use hand-drawn art, export the frames from Aseprite (or any editor) as `frame_000.png`, `frame_001.png`, … with a
transparent background, at the canvas size and with the section names listed in `docs/DEVELOPMENT.md`, then run
`npm run art`. Do not run `npm run art:placeholder` afterwards: it overwrites the frame folders.

Keep `.aseprite` sources next to their frames (e.g. `common/fairy/fairy.aseprite`).
