#!/usr/bin/env python3
"""
Draws BrushBar's placeholder art, pixel by pixel and from fixed seeds, into art/<theme>/:

    art/classic/<animation>/frame_000.png …   one folder per animation, plus meta.json (fps and sections)
    art/icons/icon_front_8x8.png               the app icons
    art/icons/icon_back_11x11.png

These are stand-ins until hand-drawn art replaces them: an artist can overwrite any frame folder (same canvas size,
same section names in meta.json) and run `npm run art` to pack it. Running this script again overwrites the
placeholder frames, so do not run it after real art is in.

    python3 art/make_placeholder.py
"""

import json
import math
import random
import shutil
from pathlib import Path

from PIL import Image

ART = Path(__file__).resolve().parent
FPS = 25

Color = tuple[int, int, int, int]
CLEAR: Color = (0, 0, 0, 0)


def rgba(hex_color: str, alpha: int = 255) -> Color:
    h = hex_color.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), alpha)


def scale(c: Color, f: float) -> Color:
    return (min(255, round(c[0] * f)), min(255, round(c[1] * f)), min(255, round(c[2] * f)), c[3])


def fade(c: Color, f: float) -> Color:
    """Fades a color out through transparency, so it never darkens what lies beneath (white teeth)."""
    return (c[0], c[1], c[2], max(0, min(255, round(c[3] * f))))


class Canvas:
    def __init__(self, w: int, h: int):
        self.w, self.h = w, h
        self.px = [[CLEAR] * w for _ in range(h)]

    def set(self, x: int, y: int, c: Color) -> None:
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[y][x] = c

    def rect(self, x: int, y: int, w: int, h: int, c: Color) -> None:
        for j in range(y, y + h):
            for i in range(x, x + w):
                self.set(i, j, c)

    def outline(self, x: int, y: int, w: int, h: int, c: Color) -> None:
        for i in range(x, x + w):
            self.set(i, y, c)
            self.set(i, y + h - 1, c)
        for j in range(y, y + h):
            self.set(x, j, c)
            self.set(x + w - 1, j, c)

    def image(self) -> Image.Image:
        im = Image.new("RGBA", (self.w, self.h))
        im.putdata([p for row in self.px for p in row])
        return im


def save_animation(theme: str, name: str, frames: list[Canvas], sections: list[tuple[str, int, int]]) -> None:
    folder = ART / theme / name
    if folder.exists():
        shutil.rmtree(folder)
    folder.mkdir(parents=True)
    for i, frame in enumerate(frames):
        frame.image().save(folder / f"frame_{i:03d}.png", optimize=True)
    meta = {"fps": FPS, "color_mode": "argb8888", "sections": [{"name": n, "start": a, "end": b} for n, a, b in sections]}
    (folder / "meta.json").write_text(json.dumps(meta, indent=2) + "\n")
    print(f"  {folder.relative_to(ART.parent)}: {len(frames)} frames, sections {', '.join(n for n, _, _ in sections)}")


# ------------------------------------------------------------------------------------------------- sparkles

GLINT_CORE = rgba("#FFFFFF")
GLINT_ARM = rgba("#7FE3FF")
GLINT_TIP = rgba("#2F8FCF")


def glint(c: Canvas, x: int, y: int, size: int) -> None:
    """A four-pointed glint: size 0 = nothing, 1 = a dot, 2 = a small plus, 3 = a plus with long arms."""
    if size <= 0:
        return
    c.set(x, y, GLINT_CORE if size > 1 else GLINT_ARM)
    if size >= 2:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            c.set(x + dx, y + dy, GLINT_ARM)
    if size >= 3:
        for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            c.set(x + dx, y + dy, GLINT_TIP)


#: How a glint grows and fades over its life, frame by frame.
GLINT_LIFE = [1, 2, 2, 3, 3, 3, 2, 2, 1, 1]


def sparkle_frames() -> list[Canvas]:
    """36×8, 50 frames looping: glints pop up over the teeth rows (1–6) of a quarter, staggered and seamless."""
    rand = random.Random(7)
    count, period = 50, 50
    glints = [(rand.randrange(2, 34), rand.randrange(1, 7), start) for start in range(0, period, 7)]
    frames = []
    for f in range(count):
        c = Canvas(36, 8)
        for x, y, start in glints:
            age = (f - start) % period
            if age < len(GLINT_LIFE):
                glint(c, x, y, GLINT_LIFE[age])
        frames.append(c)
    return frames


# --------------------------------------------------------------------------------------------- celebration

CONFETTI = [rgba(h) for h in ("#FF4F7B", "#FFD23F", "#2FD67A", "#3FA9F5", "#B36BFF", "#FFFFFF")]


def celebrate_frames() -> tuple[list[Canvas], list[tuple[str, int, int]]]:
    """72×16: "burst" (40 frames, once) throws confetti from the middle; "glow" (50 frames, loop) twinkles."""
    rand = random.Random(11)
    frames: list[Canvas] = []
    pieces = []
    for _ in range(46):
        angle = rand.uniform(0, 2 * math.pi)
        speed = rand.uniform(0.8, 2.2)
        pieces.append((math.cos(angle) * speed * 1.8, math.sin(angle) * speed * 0.7 - 0.6, rand.choice(CONFETTI), rand.randrange(0, 6)))
    for f in range(40):
        c = Canvas(72, 16)
        # A ring flash in the first frames.
        if f < 6:
            r = 2 + f * 3
            for a in range(0, 360, 8):
                c.set(round(36 + math.cos(math.radians(a)) * r * 1.6), round(8 + math.sin(math.radians(a)) * r * 0.5), fade(GLINT_ARM, 1 - f / 7))
        for vx, vy, color, delay in pieces:
            t = f - delay
            if t < 0:
                continue
            x = 36 + vx * t
            y = 8 + vy * t + 0.06 * t * t
            left = 1.0 if f < 30 else max(0.0, (40 - f) / 10)
            if left > 0:
                c.set(round(x), round(y), fade(color, left))
        frames.append(c)
    burst_end = len(frames) - 1
    # Glow: glints over the whole chart, seamless over 50 frames.
    glints = [(rand.randrange(2, 70), rand.choice([2, 3, 4, 11, 12, 13]), rand.randrange(0, 50)) for _ in range(9)]
    for f in range(50):
        c = Canvas(72, 16)
        for x, y, start in glints:
            age = (f - start) % 50
            if age < len(GLINT_LIFE):
                glint(c, x, y, min(2, GLINT_LIFE[age]))
        frames.append(c)
    return frames, [("burst", 0, burst_end), ("glow", burst_end + 1, len(frames) - 1)]


# ------------------------------------------------------------------------------------------------ tooth fairy

FAIRY_WING = rgba("#BFE8FF")
FAIRY_BODY = rgba("#FF8FD0")
FAIRY_STAR = rgba("#FFE14F")


def fairy_frames() -> list[Canvas]:
    """24×16, 40 frames, once: a fairy flutters down to the gap, taps it with her wand, and a star bursts."""
    rand = random.Random(5)
    frames = []
    trail: list[tuple[int, int, int]] = []
    for f in range(40):
        c = Canvas(24, 16)
        if f < 22:
            x = round(4 + f * 0.7)
            y = round(1 + 5 * math.sin(f / 22 * math.pi / 2) + math.sin(f * 0.9))
            wings_up = f % 4 < 2
            c.set(x, y + 1, FAIRY_BODY)
            c.set(x, y + 2, FAIRY_BODY)
            c.set(x - 1, y + (0 if wings_up else 1), FAIRY_WING)
            c.set(x + 1, y + (0 if wings_up else 1), FAIRY_WING)
            c.set(x, y, rgba("#FFD8B0"))
            c.set(x + 2, y + 2, FAIRY_STAR)  # wand tip
            trail.append((x - 1, y + 2, f))
        for tx, ty, born in trail:
            age = f - born
            if 0 < age < 8:
                c.set(tx + rand.choice((-1, 0, 0, 1)), ty + age // 3, fade(FAIRY_STAR, 1 - age / 9))
        if f >= 22:
            age = f - 22
            r = min(age, 6)
            left = 1 - max(0, age - 10) / 8
            if left > 0:
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
                    c.set(12 + dx * r, 8 + dy * r // 2, fade(FAIRY_STAR, left))
                glint(c, 12, 8, 3 if age < 8 else 2)
        frames.append(c)
    return frames


# -------------------------------------------------------------------------------------- selection and wobble

SELECT = rgba("#3FB4FF")
BABY_TOOTH = rgba("#B4B4AA")
WOBBLY = rgba("#FF7A00")

#: Baby tooth sizes (width, height) as the chart draws them; height + 1 for an adult tooth in the slot.
TOOTH_SIZES = [(5, 6), (4, 6), (7, 5), (8, 5)]


def select_frames() -> tuple[list[Canvas], list[tuple[str, int, int]]]:
    """10×9 canvas, a 25-frame section per tooth size: the outline breathes on and off once a second."""
    frames, sections = [], []
    levels = [1.0] * 11 + [0.6, 0.3] + [0.0] * 10 + [0.3, 0.6]
    for w, h in TOOTH_SIZES + [(w, h + 1) for w, h in TOOTH_SIZES]:
        first = len(frames)
        for level in levels:
            c = Canvas(10, 9)
            if level > 0:
                c.outline(0, 0, w + 2, h + 2, scale(SELECT, level))
            frames.append(c)
        sections.append((f"sel_{w}x{h}", first, len(frames) - 1))
    return frames, sections


def wobble_frames() -> tuple[list[Canvas], list[tuple[str, int, int]]]:
    """10×8 canvas, a 25-frame section per tooth size: a wobbly tooth with an orange outline, nudged left and right."""
    frames, sections = [], []
    offsets = [0] * 13 + [1, 1, 1, 0, 0, -1, -1, -1, 0, 0, 0, 0]
    for w, h in TOOTH_SIZES:
        first = len(frames)
        for dx in offsets:
            c = Canvas(10, 8)
            c.rect(1 + dx, 0, w, h, BABY_TOOTH)
            c.outline(1 + dx, 0, w, h, WOBBLY)
            frames.append(c)
        sections.append((f"wob_{w}x{h}", first, len(frames) - 1))
    return frames, sections


# ------------------------------------------------------------------------------------------------------ icons


def icons() -> None:
    """The app icons: a tooth lit from the top right (front, 8×8) and its gray silhouette (back, 11×11)."""
    hi, base, lo = rgba("#FFFFFF"), rgba("#D6E0EA"), rgba("#8A9AB0")
    front = [
        ".hh..hh.",
        "bhhhhhhh",
        "bbbbbbhh",
        "lbbbbbbh",
        ".lbbbbb.",
        ".lbbbbb.",
        ".lb..bb.",
        ".l....b.",
    ]
    c = Canvas(8, 8)
    for y, row in enumerate(front):
        for x, ch in enumerate(row):
            if ch != ".":
                c.set(x, y, {"h": hi, "b": base, "l": lo}[ch])
    out = ART / "icons"
    out.mkdir(parents=True, exist_ok=True)
    c.image().save(out / "icon_front_8x8.png", optimize=True)

    back = [
        ".###...###.",
        "#####.#####",
        "###########",
        "###########",
        "###########",
        ".#########.",
        ".#########.",
        ".#########.",
        ".###...###.",
        ".##.....##.",
        ".##.....##.",
    ]
    gray = Image.new("LA", (11, 11), (0, 0))
    for y, row in enumerate(back):
        for x, ch in enumerate(row):
            if ch == "#":
                gray.putpixel((x, y), (0x88, 255))
    gray.save(out / "icon_back_11x11.png", optimize=True)
    print("  art/icons: icon_front_8x8.png, icon_back_11x11.png")


def main() -> None:
    theme = "classic"
    save_animation(theme, "sparkle", sparkle_frames(), [("sparkle", 0, 49)])
    frames, sections = celebrate_frames()
    save_animation(theme, "celebrate", frames, sections)
    save_animation(theme, "fairy", fairy_frames(), [("fairy", 0, 39)])
    frames, sections = select_frames()
    save_animation(theme, "select", frames, sections)
    frames, sections = wobble_frames()
    save_animation(theme, "wobble", frames, sections)
    icons()


if __name__ == "__main__":
    main()
