#!/usr/bin/env python3
"""
Draws BrushBar's placeholder art, pixel by pixel and from fixed seeds, into art/<theme>/:

    art/<theme>/<animation>/frame_000.png …   one folder per animation, plus meta.json (fps and sections)
    art/common/                                the tooth fairy and the selection outline, shared by all themes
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


def save_image(theme: str, name: str, canvas: Canvas) -> None:
    folder = ART / theme / "images"
    folder.mkdir(parents=True, exist_ok=True)
    canvas.image().save(folder / f"{name}.png", optimize=True)
    print(f"  {(folder / name).relative_to(ART.parent)}.png")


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

#: Tooth widths in a child's chart (baby chart 4, 5, 7, 8; mixed chart 4, 6), and the heights any theme draws them
#: at: 3 for a six-year molar coming in, 5–6, 7 for an adult tooth in a piano key's slot.
WIDTHS = [4, 5, 6, 7, 8]
SELECT_SIZES = [(w, h) for h in (3, 5, 6, 7) for w in WIDTHS]
WOBBLE_SIZES = [(w, h) for h in (5, 6) for w in WIDTHS]


def select_frames() -> tuple[list[Canvas], list[tuple[str, int, int]]]:
    """10×9 canvas, a 25-frame section per tooth size: the outline breathes on and off once a second."""
    frames, sections = [], []
    levels = [1.0] * 11 + [0.6, 0.3] + [0.0] * 10 + [0.3, 0.6]
    for w, h in SELECT_SIZES:
        first = len(frames)
        for level in levels:
            c = Canvas(10, 9)
            if level > 0:
                c.outline(0, 0, w + 2, h + 2, scale(SELECT, level))
            frames.append(c)
        sections.append((f"sel_{w}x{h}", first, len(frames) - 1))
    return frames, sections


def wobble_frames(body: Color = BABY_TOOTH, outline: Color = WOBBLY) -> tuple[list[Canvas], list[tuple[str, int, int]]]:
    """10×8 canvas, a 25-frame section per tooth size: a wobbly tooth with an outline, nudged left and right."""
    frames, sections = [], []
    offsets = [0] * 13 + [1, 1, 1, 0, 0, -1, -1, -1, 0, 0, 0, 0]
    for w, h in WOBBLE_SIZES:
        first = len(frames)
        for dx in offsets:
            c = Canvas(10, 8)
            c.rect(1 + dx, 0, w, h, body)
            c.outline(1 + dx, 0, w, h, outline)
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


# ------------------------------------------------------------------------------------------------- the themes


def glints_loop(w: int, h: int, count: int, seed: int, draw, frames: int = 50, rows=None) -> list[Canvas]:
    """A seamless loop of glints popping up at random places; `draw(canvas, x, y, age)` draws one."""
    rand = random.Random(seed)
    rows = rows or list(range(1, h - 1))
    spots = [(rand.randrange(2, w - 2), rand.choice(rows), rand.randrange(0, frames)) for _ in range(count)]
    out = []
    for f in range(frames):
        c = Canvas(w, h)
        for x, y, start in spots:
            draw(c, x, y, (f - start) % frames)
        out.append(c)
    return out


def star8(c: Canvas, x: int, y: int, size: int, core: Color, arm: Color, tip: Color) -> None:
    """An eight-point bling star: size 1 a dot, 2 a plus with diagonals, 3 with long straight rays."""
    if size <= 0:
        return
    c.set(x, y, core if size > 1 else arm)
    if size >= 2:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            c.set(x + dx, y + dy, arm)
        for dx, dy in ((1, 1), (-1, -1), (1, -1), (-1, 1)):
            c.set(x + dx, y + dy, fade(arm, 0.55))
    if size >= 3:
        for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2), (3, 0), (-3, 0)):
            c.set(x + dx, y + dy, tip)


NOTE = ["..##", "..#.", "..#.", "###.", "##.."]


def note(c: Canvas, x: int, y: int, color: Color) -> None:
    """An eighth note, 4×5."""
    for j, row in enumerate(NOTE):
        for i, ch in enumerate(row):
            if ch == "#":
                c.set(x + i, y + j, color)


def coin(c: Canvas, x: int, y: int, spin: int) -> None:
    """A gold coin, 3×3, seen face-on or edge-on as it spins."""
    face, light, dark = rgba("#F4B828"), rgba("#FFF0A0"), rgba("#9A6A00")
    if spin % 4 == 2:
        c.rect(x + 1, y, 1, 3, light)
        return
    c.rect(x, y, 3, 3, face)
    c.set(x + 2, y, light)
    c.set(x, y + 2, dark)
    for dx, dy in ((0, 0), (2, 2)):
        c.set(x + dx, y + dy, CLEAR if spin % 4 != 0 else face)


def fountain(count: int, seed: int, draw, frames: int = 40, spread: float = 2.0) -> list[Canvas]:
    """Things thrown up from the middle of the mouth, falling back under gravity, fading at the end."""
    rand = random.Random(seed)
    things = [(rand.uniform(-spread, spread), rand.uniform(-1.6, -0.6), rand.randrange(0, 10), rand.randrange(4)) for _ in range(count)]
    out = []
    for f in range(frames):
        c = Canvas(72, 16)
        for vx, vy, delay, kind in things:
            t = f - delay
            if t < 0:
                continue
            x = 36 + vx * t
            y = 9 + vy * t + 0.09 * t * t
            left = 1.0 if f < frames - 10 else max(0.0, (frames - f) / 10)
            if left > 0:
                draw(c, round(x), round(y), kind, t, left)
        out.append(c)
    return out


def with_glow(burst: list[Canvas], glow: list[Canvas]) -> tuple[list[Canvas], list[tuple[str, int, int]]]:
    return burst + glow, [("burst", 0, len(burst) - 1), ("glow", len(burst), len(burst) + len(glow) - 1)]


# Pearly: very white teeth in a mouth.

ICE_CORE, ICE_ARM, ICE_TIP = rgba("#FFFFFF"), rgba("#BFF4FF"), rgba("#6FD0FF")


def pearly() -> None:
    life = [1, 2, 3, 3, 3, 3, 2, 2, 1, 1]
    sparkle = glints_loop(36, 8, 9, 21, lambda c, x, y, a: star8(c, x, y, life[a] if a < len(life) else 0, ICE_CORE, ICE_ARM, ICE_TIP))
    save_animation("pearly", "sparkle", sparkle, [("sparkle", 0, len(sparkle) - 1)])
    # Burst: a band of light sweeps over every tooth, then the glints.
    burst = []
    for f in range(40):
        c = Canvas(72, 16)
        center = -8 + f * 2.4
        for x in range(72):
            for y in range(16):
                d = abs((x - center) - (y - 8) * 0.6)
                if d < 3:
                    c.set(x, y, fade(ICE_CORE, (1 - d / 3) * 0.85))
        burst.append(c)
    glow = glints_loop(72, 16, 10, 22, lambda c, x, y, a: star8(c, x, y, min(2, life[a]) if a < len(life) else 0, ICE_CORE, ICE_ARM, ICE_TIP), rows=[2, 3, 4, 11, 12, 13])
    frames, sections = with_glow(burst, glow)
    save_animation("pearly", "celebrate", frames, sections)
    frames, sections = wobble_frames(rgba("#E6EEF6"), WOBBLY)
    save_animation("pearly", "wobble", frames, sections)

    # The mouth behind the teeth: dark inside, the throat with its uvula in the middle, the tongue below.
    mouth = Canvas(72, 16)
    mouth.rect(0, 0, 72, 16, rgba("#3A0C16"))
    for y in range(16):
        for x in range(72):
            throat = ((x - 36) / 10) ** 2 + ((y - 7.5) / 4.2) ** 2
            if throat < 1:
                mouth.set(x, y, rgba("#14030A") if throat < 0.55 else rgba("#22060E"))
    # The uvula hangs into the mouth gap, in the middle of the throat.
    mouth.rect(35, 5, 2, 3, rgba("#C84A62"))
    mouth.rect(35, 8, 2, 1, rgba("#E06A80"))
    for y in range(16):
        for x in range(72):
            tongue = ((x - 36) / 27) ** 2 + ((y - 16.5) / 8.5) ** 2
            if tongue < 1:
                color = rgba("#E07888") if tongue < 0.35 and y < 12 else rgba("#C8566A")
                if abs(x - 36) < 1 and y > 9:
                    color = rgba("#A84458")  # the groove down the middle
                mouth.set(x, y, color)
    save_image("pearly", "mouth", mouth)


# Gold: grills, bling, coins.

GOLD_CORE, GOLD_ARM, GOLD_TIP = rgba("#FFFFFF"), rgba("#FFE14F"), rgba("#F4B828")


def gold() -> None:
    life = [1, 2, 2, 3, 3, 3, 3, 2, 1, 1]
    sparkle = glints_loop(36, 8, 7, 31, lambda c, x, y, a: star8(c, x, y, life[a] if a < len(life) else 0, GOLD_CORE, GOLD_ARM, GOLD_TIP))
    save_animation("gold", "sparkle", sparkle, [("sparkle", 0, len(sparkle) - 1)])
    burst = fountain(30, 32, lambda c, x, y, kind, t, left: coin(c, x, y, t + kind) if left > 0.5 else c.set(x, y, fade(GOLD_ARM, left)), spread=2.4)
    glow = glints_loop(72, 16, 8, 33, lambda c, x, y, a: star8(c, x, y, life[a] if a < len(life) else 0, GOLD_CORE, GOLD_ARM, GOLD_TIP), rows=[2, 3, 4, 11, 12, 13])
    frames, sections = with_glow(burst, glow)
    save_animation("gold", "celebrate", frames, sections)
    frames, sections = wobble_frames(rgba("#D49A28"), rgba("#FF3A3A"))
    save_animation("gold", "wobble", frames, sections)


# Pirate: foam, doubloons, and a ship on the sea behind the teeth.


def pirate() -> None:
    white, foam, rim = rgba("#FFFFFF"), rgba("#C8F0FF"), rgba("#5AB0D0")

    def scrub(c: Canvas, x: int, y: int, age: int) -> None:
        """Soap foam on the teeth: a bubble swells, shines and pops into specks; now and then a gold glint."""
        if (x + y) % 3 == 0:
            life = [1, 2, 3, 3, 2, 1]
            if age < len(life):
                star8(c, x, y, life[age], white, GOLD_ARM, GOLD_TIP)
            return
        if age < 2:
            c.set(x, y, foam)
        elif age < 6:
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                c.set(x + dx, y + dy, foam)
            c.set(x, y, white)
        elif age < 11:
            # A round bubble, 3×3 with a hollow middle and a shine in the top right.
            for dx, dy in ((-1, -1), (0, -1), (1, -1), (-1, 0), (1, 0), (-1, 1), (0, 1), (1, 1)):
                c.set(x + dx, y + dy, rim if (dx, dy) != (1, -1) else white)
        elif age < 14:
            for dx, dy in ((-2, -1), (2, -1), (-1, 2), (1, 2), (0, -2)):
                c.set(x + dx, y + dy, fade(foam, 1 - (age - 11) / 3))

    sparkle = glints_loop(36, 8, 12, 41, scrub, rows=[2, 3, 4, 5])
    save_animation("pirate", "sparkle", sparkle, [("sparkle", 0, len(sparkle) - 1)])
    burst = fountain(26, 42, lambda c, x, y, kind, t, left: coin(c, x, y, t + kind) if left > 0.5 else c.set(x, y, fade(GOLD_ARM, left)), spread=2.8)
    life = [1, 2, 2, 3, 3, 2, 1]
    glow = glints_loop(72, 16, 6, 43, lambda c, x, y, a: star8(c, x, y, min(2, life[a]) if a < len(life) else 0, GOLD_CORE, GOLD_ARM, GOLD_TIP), rows=[2, 3, 12, 13])
    frames, sections = with_glow(burst, glow)
    save_animation("pirate", "celebrate", frames, sections)
    frames, sections = wobble_frames(rgba("#C8B47E"), WOBBLY)
    save_animation("pirate", "wobble", frames, sections)

    # The sea: night sky with stars down to row 7, the water from row 8, waves drifting, and a ship sailing by.
    # The teeth cover most of it; it shows through the mouth gap (rows 7-8) and between the teeth.
    count = 240
    rand = random.Random(44)
    stars = [(rand.randrange(72), rand.randrange(0, 6), rand.randrange(count)) for _ in range(14)]
    frames = []
    for f in range(count):
        c = Canvas(72, 16)
        for y in range(8):
            c.rect(0, y, 72, 1, rgba("#0A1030") if y < 4 else rgba("#121C46"))
        for x, y, phase in stars:
            if (f + phase) % 60 < 50:
                c.set(x, y, rgba("#C8D0FF"))
        for y in range(8, 16):
            c.rect(0, y, 72, 1, rgba("#123A64") if y < 11 else rgba("#0C2A4C"))
        shift = f // 5
        for y, offset in ((8, 0), (10, 3), (13, 6)):
            for x in range(72):
                if (x + shift + offset) % 8 in (0, 1):
                    c.set(x, y, rgba("#4A8AC0") if y == 8 else rgba("#2A6090"))
        # The ship: hull on the waterline, two masts with sails, a black flag; it bobs gently.
        sx = -18 + round(f * 90 / count)
        bob = 1 if (f // 24) % 2 else 0
        hull, wood, sail, flag = rgba("#5A3214"), rgba("#7A4A20"), rgba("#E8DEC0"), rgba("#101010")
        c.rect(sx, 6 + bob, 16, 2, hull)
        c.rect(sx + 1, 6 + bob, 14, 1, wood)
        c.set(sx - 1, 6 + bob, hull)
        c.set(sx + 16, 5 + bob, hull)
        for mast, top in ((sx + 5, 1), (sx + 11, 2)):
            c.rect(mast, top + bob, 1, 5 - top + 1, wood)
            c.rect(mast - 2, top + 1 + bob, 5, 3, sail)
        c.rect(sx + 5, 0 + bob, 2, 1, flag)
        frames.append(c)
    save_animation("pirate", "sea", frames, [("sail", 0, count - 1)])


# Piano: notes.

NOTE_COLORS = [rgba("#FFFFFF"), rgba("#FFE14F"), rgba("#7FE3FF")]


def piano() -> None:
    def rising(c: Canvas, x: int, y: int, age: int) -> None:
        if age < 24:
            note(c, x - 2, 4 - age // 4, fade(NOTE_COLORS[(x + y) % 3], 1 - age / 26))

    sparkle = glints_loop(36, 8, 5, 51, rising, rows=[2, 3])
    save_animation("piano", "sparkle", sparkle, [("sparkle", 0, len(sparkle) - 1)])
    burst = fountain(16, 52, lambda c, x, y, kind, t, left: note(c, x, y, fade(NOTE_COLORS[kind % 3], left)), spread=2.6)

    def drifting(c: Canvas, x: int, y: int, age: int) -> None:
        if age < 30:
            note(c, x - 2, 12 - age // 3, fade(NOTE_COLORS[x % 3], 1 - age / 32))

    glow = glints_loop(72, 16, 6, 53, drifting, rows=[6, 8, 10])
    frames, sections = with_glow(burst, glow)
    save_animation("piano", "celebrate", frames, sections)
    frames, sections = wobble_frames(rgba("#E4E0D0"), WOBBLY)
    save_animation("piano", "wobble", frames, sections)


# Princess: pink, hearts, glitter.

HEART_BIG = [".#.#.", "#####", ".###.", "..#.."]
HEART_SMALL = ["#.#", "###", ".#."]
PINKS = [rgba("#FF6FB0"), rgba("#FF2A8A"), rgba("#C86BFF"), rgba("#FFC8E0")]


def heart(c: Canvas, x: int, y: int, color: Color, big: bool = False) -> None:
    for j, row in enumerate(HEART_BIG if big else HEART_SMALL):
        for i, ch in enumerate(row):
            if ch == "#":
                c.set(x + i, y + j, color)


def princess() -> None:
    life = [1, 2, 3, 3, 3, 2, 1]

    def pop(c: Canvas, x: int, y: int, age: int) -> None:
        if age < 12:
            # A small heart that rises a little and fades, with a white glint beside it.
            heart(c, x - 1, y - 1 - age // 6, fade(PINKS[(x + y) % 3], 1 - age / 13))
        elif age < 12 + len(life):
            star8(c, (x + 5) % 36, y, min(2, life[age - 12]), rgba("#FFFFFF"), rgba("#FFC8E0"), rgba("#FF6FB0"))

    sparkle = glints_loop(36, 8, 6, 61, pop, rows=[2, 3, 4, 5])
    save_animation("princess", "sparkle", sparkle, [("sparkle", 0, len(sparkle) - 1)])
    burst = fountain(22, 62, lambda c, x, y, kind, t, left: heart(c, x - 2, y - 2, fade(PINKS[kind % 4], left), big=kind % 2 == 0), spread=2.6)

    def twinkle(c: Canvas, x: int, y: int, age: int) -> None:
        if age < len(life):
            star8(c, x, y, min(2, life[age]), rgba("#FFFFFF"), rgba("#FFC8E0"), rgba("#FF6FB0"))

    glow = glints_loop(72, 16, 10, 63, twinkle, rows=[2, 3, 4, 11, 12, 13])
    frames, sections = with_glow(burst, glow)
    save_animation("princess", "celebrate", frames, sections)
    frames, sections = wobble_frames(rgba("#FFE8F2"), rgba("#FF3FA0"))
    save_animation("princess", "wobble", frames, sections)

    # Behind the teeth: deep berry, with hearts floating slowly upwards and swaying; a seamless 6 s loop.
    count, period = 150, 30
    rand = random.Random(64)
    hearts = [(rand.randrange(-2, 70), rand.randrange(period), rand.random() < 0.4, rand.randrange(3), rand.random() * 6.28) for _ in range(16)]
    frames = []
    for f in range(count):
        c = Canvas(72, 16)
        for y in range(16):
            c.rect(0, y, 72, 1, rgba("#2A0620") if y < 5 else rgba("#3A0A2C") if y < 11 else rgba("#4A0E36"))
        for x0, y0, big, color, phase in hearts:
            y = (y0 - f // 5) % period - 6
            x = x0 + round(math.sin(phase + f * 2 * math.pi / 75))
            heart(c, x, y, PINKS[color] if not big else scale(PINKS[color], 0.8), big)
        frames.append(c)
    save_animation("princess", "hearts", frames, [("float", 0, count - 1)])


# Toy blocks: bouncing balls, tumbling blocks, a toy train.

TOY_COLORS = [rgba("#E8483C"), rgba("#3C8CE8"), rgba("#F4C430"), rgba("#4CB860")]


def ball(c: Canvas, x: int, y: int, color: Color) -> None:
    c.rect(x, y, 2, 2, color)
    c.set(x + 1, y, lighten_c(color))


def lighten_c(color: Color, t: float = 0.5) -> Color:
    return (round(color[0] + (255 - color[0]) * t), round(color[1] + (255 - color[1]) * t), round(color[2] + (255 - color[2]) * t), color[3])


def block(c: Canvas, x: int, y: int, color: Color) -> None:
    c.rect(x, y, 3, 3, color)
    c.set(x + 1, y + 1, rgba("#FFFFFF"))
    c.set(x + 2, y, lighten_c(color))


def toys() -> None:
    # Balls hop across the quarter: each bounces along a parabola, in a seamless 50-frame loop.
    frames = []
    hops = [(3, 0, 0), (12, 12, 1), (21, 25, 2), (29, 37, 3)]
    for f in range(50):
        c = Canvas(36, 8)
        for x0, start, color in hops:
            t = ((f - start) % 50) / 25
            if t < 1:
                y = round(5 - 4.5 * (1 - (2 * t - 1) ** 2))
                ball(c, x0 + round(t * 5), y, TOY_COLORS[color])
        frames.append(c)
    save_animation("toys", "sparkle", frames, [("sparkle", 0, 49)])
    burst = fountain(18, 72, lambda c, x, y, kind, t, left: block(c, x - 1, y - 1, fade(TOY_COLORS[kind], left)), spread=2.4)
    life = [1, 2, 3, 3, 2, 1]
    glow = glints_loop(72, 16, 9, 73, lambda c, x, y, a: star8(c, x, y, min(2, life[a]) if a < len(life) else 0, rgba("#FFFFFF"), TOY_COLORS[(x + y) % 4], TOY_COLORS[(x + y + 1) % 4]), rows=[2, 3, 4, 11, 12, 13])
    frames, sections = with_glow(burst, glow)
    save_animation("toys", "celebrate", frames, sections)
    frames, sections = wobble_frames(rgba("#E4C894"), rgba("#E8483C"))
    save_animation("toys", "wobble", frames, sections)

    # A playroom at night, star wallpaper, and a toy train with three cars chugging along its track.
    count = 240
    rand = random.Random(74)
    stars = [(rand.randrange(72), rand.randrange(0, 7)) for _ in range(12)]
    frames = []
    for f in range(count):
        c = Canvas(72, 16)
        c.rect(0, 0, 72, 16, rgba("#22385E"))
        c.rect(0, 10, 72, 6, rgba("#3A2A1C"))
        for x, y in stars:
            c.set(x, y, rgba("#F4D060"))
        # The track: a rail with sleepers.
        c.rect(0, 9, 72, 1, rgba("#8A6A48"))
        for x in range(0, 72, 4):
            c.set((x + f // 6) % 72, 10, rgba("#6A4A30"))
        sx = -46 + round(f * 118 / count)
        bob = (f // 3) % 2
        # Engine: red body, black chimney, yellow cab window.
        c.rect(sx + 36, 5, 9, 3, rgba("#E8483C"))
        c.rect(sx + 41, 3, 4, 2, rgba("#C8382C"))
        c.set(sx + 42, 3, rgba("#F4D060"))
        c.rect(sx + 37, 3 - bob, 2, 2, rgba("#202020"))
        # Smoke puffs drifting back.
        for k in range(3):
            age = (f + k * 8) % 24
            c.set(sx + 37 - age // 4, 1 - age // 12, fade(rgba("#E8E8E8"), 1 - age / 24))
        # Cars: blue, yellow, green, each with a block on it.
        for i, color in enumerate((TOY_COLORS[1], TOY_COLORS[2], TOY_COLORS[3])):
            cx = sx + 25 - i * 12
            c.rect(cx, 6, 10, 2, color)
            c.rect(cx + 3, 4, 3, 2, TOY_COLORS[(i + 2) % 4])
            c.rect(cx + 10, 7, 2, 1, rgba("#404040"))
        for x in range(sx, sx + 45, 3):
            c.set(x + 1, 8, rgba("#202020"))
        frames.append(c)
    save_animation("toys", "train", frames, [("chug", 0, count - 1)])


# Flower garden: petals, blossoms, a meadow with a butterfly.

PETAL_COLORS = [rgba("#FFFFFF"), rgba("#FF8FC0"), rgba("#FFE060"), rgba("#C8A8FF"), rgba("#FF6A5A")]


def blossom(c: Canvas, x: int, y: int, petal: Color, centre: Color = rgba("#F4C020")) -> None:
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        c.set(x + dx, y + dy, petal)
    c.set(x, y, centre)


def flowers() -> None:
    def drift(c: Canvas, x: int, y: int, age: int) -> None:
        if age < 20:
            px = x + round(math.sin(age / 3) * 1.5)
            c.set(px, y - 1 + age // 7, fade(PETAL_COLORS[(x + y) % 5], 1 - age / 22))
            if age % 6 < 3:
                c.set(px + 2, y - 2 + age // 7, fade(rgba("#FFF080"), 1 - age / 22))

    sparkle = glints_loop(36, 8, 10, 81, drift, rows=[1, 2, 3])
    save_animation("flowers", "sparkle", sparkle, [("sparkle", 0, len(sparkle) - 1)])
    burst = fountain(22, 82, lambda c, x, y, kind, t, left: blossom(c, x, y, fade(PETAL_COLORS[kind + 1], left), fade(rgba("#F4C020"), left)), spread=2.6)
    glow = glints_loop(72, 16, 8, 83, lambda c, x, y, a: blossom(c, x, y, PETAL_COLORS[(x // 3) % 5]) if a < 18 else None, rows=[2, 3, 12, 13])
    frames, sections = with_glow(burst, glow)
    save_animation("flowers", "celebrate", frames, sections)
    frames, sections = wobble_frames(rgba("#F4F4EA"), rgba("#FF6FB0"))
    save_animation("flowers", "wobble", frames, sections)

    # The meadow: blue sky, grass, flowers swaying on their stems, a butterfly crossing; a seamless 5 s loop.
    count = 120
    rand = random.Random(84)
    plants = [(x, rand.randrange(5, 10), rand.randrange(5), rand.random() * 6.28) for x in range(1, 72, 4)]
    frames = []
    for f in range(count):
        c = Canvas(72, 16)
        for y in range(16):
            c.rect(0, y, 72, 1, rgba("#2E64A8") if y < 4 else rgba("#4A84C0") if y < 8 else rgba("#2E7A2A"))
        for x in range(72):
            if (x * 7) % 5 == 0:
                c.set(x, 8 + (x % 3), rgba("#4AA03A"))
        for x, top, color, phase in plants:
            sway = round(math.sin(phase + f * 2 * math.pi / 60))
            for y in range(top + 1, 16):
                c.set(x + (sway if y < top + 3 else 0), y, rgba("#3A9A30"))
            blossom(c, x + sway, top, PETAL_COLORS[color])
        # A butterfly crossing high up, flapping.
        bx = -4 + round(f * 80 / count)
        by = 2 + round(math.sin(f / 6))
        wing = rgba("#FF9A30") if (f // 3) % 2 else rgba("#FFC070")
        c.set(bx, by, rgba("#302010"))
        c.set(bx - 1, by - (f // 3) % 2, wing)
        c.set(bx + 1, by - (f // 3) % 2, wing)
        frames.append(c)
    save_animation("flowers", "meadow", frames, [("sway", 0, count - 1)])


# Christmas: snowflakes, stars, ornaments, falling snow.

SNOW = rgba("#FFFFFF")
ICE = rgba("#BFE4FF")
ORNAMENTS = [rgba("#FF3030"), rgba("#30D050"), rgba("#FFC830"), rgba("#3090FF")]


def snowflake(c: Canvas, x: int, y: int, size: int) -> None:
    """size 1 a dot, 2 a plus, 3 a plus with diagonal tips."""
    if size <= 0:
        return
    c.set(x, y, SNOW)
    if size >= 2:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            c.set(x + dx, y + dy, ICE)
    if size >= 3:
        for dx, dy in ((2, 2), (-2, -2), (2, -2), (-2, 2)):
            c.set(x + dx, y + dy, fade(ICE, 0.7))


def christmas() -> None:
    life = [1, 2, 3, 3, 3, 2, 1]

    def flake(c: Canvas, x: int, y: int, age: int) -> None:
        if (x + y) % 4 == 0:
            if age < len(life):
                star8(c, x, y, min(2, life[age]), rgba("#FFFFFF"), rgba("#FFE14F"), rgba("#F4B828"))
        elif age < len(life):
            snowflake(c, x, y, life[age])

    sparkle = glints_loop(36, 8, 9, 91, flake, rows=[2, 3, 4, 5])
    save_animation("christmas", "sparkle", sparkle, [("sparkle", 0, len(sparkle) - 1)])

    def thrown(c: Canvas, x: int, y: int, kind: int, t: int, left: float) -> None:
        if kind == 0:
            snowflake(c, x, y, 2 if left > 0.5 else 1)
        else:
            c.rect(x, y, 2, 2, fade(ORNAMENTS[kind], left))
            c.set(x + 1, y, fade(SNOW, left))

    burst = fountain(26, 92, thrown, spread=2.6)
    glow = glints_loop(72, 16, 10, 93, lambda c, x, y, a: star8(c, x, y, min(2, life[a]) if a < len(life) else 0, rgba("#FFFFFF"), ORNAMENTS[(x + y) % 4], rgba("#FFE14F")), rows=[2, 3, 4, 11, 12, 13])
    frames, sections = with_glow(burst, glow)
    save_animation("christmas", "celebrate", frames, sections)
    frames, sections = wobble_frames(rgba("#EEF4FA"), rgba("#E02828"))
    save_animation("christmas", "wobble", frames, sections)

    # Night, snow falling gently and drifting, snow lying at the bottom; a seamless 6 s loop.
    count, period = 150, 30
    rand = random.Random(94)
    flakes = [(rand.randrange(72), rand.randrange(period), rand.random() < 0.25, rand.random() * 6.28) for _ in range(34)]
    frames = []
    for f in range(count):
        c = Canvas(72, 16)
        for y in range(16):
            c.rect(0, y, 72, 1, rgba("#0A1430") if y < 6 else rgba("#122050") if y < 12 else rgba("#C8D8F0"))
        for x0, y0, big, phase in flakes:
            y = (y0 + f // 5) % period - 8
            x = (x0 + round(math.sin(phase + f * 2 * math.pi / 75))) % 72
            if big:
                snowflake(c, x, y, 2)
            else:
                c.set(x, y, SNOW)
        frames.append(c)
    save_animation("christmas", "snow", frames, [("fall", 0, count - 1)])


def main() -> None:
    save_animation("common", "fairy", fairy_frames(), [("fairy", 0, 39)])
    frames, sections = select_frames()
    save_animation("common", "select", frames, sections)
    pearly()
    gold()
    pirate()
    piano()
    princess()
    toys()
    flowers()
    christmas()
    icons()


if __name__ == "__main__":
    main()
