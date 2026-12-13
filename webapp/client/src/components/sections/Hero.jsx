import metrics from '../../lib/metrics';
import { flyTo } from '../../lib/scroller';
import { int, pct } from '../../lib/format';

export default function Hero() {
  const cnn = metrics.models.cnn.test;
  const mob = metrics.models.mobilenetv2.test;
  return (
    <section id="hero" data-scene className="section hero">
      <div className="container hero-inner">
        <div className="kicker">Deep learning · Computational Cognitive</div>
        <h1 className="hero-title">
          <span className="gradient-text">GalaxyNet</span>
        </h1>
        <p className="lede hero-lede">
          Teaching neural networks to read the shapes of galaxies. Fly through two trained models, compare how they see the sky, then
          hand them a galaxy of your own.
        </p>
        <div className="hero-chips">
          <span className="chip">
            <b>{int(metrics.dataset.total)}</b> Galaxy Zoo 2 images
          </span>
          <span className="chip">
            <b>8</b> morphology classes
          </span>
          <span className="chip">
            <span className="swatch" style={{ '--c': 'var(--cnn)' }} /> GalaxyCNN <b>{pct(cnn.accuracy)}</b>
          </span>
          <span className="chip">
            <span className="swatch" style={{ '--c': 'var(--mob)' }} /> MobileNetV2 <b>{pct(mob.accuracy)}</b>
          </span>
        </div>
        <div className="hero-cta">
          <button className="btn btn-primary" onClick={() => flyTo('survey')}>
            Begin the journey <span aria-hidden="true">↓</span>
          </button>
          <button className="btn" onClick={() => flyTo('observatory')}>
            Classify a galaxy <span aria-hidden="true">→</span>
          </button>
        </div>
      </div>
      <div className="scroll-cue" aria-hidden="true">
        <span>Scroll to fly</span>
        <i />
      </div>
    </section>
  );
}
