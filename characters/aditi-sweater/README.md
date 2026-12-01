# Cream sweater only

The original purple-hoodie mascot is preserved, with only its garment replaced by
the cream cable-knit crewneck sweater from `src/assets/aditi-headshot.jpg`.
The built-in image generation tool created the sweater artwork; the prompts are
recorded in `generation-prompts.json`.

`apply-sweater.mjs` registers the generated clothing patches against each original
frame and composites only the sweater and lower collar area. It copies every
other original pixel unchanged and retains the original alpha channel everywhere.
Outputs use lossless WebP with exact transparent-pixel storage. No page code,
head geometry, hair, face, reactions, symbols, framing, or animation was changed.

## Files

- `directions-original.webp`, `reactions-original.webp`: exact original runtime assets.
- `directions-generated.png`, `reactions-generated.png`: imagegen clothing edits.
- `directions-clothing-mask.png`, `reactions-clothing-mask.png`: edited regions.
- `directions.webp`, `reactions.webp`: finished assets.
- `preview.png`: neutral pose preview.
- `verification.json`: per-frame registration and preservation results.

The page loads the finished assets at:

- `public/mascots/aditi-cool-directions.webp`
- `public/mascots/aditi-cool-reactions.webp`

To rebuild the composite files, run `node characters/aditi-sweater/apply-sweater.mjs`
from the repository root. It uses Python/Pillow only for image decoding/encoding.
Copy the two finished WebP files over the corresponding runtime assets afterward.

Verification confirmed that all RGBA pixels outside the clothing masks are exactly
equal to the originals, the complete alpha channels are identical, and the upper
235 rows of all 18 cells are unchanged. The finished neutral pose was also checked
over a light page background.
