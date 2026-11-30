#!/usr/bin/env python3
"""
Packs BrushBar's art into the formats the bar plays:

    art/<theme>/<animation>/frame_*.png + meta.json  →  src/animations/<theme>-<animation>.anim
    art/<theme>/images/<name>.png                    →  src/images/<theme>-<name>.png
    art/icons/icon_*.png                             →  src/appmeta/

Animations are packed with the BUSY Bar firmware's own encoder (scripts/seq2anim.py of
https://github.com/busy-app/busybar-firmware, GPLv2, used as a tool and not part of this repository). Point FIRMWARE
at a copy of the firmware; only its `scripts/` folder is needed:

    git clone --depth 1 --filter=blob:none --sparse https://github.com/busy-app/busybar-firmware.git
    git -C busybar-firmware sparse-checkout set scripts
    FIRMWARE=./busybar-firmware python3 scripts/build-art.py

Without FIRMWARE it looks for busybar-firmware next to this project. Needs Pillow. The packed files are committed,
because the catalog builds the app without network access and without running project scripts.
"""

import os
import re
import shutil
import sys
import tempfile
import types
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"
OUT = ROOT / "src" / "animations"
APPMETA = ROOT / "src" / "appmeta"
FIRMWARE = Path(os.environ.get("FIRMWARE", ROOT.parent / "busybar-firmware"))


def load_encoder():
    scripts = FIRMWARE / "scripts"
    if not (scripts / "seq2anim.py").exists():
        raise SystemExit(f"The firmware's encoder was not found at {scripts / 'seq2anim.py'}. Set FIRMWARE to a copy of busybar-firmware.")
    # The encoder's command-line wrapper imports colorlog for its log output; packing does not need it.
    try:
        import colorlog  # noqa: F401
    except ImportError:
        sys.modules["colorlog"] = types.SimpleNamespace(ColoredFormatter=None)  # type: ignore[assignment]
    sys.path.insert(0, str(scripts))
    from seq2anim import BSBAnimConverter  # type: ignore[import-not-found]

    return BSBAnimConverter


def frame_number(path: Path) -> int:
    m = re.search(r"(\d+)", path.stem)
    return int(m.group(1)) if m else 0


def pack_animations() -> None:
    converter = load_encoder()
    for meta in sorted(ART.glob("*/*/meta.json")):
        folder = meta.parent
        theme, name = folder.parent.name, folder.name
        frames = sorted(folder.glob("frame_*.png"), key=frame_number)
        if not frames:
            print(f"  skipped {folder.relative_to(ROOT)}: no frame_*.png")
            continue
        # busy-cli packs animations/ flat, so the theme goes into the file name.
        target = OUT / f"{theme}-{name}.anim"
        target.parent.mkdir(parents=True, exist_ok=True)
        # The encoder reads frame_<n>.png and meta.json from one folder; give it a clean copy.
        with tempfile.TemporaryDirectory(prefix="brushbar-art-") as tmp:
            for i, frame in enumerate(frames):
                shutil.copy(frame, Path(tmp) / f"frame_{i}.png")
            shutil.copy(meta, Path(tmp) / "meta.json")
            converter().convert_dir(Path(tmp), target)
        print(f"  {target.relative_to(ROOT)}: {len(frames)} frames, {target.stat().st_size} bytes")


def copy_images() -> None:
    target = ROOT / "src" / "images"
    for image in sorted(ART.glob("*/images/*.png")):
        theme = image.parent.parent.name
        target.mkdir(parents=True, exist_ok=True)
        # busy-cli packs images/ flat, so the theme goes into the file name.
        shutil.copy(image, target / f"{theme}-{image.name}")
        print(f"  src/images/{theme}-{image.name}")


def copy_icons() -> None:
    for icon in ("icon_front_8x8.png", "icon_back_11x11.png"):
        source = ART / "icons" / icon
        if source.exists():
            shutil.copy(source, APPMETA / icon)
            print(f"  src/appmeta/{icon}")


if __name__ == "__main__":
    pack_animations()
    copy_images()
    copy_icons()
