// Survey framing: make any galaxy picture look like a Galaxy Zoo 2 cutout before the models see it.
//
// The models only ever saw SDSS cutouts: 424x424 px, the galaxy centred and scaled so that most of its
// light falls inside a small disc in the middle, on a dark, noisy sky. A close-up photo, a press-release
// picture or a wide field breaks that framing, and the models then misread it (a spiral that fills the
// frame looks like an irregular or a merger). No retraining is needed to fix this: we find the galaxy,
// measure how much of the frame its light fills, and re-crop (or pad) the picture so the galaxy has the
// size and position the models were trained on. Survey-like images are left exactly as they are.

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const STATS_FILE = path.resolve(import.meta.dirname, '..', 'models', 'framing.json');
const WORK = 256; // analysis resolution (longest side)
const MAX_SIDE = 2048; // uploads are reduced to this before anything else; the models use <= 224 px

let stats = fs.existsSync(STATS_FILE) ? JSON.parse(fs.readFileSync(STATS_FILE, 'utf8')) : null;
export const framingStats = () => stats;
export function setFramingStats(s) {
  stats = s;
}

/** Decode, orient, drop alpha (onto black), sRGB; at most MAX_SIDE px. Returns raw RGB. */
export async function decode(buffer) {
  const { data, info } = await sharp(buffer, { failOn: 'none' })
    .rotate()
    .flatten({ background: '#000000' })
    .toColourspace('srgb')
    .resize(MAX_SIDE, MAX_SIDE, { fit: 'inside', withoutEnlargement: true, kernel: 'linear', fastShrinkOnLoad: false })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function percentile(sorted, q) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))));
  return sorted[i];
}

function boxBlur(src, w, h) {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (xx >= 0 && xx < w) {
          s += src[y * w + xx];
          n++;
        }
      }
      tmp[y * w + x] = s / n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy >= 0 && yy < h) {
          s += tmp[yy * w + x];
          n++;
        }
      }
      out[y * w + x] = s / n;
    }
  }
  return out;
}

/**
 * Find the galaxy. Works on a small copy of the image:
 *  - sky level and noise from the image border (median and MAD of the brightness)
 *  - pixels clearly above the sky form blobs; the galaxy is the blob with the most light,
 *    favouring blobs near the centre (foreground stars and neighbours are smaller or off-centre)
 *  - its light-weighted centre, and the radius holding 90% of its light (R90)
 * Everything is returned in fractions of the image's shorter side, so it is resolution-free.
 */
export async function measure(img) {
  const { data: small, info } = await sharp(img.data, { raw: { width: img.width, height: img.height, channels: 3 } })
    .resize(WORK, WORK, { fit: 'inside', kernel: 'linear' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const n = w * h;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = 0.299 * small[i * 3] + 0.587 * small[i * 3 + 1] + 0.114 * small[i * 3 + 2];
  const L = boxBlur(lum, w, h);

  // sky: a strip around the border
  const strip = Math.max(2, Math.round(Math.min(w, h) * 0.06));
  const border = [];
  const borderRgb = [[], [], []];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < strip || y < strip || x >= w - strip || y >= h - strip) {
        const i = y * w + x;
        border.push(L[i]);
        for (let c = 0; c < 3; c++) borderRgb[c].push(small[i * 3 + c]);
      }
    }
  }
  border.sort((a, b) => a - b);
  // when a close-up fills the frame, its border is galaxy light, not sky
  const sortedL = Float32Array.from(L).sort();
  const sky = Math.min(percentile(border, 0.5), percentile(sortedL, 0.1));
  const dev = border.map((v) => Math.abs(v - sky)).sort((a, b) => a - b);
  const noise = 1.4826 * percentile(dev, 0.5);
  const skyRgb = borderRgb.map((arr) => percentile(arr.sort((a, b) => a - b), 0.5));

  const peak = percentile(sortedL, 0.998);
  const thr = sky + Math.max(3 * noise, 0.08 * (peak - sky), 2);

  // blobs above the threshold (4-connected)
  const lab = new Int32Array(n).fill(-1);
  const blobs = [];
  const cx0 = w / 2;
  const cy0 = h / 2;
  const scale = Math.min(w, h);
  const stack = new Int32Array(n);
  for (let start = 0; start < n; start++) {
    if (lab[start] !== -1 || L[start] <= thr) continue;
    const id = blobs.length;
    let sp = 0;
    stack[sp++] = start;
    lab[start] = id;
    let flux = 0;
    let sx = 0;
    let sy = 0;
    let count = 0;
    while (sp) {
      const i = stack[--sp];
      const x = i % w;
      const y = (i / w) | 0;
      const f = L[i] - sky;
      flux += f;
      sx += f * x;
      sy += f * y;
      count++;
      if (x > 0 && lab[i - 1] === -1 && L[i - 1] > thr) (lab[i - 1] = id), (stack[sp++] = i - 1);
      if (x < w - 1 && lab[i + 1] === -1 && L[i + 1] > thr) (lab[i + 1] = id), (stack[sp++] = i + 1);
      if (y > 0 && lab[i - w] === -1 && L[i - w] > thr) (lab[i - w] = id), (stack[sp++] = i - w);
      if (y < h - 1 && lab[i + w] === -1 && L[i + w] > thr) (lab[i + w] = id), (stack[sp++] = i + w);
    }
    const bx = sx / flux;
    const by = sy / flux;
    const d = Math.hypot(bx - cx0, by - cy0) / (0.25 * scale);
    blobs.push({ id, flux, count, x: bx, y: by, score: flux / (1 + d * d) });
  }
  if (!blobs.length) return { found: false, sky, noise, skyRgb, peak, width: w, height: h };
  const best = blobs.reduce((a, b) => (b.score > a.score ? b : a));

  // R90 / R50 of the chosen blob's light around its light-weighted centre
  const radial = [];
  for (let i = 0; i < n; i++) {
    if (lab[i] !== best.id) continue;
    const x = i % w;
    const y = (i / w) | 0;
    radial.push([Math.hypot(x - best.x, y - best.y), L[i] - sky]);
  }
  radial.sort((a, b) => a[0] - b[0]);
  let acc = 0;
  let r50 = 0;
  let r90 = 0;
  for (const [r, f] of radial) {
    acc += f;
    if (!r50 && acc >= 0.5 * best.flux) r50 = r;
    if (acc >= 0.9 * best.flux) {
      r90 = r;
      break;
    }
  }
  r90 = Math.max(r90, 1);
  // equivalent radius of the area brighter than 25% of the core: stays inside the frame for close-ups
  let core = 0;
  for (let i = 0; i < n; i++) if (lab[i] === best.id && L[i] > core) core = L[i];
  const isoThr = sky + 0.25 * (core - sky);
  let isoArea = 0;
  for (let i = 0; i < n; i++) if (lab[i] === best.id && L[i] > isoThr) isoArea++;
  const riso = Math.sqrt(isoArea / Math.PI);
  const touchesEdge = radial.length && (best.x - r90 < 1 || best.y - r90 < 1 || best.x + r90 > w - 1 || best.y + r90 > h - 1);

  return {
    found: true,
    width: w,
    height: h,
    sky,
    noise,
    skyRgb,
    peak,
    r90: r90 / scale,
    r50: r50 / scale,
    riso: riso / scale,
    cx: best.x / w,
    cy: best.y / h,
    offset: Math.hypot(best.x - cx0, best.y - cy0) / scale,
    blobs: blobs.length,
    touches_edge: Boolean(touchesEdge),
  };
}

/**
 * Decide how to frame the image. Survey-like images (galaxy size and position inside the range seen
 * in training) keep the plain centre crop the models were evaluated with. Others are re-cropped around
 * the galaxy so its R90 matches the typical training value; the parts of that square that fall outside
 * the picture are filled with sky.
 */
export function plan(img, m) {
  const short = Math.min(img.width, img.height);
  const centre = { mode: 'survey', left: (img.width - short) / 2, top: (img.height - short) / 2, side: short };
  if (!stats || !m.found) return { ...centre, reason: m.found ? 'no-stats' : 'no-galaxy' };
  const { r90 } = stats;
  // A survey cutout has a telescope sky: a faint, noisy background. A picture without one (a black
  // or very clean sky, a processed press image) follows no survey framing, so it is always re-framed.
  const surveySky = !stats.noise || (m.noise >= stats.noise.lo && m.sky <= stats.sky.hi);
  // With a telescope sky, only a galaxy size outside the training range triggers re-framing: offsets
  // and edge contact also happen in real cutouts (bright neighbours) and the models cope with them.
  const inRange = surveySky && m.r90 >= r90.lo && m.r90 <= r90.hi;
  if (inRange) return { ...centre, reason: 'survey-like', survey_sky: true };
  // a galaxy cut off by the frame has its R90 underestimated: use the isophotal radius instead,
  // converted with the typical R90 / R_iso ratio of the training galaxies
  const size = m.touches_edge ? Math.max(m.r90, m.riso * stats.r90_per_riso) : m.r90;
  const side = (size * short) / r90.median; // pixels of the original image per output frame
  const cx = m.cx * img.width;
  const cy = m.cy * img.height;
  return {
    mode: 'reframed',
    survey_sky: surveySky,
    reason:
      m.touches_edge || m.r90 > r90.hi || (!surveySky && size > r90.median)
        ? 'galaxy-too-large'
        : m.r90 < r90.lo || (!surveySky && size < r90.median)
          ? 'galaxy-too-small'
          : 'off-centre',
    left: cx - side / 2,
    top: cy - side / 2,
    side,
    zoom: short / side, // > 1 = zoomed in, < 1 = zoomed out
  };
}

/**
 * Render the planned square to size x size RGB. The survey path is byte-identical to a plain
 * centre crop + bilinear resize (what the parity check validates against Python).
 */
export async function render(img, p, size, { fill = 'sky', m = null } = {}) {
  const raw = { raw: { width: img.width, height: img.height, channels: 3 } };
  if (p.mode === 'survey') {
    const { data } = await sharp(img.data, raw)
      .resize(size, size, { fit: 'cover', position: 'centre', kernel: 'linear', fastShrinkOnLoad: false })
      .raw()
      .toBuffer({ resolveWithObject: true });
    return data;
  }
  // Work on a canvas of at most C px: scale the picture so the planned square maps onto it.
  const C = Math.min(896, Math.max(size, Math.round(p.side)));
  const f = C / p.side;
  const sw = Math.max(1, Math.round(img.width * f));
  const sh = Math.max(1, Math.round(img.height * f));
  const { data: scaled } = await sharp(img.data, raw).resize(sw, sh, { fit: 'fill', kernel: 'linear' }).raw().toBuffer({ resolveWithObject: true });
  const canvas = Buffer.alloc(C * C * 3);
  const skyRgb = fill === 'sky' && m?.skyRgb ? m.skyRgb : [0, 0, 0];
  for (let i = 0; i < C * C; i++) {
    canvas[i * 3] = skyRgb[0];
    canvas[i * 3 + 1] = skyRgb[1];
    canvas[i * 3 + 2] = skyRgb[2];
  }
  const ox = Math.round(-p.left * f);
  const oy = Math.round(-p.top * f);
  for (let y = 0; y < sh; y++) {
    const cy = y + oy;
    if (cy < 0 || cy >= C) continue;
    const x0 = Math.max(0, -ox);
    const x1 = Math.min(sw, C - ox);
    if (x1 <= x0) continue;
    scaled.copy(canvas, (cy * C + x0 + ox) * 3, (y * sw + x0) * 3, (y * sw + x1) * 3);
  }
  const { data } = await sharp(canvas, { raw: { width: C, height: C, channels: 3 } })
    .resize(size, size, { kernel: 'linear', fastShrinkOnLoad: false })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return data;
}

/** Sky level, sky noise (per channel) and core brightness of a size x size RGB image. */
export function photometry(rgb, size) {
  const strip = Math.max(2, Math.round(size * 0.08));
  const border = [[], [], []];
  const n = size * size;
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % size;
    const y = (i / size) | 0;
    lum[i] = 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2];
    if (x < strip || y < strip || x >= size - strip || y >= size - strip) for (let c = 0; c < 3; c++) border[c].push(rgb[i * 3 + c]);
  }
  const sky = [];
  const noise = [];
  for (let c = 0; c < 3; c++) {
    const v = border[c].sort((a, b) => a - b);
    const med = percentile(v, 0.5);
    const dev = v.map((x) => Math.abs(x - med)).sort((a, b) => a - b);
    sky.push(med);
    noise.push(1.4826 * percentile(dev, 0.5));
  }
  const L = boxBlur(lum, size, size);
  const r = Math.max(2, size * 0.07);
  let core = 0;
  for (let y = Math.floor(size / 2 - r); y <= Math.ceil(size / 2 + r); y++) {
    for (let x = Math.floor(size / 2 - r); x <= Math.ceil(size / 2 + r); x++) {
      if (Math.hypot(x - size / 2, y - size / 2) <= r && L[y * size + x] > core) core = L[y * size + x];
    }
  }
  const skyL = 0.299 * sky[0] + 0.587 * sky[1] + 0.114 * sky[2];
  return { sky, noise, core, skyL };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Give the picture the survey's look: core brightness, sky level and sky noise inside the range of
 * the training images. Values already in range are left alone, so survey images are untouched.
 * The added noise is seeded from the image itself: the same upload always gets the same answer.
 */
export function normalise(rgb, size, { seed = 1 } = {}) {
  const S = stats?.photometry?.[size];
  const ph = photometry(rgb, size);
  const applied = { gain: 1, sky_shift: [0, 0, 0], noise_added: [0, 0, 0], before: ph };
  if (!S) return { rgb, applied };
  const coreOut = ph.core < S.core.lo || ph.core > S.core.hi;
  const skyOut = ph.sky.some((v, c) => v < S.sky[c].lo || v > S.sky[c].hi);
  if (coreOut) applied.gain = Math.min(4, Math.max(0.3, (S.core.median - S.skyL) / Math.max(1, ph.core - ph.skyL)));
  const target = skyOut || coreOut ? S.sky.map((s) => s.median) : ph.sky;
  const out = Buffer.from(rgb);
  for (let c = 0; c < 3; c++) {
    applied.sky_shift[c] = target[c] - ph.sky[c];
    const noiseNow = ph.noise[c] * applied.gain;
    if (noiseNow < S.noise[c].lo) applied.noise_added[c] = Math.sqrt(Math.max(0, S.noise[c].median ** 2 - noiseNow ** 2));
  }
  const touched = coreOut || skyOut || applied.noise_added.some((v) => v > 0);
  if (!touched) return { rgb, applied };
  const rand = mulberry32(seed);
  const gauss = () => {
    const u = Math.max(1e-9, rand());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
  };
  const n = size * size;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) {
      let v = target[c] + (rgb[i * 3 + c] - ph.sky[c]) * applied.gain;
      if (applied.noise_added[c]) v += gauss() * applied.noise_added[c];
      out[i * 3 + c] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  return { rgb: out, applied };
}
