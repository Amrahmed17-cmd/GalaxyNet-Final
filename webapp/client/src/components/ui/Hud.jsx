import { useEffect, useRef, useState } from 'react';
import { flyTo } from '../../lib/scroller';
import { live, SECTIONS, useApp } from '../../lib/store';
import './hud.css';

export function useApiStatus() {
  const [status, setStatus] = useState({ state: 'checking' });
  useEffect(() => {
    let alive = true;
    const check = () =>
      fetch('/api/health')
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.statusText))))
        .then((d) => alive && setStatus({ state: 'online', ...d }))
        .catch(() => alive && setStatus({ state: 'offline' }));
    check();
    const id = setInterval(check, 15000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return status;
}

function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <radialGradient id="logo-core">
          <stop offset="0" stopColor="#fff4d6" />
          <stop offset="0.4" stopColor="#ffb547" />
          <stop offset="1" stopColor="#ffb547" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="logo-spin">
        <path d="M32 32c10-14 26-6 20 6M32 32c-10 14-26 6-20-6" fill="none" stroke="#8fc7ff" strokeWidth="4" strokeLinecap="round" />
      </g>
      <circle cx="32" cy="32" r="12" fill="url(#logo-core)" />
    </svg>
  );
}

export function Nav() {
  const active = useApp((s) => s.activeSection);
  const replayIntro = useApp((s) => s.replayIntro);
  const api = useApiStatus();
  return (
    <header className="nav">
      <button className="nav-brand" onClick={() => flyTo('top')} aria-label="Back to the start">
        <Logo />
        <span>GALAXYNET</span>
      </button>
      <nav className="nav-links" aria-label="Sections">
        {SECTIONS.slice(1).map((s, i) => (
          <button key={s.id} onClick={() => flyTo(s.id)} aria-current={active === i + 1 ? 'true' : undefined}>
            {s.label}
          </button>
        ))}
      </nav>
      <div className="nav-right">
        <span className={`api-pill is-${api.state}`} title={api.state === 'online' ? `Models loaded: ${api.models?.join(', ')}` : 'Start the server with npm run dev'}>
          <span className="dot" />
          <span className="api-label">{api.state === 'online' ? 'Models online' : api.state === 'offline' ? 'API offline' : 'Connecting'}</span>
        </span>
        <button className="nav-crew" onClick={replayIntro}>
          ✦ Crew
        </button>
      </div>
    </header>
  );
}

export function JumpMap() {
  const active = useApp((s) => s.activeSection);
  return (
    <nav className="jumpmap" aria-label="Jump map">
      <div className="jumpmap-track">
        <div className="jumpmap-fill" style={{ height: `${(active / (SECTIONS.length - 1)) * 100}%` }} />
      </div>
      {SECTIONS.map((s, i) => (
        <button key={s.id} className={`jumpmap-dot ${active === i ? 'is-active' : ''} ${active > i ? 'is-past' : ''}`} onClick={() => flyTo(i === 0 ? 'top' : s.id)} aria-label={`Fly to ${s.label}`}>
          <span className="jumpmap-label">{s.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** Bottom-left flight telemetry, updated every frame from the camera rig without React renders. */
export function FlightHud() {
  const active = useApp((s) => s.activeSection);
  const rootRef = useRef();
  const coordRef = useRef();
  const velRef = useRef();
  const barRef = useRef();
  useEffect(() => {
    let raf;
    const tick = () => {
      const c = live.camera;
      if (coordRef.current) coordRef.current.textContent = `${c.x.toFixed(1).padStart(7)}  ${c.y.toFixed(1).padStart(6)}  ${c.z.toFixed(1).padStart(7)}`;
      const v = live.warp;
      if (velRef.current) velRef.current.textContent = v > 0.08 ? `WARP ${(1 + v * 8).toFixed(1)}` : 'CRUISE 0.02c';
      if (barRef.current) barRef.current.style.transform = `scaleX(${Math.min(1, 0.04 + v)})`;
      // visible on the launch pad and while flying; out of the way while reading a sector
      if (rootRef.current) rootRef.current.style.opacity = live.s < 0.3 ? 1 : Math.min(1, v * 6);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="flight-hud" aria-hidden="true" ref={rootRef}>
      <div className="fh-row">
        <span className="fh-key">Sector</span>
        <span className="fh-val">{SECTIONS[active]?.sector}</span>
      </div>
      <div className="fh-row">
        <span className="fh-key">Pos</span>
        <span className="fh-val" ref={coordRef} />
      </div>
      <div className="fh-row">
        <span className="fh-key">Drive</span>
        <span className="fh-val" ref={velRef} />
      </div>
      <div className="fh-bar">
        <i ref={barRef} />
      </div>
    </div>
  );
}

/** Adds .is-visible to children with .reveal when they scroll into view. */
export function Reveal({ as: Tag = 'div', className = '', delay = 0, children, ...rest }) {
  const ref = useRef();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -5% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} className={`reveal ${visible ? 'is-visible' : ''} ${className}`} style={{ transitionDelay: `${delay}s` }} {...rest}>
      {children}
    </Tag>
  );
}
