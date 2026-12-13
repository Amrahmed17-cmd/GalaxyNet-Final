import { useCallback, useEffect, useRef, useState } from 'react';
import { CLASSES, MODEL_META } from '../../data/classes';
import { bytes, num, pct } from '../../lib/format';
import metrics from '../../lib/metrics';
import { useApp } from '../../lib/store';
import { HBars, RingGauge } from '../charts/Charts';
import { Reveal } from '../ui/Hud';

const MODEL_OPTIONS = [
  { key: 'cnn', label: 'GalaxyCNN', color: MODEL_META.cnn.color },
  { key: 'mobilenetv2', label: 'MobileNetV2', color: MODEL_META.mobilenetv2.color },
  { key: 'both', label: 'Both' },
];
const MAX_BYTES = 15 * 1024 * 1024;

/* ------------------------------------------------------------ attention overlay */

function heat(v) {
  // transparent -> violet -> orange -> pale yellow, for an overlay on the galaxy photo
  const stops = [
    [0, [40, 0, 80, 0]],
    [0.35, [120, 40, 200, 110]],
    [0.65, [255, 110, 60, 175]],
    [1, [255, 240, 170, 215]],
  ];
  for (let i = 1; i < stops.length; i++) {
    if (v <= stops[i][0]) {
      const [p0, c0] = stops[i - 1];
      const [p1, c1] = stops[i];
      const t = (v - p0) / (p1 - p0);
      return c0.map((c, k) => Math.round(c + (c1[k] - c) * t));
    }
  }
  return stops.at(-1)[1];
}

function AttentionCanvas({ attention }) {
  const ref = useRef();
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !attention) return;
    const { grid, values, patch_frac: patch = 0.28 } = attention;
    const small = document.createElement('canvas');
    small.width = small.height = grid;
    const sctx = small.getContext('2d');
    const img = sctx.createImageData(grid, grid);
    values.forEach((v, i) => img.data.set(heat(v), i * 4));
    sctx.putImageData(img, 0, 0);
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // each grid value belongs to a patch centre; patch centres span [patch/2, 1 - patch/2] of the image,
    // so stretch the grid so that every cell centre lands on its patch centre
    const W = canvas.width;
    const step = ((1 - patch) / (grid - 1)) * W;
    const offset = (patch / 2) * W - step / 2;
    ctx.drawImage(small, offset, offset, step * grid, step * grid);
  }, [attention]);
  return <canvas ref={ref} width={256} height={256} className="attention-canvas" />;
}

/* ------------------------------------------------------------ verdict */

function Verdict({ r }) {
  const meta = MODEL_META[r.model];
  const cls = CLASSES[r.prediction.index];
  const rel = r.reliability;
  return (
    <div className="verdict" style={{ '--accent': cls.accent }}>
      <div className="verdict-head">
        <span className="swatch" style={{ '--c': meta.color }} />
        <span className="verdict-model">{meta.name} verdict</span>
      </div>
      <div className="verdict-main">
        <RingGauge value={r.prediction.probability} color={meta.color} size={118} stroke={9} label="Confidence" sub="confidence" />
        <div>
          <div className="verdict-class">{cls.name}</div>
          <div className="verdict-code">
            {cls.code} · class {cls.id}
          </div>
          <div className="verdict-badges">
            {r.prediction.probability < 0.5 && <span className="badge badge-warn">⚠ Low confidence</span>}
          </div>
        </div>
      </div>
      {rel && (
        <p className="verdict-reliability">
          On the test set, when {meta.name} says <b>{cls.name}</b> it is right <b>{pct(rel.precision, 0)}</b> of the time, and it finds{' '}
          <b>{pct(rel.recall, 0)}</b> of all {cls.name.toLowerCase()} galaxies ({rel.support.toLocaleString('en-US')} tested).
        </p>
      )}
      <div className="verdict-stats">
        <div>
          <span>Runner-up</span>
          <b>
            {r.ranked[1].name} · {pct(r.ranked[1].probability)}
          </b>
        </div>
        <div>
          <span>Margin</span>
          <b>{pct(r.margin)}</b>
        </div>
        <div>
          <span>Uncertainty</span>
          <b title="Normalised entropy of the probabilities: 0 = certain, 100% = uniform guess">{pct(r.entropy, 0)}</b>
        </div>
        <div>
          <span>Inference</span>
          <b>
            {r.timing_ms.inference} ms · {r.input_size}px
          </b>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ test case */

const fracPct = (v) => `${Math.round(v * 100)}%`;

function framingSummary(result) {
  const f = result.framing;
  if (!result.survey_match) {
    return { title: 'Raw centre crop', text: 'Survey matching is off: the models see a plain square crop of your picture, resized to their input.' };
  }
  if (!f.galaxy_found) {
    return { title: 'No clear galaxy found', text: 'Nothing stands out from the background, so the models see a plain centre crop.' };
  }
  const size = `90% of its light lies within ${fracPct(f.galaxy_radius)} of the frame (survey cutouts: about ${fracPct(f.survey_radius.median)})`;
  if (f.mode === 'survey') {
    return { title: 'Framed like a survey cutout', text: `The galaxy already sits the way the models were trained to see it: ${size}. Used as it is.` };
  }
  const z = f.zoom >= 1 ? `Zoomed in ${num(f.zoom, 1)}×` : `Zoomed out ${num(1 / f.zoom, 1)}×`;
  if (!f.survey_sky) {
    const title = f.zoom < 0.87 ? 'Close-up' : f.zoom > 1.15 ? 'Wide field' : 'Processed picture';
    return {
      title,
      text: `Its background is cleaner than any telescope exposure, so it is not framed like the survey cutouts. Re-framed around the galaxy: 90% of its light lay within ${fracPct(
        f.galaxy_radius,
      )} of the frame, now about ${fracPct(f.survey_radius.median)} as in the survey (${z.toLowerCase()}).`,
    };
  }
  if (f.reason === 'galaxy-too-large') {
    return {
      title: 'Close-up',
      text: `The galaxy fills too much of the frame: ${size}. ${z} around its centre, with sky filled in around it${
        f.touches_edge ? '. It runs off the edge of the picture, so its full size was estimated from its bright inner part' : ''
      }.`,
    };
  }
  if (f.reason === 'galaxy-too-small') return { title: 'Wide field', text: `The galaxy is small in a wide frame: ${size}. ${z} on it.` };
  return { title: 'Off-centre galaxy', text: `The galaxy is away from the middle of the picture. Re-centred on it (${z.toLowerCase()}).` };
}

function photometrySummary(result) {
  if (!result.survey_match) return null;
  const p = result.results[0]?.photometry;
  if (!p) return result.framing.mode === 'survey' ? 'Brightness and sky noise already look like a survey image: nothing changed.' : null;
  if (!p.changed) return 'Brightness and sky already look like a survey image.';
  const parts = [];
  if (p.gain !== 1) parts.push(`brightness ×${num(p.gain, 2)} to the survey's typical core brightness`);
  if (p.noise_added.some((v) => v > 0)) parts.push('sky noise added, as in a real telescope exposure');
  if (!parts.length) parts.push('sky level matched to the survey');
  const t = parts.join('; ');
  return t.charAt(0).toUpperCase() + t.slice(1) + '.';
}

/** Where this galaxy's size sits against the range of the training cutouts. */
function SizeScale({ framing }) {
  const s = framing.survey_radius;
  if (!framing.galaxy_found || !s) return null;
  const MAX = 0.6;
  const x = (v) => `${(Math.min(v, MAX) / MAX) * 100}%`;
  return (
    <div className="size-scale" role="img" aria-label={`Galaxy size ${fracPct(framing.galaxy_radius)} of the frame; most training cutouts ${fracPct(s.p05)} to ${fracPct(s.p95)}`}>
      <div className="ss-track">
        <span className="ss-band" style={{ left: x(s.p05), width: `calc(${x(s.p95)} - ${x(s.p05)})` }} />
        <span className="ss-median" style={{ left: x(s.median) }} />
        <span className="ss-dot" style={{ left: x(framing.galaxy_radius) }} />
      </div>
      <div className="ss-legend">
        <span>
          <i className="ss-key-dot" /> This image {fracPct(framing.galaxy_radius)}
          {framing.galaxy_radius > MAX ? '+' : ''}
        </span>
        <span>
          <i className="ss-key-band" /> Most training cutouts {fracPct(s.p05)}–{fracPct(s.p95)}
        </span>
      </div>
    </div>
  );
}

function CaseCard({ result }) {
  const fr = framingSummary(result);
  const ph = photometrySummary(result);
  return (
    <div className="case-card">
      <div className="case-title">{fr.title}</div>
      <p className="case-text">{fr.text}</p>
      {ph && <p className="case-text">{ph}</p>}
      {result.survey_match && (
        <>
          <div className="control-label case-sub">Galaxy size · radius holding 90% of its light</div>
          <SizeScale framing={result.framing} />
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ main */

export default function Observatory() {
  const setSpecimenClass = useApp((s) => s.setSpecimenClass);
  const activeSection = useApp((s) => s.activeSection);
  const [model, setModel] = useState('both');
  const [explain, setExplain] = useState(true);
  const [match, setMatch] = useState(true);
  const [input, setInput] = useState(null); // { blob, name, url, sample }
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [view, setView] = useState('attention');
  const [attnModel, setAttnModel] = useState('cnn');
  const [filter, setFilter] = useState('all');
  const [dragging, setDragging] = useState(false);
  const reqId = useRef(0);
  const inputRef = useRef(null);
  const fileInput = useRef();

  const run = useCallback(
    async (inp, mdl = model, exp = explain, mt = match) => {
      if (!inp) return;
      const id = ++reqId.current;
      setStatus('loading');
      setError('');
      try {
        const fd = new FormData();
        fd.append('image', inp.blob, inp.name);
        fd.append('model', mdl);
        fd.append('explain', String(exp));
        fd.append('match', String(mt));
        const res = await fetch('/api/predict', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || `Server error ${res.status}`);
        if (id !== reqId.current) return;
        setResult(data);
        setStatus('done');
        setAttnModel(data.results[0].model);
        setSpecimenClass(data.consensus ? data.consensus.ensemble.index : data.results[0].prediction.index);
      } catch (e) {
        if (id !== reqId.current) return;
        setStatus('error');
        setError(
          e instanceof TypeError || /Failed to fetch|NetworkError|ECONNREFUSED|502|504/.test(e.message)
            ? 'The classification server is offline. Start it with "npm run dev" in the webapp folder.'
            : e.message,
        );
      }
    },
    [model, explain, match, setSpecimenClass],
  );

  const accept = useCallback(
    (blob, name, sample = null) => {
      if (!blob.type.startsWith('image/')) {
        setStatus('error');
        setError('That file is not an image. Try a JPG, PNG or WebP galaxy photo.');
        return;
      }
      if (blob.size > MAX_BYTES) {
        setStatus('error');
        setError('Images up to 15 MB please.');
        return;
      }
      const prev = inputRef.current;
      if (prev?.url && !prev.sample) URL.revokeObjectURL(prev.url);
      const next = { blob, name, url: sample ? sample.file : URL.createObjectURL(blob), sample };
      inputRef.current = next;
      setInput(next);
      run(next);
    },
    [run],
  );

  const pickSample = async (s) => {
    const blob = await fetch(s.file).then((r) => r.blob());
    accept(blob, s.test_image, s);
  };

  // paste an image from the clipboard while in the Observatory
  useEffect(() => {
    const onPaste = (e) => {
      if (activeSection !== 5) return;
      const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
      if (item) accept(item.getAsFile(), 'pasted-image.png');
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activeSection, accept]);

  const chooseModel = (k) => {
    setModel(k);
    if (input) run(input, k, explain, match);
  };
  const toggleExplain = () => {
    const next = !explain;
    setExplain(next);
    if (input) run(input, model, next, match);
  };
  const toggleMatch = () => {
    const next = !match;
    setMatch(next);
    if (input) run(input, model, explain, next);
  };
  const reset = () => {
    reqId.current++;
    if (inputRef.current?.url && !inputRef.current.sample) URL.revokeObjectURL(inputRef.current.url);
    inputRef.current = null;
    setInput(null);
    setResult(null);
    setStatus('idle');
    setSpecimenClass(null);
  };

  const samples = metrics.samples.filter((s) => filter === 'all' || s.label === Number(filter));
  const attnResult = result?.results.find((r) => r.model === attnModel) || result?.results[0];

  return (
    <section id="observatory" data-scene className="section observatory">
      <div className="container">
        <Reveal className="obs-head">
          <div className="kicker">Sector 05 · Observation deck</div>
          <h2 className="h-section">Classify a galaxy</h2>
          <p className="lede">
            Drop in any galaxy picture, or pick one of the examples below. It is first matched to the look of the survey images the models learned
            from, then classified in milliseconds, and the specimen galaxy in front of you reshapes itself into the verdict.
          </p>
        </Reveal>

        <div className="obs-grid">
          {/* ---------------------------------------------- input */}
          <Reveal className="obs-input glass card hud-corners">
            <div
              className={`dropzone ${dragging ? 'is-drag' : ''} ${input ? 'has-image' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) accept(f, f.name);
              }}
              onClick={() => fileInput.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileInput.current?.click()}
              aria-label="Upload a galaxy image"
            >
              {input ? (
                <div className="dz-preview">
                  <img src={input.url} alt="Galaxy to classify" />
                  {status === 'loading' && <div className="scanline" aria-hidden="true" />}
                </div>
              ) : (
                <div className="dz-empty">
                  <svg width="46" height="46" viewBox="0 0 48 48" aria-hidden="true">
                    <circle cx="24" cy="24" r="21" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeDasharray="3 5" />
                    <path d="M24 31V17m0 0-6 6m6-6 6 6" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <b>Drop a galaxy image here</b>
                  <span>or click to browse · paste with Ctrl+V · JPG, PNG, WebP up to 15 MB</span>
                </div>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) accept(f, f.name);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="obs-controls">
              <div>
                <div className="control-label">Model</div>
                <div className="segmented" role="group" aria-label="Choose model">
                  {MODEL_OPTIONS.map((o) => (
                    <button key={o.key} aria-pressed={model === o.key} onClick={() => chooseModel(o.key)}>
                      {o.color && <span className="swatch" style={{ '--c': o.color }} />}
                      {o.label}
                    </button>
                  ))}
                </div>
              </div>
              <label className="toggle" title="Re-frame the galaxy and match brightness and sky noise to the survey images the models were trained on">
                <input type="checkbox" checked={match} onChange={toggleMatch} />
                <span className="toggle-track" />
                Survey matching
              </label>
              <label className="toggle">
                <input type="checkbox" checked={explain} onChange={toggleExplain} />
                <span className="toggle-track" />
                Attention map
              </label>
              {input && (
                <button className="btn-text" onClick={reset}>
                  Clear
                </button>
              )}
            </div>

            <div className="sample-tray">
              <div className="tray-head">
                <div className="control-label">Example galaxies</div>
                <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter samples by class">
                  <option value="all">All classes</option>
                  {CLASSES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="tray-grid">
                {samples.map((s) => (
                  <button
                    key={s.file}
                    className={`tray-item ${input?.sample?.file === s.file ? 'is-active' : ''}`}
                    onClick={() => pickSample(s)}
                    title={CLASSES[s.label].name}
                    style={{ '--accent': CLASSES[s.label].accent }}
                  >
                    <img src={s.file} alt={`${CLASSES[s.label].name} example`} loading="lazy" />
                    <span className="tray-tag">{CLASSES[s.label].short}</span>
                  </button>
                ))}
              </div>
            </div>
          </Reveal>

          {/* ---------------------------------------------- results */}
          <Reveal className="obs-output glass card hud-corners" delay={0.08}>
            {status === 'idle' && (
              <div className="obs-empty">
                <div className="radar" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
                <h3>Awaiting a target</h3>
                <p className="muted">
                  Upload a galaxy or choose one from the tray. You will get the predicted class with its confidence, all eight class probabilities, how
                  reliable that kind of prediction is, the picture exactly as the model saw it, and an attention map of the regions it relied on.
                </p>
              </div>
            )}

            {status === 'error' && (
              <div className="obs-empty">
                <h3>Signal lost</h3>
                <p className="obs-error">{error}</p>
                {input && (
                  <button className="btn" onClick={() => run(input)}>
                    Try again
                  </button>
                )}
              </div>
            )}

            {status === 'loading' && !result && (
              <div className="obs-empty">
                <div className="radar is-scanning" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
                <h3>Analysing…</h3>
                <p className="muted">Measuring the bulge, tracing arms, checking for a bar.</p>
              </div>
            )}

            {result && status !== 'error' && (
              <div className={`result ${status === 'loading' ? 'is-stale' : ''}`} aria-live="polite">
                <div className="result-top">
                  <div className="result-image">
                    <div className="ri-frame">
                      {view === 'image' || !attnResult?.model_view ? (
                        <img src={input?.url} alt="Your galaxy image" />
                      ) : (
                        <img src={attnResult.model_view} alt={`The image as ${MODEL_META[attnResult.model].name} saw it`} className="is-model-view" />
                      )}
                      {view === 'attention' && attnResult?.attention && attnResult?.model_view && <AttentionCanvas attention={attnResult.attention} />}
                    </div>
                    <div className="ri-tools">
                      <div className="segmented small" role="group" aria-label="Image view">
                        <button aria-pressed={view === 'image'} onClick={() => setView('image')}>
                          Your image
                        </button>
                        <button aria-pressed={view === 'model'} onClick={() => setView('model')}>
                          Model view
                        </button>
                        {attnResult?.attention && (
                          <button aria-pressed={view === 'attention'} onClick={() => setView('attention')}>
                            Attention
                          </button>
                        )}
                      </div>
                      {result.results.length > 1 && view !== 'image' && (
                        <div className="segmented small" role="group" aria-label="Which model">
                          {result.results.map((r) => (
                            <button key={r.model} aria-pressed={attnModel === r.model} onClick={() => setAttnModel(r.model)}>
                              <span className="swatch" style={{ '--c': MODEL_META[r.model].color }} />
                              {MODEL_META[r.model].name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {view === 'model' && attnResult && (
                      <p className="ri-caption">
                        Exactly what {MODEL_META[attnResult.model].name} received: {attnResult.input_size} × {attnResult.input_size} px
                        {result.survey_match ? ', after survey matching' : ''}.
                      </p>
                    )}
                    {view === 'attention' && attnResult?.attention && (
                      <p className="ri-caption">
                        Occlusion map on the model's view: brighter regions made the {CLASSES[attnResult.prediction.index].name} probability drop most
                        when hidden (up to {pct(attnResult.attention.max_drop, 0)}).
                      </p>
                    )}
                  </div>

                  <div className="result-truth">
                    <div className="control-label">Test case</div>
                    <CaseCard result={result} />
                    <dl className="file-meta">
                      <div>
                        <dt>File</dt>
                        <dd title={result.file.name}>{result.file.name}</dd>
                      </div>
                      <div>
                        <dt>Size</dt>
                        <dd>
                          {result.file.width} × {result.file.height} · {bytes(result.file.bytes)}
                        </dd>
                      </div>
                      <div>
                        <dt>Format</dt>
                        <dd>{String(result.file.format).toUpperCase()}</dd>
                      </div>
                      <div>
                        <dt>Brightness</dt>
                        <dd>{pct(result.file.brightness, 0)}</dd>
                      </div>
                      <div>
                        <dt>Preparation</dt>
                        <dd>{num(result.framing.decode_ms + Math.max(...result.results.map((r) => r.timing_ms.preprocess)), 0)} ms</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {result.consensus && (
                  <div className={`consensus ${result.consensus.agree ? 'is-agree' : 'is-split'}`}>
                    <span className="consensus-icon" aria-hidden="true">
                      {result.consensus.agree ? '◎' : '◐'}
                    </span>
                    <div>
                      <b>{result.consensus.agree ? 'Both models agree' : 'The models disagree'}</b>
                      <span>
                        {' '}
                        · averaged verdict: {result.consensus.ensemble.name} ({pct(result.consensus.ensemble.probability)}).{' '}
                        {result.consensus.agree
                          ? `On the test set, agreeing predictions are right ${pct(metrics.agreement.accuracy_when_agree, 0)} of the time.`
                          : 'Treat this galaxy as ambiguous.'}
                      </span>
                    </div>
                  </div>
                )}

                <div className={`verdicts ${result.results.length > 1 ? 'is-two' : ''}`}>
                  {result.results.map((r) => (
                    <Verdict key={r.model} r={r} />
                  ))}
                </div>

                <div className="result-probs">
                  <div className="h-card">Class probabilities</div>
                  <HBars
                    categories={CLASSES.map((c) => c.name)}
                    series={result.results.map((r) => ({ name: MODEL_META[r.model].name, color: MODEL_META[r.model].color, values: r.probabilities }))}
                    max={1}
                    format={(v) => pct(v)}
                    labelWidth={160}
                  />
                  <p className="note">
                    Test accuracy for reference: {result.results.map((r) => `${MODEL_META[r.model].name} ${pct(r.test_accuracy)}`).join(', ')}.{' '}
                    {result.results[0]?.tta
                      ? 'Each probability is the average over the image and its 7 rotations and mirror images, since a galaxy’s class does not depend on how it is turned.'
                      : ''}
                  </p>
                </div>
              </div>
            )}
          </Reveal>
        </div>
      </div>
    </section>
  );
}
