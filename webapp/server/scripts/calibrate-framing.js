// Measures how galaxies are framed in the training images and writes server/models/framing.json.
// The server uses it to recognise survey-like uploads and to re-frame everything else to match.
// Usage: npm run calibrate -w server  [-- 4000]
import fs from 'node:fs';
import path from 'node:path';
import { decode, measure, photometry, plan, render } from '../src/framing.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const OUT = path.resolve(import.meta.dirname, '..', 'models', 'framing.json');
const N = Number(process.argv[2]) || 4000;
const SIZES = [160, 224];

const csv = fs.readFileSync(path.join(ROOT, 'data', 'train', 'train.csv'), 'utf8').trim().split(/\r?\n/);
const header = csv[0].split(',');
const col = header.indexOf('image');
const names = csv.slice(1).map((l) => l.split(',')[col]);
// evenly spaced over the whole training set
const step = Math.max(1, Math.floor(names.length / N));
const picked = names.filter((_, i) => i % step === 0).slice(0, N);

const rows = [];
let missed = 0;
const t0 = performance.now();
for (const name of picked) {
  const img = await decode(fs.readFileSync(path.join(ROOT, 'data', 'train', 'images', name)));
  const m = await measure(img);
  if (!m.found) {
    missed++;
    continue;
  }
  // what the models actually receive (plain centre crop), at both input sizes
  const centre = { mode: 'survey', left: 0, top: 0, side: Math.min(img.width, img.height) };
  centre.left = (img.width - centre.side) / 2;
  centre.top = (img.height - centre.side) / 2;
  m.ph = {};
  for (const size of SIZES) m.ph[size] = photometry(await render(img, centre, size), size);
  rows.push(m);
}
const q = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.round(p * (s.length - 1)))];
};
const r90 = rows.map((m) => m.r90);
const offset = rows.map((m) => m.offset);
const stats = {
  images: rows.length,
  no_galaxy_found: missed,
  r90: { lo: q(r90, 0.01), p05: q(r90, 0.05), median: q(r90, 0.5), p95: q(r90, 0.95), hi: q(r90, 0.99) },
  offset: { median: q(offset, 0.5), hi: q(offset, 0.99) },
  touches_edge: rows.filter((m) => m.touches_edge).length / rows.length,
  sky: { lo: q(rows.map((m) => m.sky), 0.01), median: q(rows.map((m) => m.sky), 0.5), hi: q(rows.map((m) => m.sky), 0.99) },
  noise: { lo: q(rows.map((m) => m.noise), 0.01), median: q(rows.map((m) => m.noise), 0.5), hi: q(rows.map((m) => m.noise), 0.99) },
  sky_rgb: [0, 1, 2].map((c) => q(rows.map((m) => m.skyRgb[c]), 0.5)),
  // R90 / isophotal radius, to size galaxies that run off the edge of a picture
  r90_per_riso: q(rows.filter((m) => m.riso > 0).map((m) => m.r90 / m.riso), 0.5),
  photometry: {},
};
const range = (arr) => ({ lo: q(arr, 0.01), median: q(arr, 0.5), hi: q(arr, 0.99) });
for (const size of SIZES) {
  const ph = rows.map((m) => m.ph[size]);
  stats.photometry[size] = {
    sky: [0, 1, 2].map((c) => range(ph.map((p) => p.sky[c]))),
    noise: [0, 1, 2].map((c) => range(ph.map((p) => p.noise[c]))),
    core: range(ph.map((p) => p.core)),
    skyL: q(ph.map((p) => p.skyL), 0.5),
  };
}
fs.writeFileSync(OUT, JSON.stringify(stats, null, 2));
console.log(JSON.stringify(stats, null, 2));
console.log(`${rows.length} images in ${((performance.now() - t0) / 1000).toFixed(1)} s -> ${OUT}`);
