import { test } from "node:test";
import assert from "node:assert/strict";
import { credit, currentStreak, emptyStreak, week, type StreakRule, type StreakState } from "../src/lib/streak.ts";
import { formatDate, isoDate, localDay, localHour, parseOffset, slotAt, EVENING, MORNING } from "../src/lib/dates.ts";

/** Berlin in winter. */
const CET = 60;
/** A local time in CET as a UTC timestamp. */
const cet = (y: number, mo: number, d: number, h: number, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) - CET * 60_000;

function brush(s: StreakState, ms: number, rule: StreakRule = 2): StreakState {
  return credit(s, ms, CET, rule).state;
}

test("the 14:00 boundary: 13:59 is morning, 14:00 is evening", () => {
  assert.equal(slotAt(cet(2026, 12, 3, 13, 59), CET), MORNING);
  assert.equal(slotAt(cet(2026, 12, 3, 14, 0), CET), EVENING);
  assert.equal(slotAt(cet(2026, 12, 3, 0, 0), CET), MORNING);
  assert.equal(slotAt(cet(2026, 12, 3, 23, 59), CET), EVENING);
});

test("midnight belongs to the new day, in local time not UTC", () => {
  const lateEvening = cet(2026, 12, 3, 23, 59);
  const justAfterMidnight = cet(2026, 12, 4, 0, 1);
  assert.equal(localDay(justAfterMidnight, CET) - localDay(lateEvening, CET), 1);
  // 00:30 local is still the previous day in UTC; the local day must win.
  const halfPast = cet(2026, 12, 4, 0, 30);
  assert.equal(isoDate(localDay(halfPast, CET)), "2026-12-04");
  assert.equal(localHour(halfPast, CET), 0);
});

test("rule 2: a day counts only with both morning and evening", () => {
  let s = emptyStreak();
  const r1 = credit(s, cet(2026, 12, 3, 7, 30), CET, 2);
  assert.equal(r1.dayCompleted, false);
  s = r1.state;
  assert.equal(currentStreak(s, cet(2026, 12, 3, 8, 0), CET), 0);
  const r2 = credit(s, cet(2026, 12, 3, 19, 30), CET, 2);
  assert.equal(r2.dayCompleted, true);
  assert.equal(currentStreak(r2.state, cet(2026, 12, 3, 20, 0), CET), 1);
});

test("rule 1: one brushing a day is enough", () => {
  const r = credit(emptyStreak(), cet(2026, 12, 3, 7, 30), CET, 1);
  assert.equal(r.dayCompleted, true);
  assert.equal(r.state.streak, 1);
});

test("brushing the same slot twice does not count twice", () => {
  let s = brush(emptyStreak(), cet(2026, 12, 3, 7, 0));
  s = brush(s, cet(2026, 12, 3, 8, 0));
  assert.equal(currentStreak(s, cet(2026, 12, 3, 9, 0), CET), 0);
  assert.deepEqual(week(s, cet(2026, 12, 3, 9, 0), CET).slice(-1), [MORNING]);
});

test("consecutive days grow the streak; it stays alive until today is over", () => {
  let s = emptyStreak();
  for (const day of [1, 2, 3]) {
    s = brush(s, cet(2026, 12, day, 7, 0));
    s = brush(s, cet(2026, 12, day, 20, 0));
  }
  assert.equal(s.streak, 3);
  // Next morning, nothing brushed yet: still 3.
  assert.equal(currentStreak(s, cet(2026, 12, 4, 6, 0), CET), 3);
  assert.equal(currentStreak(s, cet(2026, 12, 4, 23, 59), CET), 3);
});

test("a missed day breaks the streak and the next counting day restarts it at 1", () => {
  let s = emptyStreak();
  for (const day of [1, 2]) {
    s = brush(s, cet(2026, 12, day, 7, 0));
    s = brush(s, cet(2026, 12, day, 20, 0));
  }
  assert.equal(s.streak, 2);
  // Dec 3 missed entirely.
  assert.equal(currentStreak(s, cet(2026, 12, 4, 0, 0), CET), 0);
  s = brush(s, cet(2026, 12, 4, 7, 0));
  s = brush(s, cet(2026, 12, 4, 20, 0));
  assert.equal(s.streak, 1);
  assert.equal(s.best, 2);
});

test("a half day (rule 2) also breaks the streak", () => {
  let s = brush(emptyStreak(), cet(2026, 12, 1, 7, 0));
  s = brush(s, cet(2026, 12, 1, 20, 0));
  s = brush(s, cet(2026, 12, 2, 7, 0)); // no evening on Dec 2
  assert.equal(currentStreak(s, cet(2026, 12, 3, 7, 0), CET), 0);
});

test("evening at 23:59 and morning at 00:01 are two different days", () => {
  let s = brush(emptyStreak(), cet(2026, 12, 1, 7, 0));
  s = brush(s, cet(2026, 12, 1, 23, 59));
  s = brush(s, cet(2026, 12, 2, 0, 1));
  const w = week(s, cet(2026, 12, 2, 0, 2), CET);
  assert.deepEqual(w.slice(-2), [MORNING | EVENING, MORNING]);
  assert.equal(s.streak, 1);
});

test("the history keeps only the last seven days", () => {
  let s = emptyStreak();
  for (let day = 1; day <= 12; day++) s = brush(s, cet(2026, 12, day, 7, 0), 1);
  assert.equal(s.slots.length, 7);
  assert.equal(s.streak, 12, "the streak itself is not limited by the history");
  assert.deepEqual(week(s, cet(2026, 12, 12, 9, 0), CET), [1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(week(s, cet(2026, 12, 14, 9, 0), CET), [1, 1, 1, 1, 1, 0, 0]);
});

test("a clock set back does not grow the streak", () => {
  let s = brush(emptyStreak(), cet(2026, 12, 10, 7, 0), 1);
  s = brush(s, cet(2026, 12, 11, 7, 0), 1);
  s = brush(s, cet(2026, 12, 5, 7, 0), 1);
  assert.equal(s.streak, 1);
  assert.equal(s.best, 2);
});

test("offsets and dates", () => {
  assert.equal(parseOffset("2026-11-30T20:18:08+01:00"), 60);
  assert.equal(parseOffset("2026-07-01T20:18:08+02:00"), 120);
  assert.equal(parseOffset("2026-07-01T20:18:08-05:30"), -330);
  assert.equal(parseOffset("2026-07-01T20:18:08Z"), 0);
  assert.equal(parseOffset("garbage"), null);
  assert.equal(formatDate("2026-12-03"), "3 Dec 2026");
  assert.equal(formatDate("nonsense"), "nonsense");
});
