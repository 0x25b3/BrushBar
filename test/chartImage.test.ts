import { test } from "node:test";
import assert from "node:assert/strict";
import { Bitmap, shade } from "../src/lib/bitmap.ts";
import { byFdi, chart } from "../src/lib/chart.ts";
import { brushChart, drawBrushChart, drawTrackerChart, outlineAt, plaqueFor, wobbleAt } from "../src/lib/chartImage.ts";
import { COUNT_IN_MS, startSession, view } from "../src/lib/session.ts";
import { theme } from "../src/lib/theme.ts";

const pal = theme("pearly").palette;

test("XPM2 rows are re-encoded after a change", () => {
  const b = new Bitmap(2, 1);
  assert.equal(b.toXpm().split("\n").pop(), "..");
  b.set(1, 0, "#FFFFFF");
  assert.equal(b.toXpm().split("\n").pop(), ".a");
});

test("XPM2 output: signature, header, palette, one row per line", () => {
  const b = new Bitmap(3, 2);
  b.set(0, 0, "#FF0000");
  b.set(2, 1, "#00FF00FF");
  assert.equal(b.toXpm(), ["! XPM2", "3 2 3 1", ". c none", "a c #FF0000", "b c #00FF00", "a..", "..b"].join("\n"));
});

test("a bitmap refuses a 33rd color", () => {
  const b = new Bitmap(40, 1);
  for (let i = 0; i < 31; i++) b.set(i, 0, `#0000${(i + 16).toString(16).toUpperCase()}`);
  assert.throws(() => b.set(39, 0, "#FFFFFF"), RangeError);
});

test("shade", () => {
  assert.equal(shade("#FF8000", 0.5), "#804000");
  assert.equal(shade("#FFFFFFFF", 2), "#FFFFFF");
});

test("plaque is deterministic and stays inside its quarter's teeth", () => {
  const c = chart("adult");
  for (const q of [0, 1, 2, 3] as const) {
    const a = plaqueFor(c, q, null);
    assert.deepEqual(a, plaqueFor(c, q, null));
    assert.ok(a.length > 20);
    for (const p of a) {
      const t = c.teeth.find((t) => t.quarter === q && p.x >= t.x && p.x < t.x + t.width);
      assert.ok(t, `pixel ${p.x},${p.y} sits on a tooth of quarter ${q}`);
    }
  }
});

test("lost baby teeth carry no plaque", () => {
  const c = chart("baby");
  const t = byFdi(c, 51)!;
  const teeth = "p".repeat(t.index) + "l" + "p".repeat(19 - t.index);
  assert.ok(plaqueFor(c, 0, teeth).every((p) => p.x < t.x || p.x >= t.x + t.width));
});

test("brushing: plaque goes away as the active quarter is brushed", () => {
  const c = chart("adult");
  const count = (b: Bitmap) => {
    let n = 0;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 36; x++) if (b.get(x, y) === pal.plaque || b.get(x, y) === pal.plaqueDark) n++;
    return n;
  };
  const start = drawBrushChart(c, null, { phase: "brushing", quarter: 0, quarterProgress: 0, progress: 0 }, pal);
  const half = drawBrushChart(c, null, { phase: "brushing", quarter: 0, quarterProgress: 0.5, progress: 0.125 }, pal);
  const end = drawBrushChart(c, null, { phase: "brushing", quarter: 1, quarterProgress: 0, progress: 0.25 }, pal);
  const total = plaqueFor(c, 0, null).length;
  // Upper-left plaque only (x < 36, y < 8); the lower-left quarter keeps its own.
  const upperLeft = (b: Bitmap) => {
    let n = 0;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 36; x++) if (b.get(x, y) === pal.plaque || b.get(x, y) === pal.plaqueDark) n++;
    return n;
  };
  assert.equal(upperLeft(start), total);
  assert.equal(upperLeft(half), total - Math.floor(total / 2));
  assert.equal(upperLeft(end), 0);
  assert.ok(count(start) > upperLeft(start));
});

test("brushing: the lower gum fills as the progress bar", () => {
  const c = chart("adult");
  const b = drawBrushChart(c, null, { phase: "brushing", quarter: 2, quarterProgress: 0, progress: 0.5 }, pal);
  assert.equal(b.get(35, 15), pal.progress);
  assert.equal(b.get(36, 15), pal.gum);
  assert.equal(b.get(0, 0), pal.gum);
  const done = drawBrushChart(c, null, { phase: "done", quarter: 3, quarterProgress: 1, progress: 1 }, pal);
  assert.equal(done.get(71, 15), pal.progress);
});

test("brushing: active quarter bright, brushed clean, the rest dim", () => {
  const c = chart("adult");
  const b = drawBrushChart(c, null, { phase: "brushing", quarter: 1, quarterProgress: 1, progress: 0.5 }, pal);
  const body = (fdi: number) => {
    const t = byFdi(c, fdi)!;
    const y = t.jaw === "upper" ? 2 : 12;
    // A column of the tooth without plaque on this row.
    for (let x = t.x; x < t.x + t.width; x++) {
      const v = b.get(x, y);
      if (v !== pal.plaque && v !== pal.plaqueDark) return v;
    }
    return "none";
  };
  assert.equal(body(16), pal.toothClean); // top left, brushed
  assert.equal(body(26), pal.toothBright); // top right, active
  assert.equal(body(36), pal.toothDim); // bottom right, to come
});

test("a child's chart shows gaps and taller adult teeth while brushing", () => {
  const c = chart("baby");
  const lost = byFdi(c, 51)!;
  const adult = byFdi(c, 71)!;
  const teeth = [...("p".repeat(20))].map((s, i) => (i === lost.index ? "l" : i === adult.index ? "a" : s)).join("");
  const b = drawBrushChart(c, teeth, { phase: "done", quarter: 3, quarterProgress: 1, progress: 1 }, pal);
  for (let y = 1; y <= 6; y++) assert.equal(b.get(lost.x + 2, y), "none");
  assert.equal(b.get(adult.x + 2, 8), pal.toothBright, "one pixel taller, into the mouth gap");
});

test("tracker chart: wobbly teeth are left for the animation, adult teeth are brighter", () => {
  const c = chart("baby");
  const w = byFdi(c, 62)!;
  const a = byFdi(c, 81)!;
  const teeth = [...("p".repeat(20))].map((s, i) => (i === w.index ? "w" : i === a.index ? "a" : s)).join("");
  const b = drawTrackerChart(c, teeth, pal);
  assert.equal(b.get(w.x + 1, 3), "none");
  assert.equal(b.get(a.x + 1, 11), pal.adultTooth);
  assert.equal(b.get(byFdi(c, 55)!.x + 1, 3), pal.babyTooth);
});

test("selection and wobble placement name an existing section size", () => {
  const c = chart("baby");
  const sizes = new Set<string>();
  for (const t of c.teeth) {
    for (const s of ["p", "w", "l", "a"] as const) {
      const o = outlineAt(t, s);
      sizes.add(o.section);
      assert.ok(o.x >= 0 && o.y >= 0);
    }
    assert.match(wobbleAt(t).section, /^wob_\d+x\d+$/);
  }
  assert.deepEqual([...sizes].sort(), ["sel_4x6", "sel_4x7", "sel_5x6", "sel_5x7", "sel_7x5", "sel_7x6", "sel_8x5", "sel_8x6"]);
});

const pixels = (b: Bitmap) => {
  const out: string[] = [];
  for (let y = 0; y < b.height; y++) for (let x = 0; x < b.width; x++) out.push(b.get(x, y));
  return out;
};

test("the incremental chart matches a full redraw at every second of a session", () => {
  for (const [dentition, teeth] of [["adult", null], ["baby", "ppwpplpppppppappppwp"]] as const) {
    const c = chart(dentition);
    const live = brushChart(c, teeth, pal);
    const s = startSession(120_000, 0);
    for (let ms = 0; ms <= COUNT_IN_MS + 121_000; ms += 1000) {
      const v = view(s, ms);
      live.update(v);
      // Same colors at every pixel; the palette order may differ, since the live chart met its colors earlier.
      assert.deepEqual(pixels(live.bitmap), pixels(drawBrushChart(c, teeth, v, pal)), `${dentition} at ${ms} ms`);
    }
  }
});

test("the incremental chart reports when nothing changed", () => {
  const live = brushChart(chart("adult"), null, pal);
  const f = { phase: "brushing" as const, quarter: 1 as const, quarterProgress: 0.5, progress: 0.375 };
  assert.equal(live.update(f), true);
  assert.equal(live.update(f), false);
});

test("six-year molars: a gap until they come in, short while coming in, full once in", () => {
  const c = chart("mixed");
  const m16 = byFdi(c, 16)!;
  const m36 = byFdi(c, 36)!;
  const teeth = "p".repeat(20) + "lwal"; // 16 not yet, 26 coming in, 36 in, 46 not yet
  const b = drawTrackerChart(c, teeth, pal);
  for (let y = 1; y <= 5; y++) assert.equal(b.get(m16.x + 2, y), "none", "16 not here yet");
  const m26 = byFdi(c, 26)!;
  assert.notEqual(b.get(m26.x + 2, 1), "none", "26 coming in, at the gum");
  assert.equal(b.get(m26.x + 2, 4), "none", "but only a few rows");
  assert.notEqual(b.get(m36.x + 2, 10), "none", "36 in, full height");
  assert.match(outlineAt(m16, "l").section, /^sel_6x5$/, "outline at full size while not here yet");
  assert.match(outlineAt(m26, "w").section, /^sel_6x3$/);
});
