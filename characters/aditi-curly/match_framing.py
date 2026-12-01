"""Match built sheets to the existing mascot's size and position.

Run once after page-mascot's build, before replacing the runtime assets.
Only rescales and positions complete frames; does not redraw their contents.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "public" / "mascots"


def center_bounds(path):
    image = Image.open(path).convert("RGBA")
    tile = image.width // 3
    pixels = np.array(image.crop((tile, tile, tile * 2, tile * 2)))
    opaque = pixels[..., 3] > 128
    labels, count = ndimage.label(opaque)
    sizes = ndimage.sum(opaque, labels, range(1, count + 1))
    ys, xs = np.where(labels == int(np.argmax(sizes)) + 1)
    return xs.min(), ys.min(), xs.max(), ys.max()


# Original center-frame bounds, before the hair and sweater edit. Keeping this
# reference fixed makes rebuilding independent of the current runtime files.
original = (67, 62, 291, 268)
updated = center_bounds(ASSETS / "aditi-curly-directions.webp")
scale = float((original[2] - original[0]) / (updated[2] - updated[0]))
dx = float((original[0] + original[2]) / 2 - scale * (updated[0] + updated[2]) / 2)
dy = float(original[1] - scale * updated[1])

for kind in ("directions", "reactions"):
    path = ASSETS / f"aditi-curly-{kind}.webp"
    image = Image.open(path).convert("RGBA")
    tile = image.width // 3
    atlas = Image.new("RGBA", image.size)
    for index in range(9):
        x, y = (index % 3) * tile, (index // 3) * tile
        frame = image.crop((x, y, x + tile, y + tile))
        frame = frame.transform(
            (tile, tile), Image.Transform.AFFINE,
            (1 / scale, 0, -dx / scale, 0, 1 / scale, -dy / scale),
            resample=Image.Resampling.BICUBIC,
        )
        atlas.paste(frame, (x, y))
    atlas.save(path, lossless=True, method=6)

print(f"Matched existing framing: scale={scale:.4f}, offset=({dx:.2f}, {dy:.2f})")
