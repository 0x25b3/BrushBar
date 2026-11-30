import { test } from "node:test";
import assert from "node:assert/strict";
import { displayName, GUEST, nextTheme, parseColor, parseSettings, profileTheme, THEMES } from "../src/lib/settings.ts";

test("no settings at all: one guest profile and the defaults", () => {
  for (const raw of [null, undefined, {}, "nonsense", []]) {
    const s = parseSettings(raw);
    assert.equal(s.guest, true);
    assert.deepEqual(s.profiles, [GUEST]);
    assert.equal(s.minutes, 2);
    assert.equal(s.streakRule, 2);
    assert.equal(s.sound, true);
    assert.equal(s.theme, "pearly");
  }
});

test("profiles with an empty name are hidden; slots are kept", () => {
  const s = parseSettings({
    profile_1: { name: "  ", type: "adult", color: "#112233" },
    profile_2: { name: "Mia", type: "child", color: "#FF00AA" },
    profile_3: { name: "", type: "child" },
    profile_4: { name: "Dad", type: "adult", color: "bogus" },
    minutes: "3",
    streak_rule: "1",
    sound: false,
  });
  assert.equal(s.guest, false);
  assert.deepEqual(
    s.profiles.map((p) => [p.slot, p.name, p.kind, p.color]),
    [
      [2, "Mia", "child", "#FF00AAFF"],
      [4, "Dad", "adult", "#FFB020FF"],
    ],
  );
  assert.equal(s.minutes, 3);
  assert.equal(s.streakRule, 1);
  assert.equal(s.sound, false);
});

test("an unknown type is an adult profile", () => {
  const s = parseSettings({ profile_1: { name: "Sam", type: "robot" } });
  assert.equal(s.profiles[0]!.kind, "adult");
});

test("names are made drawable: ASCII only, folded, trimmed, cut to 10", () => {
  assert.equal(displayName("Zoë"), "Zoe");
  assert.equal(displayName("Jürgen"), "Juergen");
  assert.equal(displayName("  Anna   Lena "), "Anna Lena");
  assert.equal(displayName("Maximilian-Alexander"), "Maximilian");
  assert.equal(displayName("🦷 Tom"), "Tom");
  assert.equal(displayName("李"), "");
});

test("colors", () => {
  assert.equal(parseColor("#abcdef", "x"), "#ABCDEFFF");
  assert.equal(parseColor("#ABCDEF80", "x"), "#ABCDEF80");
  assert.equal(parseColor("red", "x"), "x");
  assert.equal(parseColor(42, "x"), "x");
});

test("a profile's theme: its own choice, else the settings page's", () => {
  assert.equal(profileTheme("pirate", "pearly"), "pirate");
  assert.equal(profileTheme("classic", "pearly"), "pearly", "the removed Classic theme falls back");
  assert.equal(profileTheme(null, "piano"), "piano");
  assert.equal(profileTheme("disco", "gold"), "gold");
  assert.equal(nextTheme("pearly", 1), "toys");
  const last = THEMES[THEMES.length - 1]!;
  assert.equal(nextTheme(last, 1), "pearly", "wraps forward");
  assert.equal(nextTheme("pearly", -1), last, "wraps backward");
});
