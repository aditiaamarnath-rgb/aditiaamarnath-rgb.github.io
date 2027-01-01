// Maths and drawing for the home page contour map. No React in here.
// Every star is a dip in the map; its size sets how deep the dip is, so also how steep.

// Approved star layout, in 1440x900 space: [x, y, size in px].
export const STARS = [
  [120, 185, 22], [300, 262, 43], [470, 165, 17], [612, 300, 29], [175, 410, 15], [84, 570, 36],
  [335, 470, 24], [505, 535, 46], [668, 455, 14], [235, 668, 22], [405, 700, 15], [655, 690, 29],
  [845, 705, 19], [965, 790, 40], [1115, 668, 22], [1262, 752, 31], [1392, 640, 15], [1385, 838, 21],
  [800, 850, 15], [1165, 862, 14], [862, 150, 22], [1040, 135, 14], [1206, 172, 36], [1382, 140, 19],
  [1408, 340, 17], [705, 170, 12],
];
// Hidden stars just past the edges, so lines cross the edge instead of following it. Never drawn.
const OFFSTAGE = [
  [-75, 70, 40], [-60, 330, 32], [-85, 770, 44], [225, -65, 38], [575, -75, 42], [905, -60, 32],
  [1290, -80, 42], [1515, 40, 36], [1505, 480, 44], [1525, 745, 36], [1235, 975, 42], [905, 970, 34],
  [565, 965, 44], [205, 975, 38],
];

const BASE_W = 1440, BASE_H = 900, MAX_SIZE = 46;
const GRID = 12;        // px between samples
const PAD = 36;         // px drawn past every edge
const STEP = 0.04;      // height between two lines: smaller = more lines
const LOW = -1.62, HIGH = -0.06; // colour range
const LINE = { width: 0.9, alpha: 0.22 };
const INDEX_LINE = { width: 1.3, alpha: 0.34, every: 5 };

const COLD = [38, 92, 116], MID = [104, 114, 52], WARM = [168, 92, 98]; // petrol, olive, rose
const mix = (p, q, t) => p.map((v, i) => Math.round(v + (q[i] - v) * t));
const tone = (level) => {
  const t = Math.max(0, Math.min(1, (level - LOW) / (HIGH - LOW)));
  return `rgb(${(t < 0.5 ? mix(COLD, MID, t * 2) : mix(MID, WARM, t * 2 - 1)).join(',')})`;
};

// How much wider the dips get on a hero bigger or smaller than the design.
const spreadFor = (W, H) => Math.max(0.8, Math.min(1.6, Math.sqrt((W * H) / (BASE_W * BASE_H))));

// stars: [{ x, y, size }] in hero px. Order is kept, so offsets[i] belongs to stars[i].
export function makeWells(stars, W, H) {
  const k = spreadFor(W, H);
  const place = (v, base, real) => (v < 0 ? v : v > base ? real + (v - base) : (v / base) * real);
  const hidden = OFFSTAGE.map(([x, y, size]) => ({ x: place(x, BASE_W, W), y: place(y, BASE_H, H), size }));
  return [...stars, ...hidden].map(({ x, y, size }) => ({
    x, y,
    a: Math.pow(size / MAX_SIZE, 1.45),  // depth: this is what makes big stars steep
    r: (34 + size * 1.2) * k,
    wide: 0.16 * (size / MAX_SIZE),      // gentle long-range pull
    wideR: 190 * k,
  }));
}

const ZERO = [0, 0];

// Height of the map at one point.
export function heightAt(x, y, wells, offsets) {
  let f = 0;
  for (let i = 0; i < wells.length; i++) {
    const w = wells[i], o = offsets[i] || ZERO;
    const dx = x - w.x - o[0], dy = y - w.y - o[1], d = dx * dx + dy * dy;
    f -= w.a * Math.exp(-d / (2 * w.r * w.r)) + w.wide * Math.exp(-d / (2 * w.wideR * w.wideR));
  }
  return f;
}

// One gradient descent step. Returns null once the star has settled.
export function descend([x, y], wells, offsets, W, H) {
  const k = spreadFor(W, H);
  const gx = (heightAt(x + 1, y, wells, offsets) - heightAt(x - 1, y, wells, offsets)) / 2;
  const gy = (heightAt(x, y + 1, wells, offsets) - heightAt(x, y - 1, wells, offsets)) / 2;
  const rate = Math.min(6500 * k * k, 26 / (Math.hypot(gx, gy) || 1e-9)); // learning rate, capped at 26px a step
  const nx = Math.max(12, Math.min(W - 12, x - gx * rate));
  const ny = Math.max(12, Math.min(H - 12, y - gy * rate));
  return Math.hypot(nx - x, ny - y) < 0.7 ? null : [nx, ny];
}

// Draws the whole map. ctx must already be scaled for devicePixelRatio.
// fades: [{ x, y, rx, ry, strength }] are soft ellipses where lines are thinned out behind text.
export function drawMap(ctx, W, H, wells, offsets, fades = []) {
  const cols = Math.ceil((W + 2 * PAD) / GRID) + 1, rows = Math.ceil((H + 2 * PAD) / GRID) + 1;
  const v = new Float32Array(cols * rows), ex = new Float32Array(cols), ey = new Float32Array(rows);
  const add = (cx, cy, amp, r) => {
    for (let i = 0; i < cols; i++) ex[i] = Math.exp(-((i * GRID - PAD - cx) ** 2) / (2 * r * r));
    for (let j = 0; j < rows; j++) ey[j] = amp * Math.exp(-((j * GRID - PAD - cy) ** 2) / (2 * r * r));
    for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < cols; i++, k++) v[k] -= ex[i] * ey[j];
  };
  wells.forEach((w, i) => {
    const o = offsets[i] || ZERO;
    add(w.x + o[0], w.y + o[1], w.a, w.r);
    add(w.x + o[0], w.y + o[1], w.wide, w.wideR);
  });
  let min = 0;
  for (let k = 0; k < v.length; k++) if (v[k] < min) min = v[k];

  // A slight wobble so the lines look drawn by hand.
  const wx = (x, y) => x + 1.8 * Math.sin(y / 17) + 1.2 * Math.sin(x / 23);
  const wy = (x, y) => y + 1.8 * Math.sin(x / 19) + 1.2 * Math.sin(y / 29);

  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = 'round';
  // Start from the real lowest point, so a dip never turns into a blank hole.
  for (let n = Math.ceil(min / STEP); n * STEP <= HIGH; n++) {
    const level = n * STEP + 0.0001;
    const style = n % INDEX_LINE.every === 0 ? INDEX_LINE : LINE;
    ctx.beginPath();
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const k = j * cols + i;
      const a = v[k] - level, b = v[k + 1] - level, c = v[k + cols + 1] - level, d = v[k + cols] - level;
      const A = a < 0, B = b < 0, C = c < 0, D = d < 0;
      if (A === B && B === C && C === D) continue;
      const x = i * GRID - PAD, y = j * GRID - PAD;
      let open = false;
      const point = (px, py) => { if (open) ctx.lineTo(wx(px, py), wy(px, py)); else ctx.moveTo(wx(px, py), wy(px, py)); open = !open; };
      if (A !== B) point(x + (GRID * a) / (a - b), y);
      if (B !== C) point(x + GRID, y + (GRID * b) / (b - c));
      if (C !== D) point(x + (GRID * d) / (d - c), y + GRID);
      if (D !== A) point(x, y + (GRID * a) / (a - d));
    }
    ctx.strokeStyle = tone(level);
    ctx.lineWidth = style.width;
    ctx.globalAlpha = style.alpha;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Thin the lines out behind text. This only erases lines; it never tints the background.
  ctx.globalCompositeOperation = 'destination-out';
  fades.forEach(({ x, y, rx, ry, strength }) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(0.55, `rgba(0,0,0,${strength})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  });
  ctx.globalCompositeOperation = 'source-over';
}
