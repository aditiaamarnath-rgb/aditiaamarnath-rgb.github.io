# Cute animated mascot

Created with the built-in image generation tool. The design uses a rounder face,
larger friendly eyes, simplified facial features, bouncy black curls, soft cel
shading, small gold hoops, and the white cable-knit sweater. All nine head turns
and nine reactions share the same cartoon style.

References: the earlier `aditi-curly` mascot for cute proportions,
`src/assets/aditi-headshot.jpg` for identifying features and outfit, and
`../aditi-illustrated/references/coloring-curls.png` for the illustrated hair and
coloring. The full prompts, including the shoulder-alignment refinement, are in
`generation-prompts.json`.

## Assets

- `directions-generated.png` and `reactions-generated.png`: selected generated art.
- `directions.png` and `reactions.png`: padded build sources.
- `preview.png`: finished neutral pose.
- `public/mascots/aditi-cool-directions.webp` and
  `public/mascots/aditi-cool-reactions.webp`: runtime assets replaced by this version.

Page layout and interaction code were unchanged. Earlier artwork remains in
`../aditi-curly/` and `../aditi-illustrated/`.

## Rebuild

From the repository root, run `python3 characters/aditi-cute/prepare.py`, then the
page-mascot skill's `scripts/mascot.py aditi-cute --skip-generate`. Run
`python3 characters/aditi-cute/match_framing.py` once after building to match the
existing displayed height and align the reaction shoulders with the neutral pose.
Verify with the skill's `scripts/verify.py aditi-cute`, then replace the two
`aditi-cool` runtime files with the corresponding built `aditi-cute` files.

The packing script preserves floating reaction symbols and removes near-invisible
alpha noise outside the artwork. Left/right poses were visually checked. At the
page's 230px rendering size, the finished sheets measured 0.00px vertical reaction
movement, 96.2% minimum body overlap, 80.9% palette agreement, and 0.3% mean shoulder
width difference. Both sheets retain real transparency and all nine cells.
