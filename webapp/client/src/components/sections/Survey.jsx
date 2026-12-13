import { CLASSES } from '../../data/classes';
import { int, pct } from '../../lib/format';
import metrics from '../../lib/metrics';
import { useApp } from '../../lib/store';
import { HBars, SegmentedBar } from '../charts/Charts';
import { Reveal } from '../ui/Hud';

const SPLIT_COLORS = { train: '#00a888', validation: '#9887ef', test: '#e24d8b' };
const DATASET_HUE = '#9887ef';

export default function Survey() {
  const setHovered = useApp((s) => s.setHoveredClass);
  const hovered = useApp((s) => s.hoveredClass);
  const { splits, total } = metrics.dataset;
  const perClass = CLASSES.map((_, i) => splits.train.per_class[i] + splits.validation.per_class[i] + splits.test.per_class[i]);
  const thumb = (i) => metrics.samples.find((s) => s.label === i)?.file;
  const rarest = perClass.indexOf(Math.min(...perClass));
  const commonest = perClass.indexOf(Math.max(...perClass));

  return (
    <section id="survey" data-scene className="section survey">
      <div className="container">
        <Reveal className="survey-head glass card hud-corners">
          <div className="kicker">Sector 01 · The Survey</div>
          <h2 className="h-section">Eight shapes of the universe</h2>
          <p className="lede">
            Every image is a real galaxy photographed by the Sloan Digital Sky Survey and labelled by Galaxy Zoo 2 volunteers. The models learn
            to sort {int(total)} colour images (424 × 424 px) into eight morphologies, from smooth ellipticals to colliding mergers.
          </p>
          <div className="survey-split">
            <div className="h-card">Dataset split</div>
            <SegmentedBar
              parts={[
                { name: 'Train', value: splits.train.total, color: SPLIT_COLORS.train },
                { name: 'Validation', value: splits.validation.total, color: SPLIT_COLORS.validation },
                { name: 'Test', value: splits.test.total, color: SPLIT_COLORS.test },
              ]}
            />
          </div>
        </Reveal>

        <div className="survey-body grid grid-2">
          <Reveal className="glass card">
            <div className="h-card">Galaxies per class · all splits</div>
            <HBars
              categories={CLASSES.map((c) => c.name)}
              series={[{ name: 'Galaxies', color: DATASET_HUE, values: perClass }]}
              format={(v) => int(v)}
              highlight={hovered}
              labelWidth={170}
              valueWidth={64}
              ariaLabel="Number of galaxies per class"
            />
            <p className="note">
              Heavily imbalanced: {CLASSES[commonest].name} makes up {pct(perClass[commonest] / total)} of the data, {CLASSES[rarest].name} only{' '}
              {pct(perClass[rarest] / total)}. Rare classes are where both models struggle most.
            </p>
          </Reveal>

          <div className="class-grid">
            {CLASSES.map((c, i) => (
              <Reveal
                key={c.id}
                delay={i * 0.04}
                className={`class-card glass ${hovered === i ? 'is-active' : ''}`}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(i)}
                onBlur={() => setHovered(null)}
                tabIndex={0}
                style={{ '--accent': c.accent }}
              >
                <div className="class-thumb">
                  <img src={thumb(i)} alt={`Example ${c.name} galaxy from the test set`} loading="lazy" />
                  <span className="class-index">{String(i).padStart(2, '0')}</span>
                </div>
                <div className="class-info">
                  <div className="class-name">{c.name}</div>
                  <div className="class-code">
                    {c.code} · {pct(perClass[i] / total)}
                  </div>
                  <p className="class-blurb">{c.blurb}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
