# Illustrated Aditi mascot

Created with the built-in image generation tool using:

- `src/assets/aditi-headshot.jpg` for facial likeness, white cable-knit sweater, hair part, and small gold hoops.
- `references/lighting-soft-lines.png` for warm directional light and soft flowing contours.
- `references/coloring-curls.png` for rich brown coloring and defined dark curls.

The final design uses a softly illustrated oval face, almond-shaped eyes, deeper cocoa/chestnut skin shading, dark flowing curls, and the white sweater. The complete initial, refinement, and reaction prompts are in `generation-prompts.json`.

## Files

`directions-generated.png` and `reactions-generated.png` are the selected imagegen outputs. `prepare.py` pads the drawings into uniform cells and removes near-invisible alpha noise outside the artwork. Its outputs, `directions.png` and `reactions.png`, are the build sources. The earlier curly-hair design remains in `../aditi-curly/`.

The existing page continues to load these runtime files:

- `public/mascots/aditi-cool-directions.webp`
- `public/mascots/aditi-cool-reactions.webp`

Only their artwork was replaced. The page component, layout, cursor tracking, and click behavior were not changed.

## Rebuild

From the repository root:

1. Run `python3 characters/aditi-illustrated/prepare.py`.
2. Run the page-mascot skill's `scripts/mascot.py aditi-illustrated --skip-generate`.
3. Run `python3 characters/aditi-illustrated/match_framing.py` once after the build. It preserves the existing displayed height and position and matches reaction shoulders to the neutral pose.
4. Run the skill's `scripts/verify.py aditi-illustrated` and visually inspect the left/right head turns.
5. Replace the two `aditi-cool` runtime files with their corresponding built `aditi-illustrated` files.

## Validation

Both sheets have real transparency and nine populated frames with clear cell margins. The left and right head turns were visually checked. At the page's actual 230px rendering size, the finished pair measured 0.00px vertical reaction movement, 96.0% minimum body overlap, 72.4% palette agreement, and 2.9% mean shoulder-width difference.
