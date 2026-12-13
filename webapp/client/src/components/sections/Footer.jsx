import { useApp } from '../../lib/store';
import { flyTo } from '../../lib/scroller';
import { CREW } from '../intro/CrewCredits';

export default function Footer() {
  const replayIntro = useApp((s) => s.replayIntro);
  return (
    <footer className="footer">
      <div className="container footer-inner">
        <div className="footer-crew">
          <div className="kicker">Mission crew</div>
          <ul>
            {CREW.map((m, i) => (
              <li key={m.id} style={{ '--c': m.color }}>
                <span className="footer-planet" aria-hidden="true" />
                <span className="footer-name">{m.name}</span>
                <span className="footer-id mono">
                  CREW 0{i + 1} · {m.id}
                </span>
              </li>
            ))}
          </ul>
          <div className="footer-actions">
            <button className="btn" onClick={replayIntro}>
              ✦ Replay crew transmission
            </button>
            <button className="btn" onClick={() => flyTo('top')}>
              Return to launch ↑
            </button>
          </div>
        </div>
        <div className="footer-notes">
          <p>
            <b>GalaxyNet</b> · Computational Cognitive deep learning project. Two PyTorch models (a custom CNN and a fine-tuned MobileNetV2) classify
            Galaxy Zoo 2 galaxies into eight morphologies.
          </p>
          <p className="muted">
            Images: Sloan Digital Sky Survey, labels by Galaxy Zoo 2 volunteers. Inference: ONNX Runtime on Node.js. Visuals: React, Three.js and
            procedurally generated particle galaxies.
          </p>
        </div>
      </div>
    </footer>
  );
}
