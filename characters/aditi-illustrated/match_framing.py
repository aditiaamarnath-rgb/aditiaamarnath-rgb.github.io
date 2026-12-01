"""Fit newly built atlases to the existing mascot's displayed height and position.

Run after the page-mascot build. Scales complete frames uniformly, preserving the
new portrait proportions and the alignment between directions and reactions.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ASSETS = Path(__file__).resolve().parents[2] / "public" / "mascots"
NAME = "aditi-illustrated"
TARGET_TOP = 62
TARGET_HEIGHT = 206
TARGET_CENTER_X = 179

reference = Image.open(ASSETS / f"{NAME}-directions.webp").convert("RGBA")
tile = reference.width // 3
pixels = np.array(reference.crop((tile, tile, tile * 2, tile * 2)))
opaque = pixels[..., 3] > 128
labels, count = ndimage.label(opaque)
sizes = ndimage.sum(opaque, labels, range(1, count + 1))
ys, xs = np.where(labels == int(np.argmax(sizes)) + 1)
scale = float(TARGET_HEIGHT / (ys.max() - ys.min()))
dx = float(TARGET_CENTER_X - scale * (xs.min() + xs.max()) / 2)
dy = float(TARGET_TOP - scale * ys.min())

atlases = {}
for kind in ("directions", "reactions"):
    path = ASSETS / f"{NAME}-{kind}.webp"
    source = Image.open(path).convert("RGBA")
    atlas = Image.new("RGBA", source.size)
    for index in range(9):
        x, y = (index % 3) * tile, (index // 3) * tile
        frame = source.crop((x, y, x + tile, y + tile))
        frame = frame.transform(
            (tile, tile), Image.Transform.AFFINE,
            (1 / scale, 0, -dx / scale, 0, 1 / scale, -dy / scale),
            resample=Image.Resampling.BICUBIC,
        )
        atlas.paste(frame, (x, y))
    atlases[kind] = atlas


def shoulder_geometry(frame):
    alpha = np.array(frame)[..., 3] > 120
    regions, n = ndimage.label(alpha)
    areas = ndimage.sum(alpha, regions, range(1, n + 1))
    body = regions == int(np.argmax(areas)) + 1
    rows = np.where(body.any(axis=1))[0]
    band = body[rows.min() + int((rows.max() - rows.min()) * 0.85):rows.max() + 1]
    return float(band.sum(axis=1).max()), int(rows.max())


# Match the reactions to the straight-ahead direction used when a click settles.
target_width, target_floor = shoulder_geometry(atlases["directions"].crop((tile, tile, 2 * tile, 2 * tile)))
reactions = Image.new("RGBA", atlases["reactions"].size)
for index in range(9):
    x, y = (index % 3) * tile, (index // 3) * tile
    frame = atlases["reactions"].crop((x, y, x + tile, y + tile))
    width, floor = shoulder_geometry(frame)
    correction = target_width / width
    assert 0.85 < correction < 1.15
    offset_x = TARGET_CENTER_X * (1 - correction)
    offset_y = target_floor - correction * floor
    frame = frame.transform(
        (tile, tile), Image.Transform.AFFINE,
        (1 / correction, 0, -offset_x / correction, 0, 1 / correction, -offset_y / correction),
        resample=Image.Resampling.BICUBIC,
    )
    reactions.paste(frame, (x, y))
atlases["reactions"] = reactions

for kind, atlas in atlases.items():
    pixels = np.array(atlas)
    pixels[pixels[..., 3] < 8] = 0
    Image.fromarray(pixels).save(ASSETS / f"{NAME}-{kind}.webp", lossless=True, method=6, exact=True)

print(f"Matched existing displayed height: scale={scale:.4f}, offset=({dx:.2f}, {dy:.2f})")
