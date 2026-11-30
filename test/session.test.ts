import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNT_IN_MS, nextChangeIn, pause, resume, startSession, togglePause, view } from "../src/lib/session.ts";

const T0 = 1_800_000_000_000;
const TWO_MIN = 120_000;
const at = (ms: number) => T0 + ms;

test("count-in shows 3, 2, 1 before brushing starts", () => {
  const s = startSession(TWO_MIN, T0);
  assert.equal(view(s, at(0)).phase, "countin");
  assert.equal(view(s, at(0)).countIn, 3);
  assert.equal(view(s, at(999)).countIn, 3);
  assert.equal(view(s, at(1000)).countIn, 2);
  assert.equal(view(s, at(2999)).countIn, 1);
  assert.equal(view(s, at(COUNT_IN_MS)).phase, "brushing");
  assert.equal(view(s, at(COUNT_IN_MS)).countIn, 0);
});

test("two minutes: four quarters of 30 s, clockwise", () => {
  const s = startSession(TWO_MIN, T0);
  const q = (ms: number) => view(s, at(COUNT_IN_MS + ms)).quarter;
  assert.equal(q(0), 0);
  assert.equal(q(29_999), 0);
  assert.equal(q(30_000), 1);
  assert.equal(q(59_999), 1);
  assert.equal(q(60_000), 2);
  assert.equal(q(90_000), 3);
  assert.equal(q(119_999), 3);
  assert.equal(view(s, at(COUNT_IN_MS + 15_000)).quarterProgress, 0.5);
  assert.equal(view(s, at(COUNT_IN_MS + 60_000)).progress, 0.5);
});

test("three minutes: quarters of 45 s", () => {
  const s = startSession(180_000, T0);
  assert.equal(view(s, at(COUNT_IN_MS + 44_999)).quarter, 0);
  assert.equal(view(s, at(COUNT_IN_MS + 45_000)).quarter, 1);
  assert.equal(view(s, at(COUNT_IN_MS + 135_000)).quarter, 3);
});

test("done exactly when the brushing time is over", () => {
  const s = startSession(TWO_MIN, T0);
  const before = view(s, at(COUNT_IN_MS + TWO_MIN - 1));
  assert.equal(before.phase, "brushing");
  assert.equal(before.remainingMs, 1);
  const done = view(s, at(COUNT_IN_MS + TWO_MIN));
  assert.equal(done.phase, "done");
  assert.equal(done.progress, 1);
  assert.equal(done.remainingMs, 0);
  assert.equal(nextChangeIn(s, at(COUNT_IN_MS + TWO_MIN)), null);
});

test("pause freezes the clock, resume continues where it stopped", () => {
  let s = startSession(TWO_MIN, T0);
  s = pause(s, at(COUNT_IN_MS + 10_000));
  const frozen = view(s, at(COUNT_IN_MS + 500_000));
  assert.equal(frozen.paused, true);
  assert.equal(frozen.phase, "brushing");
  assert.equal(frozen.remainingMs, TWO_MIN - 10_000);
  assert.equal(nextChangeIn(s, at(COUNT_IN_MS + 500_000)), null);

  s = resume(s, at(COUNT_IN_MS + 70_000)); // a 60 s pause
  const after = view(s, at(COUNT_IN_MS + 70_000));
  assert.equal(after.paused, false);
  assert.equal(after.remainingMs, TWO_MIN - 10_000);
  assert.equal(view(s, at(COUNT_IN_MS + 60_000 + 30_000)).quarter, 1);
  assert.equal(view(s, at(COUNT_IN_MS + 60_000 + TWO_MIN)).phase, "done");
});

test("several pauses add up; pausing twice or resuming twice changes nothing", () => {
  let s = startSession(TWO_MIN, T0);
  s = togglePause(s, at(5_000));
  assert.equal(pause(s, at(6_000)), s);
  s = togglePause(s, at(8_000)); // 3 s
  assert.equal(resume(s, at(9_000)), s);
  s = togglePause(s, at(20_000));
  s = togglePause(s, at(30_000)); // 10 s
  assert.equal(s.pausedMs, 13_000);
  assert.equal(view(s, at(30_000)).remainingMs, TWO_MIN - (30_000 - 13_000 - COUNT_IN_MS));
});

test("pausing during the count-in holds the digit", () => {
  let s = startSession(TWO_MIN, T0);
  s = pause(s, at(1_500));
  assert.equal(view(s, at(9_000)).countIn, 2);
  s = resume(s, at(9_000));
  assert.equal(view(s, at(9_500)).countIn, 1);
});

test("a finished session cannot be paused", () => {
  const s = startSession(TWO_MIN, T0);
  const end = at(COUNT_IN_MS + TWO_MIN + 5);
  assert.equal(pause(s, end), s);
});

test("the next change is at the next whole second of session time", () => {
  let s = startSession(TWO_MIN, T0);
  assert.equal(nextChangeIn(s, at(0)), 1000);
  assert.equal(nextChangeIn(s, at(250)), 750);
  s = pause(s, at(400));
  s = resume(s, at(10_000)); // 9.6 s pause, elapsed 400 ms
  assert.equal(nextChangeIn(s, at(10_000)), 600);
});
