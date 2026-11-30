import { test } from "node:test";
import assert from "node:assert/strict";
import { createStore, emptyProfile, parseData, STORAGE_KEY, type KeyValueStorage, type Timers } from "../src/lib/store.ts";

class MemoryStorage implements KeyValueStorage {
  values = new Map<string, string>();
  writes = 0;
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.writes++;
    this.values.set(key, value);
  }
}

/** Timers driven by hand. */
class FakeTimers implements Timers {
  now = 0;
  private queue: { at: number; fn: () => void; id: number }[] = [];
  private next = 1;
  setTimeout(fn: () => void, ms: number) {
    const id = this.next++;
    this.queue.push({ at: this.now + ms, fn, id });
    return id;
  }
  clearTimeout(handle: unknown) {
    this.queue = this.queue.filter((t) => t.id !== handle);
  }
  advance(ms: number) {
    this.now += ms;
    const due = this.queue.filter((t) => t.at <= this.now);
    this.queue = this.queue.filter((t) => t.at > this.now);
    for (const t of due) t.fn();
  }
}

const fail = (err: unknown) => assert.fail(String(err));

test("an empty or unreadable store starts fresh", () => {
  assert.deepEqual(parseData(null), { v: 1, p: {} });
  assert.deepEqual(parseData("not json"), { v: 1, p: {} });
  assert.deepEqual(parseData('{"v":99,"p":{}}'), { v: 1, p: {} });
  assert.deepEqual(parseData("[]"), { v: 1, p: {} });
});

test("good fields are kept, broken ones start fresh", () => {
  const raw = JSON.stringify({
    v: 1,
    p: {
      "2": {
        slots: [[20500, 3], [20499, 1], ["x", 1], [20498, 9]],
        streak: 4,
        streakDay: 20500,
        best: 2,
        teeth: "pwla",
        lost: { "71": "2026-12-03", "11": "2026-12-03", "72": "yesterday" },
        undo: { i: 3, t: "w", d: null },
      },
      "9": { streak: 100 },
    },
  });
  const data = parseData(raw);
  assert.deepEqual(Object.keys(data.p), ["2"]);
  const p = data.p["2"]!;
  assert.deepEqual(p.slots, [[20499, 1], [20500, 3]]);
  assert.equal(p.streak, 4);
  assert.equal(p.best, 4, "best is never below the current streak");
  assert.equal(p.teeth, "pwla" + "p".repeat(16) + "llll", "an old 20-tooth string gets the six-year molars as not here yet");
  assert.deepEqual(p.lost, { "71": "2026-12-03" });
  assert.deepEqual(p.undo, { i: 3, t: "w", d: null });
});

test("writes are debounced: a burst of changes costs one write, 3 s after the last", () => {
  const storage = new MemoryStorage();
  const timers = new FakeTimers();
  const store = createStore(storage, timers, fail);
  const p = emptyProfile();
  for (let i = 0; i < 5; i++) {
    store.set(1, { ...p, streak: i });
    timers.advance(1000);
  }
  assert.equal(storage.writes, 0);
  timers.advance(1999);
  assert.equal(storage.writes, 0);
  timers.advance(1);
  assert.equal(storage.writes, 1);
  assert.equal(parseData(storage.getItem(STORAGE_KEY)).p["1"]!.streak, 4);
  assert.equal(store.pending(), false);
});

test("flush writes a pending change at once, and only then", () => {
  const storage = new MemoryStorage();
  const timers = new FakeTimers();
  const store = createStore(storage, timers, fail);
  store.flush();
  assert.equal(storage.writes, 0, "nothing pending, nothing written");
  store.set(3, { ...emptyProfile(), best: 7 });
  store.flush();
  assert.equal(storage.writes, 1);
  timers.advance(10_000);
  assert.equal(storage.writes, 1, "the cancelled timer does not write again");
});

test("data survives a restart and profiles are kept apart", () => {
  const storage = new MemoryStorage();
  const timers = new FakeTimers();
  const a = createStore(storage, timers, fail);
  a.set(1, { ...emptyProfile(), streak: 3, streakDay: 10, best: 3 });
  a.set(2, { ...emptyProfile(), teeth: "w" + "p".repeat(19) });
  a.flush();
  const b = createStore(storage, timers, fail);
  assert.equal(b.get(1).streak, 3);
  assert.equal(b.get(2).teeth[0], "w");
  assert.equal(b.get(4).streak, 0, "an unknown slot is a fresh profile");
});

test("get returns a copy: changing it does not change the store", () => {
  const store = createStore(new MemoryStorage(), new FakeTimers(), fail);
  const p = store.get(1);
  p.slots.push([1, 1]);
  p.lost["71"] = "2026-12-03";
  assert.deepEqual(store.get(1).slots, []);
  assert.deepEqual(store.get(1).lost, {});
});

test("a failing storage is reported, not thrown", () => {
  const errors: unknown[] = [];
  const broken: KeyValueStorage = {
    getItem() {
      throw new Error("read failed");
    },
    setItem() {
      throw new Error("flash full");
    },
  };
  const store = createStore(broken, new FakeTimers(), (e) => errors.push(e));
  store.set(1, emptyProfile());
  store.flush();
  assert.equal(errors.length, 2);
});

test("a profile's chosen theme is kept; an unknown one is dropped", () => {
  const data = parseData(JSON.stringify({ v: 1, p: { "1": { theme: "pirate" }, "2": { theme: "disco" } } }));
  assert.equal(data.p["1"]!.theme, "pirate");
  assert.equal(data.p["2"]!.theme, null);
  assert.equal(emptyProfile().theme, null);
});
