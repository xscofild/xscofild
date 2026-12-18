#!/usr/bin/env python3
"""Rebuild scripts/portrait-data.json from a head-and-shoulders photo.

The profile renderer never decodes an image. GitHub Actions only runs
scripts/generate.mjs, which reads the committed level matrix.

Usage:
  python3 scripts/build-portrait.py path/to/photo.jpg

Requires Pillow and numpy.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "portrait-data.json"

# Square crop in the original 3024×2305 frame, tuned for this portrait:
# headroom above the hair, face centered, shoulders at the bottom.
CROP = (660, 80, 840)  # x, y, side


def build(path: Path) -> dict:
    src = Image.open(path).convert("RGB")
    x, y, side = CROP
    crop = src.crop((x, y, x + side, y + side))
    crop = ImageEnhance.Contrast(crop).enhance(1.35)
    crop = ImageEnhance.Sharpness(crop).enhance(1.5)
    crop = crop.filter(ImageFilter.UnsharpMask(radius=side / 80, percent=140, threshold=2))

    n = 240
    sample = np.asarray(crop.resize((n, n), Image.Resampling.LANCZOS)).astype(np.float32)
    red, green, blue = sample[:, :, 0], sample[:, :, 1], sample[:, :, 2]
    luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue

    yy, xx = np.mgrid[0:n, 0:n]
    nx = (xx + 0.5) / n
    ny = (yy + 0.5) / n
    head_cy, head_r = 0.38, 0.32
    head = (nx - 0.50) ** 2 + (ny - head_cy) ** 2 <= head_r ** 2
    body_top = 0.50
    span = np.clip((ny - body_top) / (1 - body_top + 1e-6), 0, 1)
    half = 0.20 + 0.30 * span
    body = (ny >= body_top) & (np.abs(nx - 0.50) <= half)
    neck = (ny >= head_cy) & (ny < body_top + 0.02) & (np.abs(nx - 0.50) <= 0.16)
    screen = (blue > red + 18) & (blue > 130) & (luma > 80)
    wood = (luma > 145) & (red > 140) & (green > 120) & ((red - green) < 42) & (blue < red - 15) & ~head
    wall = (luma > 185) & ~head
    cap = (ny < head_cy - 0.16) & (luma > 130) & ((red - green) < 55)
    mask = (head | body | neck) & ~screen & ~wood & ~wall & ~cap

    factor = n // 40
    coverage = mask.reshape(40, factor, 40, factor).mean(axis=(1, 3))
    masked = np.where(mask, luma, np.nan).reshape(40, factor, 40, factor)
    with np.errstate(invalid="ignore"):
        luma40 = np.nanmean(masked, axis=(1, 3))
    foreground = coverage > 0.42

    grid_y, grid_x = np.mgrid[0:40, 0:40]
    nxx = (grid_x + 0.5) / 40
    nyy = (grid_y + 0.5) / 40
    head40 = (nxx - 0.50) ** 2 + (nyy - head_cy) ** 2 <= (head_r * 0.92) ** 2
    upper = head40 & (nyy < head_cy - 0.02)
    face = head40 & (nyy >= head_cy - 0.08)
    suit = foreground & ~head40 & (nyy > head_cy + head_r * 0.55)

    levels = np.zeros((40, 40), np.uint8)
    if foreground.any():
        if (face & foreground).any():
            face_luma = luma40[face & foreground]
            low, high = np.percentile(face_luma, [8, 78])
            if high <= low:
                high = low + 1
            normal = np.clip((luma40 - low) / (high - low), 0, 1)
        else:
            normal = np.zeros_like(luma40)
        levels[suit] = 1
        if suit.any():
            threshold = np.percentile(luma40[suit], 82)
            levels[suit & (luma40 >= threshold)] = 2
        hair = foreground & upper
        levels[hair] = 1
        if hair.any():
            threshold = np.percentile(luma40[hair], 62)
            levels[hair & (luma40 >= threshold)] = 2
        skin = face & foreground
        levels[skin & (normal < 0.22)] = 1
        levels[skin & (normal >= 0.22) & (normal < 0.45)] = 2
        levels[skin & (normal >= 0.45) & (normal < 0.70)] = 3
        levels[skin & (normal >= 0.70)] = 4
        filled = np.where(np.isfinite(luma40), luma40, np.nanmedian(luma40[foreground]))
        padded = np.pad(filled, 1, mode="edge")
        local = np.zeros_like(filled)
        for row in range(40):
            for col in range(40):
                local[row, col] = padded[row : row + 3, col : col + 3].mean()
        detail = filled - local
        levels[skin & (detail < -8) & (normal < 0.75)] = 1
        levels[skin & (detail > 6) & (normal > 0.55)] = 4
        beard = skin & (nyy > head_cy + head_r * 0.28) & (normal < 0.40)
        levels[beard] = 2

    # Drop single-pixel specks that are not part of the silhouette.
    binary = (levels != 0).astype(np.int16)
    neighbors = np.zeros_like(levels, np.int16)
    neighbors[1:] += binary[:-1]
    neighbors[:-1] += binary[1:]
    neighbors[:, 1:] += binary[:, :-1]
    neighbors[:, :-1] += binary[:, 1:]
    levels[(levels != 0) & (neighbors == 0)] = 0

    rows = ["".join(str(int(value)) for value in row) for row in levels]
    return {
        "size": 40,
        "crop": {"x": x, "y": y, "size": side},
        "rows": rows,
        "note": (
            "40x40 contribution levels. 0 = background (not drawn). "
            "1 = darkest subject (suit, hair, eyes, beard shadow). "
            "4 = brightest (skin highlights). Daily renders read this file "
            "and do not decode the photo."
        ),
    }


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("usage: python3 scripts/build-portrait.py path/to/photo.jpg")
    payload = build(Path(sys.argv[1]))
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    ink = sum(cell != "0" for row in payload["rows"] for cell in row)
    print(f"wrote {OUT} ({ink} ink cells)")


if __name__ == "__main__":
    main()
