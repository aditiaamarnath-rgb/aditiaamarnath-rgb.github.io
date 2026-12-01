"""Pack generated busts and their reaction symbols into evenly padded cells.

Preserves the generated drawing and colors. Discards near-invisible alpha noise
outside the artwork, then translates whole frames without resizing them.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

FOLDER = Path(__file__).parent
CELL = 540
BASELINE = round(CELL * 0.87)


def prepare(kind):
    pixels = np.array(Image.open(FOLDER / f"{kind}-generated.png").convert("RGBA"))
    pixels[pixels[..., 3] < 8, 3] = 0
    opaque = pixels[..., 3] > 128
    labels, count = ndimage.label(opaque)
    sizes = ndimage.sum(opaque, labels, range(1, count + 1))
    objects = ndimage.find_objects(labels)
    bodies = [index + 1 for index, size in enumerate(sizes) if size > 25000]
    assert len(bodies) == 9, f"Expected nine busts in {kind}, found {len(bodies)}"
    bodies.sort(key=lambda label: (
        int((objects[label - 1][0].start + objects[label - 1][0].stop) / 2 / (pixels.shape[0] / 3)),
        objects[label - 1][1].start,
    ))
    atlas = Image.new("RGBA", (CELL * 3, CELL * 3))
    for index, label in enumerate(bodies):
        by, bx = objects[label - 1]
        include = [label]
        # Keep hearts, stars and each z above their own bust, even when the
        # generator positioned a symbol across a nominal source-grid boundary.
        if kind == "reactions":
            for other, size in enumerate(sizes, start=1):
                if other in bodies or size < 40:
                    continue
                sy, sx = objects[other - 1]
                cx = (sx.start + sx.stop) / 2
                if bx.start <= cx <= bx.stop and by.start - 110 <= sy.start < by.start + 45 and sy.stop <= by.start + 70:
                    include.append(other)
        keep = ndimage.binary_dilation(np.isin(labels, include), iterations=2)
        frame = pixels.copy()
        frame[~keep, 3] = 0
        ys, xs = np.where(frame[..., 3] > 0)
        left, top, right, bottom = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        crop = Image.fromarray(frame[top:bottom, left:right])
        body_center = (bx.start + bx.stop) / 2
        x = round(CELL / 2 - body_center + left)
        y = BASELINE - by.stop + top
        assert x >= 0 and y >= 0 and x + crop.width < CELL and y + crop.height < CELL
        atlas.alpha_composite(crop, ((index % 3) * CELL + x, (index // 3) * CELL + y))
    atlas.save(FOLDER / f"{kind}.png")
    print(f"{kind}: packed nine frames, preserved reaction symbols and transparent margins")


if __name__ == "__main__":
    prepare("directions")
    prepare("reactions")
