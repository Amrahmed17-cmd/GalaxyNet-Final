import { useState } from 'react';
import { CLASSES, MODEL_META } from '../../data/classes';
import { compact, num, pct, pts } from '../../lib/format';
import metrics from '../../lib/metrics';
import { ConfusionMatrix, HBars, LineChart, RAMPS, SegmentedBar } from '../charts/Charts';
import { Reveal } from '../ui/Hud';

const A = metrics.models.cnn;
const B = metrics.models.mobilenetv2;
const NA = MODEL_META.cnn;
const NB = MODEL_META.mobilenetv2;

const normalise = (m) => m.map((row) => {
  const t = row.reduce((a, b) => a + b, 0) || 1;
  return row.map((v) => v / t);
});

function insights() {
  const out = [];
  const accGap = A.test.accuracy - B.test.accuracy;
  const lead = accGap >= 0 ? [NA, NB] : [NB, NA];
  const paramRatio = B.params / A.params;
  out.push({
    title: `${lead[0].name} wins overall`,
    body: `${pts(Math.abs(accGap))} test accuracy over ${lead[1].name}${accGap >= 0 && paramRatio > 1 ? `, with ${paramRatio.toFixed(1)}× fewer parameters` : ''}.`,
  });
  const f1Diff = CLASSES.map((_, i) => B.test.per_class[i].f1 - A.test.per_class[i].f1);
  const bBest = f1Diff.indexOf(Math.max(...f1Diff));
  if (f1Diff[bBest] > 0) {
    out.push({
      title: `${NB.name} spots more ${CLASSES[bBest].name}s`,
      body: `Recall ${pct(B.test.per_class[bBest].recall, 0)} vs ${pct(A.test.per_class[bBest].recall, 0)}, F1 ${num(B.test.per_class[bBest].f1, 2)} vs ${num(A.test.per_class[bBest].f1, 2)}: the class where the pretrained network leads most.`,
    });
  }
  const aBest = f1Diff.indexOf(Math.min(...f1Diff));
  out.push({
    title: `${NA.name} masters ${CLASSES[aBest].name}s`,
    body: `F1 ${num(A.test.per_class[aBest].f1, 2)} vs ${num(B.test.per_class[aBest].f1, 2)}: the largest class gap between the two models.`,
  });
  const ag = metrics.agreement;
  out.push({
    title: `They agree on ${pct(ag.rate, 0)} of galaxies`,
    body: `When both give the same answer it is right ${pct(ag.accuracy_when_agree, 1)} of the time, a useful confidence signal.`,
  });
  return out;
}

function SpecSheet() {
  const rows = [
    { k: 'Test accuracy', a: A.test.accuracy, b: B.test.accuracy, f: (v) => pct(v), better: 'high' },
    { k: 'Top-2 accuracy', a: A.test.top2_accuracy, b: B.test.top2_accuracy, f: (v) => pct(v), better: 'high' },
    { k: 'Macro F1', a: A.test.macro.f1, b: B.test.macro.f1, f: (v) => num(v, 3), better: 'high' },
    { k: 'Test log-loss', a: A.test.loss, b: B.test.loss, f: (v) => num(v, 3), better: 'low' },
    { k: 'Calibration error (ECE)', a: A.test.calibration.ece, b: B.test.calibration.ece, f: (v) => pct(v, 2), better: 'low' },
    { k: 'Parameters', a: A.params, b: B.params, f: compact, better: 'low' },
    { k: 'Model file (ONNX)', a: A.onnx_size_mb, b: B.onnx_size_mb, f: (v) => `${v} MB`, better: 'low' },
    { k: 'CPU latency, 1 image', a: A.latency_ms_cpu, b: B.latency_ms_cpu, f: (v) => `${v.toFixed(2)} ms`, better: 'low' },
    { k: 'Input resolution', a: A.input_size, b: B.input_size, f: (v) => `${v} px` },
    { k: 'Epochs trained', a: A.history.length, b: B.history.length, f: (v) => v },
    { k: 'Pretraining', a: 'None', b: 'ImageNet-1K', f: (v) => v },
  ];
  const win = (r, side) => {
    if (!r.better || r.a === r.b) return false;
    const aWins = r.better === 'high' ? r.a > r.b : r.a < r.b;
    return side === 'a' ? aWins : !aWins;
  };
  return (
    <div className="spec-sheet" role="table" aria-label="Model specification comparison">
      <div className="ss-row ss-head" role="row">
        <span role="columnheader">Metric</span>
        <span role="columnheader">
          <i className="swatch" style={{ '--c': NA.color }} /> {NA.name}
        </span>
        <span role="columnheader">
          <i className="swatch" style={{ '--c': NB.color }} /> {NB.name}
        </span>
      </div>
      {rows.map((r) => (
        <div className="ss-row" role="row" key={r.k}>
          <span role="cell" className="ss-key">
            {r.k}
            {r.better && <em>{r.better === 'high' ? 'higher is better' : 'lower is better'}</em>}
          </span>
          {['a', 'b'].map((side) => (
            <span role="cell" key={side} className={`ss-val ${win(r, side) ? 'is-win' : ''}`}>
              {r.f(r[side])}
              {win(r, side) && <span className="ss-win">▲ better</span>}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function Compare() {
  const [cmView, setCmView] = useState('diff');
  const ag = metrics.agreement;
  const bothRight = 1 - ag.both_wrong - ag.only_cnn_right - ag.only_mobilenet_right;
  const n = A.test.per_class.reduce((a, c) => a + c.support, 0);
  const na = normalise(A.test.confusion_matrix);
  const nb = normalise(B.test.confusion_matrix);
  const diff = { values: na.map((row, r) => row.map((v, c) => v - nb[r][c])), a: na, b: nb };
  const calib = (m) => m.test.calibration.bins.filter((b) => b.count >= 40).map((b) => ({ x: b.confidence, y: b.accuracy, note: `${b.count.toLocaleString('en-US')} galaxies` }));

  return (
    <section id="compare" data-scene className="section compare">
      <div className="container">
        <Reveal className="compare-head">
          <div className="kicker">Sector 04 · Binary system</div>
          <h2 className="h-section">Head to head</h2>
          <p className="lede">
            Two galaxies locked in orbit. Same {n.toLocaleString('en-US')} test galaxies, same eight classes: a network built from scratch for this
            sky against one that learned to see on everyday photographs first.
          </p>
        </Reveal>

        <div className="insights grid grid-4">
          {insights().map((it, i) => (
            <Reveal key={it.title} className="insight glass card" delay={i * 0.06}>
              <div className="insight-index mono">0{i + 1}</div>
              <h3>{it.title}</h3>
              <p>{it.body}</p>
            </Reveal>
          ))}
        </div>

        <div className="compare-grid">
          <Reveal className="glass card">
            <div className="h-card">Scoreboard · test set</div>
            <HBars
              categories={['Accuracy', 'Top-2 accuracy', 'Macro precision', 'Macro recall', 'Macro F1', 'Weighted F1', 'Macro ROC-AUC']}
              series={[
                { name: NA.name, color: NA.color, values: [A.test.accuracy, A.test.top2_accuracy, A.test.macro.precision, A.test.macro.recall, A.test.macro.f1, A.test.weighted.f1, A.test.macro_auc] },
                { name: NB.name, color: NB.color, values: [B.test.accuracy, B.test.top2_accuracy, B.test.macro.precision, B.test.macro.recall, B.test.macro.f1, B.test.weighted.f1, B.test.macro_auc] },
              ]}
              max={1}
              format={(v) => pct(v)}
              labelWidth={130}
              valueWidth={58}
            />
          </Reveal>

          <Reveal className="glass card" delay={0.06}>
            <div className="h-card">Spec sheet</div>
            <SpecSheet />
          </Reveal>

          <Reveal className="glass card">
            <div className="h-card">F1 score per class</div>
            <HBars
              categories={CLASSES.map((c) => c.name)}
              series={[
                { name: NA.name, color: NA.color, values: A.test.per_class.map((c) => c.f1) },
                { name: NB.name, color: NB.color, values: B.test.per_class.map((c) => c.f1) },
              ]}
              max={1}
              format={(v) => num(v, 2)}
              labelWidth={160}
            />
          </Reveal>

          <div className="compare-stack">
            <Reveal className="glass card">
              <div className="h-card">Validation accuracy per epoch</div>
              <LineChart
                series={[
                  { name: NA.name, color: NA.color, data: A.history.map((d) => ({ x: d.epoch, y: d.val_accuracy })) },
                  { name: NB.name, color: NB.color, data: B.history.map((d) => ({ x: d.epoch, y: d.val_accuracy, note: d.stage === 'head' ? 'stage 1: head' : 'stage 2: fine-tuning' })) },
                ]}
                yFormat={(v) => `${Math.round(v * 100)}%`}
                height={210}
              />
            </Reveal>
            <Reveal className="glass card" delay={0.06}>
              <div className="h-card">Calibration · is the confidence honest?</div>
              <LineChart
                series={[
                  { name: NA.name, color: NA.color, data: calib(A), dots: true },
                  { name: NB.name, color: NB.color, data: calib(B), dots: true },
                ]}
                xLabel="Confidence"
                xFormat={(v) => `${Math.round(v * 100)}%`}
                yFormat={(v) => `${Math.round(v * 100)}%`}
                xDomain={[0.2, 1]}
                yDomain={[0.2, 1]}
                diagonal="Perfect calibration"
                height={210}
              />
              <p className="note">
                Points on the dashed line mean a model that says 80% is right 80% of the time. Expected calibration error: {NA.name}{' '}
                {pct(A.test.calibration.ece, 2)}, {NB.name} {pct(B.test.calibration.ece, 2)}.
              </p>
            </Reveal>
          </div>

          <Reveal className="glass card compare-cm">
            <div className="cm-toolbar">
              <div className="h-card">Confusion matrices</div>
              <div className="segmented" role="group" aria-label="Confusion matrix view">
                {[
                  ['diff', 'Difference'],
                  ['cnn', NA.name],
                  ['mobilenetv2', NB.name],
                ].map(([k, label]) => (
                  <button key={k} aria-pressed={cmView === k} onClick={() => setCmView(k)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {cmView === 'diff' ? (
              <>
                <div className="chart-legend">
                  <span className="chart-legend-item">
                    <i className="chart-key" style={{ '--c': NA.color }} /> {NA.name} assigns more
                  </span>
                  <span className="chart-legend-item">
                    <i className="chart-key" style={{ '--c': '#383838' }} /> No difference
                  </span>
                  <span className="chart-legend-item">
                    <i className="chart-key" style={{ '--c': NB.color }} /> {NB.name} assigns more
                  </span>
                </div>
                <ConfusionMatrix
                  matrix={A.test.confusion_matrix}
                  labels={CLASSES.map((c) => c.short)}
                  fullLabels={CLASSES.map((c) => c.name)}
                  ramp={RAMPS.diverging}
                  diff={diff}
                  diffNames={[NA.name, NB.name]}
                />
              </>
            ) : (
              <ConfusionMatrix
                matrix={metrics.models[cmView].test.confusion_matrix}
                labels={CLASSES.map((c) => c.short)}
                fullLabels={CLASSES.map((c) => c.name)}
                ramp={RAMPS[cmView]}
              />
            )}
          </Reveal>

          <Reveal className="glass card">
            <div className="h-card">Do they agree? · {n.toLocaleString('en-US')} test galaxies</div>
            <SegmentedBar
              parts={[
                { name: 'Both right', value: Math.round(bothRight * n), color: '#00a888' },
                { name: `Only ${NA.name} right`, value: Math.round(ag.only_cnn_right * n), color: NA.color },
                { name: `Only ${NB.name} right`, value: Math.round(ag.only_mobilenet_right * n), color: NB.color },
                { name: 'Both wrong', value: Math.round(ag.both_wrong * n), color: '#4a5372' },
              ]}
            />
            <div className="grid grid-3 agree-stats">
              <div className="stat">
                <div className="stat-label">Same prediction</div>
                <div className="stat-value">{pct(ag.rate)}</div>
              </div>
              <div className="stat">
                <div className="stat-label">Right when they agree</div>
                <div className="stat-value">{pct(ag.accuracy_when_agree)}</div>
              </div>
              <div className="stat">
                <div className="stat-label">Averaged ensemble</div>
                <div className="stat-value">{pct(ag.ensemble_accuracy)}</div>
                <div className="stat-note">mean of both probability vectors</div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
