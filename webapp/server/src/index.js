import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import multer from 'multer';
import { CLASS_NAMES, MODEL_KEYS, classifyPrepared, describeFraming, imageStats, loadModels, prepare } from './inference.js';

// API_PORT (not PORT): dev launchers often set PORT for the web server, which would collide.
const PORT = Number(process.env.API_PORT) || 8787;
const WEBAPP = path.resolve(import.meta.dirname, '..', '..');
const METRICS_PATH = path.join(WEBAPP, 'data', 'metrics.json');
const CLIENT_DIST = path.join(WEBAPP, 'client', 'dist');

const metrics = JSON.parse(fs.readFileSync(METRICS_PATH, 'utf8'));
// average each prediction over the 8 rotations / mirror images of the input
const TTA = process.env.GALAXYNET_TTA !== '0';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});

const app = express();
app.use(cors());
app.disable('x-powered-by');

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, models: MODEL_KEYS });
});

app.get('/api/metrics', (_req, res) => res.json(metrics));

function reliability(modelKey, classIndex) {
  const pc = metrics.models[modelKey]?.test?.per_class?.[classIndex];
  if (!pc) return null;
  return { precision: pc.precision, recall: pc.recall, f1: pc.f1, auc: pc.auc, support: pc.support };
}

app.post('/api/predict', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Send an image file in the "image" field.' });

    const requested = String(req.body.model || 'cnn');
    const keys = requested === 'both' ? MODEL_KEYS : [requested];
    if (!keys.every((k) => MODEL_KEYS.includes(k))) {
      return res.status(400).json({ error: `model must be one of: ${[...MODEL_KEYS, 'both'].join(', ')}` });
    }
    const explain = req.body.explain !== 'false';
    // survey matching (framing + photometry) is on unless the client asks for the raw centre crop
    const match = req.body.match !== 'false';

    const buffer = req.file.buffer;
    const [stats, prep] = await Promise.all([imageStats(buffer), prepare(buffer, { framing: match ? 'auto' : 'off' })]);
    const results = await Promise.all(
      keys.map((k) => classifyPrepared(k, prep, { explain, photo: match, tta: TTA, view: true })),
    );

    for (const r of results) {
      r.reliability = reliability(r.model, r.prediction.index);
      r.test_accuracy = metrics.models[r.model].test.accuracy;
    }

    let consensus = null;
    if (results.length > 1) {
      const avg = CLASS_NAMES.map((_, i) => results.reduce((s, r) => s + r.probabilities[i], 0) / results.length);
      const best = avg.indexOf(Math.max(...avg));
      consensus = {
        agree: results.every((r) => r.prediction.index === results[0].prediction.index),
        ensemble: { index: best, name: CLASS_NAMES[best], probability: avg[best] },
        probabilities: avg,
      };
    }

    res.json({
      file: { name: req.file.originalname, ...stats },
      survey_match: match,
      framing: describeFraming(prep),
      results,
      consensus,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Inference failed' });
  }
});

// Production: serve the built React app from the same origin.
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
}

app.use((err, _req, res, _next) => {
  res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: err.message });
});

const loaded = await loadModels();
app.listen(PORT, () => {
  console.log(`GalaxyNet API ready on http://localhost:${PORT}  (models: ${loaded.join(', ')})`);
});
