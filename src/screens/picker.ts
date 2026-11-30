/**
 * The start screen: who is brushing?
 *
 * Front: the profile's tooth in its color, the name and the streak, and a hint to press Start.
 * Back: all profiles with the selected one highlighted, the last seven days as morning/evening dots, the controls.
 *
 * Wheel: next/previous profile. Start: brush. OK on a child profile: the tooth tracker (OK on an adult profile has
 * nothing else to open, so it brushes too). Back: quit.
 */

import { avatar } from "../lib/avatar.ts";
import { currentStreak, week } from "../lib/streak.ts";
import type { Element } from "../ui/display.ts";
import { backText, currentProfile, legend, useProfileTheme, type Context, type InputEvent, type Screen } from "./context.ts";
import { prepareSession } from "./session.ts";

/** After this long without input, the picker prepares the selected profile's session in the background. */
const PREPARE_AFTER_MS = 700;

const WHITE = "#FFFFFFFF";
const GRAY = "#8A8F9CFF";

function days(n: number): string {
  return n === 1 ? "1 day" : `${n} days`;
}

/** A small "press Start" triangle, 3×5. */
const PLAY_XPM = ["! XPM2", "3 5 2 1", ". c none", "a c #2FD67A", "a..", "aa.", "aaa", "aa.", "a.."].join("\n");

/** Avatars by color, drawn once: the bar's JavaScript is slow, and the wheel redraws the picker on every click. */
const avatars = new Map<string, string>();

function avatarXpm(color: string): string {
  let xpm = avatars.get(color);
  if (xpm === undefined) {
    xpm = avatar(color).toXpm();
    avatars.set(color, xpm);
  }
  return xpm;
}

export function picker(ctx: Context): Screen {
  function front(): Element[] {
    const p = currentProfile(ctx);
    const data = ctx.store.get(p.slot);
    const streak = currentStreak(data, ctx.now(), ctx.offset());
    const many = ctx.settings.profiles.length > 1;
    const elements: Element[] = [
      { id: "avatar", type: "xpmbitmap", data: avatarXpm(p.color), x: 2, y: 2 },
      { id: "name", type: "text", text: p.name, font: "small", color: WHITE, x: 17, y: -1 },
      { id: "streak", type: "text", text: days(streak), font: "small", color: streak > 0 ? p.color : GRAY, x: 17, y: 7 },
      { id: "play", type: "xpmbitmap", data: PLAY_XPM, x: many ? 64 : 67, y: 6 },
    ];
    if (many) {
      // Which of the profiles this is: a column of dots at the right edge, the selected one lit.
      const count = ctx.settings.profiles.length;
      const top = Math.round((16 - (count * 3 - 1)) / 2);
      ctx.settings.profiles.forEach((q, i) => {
        elements.push({
          id: `dot${i}`, type: "rectangle", x: 69, y: top + i * 3, width: 2, height: 2, border_width: 0,
          fill: "solid", fill_colors: [i === ctx.selected ? q.color : "#3A3A3AFF"],
        });
      });
    }
    return elements;
  }

  function back(): Element[] {
    const p = currentProfile(ctx);
    const data = ctx.store.get(p.slot);
    const elements: Element[] = [];
    if (ctx.settings.guest) {
      elements.push(backText("b_hint1", "Add a name in the", "small", 4, 4));
      elements.push(backText("b_hint2", "BUSY Bar web page", "small", 4, 14));
      elements.push(backText("b_hint3", "under Apps.", "small", 4, 24));
    } else {
      ctx.settings.profiles.forEach((q, i) => {
        const y = 2 + i * 13;
        const on = i === ctx.selected;
        elements.push({
          id: `b_sel${i}`, type: "rectangle", x: 2, y, width: 62, height: 12, radius: 2, border_width: 0,
          fill: "solid", fill_colors: [on ? "#FFFFFFFF" : "#00000000"], display: "back",
        });
        elements.push(backText(`b_p${i}`, q.name, "small", 6, y + 1, { color: on ? "#000000FF" : GRAY }));
      });
    }
    // The last seven days: morning on top, evening below, today on the right.
    elements.push(backText("b_week", "LAST 7 DAYS", "small", 72, 2, { color: GRAY }));
    const masks = week(data, ctx.now(), ctx.offset());
    masks.forEach((mask, d) => {
      for (const [row, bit] of [[0, 1], [1, 2]] as const) {
        const done = (mask & bit) !== 0;
        elements.push({
          id: `b_d${d}_${row}`, type: "rectangle", x: 74 + d * 10, y: 14 + row * 9, width: 6, height: 6, radius: 1,
          border_width: 1, border_color: done ? "#FFFFFFFF" : "#5A5A5AFF", fill: "solid",
          fill_colors: [done ? "#FFFFFFFF" : "#00000000"], display: "back",
        });
      }
    });
    const streak = currentStreak(data, ctx.now(), ctx.offset());
    elements.push(backText("b_streak", `Streak ${days(streak)}`, "small", 72, 31));
    elements.push(backText("b_best", `Best ${days(Math.max(data.best, streak))}`, "small", 72, 41, { color: GRAY }));
    const child = p.kind === "child";
    const turn = ctx.settings.profiles.length > 1 ? "WHEEL profile" : "";
    elements.push(...legend([`START brush   ${turn}`.trim(), child ? "OK teeth   BACK quit" : "BACK quit"]));
    return elements;
  }

  let preparing: ReturnType<typeof setTimeout> | undefined;

  function draw(): void {
    ctx.display.show([...front(), ...back()]);
    // Once the wheel rests, get the session ready: that work would otherwise delay the count-in.
    if (preparing !== undefined) clearTimeout(preparing);
    preparing = setTimeout(() => {
      preparing = undefined;
      prepareSession(ctx);
    }, PREPARE_AFTER_MS);
  }

  return {
    enter: draw,
    input(e: InputEvent) {
      const count = ctx.settings.profiles.length;
      if (e.key === "encoder") {
        if (count < 2) return;
        ctx.selected = (ctx.selected + e.delta + count) % count;
        useProfileTheme(ctx);
        ctx.audio.play(ctx.theme.sounds.tick);
        draw();
      } else if (e.key === "start" && e.action === "short") {
        ctx.go("session");
      } else if (e.key === "ok" && (e.action === "short" || e.action === "long")) {
        // The wheel press opens what belongs to the profile: a child's teeth. A long press does the same, so holding
        // never starts a session by surprise.
        ctx.go(currentProfile(ctx).kind === "child" ? "tracker" : "session");
      } else if (e.key === "back" && e.action === "short") {
        ctx.quit();
      }
    },
    exit() {
      if (preparing !== undefined) clearTimeout(preparing);
      preparing = undefined;
    },
  };
}
