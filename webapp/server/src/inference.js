// Runs the exported GalaxyNet models (ONNX) on uploaded images.
// Preprocessing mirrors the notebooks: RGB -> bilinear resize to the model's input size
// -> ToTensor (0..1) -> Normalize(mean, std), laid out as NCHW float32.

import fs from 'node:fs';
import path from 'node:path';
import ort from 'onnxruntime-node';
import sharp from 'sharp';
import { decode, framingStats, measure, normalise, plan, render } from './framing.js';

const MODELS_DIR = path.resolve(import.meta.dirname, '..', 'models');

const meta = JSON.parse(fs.readFileSync(path.join(MODELS_DIR, 'model_meta.json'), 'utf8'));
export const CLASS_NAMES = meta.class_names;
export const MODEL_KEYS = Object.keys(meta.models);

const sessions = {};

export async function loadModels() {
  for (const [key, spec] of Object.entries(meta.models)) {
    sessions[key] = await ort.InferenceSession.create(path.join(MODELS_DIR, spec.file), {
      executionProviders: ['cpu'],
      graphOptimizationLevel: 'all',
      // The CNN produces denormal floats that make x86 CPUs ~30x slower; flushing them to zero
      // leaves predictions identical (checked against the full test set).
      extra: { session: { set_denormal_as_zero: '1' } },
    });
    // Warm-up: the first run allocates buffers and picks kernels, so do it before the first visitor.
    const s = spec.image_size;
    const session = sessions[key];
    const feeds = { [session.inputNames[0]]: new ort.Tensor('float32', new Float32Array(3 * s * s), [1, 3, s, s]) };
    await session.run(feeds);
    await session.run(feeds);
    // and once at the attention map's batch size (7x7 occlusion grid)
    await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', new Float32Array(49 * 3 * s * s), [49, 3, s, s]) });
  }
  return Object.keys(sessions);
}

export function modelInfo(key) {
  return meta.models[key];
}

function toTensorData(rgb, size, mean, std) {
  const plane = size * size;
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    for (let c = 0; c < 3; c++) {
      out[c * plane + i] = (rgb[i * 3 + c] / 255 - mean[c]) / std[c];
    }
  }
  return out;
}

function softmax(logits) {
  const max = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((v) => v / sum);
}

async function runBatch(key, data, batch, size) {
  const tensor = new ort.Tensor('float32', data, [batch, 3, size, size]);
  const result = await sessions[key].run({ input: tensor });
  const logits = result.logits.data;
  const n = CLASS_NAMES.length;
  const rows = [];
  for (let b = 0; b < batch; b++) rows.push(softmax(Array.from(logits.slice(b * n, (b + 1) * n))));
  return rows;
}

/**
 * Occlusion sensitivity: slide a grey (mean-valued) patch over a GRID x GRID lattice and record how
 * much the predicted class probability drops. High values = regions the model relies on.
 */
async function occlusionMap(key, base, size, target, baseProb) {
  const GRID = 7;
  const patch = Math.round(size * 0.28);
  const plane = size * size;
  const batch = GRID * GRID;
  const data = new Float32Array(batch * 3 * plane);
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const b = gy * GRID + gx;
      const offset = b * 3 * plane;
      data.set(base, offset);
      const x0 = Math.round((gx * (size - patch)) / (GRID - 1));
      const y0 = Math.round((gy * (size - patch)) / (GRID - 1));
      for (let c = 0; c < 3; c++) {
        for (let y = y0; y < y0 + patch; y++) {
          data.fill(0, offset + c * plane + y * size + x0, offset + c * plane + y * size + x0 + patch);
        }
      }
    }
  }
  const rows = await runBatch(key, data, batch, size);
  const drops = rows.map((p) => Math.max(0, baseProb - p[target]));
  const max = Math.max(...drops, 1e-6);
  return { grid: GRID, patch_frac: patch / size, values: drops.map((d) => d / max), max_drop: max };
}

/** Rotations and mirror images of a CHW tensor (galaxy classes do not depend on orientation). */
function dihedral(input, size, k) {
  if (k === 0) return input;
  const plane = size * size;
  const out = new Float32Array(input.length);
  const rot = k % 4;
  const flip = k >= 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sx = flip ? size - 1 - x : x;
      let sy = y;
      for (let r = 0; r < rot; r++) {
        const t = sx;
        sx = sy;
        sy = size - 1 - t;
      }
      const src = sy * size + sx;
      const dst = y * size + x;
      for (let c = 0; c < 3; c++) out[c * plane + dst] = input[c * plane + src];
    }
  }
  return out;
}

/**
 * Everything about an upload that does not depend on the model: decoded pixels, where the galaxy
 * is and how big, and how it will be framed. Done once per upload, shared by both models.
 */
export async function prepare(buffer, { framing = 'auto' } = {}) {
  const t0 = performance.now();
  const img = await decode(buffer);
  const m = await measure(img);
  let p = plan(img, m);
  if (framing === 'off') {
    const short = Math.min(img.width, img.height);
    p = { mode: 'survey', reason: 'disabled', left: (img.width - short) / 2, top: (img.height - short) / 2, side: short };
  }
  let seed = 2166136261;
  for (let i = 0; i < img.data.length; i += 997) seed = Math.imul(seed ^ img.data[i], 16777619);
  return { img, m, plan: p, seed: seed >>> 0, ms: performance.now() - t0 };
}

export function describeFraming(prep) {
  const { m, plan: p, img } = prep;
  const s = framingStats();
  return {
    mode: p.mode,
    reason: p.reason,
    zoom: p.zoom ?? 1,
    galaxy_found: m.found,
    galaxy_radius: m.found ? m.r90 : null, // R90 as a fraction of the shorter side
    survey_radius: s ? { median: s.r90.median, lo: s.r90.lo, hi: s.r90.hi, p05: s.r90.p05, p95: s.r90.p95 } : null,
    survey_sky: p.survey_sky ?? true, // false = no telescope-like sky (black / very clean background)
    centre: m.found ? [m.cx, m.cy] : null,
    offset: m.found ? m.offset : null,
    touches_edge: m.touches_edge ?? false,
    sky_level: m.sky / 255,
    sky_noise: m.noise / 255,
    crop: { left: p.left / img.width, top: p.top / img.height, width: p.side / img.width, height: p.side / img.height },
    decode_ms: +prep.ms.toFixed(1),
  };
}

export async function classifyPrepared(key, prep, { explain = true, tta = true, fill = 'sky', photo = true, view = false } = {}) {
  const spec = meta.models[key];
  if (!spec || !sessions[key]) throw new Error(`Unknown model "${key}"`);
  const size = spec.image_size;

  const t0 = performance.now();
  let rgb = await render(prep.img, prep.plan, size, { fill, m: prep.m });
  let photometry = null;
  // brightness / sky matching only for pictures that were not survey cutouts to begin with
  if (photo && prep.plan.mode === 'reframed') {
    const res = normalise(rgb, size, { seed: prep.seed });
    rgb = res.rgb;
    const a = res.applied;
    photometry = {
      gain: +a.gain.toFixed(3),
      sky_shift: a.sky_shift.map((v) => +v.toFixed(1)),
      noise_added: a.noise_added.map((v) => +v.toFixed(2)),
      changed: a.gain !== 1 || a.sky_shift.some((v) => v !== 0) || a.noise_added.some((v) => v > 0),
    };
  }
  const input = toTensorData(rgb, size, spec.mean, spec.std);
  const t1 = performance.now();
  let probs;
  if (tta) {
    const plane = 3 * size * size;
    const batch = new Float32Array(8 * plane);
    for (let k = 0; k < 8; k++) batch.set(dihedral(input, size, k), k * plane);
    const rows = await runBatch(key, batch, 8, size);
    probs = rows[0].map((_, c) => rows.reduce((acc, r) => acc + r[c], 0) / rows.length);
  } else {
    [probs] = await runBatch(key, input, 1, size);
  }
  const t2 = performance.now();

  const ranked = probs.map((p, i) => ({ index: i, name: CLASS_NAMES[i], probability: p }))
    .sort((a, b) => b.probability - a.probability);
  const top = ranked[0];
  const entropy = -probs.reduce((s, p) => s + (p > 0 ? p * Math.log(p) : 0), 0) / Math.log(probs.length);

  let attention = null;
  if (explain) {
    const t3 = performance.now();
    const [single] = tta ? await runBatch(key, input, 1, size) : [probs];
    attention = await occlusionMap(key, input, size, top.index, single[top.index]);
    attention.ms = +(performance.now() - t3).toFixed(1);
  }

  let modelView = null;
  if (view) {
    const png = await sharp(rgb, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
    modelView = `data:image/png;base64,${png.toString('base64')}`;
  }

  return {
    model: key,
    label: spec.label,
    input_size: size,
    prediction: top,
    probabilities: probs,
    ranked,
    margin: ranked[0].probability - ranked[1].probability,
    entropy,
    tta,
    photometry,
    timing_ms: { preprocess: +(t1 - t0).toFixed(1), inference: +(t2 - t1).toFixed(1) },
    attention,
    model_view: modelView,
  };
}

/** One-call version (used by the parity check). Defaults reproduce the notebooks' evaluation. */
export async function classify(key, buffer, { explain = false, framing = 'off', tta = false, photo = false } = {}) {
  const prep = await prepare(buffer, { framing });
  return classifyPrepared(key, prep, { explain, tta, photo });
}

export async function imageStats(buffer) {
  const img = sharp(buffer, { failOn: 'none' });
  const m = await img.metadata();
  const stats = await img.stats();
  const [r, g, b] = stats.channels;
  return {
    width: m.width,
    height: m.height,
    format: m.format,
    bytes: buffer.length,
    channels: m.channels,
    mean_rgb: [r?.mean ?? 0, g?.mean ?? 0, b?.mean ?? 0].map((v) => +v.toFixed(1)),
    brightness: +(((r?.mean ?? 0) + (g?.mean ?? 0) + (b?.mean ?? 0)) / 3 / 255).toFixed(3),
    sharpness: +stats.sharpness.toFixed(2),
  };
}
