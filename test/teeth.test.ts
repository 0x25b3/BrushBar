import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_PRESENT, cycle, emptyTeeth, lostCount, nextState, normalizeTeeth, stateAt, undo } from "../src/lib/teeth.ts";
import { byFdi, chart } from "../src/lib/chart.ts";

const i71 = byFdi(chart("baby"), 71)!.index;
const i51 = byFdi(chart("baby"), 51)!.index;

test("the cycle: present → wobbly → lost → adult tooth in → present", () => {
  assert.equal(nextState("p"), "w");
  assert.equal(nextState("w"), "l");
  assert.equal(nextState("l"), "a");
  assert.equal(nextState("a"), "p");
});

test("marking a tooth lost dates it today; the date stays with the adult tooth", () => {
  let t = emptyTeeth();
  t = cycle(t, i71, "2026-12-01");
  assert.equal(stateAt(t, i71), "w");
  assert.equal(t.lost["71"], undefined);
  t = cycle(t, i71, "2026-12-03");
  assert.equal(stateAt(t, i71), "l");
  assert.equal(t.lost["71"], "2026-12-03");
  t = cycle(t, i71, "2027-03-10");
  assert.equal(stateAt(t, i71), "a");
  assert.equal(t.lost["71"], "2026-12-03", "the adult tooth keeps the day the baby tooth was lost");
  t = cycle(t, i71, "2027-03-11");
  assert.equal(stateAt(t, i71), "p");
  assert.equal(t.lost["71"], undefined, "back to present forgets the date");
});

test("only the chosen tooth changes", () => {
  const t = cycle(emptyTeeth(), i51, "2026-12-03");
  for (let i = 0; i < 20; i++) assert.equal(stateAt(t, i), i === i51 ? "w" : "p");
});

test("undo takes back the last change, including the lost date", () => {
  let t = cycle(emptyTeeth(), i71, "2026-12-01");
  t = cycle(t, i71, "2026-12-03"); // lost
  const undone = undo(t);
  assert.equal(stateAt(undone, i71), "w");
  assert.equal(undone.lost["71"], undefined);
  assert.equal(undone.undo, null);
});

test("undo restores a date that a change removed", () => {
  let t = emptyTeeth();
  for (const d of ["2026-12-01", "2026-12-03", "2027-01-01"]) t = cycle(t, i71, d); // adult in
  t = cycle(t, i71, "2027-02-01"); // back to present: date dropped
  assert.equal(t.lost["71"], undefined);
  t = undo(t);
  assert.equal(stateAt(t, i71), "a");
  assert.equal(t.lost["71"], "2026-12-03");
});

test("undo works once; a second undo changes nothing", () => {
  let t = cycle(emptyTeeth(), i71, "2026-12-01");
  t = undo(t);
  assert.equal(t.teeth, ALL_PRESENT);
  assert.equal(undo(t), t);
});

test("undo only remembers the very last change", () => {
  let t = cycle(emptyTeeth(), i71, "2026-12-01");
  t = cycle(t, i51, "2026-12-01");
  t = undo(t);
  assert.equal(stateAt(t, i51), "p");
  assert.equal(stateAt(t, i71), "w", "the earlier change stays");
});

test("lost count: lost teeth and teeth whose adult tooth came in", () => {
  let t = emptyTeeth();
  assert.equal(lostCount(t), 0);
  t = cycle(cycle(t, i71, "d"), i71, "2026-12-03");
  t = cycle(cycle(cycle(t, i51, "x"), i51, "2026-12-04"), i51, "2027-01-01");
  assert.equal(lostCount(t), 2);
});

test("broken stored strings are repaired", () => {
  assert.equal(normalizeTeeth(undefined), ALL_PRESENT);
  assert.equal(normalizeTeeth("pw"), "pw" + "p".repeat(18));
  assert.equal(normalizeTeeth("zzzz" + "a".repeat(30)), "pppp" + "a".repeat(16));
});
