import { CLASSES, MODEL_META } from '../../data/classes';
import { compact, num, pct } from '../../lib/format';
import metrics from '../../lib/metrics';
import { ClassTable, ConfusionMatrix, LineChart, RAMPS, RingGauge } from '../charts/Charts';
import { Reveal } from '../ui/Hud';

const TRAIN_INK = '#8b93ad';

function ArchitectureStack({ layers, color }) {
  const maxW = Math.log2(1280);
  return (
    <ol className="arch">
      {layers.map((l, i) => (
        <li key={l.name} className={`arch-layer kind-${l.kind}`} style={{ '--c': color, '--i': i }}>
          <div className="arch-head">
            <span className="arch-name">{l.name}</span>
            {l.kind === 'frozen' && <span className="badge badge-info">Frozen</span>}
          </div>
          <div className="arch-detail">{l.detail}</div>
          {l.width && <i className="arch-bar" style={{ '--w': Math.max(0.08, Math.log2(l.width) / maxW) }} />}
        </li>
      ))}
    </ol>
  );
}

export default function ModelSection({ modelKey, id, sector, side = 'left' }) {
  const m = metrics.models[modelKey];
  const meta = MODEL_META[modelKey];
  const t = m.test;
  const hist = m.history;
  const isMobile = modelKey === 'mobilenetv2';
  const headEpochs = isMobile ? m.summary.epochs_completed.head : 0;

  const refLines = [{ x: m.summary.best_epoch, label: `Best epoch ${m.summary.best_epoch}`, align: 'left' }];
  if (isMobile) refLines.unshift({ x: headEpochs + 0.5, label: 'Fine-tuning starts' });

  const note = (d) => (isMobile ? (d.stage === 'head' ? 'stage 1: head' : 'stage 2: fine-tuning') : undefined);
  const curve = (key, name, color) => ({ name, color, data: hist.map((d) => ({ x: d.epoch, y: d[key], note: note(d) })) });

  const totalEpochs = hist.length;
  const strongest = t.per_class.reduce((b, c, i) => (c.f1 > t.per_class[b].f1 ? i : b), 0);
  const weakest = t.per_class.reduce((b, c, i) => (c.f1 < t.per_class[b].f1 ? i : b), 0);

  // most common confusion (off-diagonal, recall-normalised)
  let confusion = { r: 0, c: 1, v: 0 };
  t.confusion_matrix.forEach((row, r) => {
    const total = row.reduce((a, b) => a + b, 0);
    row.forEach((v, c) => {
      if (r !== c && v / total > confusion.v) confusion = { r, c, v: v / total };
    });
  });

  return (
    <section id={id} data-scene className={`section model-section side-${side}`}>
      <div className="container">
        <Reveal className="model-intro glass card hud-corners">
          <div className="kicker">
            Sector {sector} · {meta.ordinal}
          </div>
          <h2 className="h-section model-title">
            <span className="swatch" style={{ '--c': meta.color }} />
            {meta.name}
          </h2>
          <p className="model-tagline">{meta.tagline}</p>
          <p className="muted model-story">{meta.story}</p>

          <div className="model-hero">
            <RingGauge value={t.accuracy} color={meta.color} size={150} stroke={11} label="Test accuracy" sub="test accuracy" />
            <div className="model-hero-text">
              <div className="stat-label">On {t.per_class.reduce((a, c) => a + c.support, 0).toLocaleString('en-US')} unseen test galaxies</div>
              <p>
                Correct on <b>{pct(t.accuracy)}</b> of galaxies, and the true class is in its top two guesses <b>{pct(t.top2_accuracy)}</b> of the
                time. Strongest on <b>{CLASSES[strongest].name}</b> (F1 {num(t.per_class[strongest].f1, 2)}), weakest on{' '}
                <b>{CLASSES[weakest].name}</b> (F1 {num(t.per_class[weakest].f1, 2)}).
              </p>
            </div>
          </div>

          <div className="grid grid-4 model-stats">
            <div className="stat">
              <div className="stat-label">Macro F1</div>
              <div className="stat-value">{num(t.macro.f1, 3)}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Macro ROC-AUC</div>
              <div className="stat-value">{num(t.macro_auc, 3)}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Parameters</div>
              <div className="stat-value">{compact(m.params)}</div>
            </div>
            <div className="stat">
              <div className="stat-label">CPU latency</div>
              <div className="stat-value">
                {m.latency_ms_cpu.toFixed(1)}
                <small> ms</small>
              </div>
            </div>
          </div>
        </Reveal>

        <div className="model-spacer" aria-hidden="true" />

        <div className="model-deck">
          <Reveal className="glass card deck-arch">
            <div className="h-card">Architecture · {m.architecture.family}</div>
            <ArchitectureStack layers={m.architecture.layers} color={meta.color} />
            <dl className="spec-list">
              {Object.entries({
                Input: `${m.input_size} × ${m.input_size} RGB`,
                Pretrained: m.architecture.pretrained || 'No, trained from scratch',
                Optimizer: m.architecture.training.optimizer,
                'Batch size': m.architecture.training.batch_size,
                Epochs: m.architecture.training.epochs,
                Augmentation: m.architecture.training.augmentation,
                Schedule: m.architecture.training.schedule,
                'Model file': `${m.onnx_size_mb} MB (ONNX)`,
              }).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </Reveal>

          <div className="deck-curves">
            <Reveal className="glass card">
              <div className="h-card">Accuracy per epoch</div>
              <LineChart
                series={[curve('accuracy', 'Train', TRAIN_INK), curve('val_accuracy', 'Validation', meta.color)]}
                yFormat={(v) => `${Math.round(v * 100)}%`}
                refLines={refLines}
                xDomain={[1, totalEpochs]}
                ariaLabel={`${meta.name} training and validation accuracy per epoch`}
              />
            </Reveal>
            <Reveal className="glass card" delay={0.08}>
              <div className="h-card">Loss per epoch</div>
              <LineChart
                series={[curve('loss', 'Train', TRAIN_INK), curve('val_loss', 'Validation', meta.color)]}
                yFormat={(v) => v.toFixed(2)}
                refLines={refLines}
                xDomain={[1, totalEpochs]}
                ariaLabel={`${meta.name} training and validation loss per epoch`}
              />
              <p className="note">
                Best validation loss <b>{num(m.summary.best_val_loss, 3)}</b> at epoch {m.summary.best_epoch}
                {isMobile
                  ? `. Stage 1 trained only the new head for ${headEpochs} epochs (early stopping), then stage 2 fine-tuned the last 4 blocks at lr 1e-5.`
                  : '. Validation stays above training accuracy because dropout and augmentation are only active while training.'}
              </p>
            </Reveal>
          </div>

          <Reveal className="glass card deck-cm">
            <div className="h-card">Confusion matrix · test set</div>
            <ConfusionMatrix matrix={t.confusion_matrix} labels={CLASSES.map((c) => c.short)} fullLabels={CLASSES.map((c) => c.name)} ramp={RAMPS[modelKey]} />
            <p className="note">
              Most frequent mistake: <b>{pct(confusion.v)}</b> of true <b>{CLASSES[confusion.r].name}</b> galaxies are labelled{' '}
              <b>{CLASSES[confusion.c].name}</b>.
            </p>
          </Reveal>

          <Reveal className="glass card deck-table">
            <div className="h-card">Per-class report · test set</div>
            <ClassTable
              color={meta.color}
              rows={CLASSES.map((c, i) => ({ name: c.name, ...t.per_class[i] }))}
              columns={[
                { key: 'precision', label: 'Precision', meter: true, format: (v) => num(v, 2) },
                { key: 'recall', label: 'Recall', meter: true, format: (v) => num(v, 2) },
                { key: 'f1', label: 'F1', meter: true, format: (v) => num(v, 2) },
                { key: 'auc', label: 'AUC', format: (v) => num(v, 3) },
                { key: 'support', label: 'Images', format: (v) => v.toLocaleString('en-US') },
              ]}
            />
            <p className="note">
              Precision: when the model says a class, how often it is right. Recall: of all galaxies in a class, how many it finds. AUC: how well its
              probabilities rank that class above the others (1.0 is perfect).
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
