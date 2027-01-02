# Home page: gradient descent map

Turn the home hero background into a faint contour map. Every star is a dip in the map, and bigger stars make steeper dips. Pushing stars with the cursor reshapes the map. Clicking drops a small red star that rolls downhill and settles, leaving a trail of its steps.

**Files that come with this spec**

| File | What it is |
|---|---|
| `design/home-gradient-map.reference.html` | The approved design. Source of truth for how it looks. |
| `design/gradientMap.js` | Tested maths and canvas drawing. Copy it to `src/components/gradientMap.js` **unchanged**. |

> The reference is design-tool syntax, not React: `{{hole}}` is a template value, `<sc-for>` is a loop, and `renderVals()` computes the values. Its nav, heading, intro text and mascot are mock-ups of the real page. **Port only the map, the dropped star, and the caption with its button.** It draws the map with SVG and re-renders on every frame. Don't copy that part; use the canvas described below.

**Don't touch:** `.hero-wash`, `.hero-backdrop` (the sketchbook section shares it), `FoldText`, the mascot, the nav, or any other section. Add no dependencies. Leave unrelated uncommitted work alone.

---

## 1. Files to change

- **New** `src/components/gradientMap.js`: copied from `design/`.
- **Edit** `src/components/StarTrail.jsx` and `StarTrail.css`: this is where the work is. The map and the stars must share one set of positions, so keep them in one component.
- **No change** to `HeroSection`: `<StarTrail />` stays where it is.

Do it in the order of sections 2 to 6 and check `npm run dev` after each one.

## 2. Use the approved star layout

The stars are shuffled on each page load today. **Stop shuffling positions and sizes.** With random layouts, clustered stars merge into one wide dip and many dips end up with no star in them.

In `buildStars(W, H, avoid)`:

- Import `STARS` from `gradientMap.js`. It has 26 entries of `[x, y, size]` in 1440×900 space.
- Place each one at `x / 1440 * W`, `y / 900 * H`. Keep `size` in px.
- Skip a star if it would touch an `avoid` box, using the existing `AVOID_PAD`. Skipped stars must also be left out of the map, so no dip appears without its star.
- Add `.drop-star` (section 6) to the `AVOID` selector.
- **Keep** the existing `sketchHatch` look, `INK`, `TINT`, tilt, the three `PATHS`, the entrance delay `d` and the twinkle delay `t`. These can still vary per load. The stars must look exactly as they do on the site now: soft, near-white, sketched, no outline.
- Delete constants that are now unused (`AREA_PER_STAR`, `MIN_STARS`, `MAX_STARS`, `SIZE_SKEW`, `CANDIDATES`, the `CLUSTER_*` ones and so on), and update the comment at the top of the file.

## 3. Draw the map

- Render `<canvas className="star-map">` as the **first child** of `.star-trail`, so it sits above the colour wash and below the stars.
- CSS: `position: absolute; inset: 0; width: 100%; height: 100%`.
- Size the backing store to `W * dpr` by `H * dpr`, with `dpr = Math.min(devicePixelRatio, 2)`, then call `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)`.
- Build the wells with `makeWells(stars, W, H)` whenever the stars change. It adds the hidden stars beyond the edges, which make the lines run off the page.
- Draw with `drawMap(ctx, W, H, wells, offsets, fades)`. `offsets` is a ref holding one `[dx, dy]` per visible star, in the same order as `stars`, all starting at `[0, 0]`.
- `fades` thins the lines behind text. Measure these elements inside the existing `measure()` function and pass one soft ellipse for each:

  | Element | `rx`, `ry` | `strength` |
  |---|---|---|
  | `.letter-intro` | half its width + 60, half its height + 60 | `0.6` |
  | `.drop-star-text` | half its width + 70, half its height + 50 | `0.7` |

  `x` and `y` are the element's centre, relative to the hero.
- Fade the canvas in once: opacity 0 to 1 over 700ms.

**Already set inside `gradientMap.js`; don't re-tune:** a line every 0.04 of height, normal lines 0.9px at 22% opacity, every fifth line 1.3px at 34%, colours from petrol (deep) through olive to rose (high).

## 4. Cursor: stars and map move together

Today, repel writes the final offset to each star's `translate`, and a CSS transition animates it. The map can't follow a CSS transition, so **move that animation into JS**:

- Remove `transition: translate …` from `.star-trail .star`.
- Keep the same push: within 150px of the cursor, `(150 - dist) * 0.55` px away from it.
- Run one `requestAnimationFrame` loop. In each frame, for every star:
  - Work out its target offset from the cursor, or `[0, 0]` if the cursor has left.
  - Ease towards it: `offset += (target - offset) * (1 - Math.exp(-dt / 96))`, with `dt` in ms, capped at 50.
  - If it's within 0.4px, snap to the target.
- Write the offset to the star's `style.translate` through its ref, then call `drawMap` once if any star moved, **including on the frame where the last star snaps into place**.
- **Stop the loop** when every star is at its target and no dropped star is rolling. Start it again on the next pointer move or click. It must not run while idle.
- **Never call `setState` in the loop or on pointer move.**
- Keep the current `(hover: hover)` check. The twinkle is only visual and doesn't affect the map.

## 5. Dropping a star

Add one SVG layer, `<svg className="star-drop">`, above the stars, covering the hero, with `pointer-events: none`. Update it through refs, not state.

**Triggering**
- Listen for `click` on the **hero section**, like the existing pointer listeners. Don't make `.star-trail` clickable.
- Ignore the click if `event.target.closest('a, button, input, [role="button"]')` matches (nav, "let's connect", mascot), or if the visitor has just selected text (`window.getSelection()?.toString()`).

**Rolling**
- Start the path at the click point. Every 80ms, inside the loop from section 4, call `descend(point, wells, offsets, W, H)` and add the result to the path.
- Stop when it returns `null`, or after 90 steps.
- It reads the live offsets, so moving stars mid-roll changes its route. That's intended.
- A new click cancels the current roll and replaces its trail.

**Look** (exact values are in the reference)

| Part | Style |
|---|---|
| Trail | dotted line, `#8f3f45`, width 2.2, `stroke-dasharray: 1 7`, round caps |
| Steps | circles filled `#fffef4`, stroke `#8f3f45` 1.4; radius 5.5 for the first, 3.2 for the rest |
| Rolling star | `PATHS[0]` at about 29px, filled `#b05a62` at 90%, stroke `#fffef4` 1.2; turns 24° per step |
| Label | Caveat 700, 23px, `#7c3338`, on `rgba(251,248,239,.86)`, 12px radius, no wrapping |

- While rolling, the label reads `step 7, slope 0.32`. Slope is the gradient length at that point × 100, to 2 decimals (use `heightAt` with 1px differences, as in the reference).
- When settled: `settled in 25 steps`, or `settled in 1 step`.
- The label sits 34px right and 14px below the star. Flip it to the left when it would pass the right edge, and keep it inside the bottom edge.

**First visit:** once the entrance has finished (`ENTRANCE + SETTLE`), drop one star automatically from `(408 / 1440 * W, 372 / 900 * H)`, so visitors see what it does. Do this once per page load, and skip it if they've already clicked.

**Resize:** clear the trail and label when the hero size changes.

## 6. Caption and button

Render these from `StarTrail` as a sibling after the `.star-trail` div (return a fragment), because that div ignores clicks and is hidden from screen readers.

```jsx
<div className="drop-star">
  <div className="drop-star-text">
    <p className="drop-star-title">drop a star anywhere</p>
    <p>Every star bends the map, and bigger stars make steeper dips. Yours rolls downhill, the way a model learns.</p>
  </div>
  <button type="button" className="drop-star-button">drop one for me</button>
</div>
```

- `.drop-star`: `position: absolute; left: 56px; bottom: 40px; z-index: 2; display: flex; align-items: center; gap: 34px; max-width: 46%; pointer-events: none`. It must never overlap `.letter-intro`; below 1100px wide, stack the button under the text.
- Title: `var(--font-hand)`, 700, 34px, line-height 1. Text: `var(--font-body)`, 14px, line-height 1.5, max-width 430px. Colour `#26241f`. Reset the paragraph margins.
- Button: `pointer-events: auto`, 44px tall, padding 0 20px, pill radius, `1px solid #6b675c`, background `rgba(251,248,239,.7)`, `var(--font-body)` 15px, `white-space: nowrap`. Give it a visible `:focus-visible` outline like `.letter-contact`.
- The button cycles through these start points, scaled like the stars: `[215,330] [760,640] [1300,260] [590,420] [1060,720]`. It's also how keyboard users play.

## 7. Phones and reduced motion

- **≤ 700px:** no map, stars, caption or button. Use the existing `narrow` check to skip the work, plus `display: none` in CSS.
- **`prefers-reduced-motion: reduce`:** draw the map once, with no fade, repel or automatic drop. Clicking still works, but shows the finished path straight away.
- Cancel the frame loop and timers on unmount, and pause while `document.hidden`.

## 8. Done when

- [ ] At 1440×900 it matches the reference side by side: same star layout, line density and faintness.
- [ ] Lines clearly cross all four edges of the hero, with no border or gap.
- [ ] Stars look the same as on the current site, and still pop in and twinkle.
- [ ] Moving the cursor pushes stars and bends the map with them, with no lag between the two, and everything returns when the cursor leaves.
- [ ] Clicking empty space drops a star. Clicking the nav, "let's connect" or the mascot does only what it did before.
- [ ] The intro text is easy to read, and the caption never overlaps it at 1024, 1280, 1440 and 1920px wide.
- [ ] In the DevTools Performance panel, nothing runs while idle, and there are no React re-renders on mouse move.
- [ ] Reduced motion and ≤ 700px behave as in section 7. The sketchbook section looks the same as before.
- [ ] `npm run lint` shows no new errors, `npm run build` passes, and the console is clean.

If moving the cursor feels slow on a large screen, change `GRID` in `gradientMap.js` from 12 to 16. That's the only number to adjust for speed.

Show Aditi the result in `npm run dev` before committing.
