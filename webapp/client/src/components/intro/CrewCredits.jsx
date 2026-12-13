import { useCallback, useEffect, useRef, useState } from 'react';
import { live, useApp } from '../../lib/store';
import './crew.css';

export const CREW = [
  { name: 'Amr Ahmed', id: '235129', initials: 'AA', planet: 'ringed', light: '#c9f6ff', color: '#6ee7ff', dark: '#1d4fa3' },
  { name: 'Sondos Nasser', id: '235069', initials: 'SN', planet: 'gas', light: '#ece2ff', color: '#b79bff', dark: '#3b2a8f' },
  { name: 'Salma Mohamed', id: '235050', initials: 'SM', planet: 'molten', light: '#fff0d6', color: '#ffb36b', dark: '#9a3412' },
];

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useTypewriter(text, active, speed = 45) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) {
      setN(0);
      return undefined;
    }
    if (reduceMotion()) {
      setN(text.length);
      return undefined;
    }
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= text.length) clearInterval(id);
    }, speed);
    return () => clearInterval(id);
  }, [text, active, speed]);
  return text.slice(0, n);
}

function PlanetArt({ member, idx }) {
  const g = `pl-${idx}`;
  const clip = `clip-${idx}`;
  if (member.planet === 'ringed') {
    return (
      <g>
        <path d="M44,122 A72,18 -14 0,1 176,98" fill="none" stroke={member.color} strokeOpacity="0.45" strokeWidth="5" />
        <circle cx="110" cy="110" r="44" fill={`url(#${g})`} />
        <g clipPath={`url(#${clip})`} opacity="0.35">
          <rect x="60" y="92" width="100" height="5" fill="#ffffff" opacity="0.25" />
          <rect x="60" y="118" width="100" height="3" fill="#0b1b3a" />
        </g>
        <path d="M44,122 A72,18 -14 0,0 176,98" fill="none" stroke={member.light} strokeOpacity="0.9" strokeWidth="3.5" />
      </g>
    );
  }
  if (member.planet === 'gas') {
    return (
      <g>
        <circle cx="110" cy="110" r="46" fill={`url(#${g})`} />
        <g clipPath={`url(#${clip})`}>
          {[78, 90, 99, 112, 124, 136].map((y, i) => (
            <path key={y} d={`M60,${y} Q110,${y + (i % 2 ? 6 : -6)} 160,${y}`} stroke={i % 2 ? member.light : member.dark} strokeOpacity={i % 2 ? 0.35 : 0.5} strokeWidth={i % 3 === 0 ? 7 : 4} fill="none" />
          ))}
          <ellipse cx="128" cy="122" rx="9" ry="5" fill={member.dark} opacity="0.65" />
        </g>
      </g>
    );
  }
  return (
    <g>
      <circle cx="110" cy="110" r="45" fill={`url(#${g})`} />
      <g clipPath={`url(#${clip})`}>
        <path d="M74,96 L96,104 L104,124 L126,132 M118,84 L122,100 L146,108" stroke="#ffe08a" strokeWidth="2" fill="none" opacity="0.85" className="lava" />
        <circle cx="90" cy="128" r="7" fill={member.dark} opacity="0.7" />
        <circle cx="134" cy="92" r="5" fill={member.dark} opacity="0.6" />
        <circle cx="122" cy="138" r="3.5" fill={member.dark} opacity="0.6" />
      </g>
    </g>
  );
}

function MissionPatch({ member, idx, show }) {
  const name = useTypewriter(member.name, show, 55);
  const ringText = `GALAXYNET MISSION ✦ CREW 0${idx + 1} ✦ ID ${member.id} ✦ COMPUTATIONAL COGNITIVE ✦ `;
  return (
    <div className={`patch ${show ? 'is-in' : ''}`} style={{ '--c': member.color, '--d': `${idx * 0.12}s` }}>
      <div className="patch-art">
        <svg viewBox="0 0 220 220" aria-hidden="true">
          <defs>
            <radialGradient id={`pl-${idx}`} cx="36%" cy="32%" r="78%">
              <stop offset="0" stopColor={member.light} />
              <stop offset="0.45" stopColor={member.color} />
              <stop offset="1" stopColor={member.dark} />
            </radialGradient>
            <clipPath id={`clip-${idx}`}>
              <circle cx="110" cy="110" r="46" />
            </clipPath>
            <path id={`ring-${idx}`} d="M110,110 m-92,0 a92,92 0 1,1 184,0 a92,92 0 1,1 -184,0" />
          </defs>
          <circle cx="110" cy="110" r="106" className="patch-outline" />
          <circle cx="110" cy="110" r="78" className="patch-inner" />
          <g className="patch-ring-text">
            <text>
              <textPath href={`#ring-${idx}`} textLength="574" lengthAdjust="spacing">
                {ringText}
              </textPath>
            </text>
          </g>
          <g className="patch-orbit">
            <ellipse cx="110" cy="110" rx="66" ry="66" className="patch-orbit-path" />
            <circle cx="176" cy="110" r="4.5" fill={member.light} className="patch-moon" />
          </g>
          <PlanetArt member={member} idx={idx} />
          <text x="110" y="113" textAnchor="middle" dominantBaseline="middle" className="patch-initials">
            {member.initials}
          </text>
        </svg>
      </div>
      <div className="patch-meta">
        <div className="patch-role">Crew 0{idx + 1}</div>
        <div className="patch-name">
          {name}
          {show && name.length < member.name.length && <span className="caret" aria-hidden="true" />}
        </div>
        <div className="patch-id">
          ID <b>{member.id}</b>
        </div>
        <div className="patch-lock">
          <span className="dot" style={{ '--c': member.color }} /> signal locked
        </div>
      </div>
    </div>
  );
}

export default function CrewCredits() {
  const introPhase = useApp((s) => s.introPhase);
  const setIntroPhase = useApp((s) => s.setIntroPhase);
  const [step, setStep] = useState(0);
  const [count, setCount] = useState(null);
  const [gone, setGone] = useState(false);
  const timers = useRef([]);
  const title = useTypewriter('MISSION GALAXYNET', step >= 1, 70);

  // choreography: signal -> title -> subtitle -> crew 1..3 -> engage
  useEffect(() => {
    if (introPhase !== 'credits') return undefined;
    setGone(false);
    setCount(null);
    setStep(0);
    const fast = reduceMotion();
    const at = fast ? [0, 0, 0, 0, 0, 0] : [600, 1900, 2600, 3500, 4400, 5500];
    timers.current = at.map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    return () => timers.current.forEach(clearTimeout);
  }, [introPhase]);

  const engage = useCallback(() => {
    if (count !== null || introPhase !== 'credits') return;
    timers.current.forEach(clearTimeout);
    setStep(6);
    if (reduceMotion()) {
      setIntroPhase('warping');
      return;
    }
    let n = 3;
    setCount(n);
    const id = setInterval(() => {
      n -= 1;
      if (n === 0) {
        clearInterval(id);
        setCount(0);
        setIntroPhase('warping');
      } else setCount(n);
    }, 650);
    timers.current.push(id);
  }, [count, introPhase, setIntroPhase]);

  const skip = useCallback(() => {
    timers.current.forEach(clearTimeout);
    setIntroPhase('warping');
  }, [setIntroPhase]);

  // keyboard: Enter engages, Escape skips
  useEffect(() => {
    if (introPhase !== 'credits') return undefined;
    const onKey = (e) => {
      if (e.key === 'Enter') engage();
      if (e.key === 'Escape') skip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [introPhase, engage, skip]);

  // finish once the camera's warp jump has landed
  useEffect(() => {
    if (introPhase !== 'warping') return undefined;
    let raf;
    const tick = () => {
      if (live.introT >= 0.999) {
        setIntroPhase('done');
        setGone(true);
      } else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [introPhase, setIntroPhase]);

  if (introPhase === 'done' && gone) return null;
  if (introPhase === 'done') return null;

  const leaving = introPhase === 'warping';

  return (
    <div className={`intro ${leaving ? 'is-leaving' : ''}`} role="dialog" aria-modal="true" aria-label="GalaxyNet mission crew credits">
      <div className="intro-scan" aria-hidden="true" />
      <div className="intro-vignette" aria-hidden="true" />

      <button className="intro-skip" onClick={skip}>
        Skip intro <kbd>Esc</kbd>
      </button>

      <div className="intro-inner">
        <div className={`intro-signal ${step >= 0 ? 'is-in' : ''}`}>
          <span className="signal-bars" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          Incoming transmission · Deep Space Network · Channel GN-08
        </div>

        <h1 className="intro-title">
          {title}
          {step >= 1 && title.length < 17 && <span className="caret" aria-hidden="true" />}
        </h1>
        <p className={`intro-sub ${step >= 2 ? 'is-in' : ''}`}>
          Crew manifest <span className="sep">◆</span> Computational Cognitive <span className="sep">◆</span> Deep learning project
        </p>

        <div className="crew-orbit">
          <svg className="crew-orbit-line" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
            <path id="crew-path" d="M20,150 C250,20 750,20 980,150" />
            <circle r="4" className="crew-comet">
              <animateMotion dur="5s" repeatCount="indefinite" rotate="auto">
                <mpath href="#crew-path" />
              </animateMotion>
            </circle>
          </svg>
          <div className="crew-row">
            {CREW.map((m, i) => (
              <MissionPatch key={m.id} member={m} idx={i} show={step >= 3 + i} />
            ))}
          </div>
        </div>

        <div className={`intro-actions ${step >= 6 ? 'is-in' : ''}`}>
          {count === null ? (
            <button className="engage" onClick={engage} autoFocus>
              <span className="engage-glow" aria-hidden="true" />
              Engage warp drive <kbd>↵</kbd>
            </button>
          ) : (
            <div className="countdown" aria-live="assertive">
              <span key={count} className="countdown-num">
                {count === 0 ? 'WARP' : count}
              </span>
              <span className="countdown-label">{count === 0 ? 'Jumping to GalaxyNet' : 'T-minus'}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
