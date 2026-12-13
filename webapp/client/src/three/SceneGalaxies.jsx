import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CLASSES } from '../data/classes';
import { useApp } from '../lib/store';
import GalaxyPoints from './GalaxyPoints';
import { generateClassGalaxy, generateGalaxy, presentation } from './galaxyGen';
import { GALAXY_POSITIONS as G } from './waypoints';

let glowTexture = null;
function getGlowTexture() {
  if (glowTexture) return glowTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.45)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  glowTexture = new THREE.CanvasTexture(canvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

/** A soft luminous halo that smooths the bright core of a particle galaxy. */
function CoreGlow({ color = '#ffd9a8', scale = 6, opacity = 0.55 }) {
  return (
    <sprite scale={[scale, scale, 1]}>
      <spriteMaterial map={getGlowTexture()} color={color} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  );
}

function HeroGalaxy() {
  const data = useMemo(
    () => generateGalaxy({ kind: 'spiral', count: 60000, radius: 9, seed: 3, bar: true, barLength: 0.2, arms: 2, turns: 1.05, palette: 'natural', intensity: 0.5 }),
    [],
  );
  return (
    <group position={G.hero} rotation={[0.28, 0, 0.12]}>
      <GalaxyPoints data={data} size={72} spin={0.035} />
      <CoreGlow color="#ffcf9a" scale={9} opacity={0.5} />
      <CoreGlow color="#7f9cff" scale={26} opacity={0.12} />
    </group>
  );
}

/** The eight GalaxyNet morphologies orbiting in a ring. Hovering a class card highlights its galaxy. */
function ClassRing() {
  const ring = useRef();
  const hovered = useApp((s) => s.hoveredClass);
  const showLabels = useApp((s) => s.activeSection === 1 && s.introPhase === 'done');
  const galaxies = useMemo(
    () => CLASSES.map((_, i) => ({ data: generateClassGalaxy(i, { count: 9000, radius: 2.6 }), ...presentation(i) })),
    [],
  );
  const R = 10.5;

  useFrame((_, dt) => {
    if (ring.current) ring.current.rotation.z += dt * 0.025;
  });

  return (
    <group position={G.survey}>
      <group ref={ring}>
        {galaxies.map((g, i) => {
          const a = (i / CLASSES.length) * Math.PI * 2 + Math.PI / 2;
          const active = hovered === i;
          const dim = hovered !== null && !active;
          return (
            <ClassMini
              key={i}
              position={[Math.cos(a) * R, Math.sin(a) * R * 0.78, 0]}
              rotation={g.rotation}
              spin={g.spin}
              data={g.data}
              label={CLASSES[i].name}
              active={active}
              dim={dim}
              showLabel={showLabels}
            />
          );
        })}
      </group>
    </group>
  );
}

function ClassMini({ position, rotation, spin, data, label, active, dim, showLabel }) {
  const holder = useRef();
  useFrame((_, dt) => {
    // keep each galaxy upright while the ring turns, and grow it when highlighted
    const parent = holder.current?.parent;
    if (!holder.current || !parent) return;
    holder.current.rotation.z = -parent.rotation.z;
    const target = active ? 1.45 : 1;
    const s = holder.current.scale.x + (target - holder.current.scale.x) * Math.min(1, dt * 6);
    holder.current.scale.setScalar(s);
  });
  return (
    <group ref={holder} position={position}>
      <group rotation={rotation}>
        <GalaxyPoints data={data} size={52} spin={spin} boost={active ? 0.9 : 0} opacity={dim ? 0.35 : 1} />
      </group>
      {showLabel && (
        <Html position={[0, -3.5, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <div className={`ring-label${active ? ' is-active' : ''}${dim ? ' is-dim' : ''}`}>{label}</div>
        </Html>
      )}
    </group>
  );
}

function ModelGalaxies() {
  const cnn = useMemo(
    () => generateGalaxy({ kind: 'spiral', count: 45000, radius: 6.5, seed: 21, bar: true, barLength: 0.3, arms: 2, turns: 0.85, palette: 'cnn', intensity: 0.55 }),
    [],
  );
  const mobile = useMemo(
    () => generateGalaxy({ kind: 'spiral', count: 45000, radius: 6.5, seed: 77, arms: 4, turns: 0.7, palette: 'mobilenet', intensity: 0.5 }),
    [],
  );
  return (
    <>
      <group position={G.cnn} rotation={[0.55, 0.2, -0.2]}>
        <GalaxyPoints data={cnn} size={58} spin={0.05} />
        <CoreGlow color="#bfe6ff" scale={7} opacity={0.5} />
        <CoreGlow color="#338ced" scale={20} opacity={0.14} />
      </group>
      <group position={G.mobilenet} rotation={[0.55, -0.2, 0.2]}>
        <GalaxyPoints data={mobile} size={58} spin={0.045} />
        <CoreGlow color="#ffd9a8" scale={7} opacity={0.5} />
        <CoreGlow color="#e76624" scale={20} opacity={0.14} />
      </group>
    </>
  );
}

/** Two galaxies in a slow gravitational dance: the head-to-head comparison. */
function ComparePair() {
  const pair = useRef();
  const cnn = useMemo(
    () => generateGalaxy({ kind: 'spiral', count: 26000, radius: 4.4, seed: 22, bar: true, barLength: 0.3, arms: 2, turns: 0.85, palette: 'cnn', intensity: 0.6 }),
    [],
  );
  const mobile = useMemo(
    () => generateGalaxy({ kind: 'spiral', count: 26000, radius: 4.4, seed: 78, arms: 4, turns: 0.7, palette: 'mobilenet', intensity: 0.55 }),
    [],
  );
  useFrame((_, dt) => {
    if (pair.current) pair.current.rotation.y += dt * 0.06;
  });
  return (
    <group position={G.compare}>
      <group ref={pair}>
        <group position={[-8.5, 0, 0]} rotation={[0.9, 0, 0.3]}>
          <GalaxyPoints data={cnn} size={52} spin={0.07} />
          <CoreGlow color="#bfe6ff" scale={5} opacity={0.45} />
        </group>
        <group position={[8.5, 0, 0]} rotation={[0.8, 0, -0.4]}>
          <GalaxyPoints data={mobile} size={52} spin={-0.06} />
          <CoreGlow color="#ffd9a8" scale={5} opacity={0.45} />
        </group>
      </group>
    </group>
  );
}

/** The Observatory specimen: an unknown nebula that morphs into whatever class the model predicts. */
function Specimen() {
  const ref = useRef();
  const spinGroup = useRef();
  const tilt = useRef();
  const specimenClass = useApp((s) => s.specimenClass);
  const COUNT = 28000;
  const initial = useMemo(() => generateGalaxy({ kind: 'nebula', count: COUNT, radius: 4.6, seed: 5, palette: 'nebula' }), []);
  const targetRot = useRef([0.5, 0, 0.2]);

  useEffect(() => {
    if (!ref.current) return;
    if (specimenClass === null) {
      ref.current.morphTo(initial);
      targetRot.current = [0.5, 0, 0.2];
    } else {
      ref.current.morphTo(generateClassGalaxy(specimenClass, { count: COUNT, radius: 4.6, seed: 31 }));
      targetRot.current = presentation(specimenClass).rotation;
    }
  }, [specimenClass, initial]);

  useFrame((_, dt) => {
    if (!tilt.current) return;
    const r = tilt.current.rotation;
    const [x, y, z] = targetRot.current;
    const k = Math.min(1, dt * 1.5);
    r.x += (x - r.x) * k;
    r.y += (y - r.y) * k;
    r.z += (z - r.z) * k;
    if (spinGroup.current) spinGroup.current.rotation.y += dt * (specimenClass !== null && specimenClass <= 2 ? 0 : 0.08);
  });

  return (
    <group position={G.observatory}>
      <group ref={tilt} rotation={[0.5, 0, 0.2]}>
        <group ref={spinGroup}>
          <GalaxyPoints ref={ref} data={initial} size={56} spin={0} />
        </group>
      </group>
    </group>
  );
}

export default function SceneGalaxies() {
  return (
    <>
      <HeroGalaxy />
      <ClassRing />
      <ModelGalaxies />
      <ComparePair />
      <Specimen />
    </>
  );
}
