import { useEffect, useMemo, useRef, useState } from 'react';
import { STARS, makeWells, drawMap, descend, heightAt } from './gradientMap';
import './StarTrail.css';

/*
 * Doodle stars across the home hero, at the approved layout in gradientMap.js (STARS,
 * scaled from 1440x900 to the hero), skipping any that would touch the main text, nav,
 * button, avatar or the drop-a-star caption. Positions and sizes are fixed so every star
 * sits in its own dip of the contour map; shapes, tilts, sketch strokes and timings still
 * vary per load. Kept from the original trail (STAR_TRAIL.md): pop-in entrance, twinkle
 * ripple and cursor repel.
 */

const BASE_W = 1440;          // STARS are in 1440x900 space
const BASE_H = 900;
const MAX_TILT = 28;          // degrees either way
// New shapes, tilts and timings per page load (stable while the page is open).
const SEED = (Math.random() * 2 ** 32) >>> 0;
// Entrance: stars pop in rippling outward from the text, then settle into the twinkle.
const ENTRANCE = 1100;
const SETTLE = 500;

const INK = '#fffef4'; // near-white so stars read on every colour of the wash
const TINT = 0.38;            // faint wash under the strokes so small stars still read as stars
// Sketched fill: diagonal pencil strokes, no outline. Sizes are in screen px.
const HATCH_GAP = [1.2, 2.2, 0.075]; // stroke spacing in px: [min, max, fraction of star size]
const HATCH_W = [0.45, 0.6];  // stroke weight as a fraction of the spacing
const HATCH_ANGLE = -45;      // degrees on screen: strokes run bottom-left to top-right
const HATCH_ANGLE_JITTER = 8; // each star's strokes lean a little differently
const OVERSHOOT = [-0.5, 0.9];// each stroke end stops short of / runs past the edge (24-unit star space)

const REPEL_RADIUS = 150;
const REPEL_STRENGTH = 0.55;
const EASE_MS = 96;           // stars ease towards their push: offset += gap * (1 - e^(-dt / EASE_MS))
const MAX_DT = 50;            // ms; caps the step after a stalled frame
const SNAP = 0.4;             // px; closer than this and a star snaps to its target

// Dropped star: one gradient descent step every ROLL_STEP ms, at most ROLL_MAX steps.
const ROLL_STEP = 80;
const ROLL_MAX = 90;
const AUTO_DROP = [408, 372]; // first visit: one automatic drop from here (1440x900 space)
// The "drop a star anywhere" button cycles through these start points (1440x900 space).
const BUTTON_DROPS = [[215, 330], [760, 640], [1300, 260], [590, 420], [1060, 720]];
const LABEL_GAP = [34, 14];   // label sits this far right of and below the rolling star
const EDGE = 8;               // px the label keeps from the hero edges

const PATHS = [
  'M12 2.8 C12.6 5 13.4 7.4 14.5 8.8 C16.8 9 19 9.1 21.2 9.6 C19.6 11.1 17.8 12.4 16.2 13.8 C16.8 16 17.4 18.2 17.7 20.5 C15.9 19.3 14 18 12.1 16.9 C10.2 18 8.3 19.3 6.4 20.6 C6.9 18.3 7.5 16 8 13.8 C6.3 12.4 4.6 11 2.9 9.7 C5.1 9.3 7.3 9.1 9.5 8.8 C10.4 6.7 11.2 4.7 12.4 2.3',
  'M11.6 3.2 L14.3 9.1 L20.8 9.9 L15.9 14.1 L17.4 20.2 L12 17.2 L6.7 20.4 L8.2 14.2 L3.3 9.6 L9.8 9 L12.3 2.7',
  'M12 3 C12.6 8.6 13.4 10.9 21 12 C13.4 13.1 12.6 15.4 12 21 C11.4 15.4 10.6 13.1 3 12 C10.6 10.9 11.4 8.6 12.3 2.5',
];

// The entrance plays once per page load, even if the stars are hidden and shown again.
let entrancePlayed = false;
// The automatic first drop happens at most once per page load, and never after a click.
let autoDropped = false;

// Hero content the stars must stay off (rects relative to the hero).
const AVOID = '.letter-greeting h1, .letter-intro p, .letter-contact, .letter-mascot-stamp, .letter-nav, .drop-star';
const AVOID_PAD = 10;
// Text the map thins out behind: [selector, extra rx, extra ry, strength].
// Map lines: drawn by gradientMap.js, then recoloured to this translucent near-white.
// The alpha multiplies each line's own (0.22, or 0.34 for every fifth line).
const LINE_INK = 'rgba(255, 254, 244, 0.95)';
// Then the map is drawn over itself at this strength to make the lines more opaque:
// alpha a becomes a + LINE_BOOST * a * (1 - a), so about 0.33 and 0.48.
const LINE_BOOST = 0.7;
function drawWhiteMap(ctx, W, H, wells, offsets, fades) {
  drawMap(ctx, W, H, wells, offsets, fades);
  ctx.save();
  ctx.globalCompositeOperation = 'source-in'; // keeps each line's shape and alpha, swaps its colour
  ctx.fillStyle = LINE_INK;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = LINE_BOOST;
  ctx.drawImage(ctx.canvas, 0, 0, W, H);
  ctx.restore();
}
const FADES = [['.letter-intro', 60, 60, 0.6]];

// Small seeded PRNG so the scatter is stable across renders.
const mulberry32 = (a) => () => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Each star shape as a polygon (in its 24-unit viewBox), sampled once from the real path.
const shapePolygons = new Map();
function shapePolygon(d) {
  if (shapePolygons.has(d)) return shapePolygons.get(d);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.style.position = 'absolute';
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.appendChild(path);
  document.body.appendChild(svg);
  const len = path.getTotalLength();
  const pts = [];
  for (let i = 0; i < 120; i++) {
    const p = path.getPointAtLength((len * i) / 120);
    pts.push([p.x, p.y]);
  }
  svg.remove();
  shapePolygons.set(d, pts);
  return pts;
}

// Diagonal pencil hatching that fills a star: roughly parallel strokes with uneven spacing,
// a slight bow, varied weight and darkness, and ends that over- or undershoot the edge.
function sketchHatch(d, size, tilt, rand) {
  const poly = shapePolygon(d);
  const unit = 24 / size; // viewBox units per screen px
  // Counter the star's own tilt so every star's strokes lean the same way on screen.
  const a = ((HATCH_ANGLE - tilt + (rand() * 2 - 1) * HATCH_ANGLE_JITTER) * Math.PI) / 180;
  const cos = Math.cos(a), sin = Math.sin(a);
  // Rotate the outline so the strokes become horizontal scanlines.
  const rot = poly.map(([x, y]) => [x * cos + y * sin, -x * sin + y * cos]);
  const back = (u, v) => [u * cos - v * sin, u * sin + v * cos];
  const ys = rot.map((p) => p[1]);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  // Smaller stars get tighter, finer strokes so they still read as stars.
  const gapPx = Math.min(HATCH_GAP[1], Math.max(HATCH_GAP[0], size * HATCH_GAP[2]));
  const gap = gapPx * unit;
  const strokes = [];
  for (let v = top + gap * (0.3 + rand() * 0.6); v < bottom; v += gap * (0.75 + rand() * 0.5)) {
    const xs = [];
    for (let i = 0; i < rot.length; i++) {
      const [x1, y1] = rot[i], [x2, y2] = rot[(i + 1) % rot.length];
      if ((y1 <= v && y2 > v) || (y2 <= v && y1 > v)) xs.push(x1 + ((v - y1) / (y2 - y1)) * (x2 - x1));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      if (xs[k + 1] - xs[k] < 0.8) continue;
      const over = () => OVERSHOOT[0] + rand() * (OVERSHOOT[1] - OVERSHOOT[0]);
      const u0 = xs[k] - over(), u1 = xs[k + 1] + over();
      const v0 = v + (rand() - 0.5) * 0.5, v1 = v + (rand() - 0.5) * 0.5;
      const bow = (rand() - 0.5) * 0.7;
      const p0 = back(u0, v0), p1 = back(u1, v1), c = back((u0 + u1) / 2, (v0 + v1) / 2 + bow);
      strokes.push({
        d: `M${p0[0].toFixed(2)} ${p0[1].toFixed(2)} Q${c[0].toFixed(2)} ${c[1].toFixed(2)} ${p1[0].toFixed(2)} ${p1[1].toFixed(2)}`,
        w: +((HATCH_W[0] + rand() * (HATCH_W[1] - HATCH_W[0])) * gap).toFixed(2),
        o: +(0.7 + rand() * 0.3).toFixed(2),
      });
    }
  }
  return strokes;
}

function buildStars(W, H, avoid) {
  const rand = mulberry32(SEED);
  // Centre of the content, for the outward entrance ripple.
  const content = avoid.length
    ? avoid.reduce((a, b) => ({ left: Math.min(a.left, b.left), right: Math.max(a.right, b.right), top: Math.min(a.top, b.top), bottom: Math.max(a.bottom, b.bottom) }))
    : { left: W / 2, right: W / 2, top: H / 2, bottom: H / 2 };
  const cx = (content.left + content.right) / 2, cy = (content.top + content.bottom) / 2;
  const maxReach = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) || 1;

  const stars = [];
  STARS.forEach(([bx, by, size]) => {
    const x = Math.round((bx / BASE_W) * W);
    const y = Math.round((by / BASE_H) * H);
    // Skipped stars are left out of the map too (makeWells only sees these), so no empty dips.
    const pad = size / 2 + AVOID_PAD;
    if (avoid.some((b) => x + pad > b.left && x - pad < b.right && y + pad > b.top && y - pad < b.bottom)) return;
    const reach = Math.hypot(x - cx, y - cy) / maxReach;
    const path = PATHS[Math.floor(rand() * PATHS.length)];
    const r = Math.round((rand() * 2 - 1) * MAX_TILT);
    stars.push({
      x,
      y,
      size,
      path,
      hatch: sketchHatch(path, size, r, rand),
      r,
      d: Math.round(reach * ENTRANCE + rand() * 120), // pop-in, rippling outward
      t: Math.round(rand() * 3400), // twinkles out of step with each other
    });
  });
  return { stars };
}

const query = (q) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null);

export default function StarTrail() {
  const layerRef = useRef(null);
  const starRefs = useRef([]);
  const canvasRef = useRef(null);
  // Live map state shared by the drawing, repel loop and dropped star (never React state).
  const mapRef = useRef({ ctx: null, W: 0, H: 0, wells: null, offsets: [], fades: [] });
  // Dropped star: { path: [[x, y], ...], home, done, last, W, H }, drawn straight into the SVG below.
  // Once settled, its path is the full descent from the drop point on the live map, as long as that
  // still ends at its home star (the well it settles in when nothing is pushed).
  const rollRef = useRef(null);
  const startRef = useRef(null);
  const buttonDropRef = useRef(-1);
  const bornRef = useRef(0);
  const dropRef = useRef(null);
  const dropTrailRef = useRef(null);
  const dropStepsRef = useRef(null);
  const dropBallRef = useRef(null);
  const dropLabelRef = useRef(null);
  const [size, setSize] = useState(null);
  const [narrow, setNarrow] = useState(() => query('(max-width: 700px)')?.matches ?? false);
  const [reduced, setReduced] = useState(() => query('(prefers-reduced-motion: reduce)')?.matches ?? false);
  // Settled = the entrance already ran this page load; show the trail without replaying it.
  const [settled] = useState(() => entrancePlayed);

  // Track the small-screen breakpoint and reduced-motion preference.
  useEffect(() => {
    const mqNarrow = query('(max-width: 700px)');
    const mqReduce = query('(prefers-reduced-motion: reduce)');
    if (!mqNarrow || !mqReduce) return undefined;
    const onNarrow = (e) => setNarrow(e.matches);
    const onReduce = (e) => setReduced(e.matches);
    mqNarrow.addEventListener('change', onNarrow);
    mqReduce.addEventListener('change', onReduce);
    return () => {
      mqNarrow.removeEventListener('change', onNarrow);
      mqReduce.removeEventListener('change', onReduce);
    };
  }, []);

  // Measure the hero; only re-render when its size actually changes.
  useEffect(() => {
    if (narrow) return undefined;
    const hero = layerRef.current?.parentElement;
    if (!hero) return undefined;
    const measure = () => {
      const hr = hero.getBoundingClientRect();
      const W = Math.round(hr.width);
      const H = Math.round(hr.height);
      const avoid = [...hero.querySelectorAll(AVOID)].map((el) => {
        const r = el.getBoundingClientRect();
        return { left: Math.round(r.left - hr.left), right: Math.round(r.right - hr.left), top: Math.round(r.top - hr.top), bottom: Math.round(r.bottom - hr.top) };
      });
      const fades = FADES.map(([sel, ex, ey, strength]) => {
        const el = hero.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.left + r.width / 2 - hr.left), y: Math.round(r.top + r.height / 2 - hr.top), rx: Math.round(r.width / 2 + ex), ry: Math.round(r.height / 2 + ey), strength };
      }).filter(Boolean);
      const key = `${W}x${H}|${avoid.map((b) => `${b.left},${b.top},${b.right},${b.bottom}`).join(';')}|${fades.map((f) => `${f.x},${f.y},${f.rx},${f.ry}`).join(';')}`;
      setSize((prev) => (prev && prev.key === key ? prev : { W, H, avoid, fades, key }));
    };
    // Re-measure when the hero or its text block changes size (e.g. once web fonts load).
    const observer = new ResizeObserver(measure);
    observer.observe(hero);
    hero.querySelectorAll('.letter-intro, .letter-greeting, .drop-star').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [narrow]);

  // Mark the entrance as played once it would have finished.
  useEffect(() => {
    if (narrow || !size || entrancePlayed) return undefined;
    const id = window.setTimeout(() => { entrancePlayed = true; }, ENTRANCE + SETTLE);
    return () => window.clearTimeout(id);
  }, [narrow, size]);

  const trail = useMemo(() => (size && !narrow ? buildStars(size.W, size.H, size.avoid) : null), [size, narrow]);

  // Contour map: one dip per visible star (plus hidden ones past the edges), redrawn on any change.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!trail || !canvas) return;
    const { W, H, fades } = size;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const map = mapRef.current;
    map.ctx = ctx;
    map.W = W;
    map.H = H;
    map.fades = fades;
    map.wells = makeWells(trail.stars, W, H);
    map.offsets = trail.stars.map(() => [0, 0]);
    drawWhiteMap(ctx, W, H, map.wells, map.offsets, fades);
    canvas.classList.add('is-drawn'); // fades in once
  }, [trail, size]);

  // One frame loop moves the stars and redraws the map with them, so the two never drift apart.
  // It runs only while something is moving, and never touches React state.
  useEffect(() => {
    if (!trail) return undefined;
    const hero = layerRef.current?.parentElement;
    if (!hero) return undefined;
    const map = mapRef.current;
    const repel = !reduced && query('(hover: hover)')?.matches;
    let frame = 0;
    let last = 0;
    let pointer = null;
    let autoTimer = 0;
    starRefs.current.forEach((el) => { if (el) el.style.translate = ''; });

    // Draw the dropped star, its trail and its label from rollRef.
    const paint = () => {
      const roll = rollRef.current;
      const svg = dropRef.current, label = dropLabelRef.current;
      if (!svg || !label) return;
      if (!roll) {
        svg.style.visibility = 'hidden';
        label.hidden = true;
        return;
      }
      const { path } = roll;
      const n = path.length - 1;
      const [x, y] = path[n];
      svg.style.visibility = '';
      dropTrailRef.current.setAttribute('d', `M${path.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}`);
      const ns = 'http://www.w3.org/2000/svg';
      dropStepsRef.current.replaceChildren(...path.slice(0, -1).map((q, i) => {
        const c = document.createElementNS(ns, 'circle');
        c.setAttribute('cx', q[0].toFixed(1));
        c.setAttribute('cy', q[1].toFixed(1));
        c.setAttribute('r', i === 0 ? '5.5' : '3.2');
        return c;
      }));
      dropBallRef.current.setAttribute('transform', `translate(${(x - 14.4).toFixed(1)} ${(y - 14.4).toFixed(1)}) scale(1.2) rotate(${n * 24 - 12} 12 12)`);
      if (roll.done) {
        label.textContent = `settled in ${n} ${n === 1 ? 'step' : 'steps'}`;
      } else {
        // Slope = gradient length x 100, from 1px central differences.
        const h = (px, py) => heightAt(px, py, map.wells, map.offsets);
        const slope = Math.hypot(h(x + 1, y) - h(x - 1, y), h(x, y + 1) - h(x, y - 1)) * 50;
        label.textContent = `step ${n}, slope ${slope.toFixed(2)}`;
      }
      label.hidden = false;
      const lw = label.offsetWidth, lh = label.offsetHeight;
      let left = x + LABEL_GAP[0];
      if (left + lw > map.W - EDGE) left = x - LABEL_GAP[0] - lw; // flip to the left near the right edge
      const top = Math.max(EDGE, Math.min(y + LABEL_GAP[1], map.H - lh - EDGE));
      label.style.left = `${Math.round(left)}px`;
      label.style.top = `${Math.round(top)}px`;
    };

    // One descent step, by default on the live map (so pushing stars mid-roll changes the route).
    const step = (roll, offsets = map.offsets) => {
      const next = roll.path.length - 1 < ROLL_MAX ? descend(roll.path[roll.path.length - 1], map.wells, offsets, map.W, map.H) : null;
      if (next) roll.path.push(next);
      if (!next || roll.path.length - 1 >= ROLL_MAX) roll.done = true;
    };
    // The whole descent from one point, at once.
    const descentFrom = (start, offsets) => {
      const roll = { path: [start], done: false };
      while (!roll.done) step(roll, offsets);
      return roll.path;
    };
    // Which dip a point sits in: the nearest well (visible star or hidden edge one) as it is now.
    const wellNear = ([x, y], offsets = map.offsets) => {
      let best = -1, bestD = Infinity;
      map.wells.forEach((w, i) => {
        const o = offsets[i] || [0, 0];
        const d = Math.hypot(x - w.x - o[0], y - w.y - o[1]);
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    };

    const tick = (t) => {
      frame = 0;
      const dt = last ? Math.min(MAX_DT, t - last) : 16;
      last = t;
      const ease = 1 - Math.exp(-dt / EASE_MS);
      let moved = false;
      let busy = false;
      trail.stars.forEach((s, i) => {
        let tx = 0, ty = 0;
        if (pointer) {
          const dx = s.x - pointer.x, dy = s.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < REPEL_RADIUS && dist > 0.01) {
            const push = (REPEL_RADIUS - dist) * REPEL_STRENGTH;
            tx = (dx / dist) * push;
            ty = (dy / dist) * push;
          }
        }
        const o = map.offsets[i];
        const ex = tx - o[0], ey = ty - o[1];
        if (!ex && !ey) return;
        if (Math.hypot(ex, ey) < SNAP) {
          o[0] = tx;
          o[1] = ty;
        } else {
          o[0] += ex * ease;
          o[1] += ey * ease;
          busy = true;
        }
        moved = true;
        const el = starRefs.current[i];
        if (el) el.style.translate = o[0] || o[1] ? `${o[0].toFixed(2)}px ${o[1].toFixed(2)}px` : '';
      });
      // Also redraws on the frame where the last star snaps home.
      if (moved) drawWhiteMap(map.ctx, map.W, map.H, map.wells, map.offsets, map.fades);
      const roll = rollRef.current;
      // The map moved under a settled star: redraw its shortest path from the drop point on the
      // live map, but only while that path still ends at its home star. If the push would send it
      // to a different star, it keeps its last shape instead, so it never jumps between stars.
      // Once the stars rest it is back to the original path.
      if (moved && roll?.done) {
        const path = descentFrom(roll.path[0]);
        if (wellNear(path[path.length - 1]) === roll.home) {
          roll.path = path;
          paint();
        }
      }
      if (roll && !roll.done) {
        if (!roll.last) roll.last = t;
        else if (t - roll.last >= ROLL_STEP) {
          roll.last = t;
          step(roll);
          paint();
        }
        if (!roll.done) busy = true;
      }
      if (busy) wake();
      else last = 0;
    };
    const wake = () => { if (!frame && !document.hidden) frame = requestAnimationFrame(tick); };

    // A new drop cancels the current roll and replaces its trail.
    const start = (x, y) => {
      autoDropped = true;
      // Home star: where it settles on the resting map (no pushes), whatever the cursor is doing now.
      const rest = descentFrom([x, y], []);
      const roll = { path: [[x, y]], home: wellNear(rest[rest.length - 1], []), done: false, last: 0, W: map.W, H: map.H };
      rollRef.current = roll;
      if (reduced) {
        roll.path = descentFrom([x, y]); // reduced motion: show the finished path straight away
        roll.done = true;
        paint();
        return;
      }
      paint();
      wake();
    };
    startRef.current = start;
    // A resized hero clears the old trail; otherwise an earlier drop stays on screen.
    if (rollRef.current && (rollRef.current.W !== map.W || rollRef.current.H !== map.H)) rollRef.current = null;
    paint();

    const onClick = (e) => {
      if (e.target.closest('a, button, input, [role="button"]')) return; // nav, "let's connect", mascot
      if (window.getSelection()?.toString()) return; // they were selecting text
      const rect = hero.getBoundingClientRect();
      start(e.clientX - rect.left, e.clientY - rect.top);
    };
    hero.addEventListener('click', onClick);

    // First visit: once the entrance has finished, drop one star so visitors see what it does.
    if (!autoDropped && !reduced) {
      if (!bornRef.current) bornRef.current = performance.now();
      const wait = Math.max(0, bornRef.current + ENTRANCE + SETTLE - performance.now());
      autoTimer = window.setTimeout(() => {
        if (!autoDropped) start((AUTO_DROP[0] / BASE_W) * map.W, (AUTO_DROP[1] / BASE_H) * map.H);
      }, wait);
    }

    const onMove = (e) => {
      const rect = hero.getBoundingClientRect();
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      wake();
    };
    const onLeave = () => { pointer = null; wake(); };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
      } else wake();
    };
    if (repel) {
      hero.addEventListener('pointermove', onMove);
      hero.addEventListener('pointerleave', onLeave);
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      startRef.current = null;
      window.clearTimeout(autoTimer);
      hero.removeEventListener('click', onClick);
      hero.removeEventListener('pointermove', onMove);
      hero.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(frame);
    };
  }, [trail, reduced]);

  const animate = !reduced && !settled;
  const layerClass = ['star-trail', animate ? 'star-trail-enter' : '', !reduced ? 'star-trail-idle' : ''].filter(Boolean).join(' ');
  const idleStart = settled ? 0 : ENTRANCE + SETTLE;

  const dropForMe = () => {
    const start = startRef.current;
    if (!start || !size) return;
    buttonDropRef.current = (buttonDropRef.current + 1) % BUTTON_DROPS.length;
    const [x, y] = BUTTON_DROPS[buttonDropRef.current];
    start((x / BASE_W) * size.W, (y / BASE_H) * size.H);
  };

  return (
    <>
    <div ref={layerRef} className={layerClass} aria-hidden="true">
      {!narrow && <canvas ref={canvasRef} className="star-map" />}
      {trail && (
        <>
          {trail.stars.map((s, i) => (
            <span
              key={i}
              ref={(el) => { starRefs.current[i] = el; }}
              className="star"
              style={{ left: s.x, top: s.y, '--d': `${s.d}ms`, '--t': `${idleStart + s.t}ms`, '--r': `${s.r}deg` }}
            >
              <span className="star-in">
                <svg width={s.size} height={s.size} viewBox="0 0 24 24">
                  <path className="star-tint" d={s.path} style={{ fill: INK, fillOpacity: TINT, stroke: 'none' }} />
                  {s.hatch.map((h, k) => (
                    <path key={k} className="star-sketch" d={h.d} style={{ stroke: INK, strokeWidth: h.w, strokeOpacity: h.o, fill: 'none' }} />
                  ))}
                </svg>
              </span>
            </span>
          ))}
        </>
      )}
      {!narrow && (
        <>
          <svg ref={dropRef} className="star-drop" style={{ visibility: 'hidden' }}>
            <path ref={dropTrailRef} className="star-drop-trail" />
            <g ref={dropStepsRef} className="star-drop-steps" />
            <path ref={dropBallRef} className="star-drop-ball" d={PATHS[0]} />
          </svg>
          <div ref={dropLabelRef} className="star-drop-label" hidden />
        </>
      )}
    </div>
    {/* Outside .star-trail, which ignores clicks and is hidden from screen readers. */}
    {!narrow && (
      <div className="drop-star">
        <button type="button" className="drop-star-button" onClick={dropForMe}>
          <svg className="drop-star-icon" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[0]} /></svg>
          drop a star anywhere
        </button>
      </div>
    )}
    </>
  );
}
