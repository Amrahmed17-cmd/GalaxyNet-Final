import { lazy, Suspense, useEffect } from 'react';
import Compare from './components/sections/Compare';
import Footer from './components/sections/Footer';
import Hero from './components/sections/Hero';
import ModelSection from './components/sections/ModelSection';
import Observatory from './components/sections/Observatory';
import Survey from './components/sections/Survey';
import CrewCredits from './components/intro/CrewCredits';
import { FlightHud, JumpMap, Nav } from './components/ui/Hud';
import { useApp } from './lib/store';
import { flyTo, lockScroll, startScroller, stopScroller } from './lib/scroller';

const SpaceScene = lazy(() => import('./three/SpaceScene'));

export default function App() {
  const introPhase = useApp((s) => s.introPhase);

  useEffect(() => {
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    startScroller();
    return () => stopScroller();
  }, []);

  useEffect(() => {
    if (introPhase === 'credits') {
      // rewind to the launch pad before locking, so the warp always lands on the home galaxy
      flyTo('top', { immediate: true });
      window.scrollTo(0, 0);
    }
    lockScroll(introPhase !== 'done');
  }, [introPhase]);

  return (
    <>
      <Suspense fallback={<div className="space-canvas space-fallback" />}>
        <SpaceScene />
      </Suspense>

      <div className={`app-content ${introPhase === 'done' ? 'is-ready' : ''}`}>
        <Nav />
        <JumpMap />
        <FlightHud />
        <main>
          <Hero />
          <Survey />
          <ModelSection modelKey="cnn" id="cnn" sector="02" side="left" />
          <ModelSection modelKey="mobilenetv2" id="mobilenet" sector="03" side="right" />
          <Compare />
          <Observatory />
        </main>
        <Footer />
      </div>

      <CrewCredits />
    </>
  );
}
