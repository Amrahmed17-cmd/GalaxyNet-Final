// Checks that the Node.js pipeline (sharp resize + ONNX Runtime) reproduces the Python evaluation.
//  1. The 48 gallery samples: Node predictions vs the Python predictions stored in metrics.json.
//  2. Accuracy on the first N raw test images vs the notebook test accuracy.
// Usage: npm run parity -w server  [-- 1000]
import fs from 'node:fs';
import path from 'node:path';
import { classify, loadModels, MODEL_KEYS } from '../src/inference.js';

const WEBAPP = path.resolve(import.meta.dirname, '..', '..');
const ROOT = path.resolve(WEBAPP, '..');
const metrics = JSON.parse(fs.readFileSync(path.join(WEBAPP, 'data', 'metrics.json'), 'utf8'));
const N = Number(process.argv[2]) || 600;

await loadModels();

console.log(`Gallery samples (${metrics.samples.length}): Node vs Python predictions`);
for (const key of MODEL_KEYS) {
  let same = 0;
  for (const s of metrics.samples) {
    const buf = fs.readFileSync(path.join(WEBAPP, 'client', 'public', s.file));
    const r = await classify(key, buf, { explain: false });
    if (r.prediction.index === s[`${key}_pred`]) same++;
  }
  console.log(`  ${key.padEnd(12)} agreement ${same}/${metrics.samples.length}`);
}

const rows = fs.readFileSync(path.join(ROOT, 'data', 'test', 'test.csv'), 'utf8').trim().split(/\r?\n/).slice(1, N + 1);
console.log(`\nFirst ${rows.length} raw test images: accuracy through the Node pipeline`);
for (const key of MODEL_KEYS) {
  let correct = 0;
  let ms = 0;
  for (const row of rows) {
    const [name, label] = row.split(',');
    const buf = fs.readFileSync(path.join(ROOT, 'data', 'test', 'images', name));
    const r = await classify(key, buf, { explain: false });
    ms += r.timing_ms.inference;
    if (r.prediction.index === Number(label)) correct++;
  }
  console.log(`  ${key.padEnd(12)} accuracy ${(correct / rows.length * 100).toFixed(2)}%  (full test set: ${(metrics.models[key].test.accuracy * 100).toFixed(2)}%)  mean inference ${(ms / rows.length).toFixed(2)} ms`);
}
