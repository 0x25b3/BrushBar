import { test } from "node:test";
import assert from "node:assert/strict";
import { archOrder, byFdi, chart, HEIGHT, sideWidth, toothName, toothTop, totalWidth, WIDTH } from "../src/lib/chart.ts";

test("both layouts add up to exactly 72 columns", () => {
  assert.equal(sideWidth("baby"), 33);
  assert.equal(totalWidth("baby"), WIDTH);
  assert.equal(sideWidth("adult"), 35);
  assert.equal(totalWidth("adult"), WIDTH);
});

test("baby chart: FDI order left to right, as you face the patient", () => {
  const fdi = chart("baby").teeth.map((t) => t.fdi);
  assert.deepEqual(fdi.slice(0, 10), [55, 54, 53, 52, 51, 61, 62, 63, 64, 65]);
  assert.deepEqual(fdi.slice(10), [85, 84, 83, 82, 81, 71, 72, 73, 74, 75]);
});

test("adult chart: FDI order left to right, no wisdom teeth", () => {
  const fdi = chart("adult").teeth.map((t) => t.fdi);
  assert.equal(fdi.length, 28);
  assert.deepEqual(fdi.slice(0, 14), [17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27]);
  assert.deepEqual(fdi.slice(14), [47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37]);
});

test("baby chart: exact columns with 2 px margins, 1 px gaps and a 2 px midline", () => {
  const xs = chart("baby").teeth.slice(0, 10).map((t) => [t.x, t.width]);
  assert.deepEqual(xs, [
    [2, 8], [11, 7], [19, 5], [25, 4], [30, 5],
    [37, 5], [43, 4], [48, 5], [54, 7], [62, 8],
  ]);
  const last = chart("baby").teeth[9]!;
  assert.equal(WIDTH - (last.x + last.width), 2, "right margin");
});

test("adult chart: fills the width with no margin", () => {
  const upper = chart("adult").teeth.slice(0, 14);
  assert.equal(upper[0]!.x, 0);
  const last = upper[13]!;
  assert.equal(last.x + last.width, WIDTH);
  // Midline: 11 covers columns 31–34, 21 starts at 37.
  assert.equal(byFdi(chart("adult"), 11)!.x + byFdi(chart("adult"), 11)!.width, 35);
  assert.equal(byFdi(chart("adult"), 21)!.x, 37);
});

test("teeth never overlap and keep their gaps", () => {
  for (const d of ["baby", "adult"] as const) {
    const teeth = chart(d).teeth;
    for (const row of [teeth.slice(0, teeth.length / 2), teeth.slice(teeth.length / 2)]) {
      for (let i = 1; i < row.length; i++) {
        const gap = row[i]!.x - (row[i - 1]!.x + row[i - 1]!.width);
        assert.equal(gap, i === row.length / 2 ? 2 : 1, `${d} gap before ${row[i]!.fdi}`);
      }
    }
  }
});

test("quarters follow the screen, clockwise from top left", () => {
  const baby = chart("baby");
  assert.equal(byFdi(baby, 55)!.quarter, 0);
  assert.equal(byFdi(baby, 61)!.quarter, 1);
  assert.equal(byFdi(baby, 71)!.quarter, 2);
  assert.equal(byFdi(baby, 81)!.quarter, 3);
  const adult = chart("adult");
  assert.equal(byFdi(adult, 17)!.quarter, 0);
  assert.equal(byFdi(adult, 27)!.quarter, 1);
  assert.equal(byFdi(adult, 37)!.quarter, 2);
  assert.equal(byFdi(adult, 47)!.quarter, 3);
});

test("rows: incisors and canines 6 px, molars 5 px on the gum line", () => {
  const baby = chart("baby");
  const upperIncisor = byFdi(baby, 51)!;
  const upperMolar = byFdi(baby, 55)!;
  const lowerIncisor = byFdi(baby, 71)!;
  const lowerMolar = byFdi(baby, 75)!;
  assert.equal(upperIncisor.height, 6);
  assert.equal(upperMolar.height, 5);
  assert.equal(toothTop(upperIncisor), 1);
  assert.equal(toothTop(upperMolar), 1, "upper molars hang from the gum");
  assert.equal(toothTop(lowerIncisor), 9);
  assert.equal(toothTop(lowerMolar), 10, "lower molars stand on the gum");
  // An adult tooth in a baby slot is one pixel taller and still touches its gum.
  assert.equal(toothTop(lowerIncisor, 7), 8);
  for (const t of baby.teeth) {
    const top = toothTop(t);
    assert.ok(top >= 1 && top + t.height - 1 <= 14 && top + t.height - 1 <= HEIGHT - 2);
  }
});

test("names", () => {
  assert.equal(toothName(byFdi(chart("baby"), 71)!), "lower central incisor");
  assert.equal(toothName(byFdi(chart("baby"), 55)!), "upper second molar");
  assert.equal(toothName(byFdi(chart("adult"), 14)!), "upper first premolar");
});

test("the wheel walks around the arch and visits every tooth once", () => {
  const baby = chart("baby");
  const order = archOrder(baby).map((i) => baby.teeth[i]!.fdi);
  assert.deepEqual(order, [55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 75, 74, 73, 72, 71, 81, 82, 83, 84, 85]);
  assert.equal(new Set(order).size, 20);
});

test("mixed chart: baby teeth and six-year molars fill 72 columns", () => {
  assert.equal(totalWidth("mixed"), WIDTH);
  const c = chart("mixed");
  assert.equal(c.teeth.length, 24);
  const fdi = c.teeth.map((t) => t.fdi);
  assert.deepEqual(fdi.slice(0, 12), [16, 55, 54, 53, 52, 51, 61, 62, 63, 64, 65, 26]);
  assert.deepEqual(fdi.slice(12), [46, 85, 84, 83, 82, 81, 71, 72, 73, 74, 75, 36]);
  assert.equal(c.teeth[0]!.x, 0);
  assert.equal(c.teeth[11]!.x + c.teeth[11]!.width, WIDTH);
  assert.equal(byFdi(c, 16)!.kind, "six-year molar");
  assert.equal(byFdi(c, 16)!.permanent, true);
  assert.equal(byFdi(c, 16)!.quarter, 0);
  assert.equal(byFdi(c, 36)!.quarter, 2);
});

test("mixed chart: every baby tooth keeps its slot from the baby chart; molars take 20–23", () => {
  const baby = chart("baby");
  const mixed = chart("mixed");
  for (const t of baby.teeth) assert.equal(byFdi(mixed, t.fdi)!.slot, t.slot, `tooth ${t.fdi}`);
  assert.deepEqual([16, 26, 36, 46].map((f) => byFdi(mixed, f)!.slot), [20, 21, 22, 23]);
  assert.equal(new Set(mixed.teeth.map((t) => t.slot)).size, 24);
  assert.equal(new Set(archOrder(mixed)).size, 24, "the wheel reaches the molars too");
});
