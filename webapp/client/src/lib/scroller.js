import Lenis from 'lenis';

let lenis = null;

export function startScroller() {
  if (lenis) return lenis;
  lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, smoothWheel: true });
  const raf = (time) => {
    lenis?.raf(time);
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
  return lenis;
}

export function stopScroller() {
  lenis?.destroy();
  lenis = null;
}

export function lockScroll(locked) {
  document.body.classList.toggle('is-locked', locked);
  if (!lenis) return;
  if (locked) lenis.stop();
  else lenis.start();
}

/** Fly to a section: a long, eased scroll so the camera visibly travels between galaxies. */
export function flyTo(id, { immediate = false } = {}) {
  const target = id === 'top' ? 0 : `#${id}`;
  if (lenis) {
    lenis.scrollTo(target, {
      immediate,
      duration: immediate ? 0 : 2.4,
      easing: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
      force: true,
    });
  } else {
    const el = id === 'top' ? null : document.getElementById(id);
    window.scrollTo({ top: el ? el.offsetTop : 0, behavior: immediate ? 'auto' : 'smooth' });
  }
}
