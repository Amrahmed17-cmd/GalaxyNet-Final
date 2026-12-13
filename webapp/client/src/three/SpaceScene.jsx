import { AdaptiveDpr, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Bloom, ChromaticAberration, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { Suspense, useRef, useState } from 'react';
import * as THREE from 'three';
import { live } from '../lib/store';
import CameraRig from './CameraRig';
import { BackgroundGalaxies, Nebulae, Starfield, WarpStreaks } from './Environment';
import SceneGalaxies from './SceneGalaxies';
import { INTRO_CAMERA } from './waypoints';

function Effects() {
  const chroma = useRef();
  const offset = useRef(new THREE.Vector2(0.0004, 0.0004));
  useFrame(() => {
    const k = 0.0004 + live.warp * 0.006;
    offset.current.set(k, k * 0.6);
    if (chroma.current) chroma.current.offset = offset.current;
  });
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom mipmapBlur intensity={1.05} luminanceThreshold={0.18} luminanceSmoothing={0.3} radius={0.78} />
      <ChromaticAberration ref={chroma} offset={offset.current} radialModulation modulationOffset={0.25} />
      <Noise opacity={0.035} blendFunction={BlendFunction.SCREEN} />
      <Vignette eskil={false} offset={0.22} darkness={0.78} />
    </EffectComposer>
  );
}

export default function SpaceScene() {
  const [dpr, setDpr] = useState(1.5);
  return (
    <div className="space-canvas" aria-hidden="true">
      <Canvas
        dpr={dpr}
        camera={{ fov: 52, near: 0.1, far: 2500, position: INTRO_CAMERA.cam.toArray() }}
        gl={{ antialias: false, powerPreference: 'high-performance', alpha: false }}
        onCreated={({ gl }) => gl.setClearColor('#02030a')}
      >
        <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.5)} />
        <AdaptiveDpr pixelated={false} />
        <Suspense fallback={null}>
          <Starfield />
          <Nebulae />
          <BackgroundGalaxies />
          <SceneGalaxies />
          <WarpStreaks />
          <CameraRig />
          <Effects />
        </Suspense>
      </Canvas>
    </div>
  );
}
