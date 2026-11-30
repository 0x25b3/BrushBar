import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Bitmap } from "../src/lib/bitmap.ts";
import { byFdi, chart } from "../src/lib/chart.ts";
import { brushChart, drawBrushChart, drawTrackerChart, outlineAt, plaqueFor, wobbleAt } from "../src/lib/chartImage.ts";
import { COUNT_IN_MS, startSession, view } from "../src/lib/session.ts";
import { THEMES, parseSettings } from "../src/lib/settings.ts";
import { allThemes, theme } from "../src/lib/theme.ts";
import { STYLES } from "../src/lib/toothStyles.ts";

const src = (path: string) => new URL(`../src/${path}`, import.meta.url);

const pixels = (b: Bitmap) => {
  const out: string[] = [];
  for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) out.push(b.get(x, y));
  return out;
};

test("every theme in the settings has a theme, and every theme an option", () => {
  const settings = JSON.parse(readFileSync(src("appmeta/settings.json"), "utf8"));
  const options = settings.fields.theme.options.map((o: { value: string }) => o.value);
  assert.deepEqual([...options].sort(), [...THEMES].sort());
  assert.deepEqual(allThemes().map((t) => t.id).sort(), [...THEMES].sort());
  for (const id of THEMES) assert.equal(parseSettings({ theme: id }).theme, id);
  assert.equal(parseSettings({ theme: "disco" }).theme, "pearly");
  assert.equal(parseSettings({ theme: "classic" }).theme, "pearly", "the removed Classic theme");
});

test("every asset a theme names is in the package", () => {
  for (const t of allThemes()) {
    const files = [...Object.values(t.anim), ...t.sounds.quarter, t.sounds.tick, t.sounds.finish, t.sounds.fairy];
    if (t.background) files.push("image" in t.background ? t.background.image : t.background.animation);
    for (const f of files) assert.ok(existsSync(src(f)), `${t.id}: src/${f}`);
  }
});

test("every theme's tracker names outline and wobble sections its animations have", () => {
  const sections = (file: string) => new Set([...readFileSync(src(file)).toString("latin1").matchAll(/(sel|wob)_\d+x\d+/g)].map((m) => m[0]));
  const baby = chart("mixed");
  for (const t of allThemes()) {
    const sel = sections(t.anim.select);
    const wob = sections(t.anim.wobble);
    for (const tooth of baby.teeth) {
      for (const s of ["p", "w", "l", "a"] as const) assert.ok(sel.has(outlineAt(tooth, s, t.style).section), `${t.id} ${tooth.fdi} ${s}`);
      assert.ok(wob.has(wobbleAt(tooth, t.style).section), `${t.id} wobble ${tooth.fdi}`);
    }
  }
});

test("every theme: the incremental chart matches a full redraw, within 32 colors", () => {
  for (const t of allThemes()) {
    for (const [dentition, teeth] of [["adult", null], ["baby", "ppwpplpppppppappppwp"], ["mixed", "ppwpplpppppppappppwplwal"]] as const) {
      const c = chart(dentition);
      const live = brushChart(c, teeth, t.palette, t.style);
      const s = startSession(120_000, 0);
      for (let ms = 0; ms <= COUNT_IN_MS + 121_000; ms += 1000) {
        const v = view(s, ms);
        live.update(v);
        assert.deepEqual(pixels(live.bitmap), pixels(drawBrushChart(c, teeth, v, t.palette, t.style)), `${t.id} ${dentition} ${ms}`);
      }
      assert.ok(live.bitmap.palette().length <= 32);
      assert.ok(drawTrackerChart(chart("baby"), "pwlapwlapwlapwlapwla", t.palette, t.style).palette().length <= 32);
    }
  }
});

test("piano: black keys between the teeth, never covered by plaque", () => {
  const t = theme("piano");
  const c = chart("adult");
  const b = drawBrushChart(c, null, { phase: "countin", quarter: 0, quarterProgress: 0, progress: 0 }, t.palette, "piano");
  // After the first key (C), a black key straddles the gap on the gum side.
  const first = c.teeth[0]!;
  const gap = first.x + first.width;
  for (let y = 1; y <= 3; y++) assert.equal(b.get(gap, y), t.palette.detail);
  assert.equal(b.get(gap, 4), "#5C5C5C", "the key's lighter front edge");
  // E-F has no black key between them: the gap stays open.
  const e = c.teeth[2]!;
  assert.equal(b.get(e.x + e.width, 2), "none");
  // All keys are the same length.
  assert.ok(c.teeth.every((tooth) => STYLES.piano.box(tooth, "p", "adult")!.h === 6));
});

test("pirate: gaps in the adult mouth only, same ugly teeth every time", () => {
  const p = theme("pirate");
  const adult = chart("adult");
  const missing = adult.teeth.filter((t) => STYLES.pirate.box(t, "p", "adult") === null).map((t) => t.fdi);
  assert.deepEqual(missing.sort(), [21, 35, 46]);
  assert.ok(chart("baby").teeth.every((t) => STYLES.pirate.box(t, "p", "baby") !== null));
  const f = { phase: "done" as const, quarter: 3 as const, quarterProgress: 1, progress: 1 };
  assert.deepEqual(pixels(drawBrushChart(adult, null, f, p.palette, "pirate")), pixels(drawBrushChart(adult, null, f, p.palette, "pirate")));
  // No plaque where a tooth is missing.
  const t21 = byFdi(adult, 21)!;
  assert.ok(plaqueFor(adult, 1, null, "pirate").every((px) => px.x < t21.x || px.x >= t21.x + t21.width));
  // The gold tooth.
  const t13 = byFdi(adult, 13)!;
  const b = drawBrushChart(adult, null, f, p.palette, "pirate");
  assert.equal(b.get(t13.x + 1, 2), p.palette.accent);
});

test("gold: lit from the right, diamonds in the upper lateral incisors", () => {
  const g = theme("gold");
  const adult = chart("adult");
  const f = { phase: "done" as const, quarter: 3 as const, quarterProgress: 1, progress: 1 };
  const b = drawBrushChart(adult, null, f, g.palette, "gold");
  const t12 = byFdi(adult, 12)!;
  const column = [1, 2, 3, 4, 5, 6].map((y) => b.get(t12.x + 1, y));
  assert.ok(column.includes(g.palette.detail), "diamond");
  const t16 = byFdi(adult, 16)!;
  assert.notEqual(b.get(t16.x, 3), b.get(t16.x + t16.width - 1, 3), "shadow left, highlight right");
});
