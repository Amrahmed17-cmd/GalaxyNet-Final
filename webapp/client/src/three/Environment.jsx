import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { live } from '../lib/store';
import GalaxyPoints from './GalaxyPoints';
import { generateGalaxy, rng } from './galaxyGen';

/* ---------------------------------------------------------------- Starfield */

const starVertex = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    vTw = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed * 2.4) + aSeed * 80.0);
    gl_PointSize = aSize * uPixelRatio * (0.8 + 0.35 * vTw);
    vColor = aColor;
  }
`;
const starFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vTw;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float core = pow(max(0.0, 1.0 - d * 2.0), 3.0);
    // faint diffraction cross on bright stars
    float cross = max(0.0, 1.0 - abs(c.x) * 18.0) * max(0.0, 1.0 - abs(c.y) * 2.2)
                + max(0.0, 1.0 - abs(c.y) * 18.0) * max(0.0, 1.0 - abs(c.x) * 2.2);
    float a = core + cross * 0.25;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * vTw, a);
  }
`;

export function Starfield({ count = 9000 }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const { geometry, material } = useMemo(() => {
    const r = rng(42);
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const seed = new Float32Array(count);
    const tints = ['#ffffff', '#cfe0ff', '#9fc0ff', '#fff1d6', '#ffd2a1', '#ffb8b8'].map((h) => new THREE.Color(h));
    for (let i = 0; i < count; i++) {
      // a long box that wraps the whole journey, with an empty tube around the camera path
      let x, y, z;
      do {
        x = (r() * 2 - 1) * 700;
        y = (r() * 2 - 1) * 450;
        z = 300 - r() * 1300;
      } while (Math.hypot(x, y) < 40);
      pos.set([x, y, z], i * 3);
      const c = tints[Math.floor(Math.pow(r(), 1.6) * tints.length)];
      const bright = r() < 0.03 ? 1.8 : 0.5 + r() * 0.7;
      col.set([c.r * bright, c.g * bright, c.b * bright], i * 3);
      size[i] = r() < 0.04 ? 5 + r() * 5 : 1.4 + r() * 2.4;
      seed[i] = r();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: starVertex,
      fragmentShader: starFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: dpr } },
    });
    return { geometry: g, material: m };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count]);

  useFrame((_, dt) => {
    material.uniforms.uTime.value += dt;
    material.uniforms.uPixelRatio.value = dpr;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

/* ---------------------------------------------------------------- Warp streaks */

export function WarpStreaks({ count = 700 }) {
  const group = useRef();
  const camera = useThree((s) => s.camera);
  const data = useMemo(() => {
    const r = rng(7);
    const lines = Array.from({ length: count }, () => {
      const a = r() * Math.PI * 2;
      const rad = 3 + Math.pow(r(), 0.7) * 26;
      return { x: Math.cos(a) * rad, y: Math.sin(a) * rad, z: -r() * 160, s: 0.6 + r() * 0.8 };
    });
    const pos = new Float32Array(count * 6);
    const col = new Float32Array(count * 6);
    const palette = ['#ffffff', '#9fd4ff', '#c7b6ff', '#ffd9a8'].map((h) => new THREE.Color(h));
    lines.forEach((_, i) => {
      const c = palette[i % palette.length];
      col.set([c.r, c.g, c.b, 0, 0, 0], i * 6);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return { lines, geometry: g, material: m };
  }, [count]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const w = live.warp;
    const { lines, geometry, material } = data;
    material.opacity = Math.min(0.9, w * 1.1);
    group.current.visible = w > 0.02;
    group.current.position.copy(camera.position);
    group.current.quaternion.copy(camera.quaternion);
    if (!group.current.visible) return;
    const pos = geometry.attributes.position.array;
    const speed = 30 + w * 260;
    const len = 0.5 + w * 22;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      l.z += speed * l.s * dt;
      if (l.z > -2) l.z -= 160;
      pos[i * 6] = l.x;
      pos[i * 6 + 1] = l.y;
      pos[i * 6 + 2] = l.z;
      pos[i * 6 + 3] = l.x;
      pos[i * 6 + 4] = l.y;
      pos[i * 6 + 5] = l.z - len * l.s;
    }
    geometry.attributes.position.needsUpdate = true;
  });

  return (
    <group ref={group}>
      <lineSegments geometry={data.geometry} material={data.material} frustumCulled={false} />
    </group>
  );
}

/* ---------------------------------------------------------------- Nebulae */

function cloudTexture(seed) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const r = rng(seed);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 60; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.8) * size * 0.3;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d * 0.7;
    const rad = size * (0.06 + r() * 0.2);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(255,255,255,${0.05 + r() * 0.07})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const NEBULAE = [
  { p: [-140, 40, -120], s: 260, c: '#5b3fd1', o: 0.55 },
  { p: [160, -60, -60], s: 220, c: '#1f6fd1', o: 0.45 },
  { p: [-220, -30, -260], s: 320, c: '#c23f9a', o: 0.35 },
  { p: [200, 70, -330], s: 300, c: '#2a8fb8', o: 0.4 },
  { p: [-120, 90, -430], s: 300, c: '#6a3fd8', o: 0.45 },
  { p: [150, -80, -520], s: 340, c: '#d0643a', o: 0.3 },
  { p: [0, -140, -300], s: 380, c: '#24317a', o: 0.5 },
  { p: [-30, 120, -640], s: 420, c: '#4b2a9e', o: 0.45 },
];

export function Nebulae() {
  const textures = useMemo(() => [cloudTexture(3), cloudTexture(9), cloudTexture(21)], []);
  return NEBULAE.map((n, i) => (
    <sprite key={i} position={n.p} scale={[n.s, n.s * 0.75, 1]} renderOrder={-1}>
      <spriteMaterial
        map={textures[i % textures.length]}
        color={n.c}
        transparent
        opacity={n.o}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </sprite>
  ));
}

/* ---------------------------------------------------------------- Distant galaxies */

export function BackgroundGalaxies({ count = 26 }) {
  const items = useMemo(() => {
    const r = rng(1234);
    const palettes = ['natural', 'natural', 'elliptical', 'irregular', 'nebula'];
    return Array.from({ length: count }, (_, i) => {
      let x, y;
      do {
        x = (r() * 2 - 1) * 260;
        y = (r() * 2 - 1) * 150;
      } while (Math.hypot(x, y) < 70);
      const kind = r() < 0.7 ? 'spiral' : 'elliptical';
      return {
        key: i,
        position: [x, y, 80 - r() * 720],
        rotation: [r() * Math.PI, r() * Math.PI, r() * Math.PI],
        spin: 0.01 + r() * 0.03,
        data: generateGalaxy({
          kind,
          count: 1800,
          radius: 7 + r() * 9,
          seed: 500 + i,
          palette: kind === 'elliptical' ? 'elliptical' : palettes[Math.floor(r() * palettes.length)],
          arms: 2 + Math.floor(r() * 3),
          turns: 0.6 + r() * 0.6,
          bar: r() < 0.35,
          axes: [1, 0.5 + r() * 0.5, 0.6 + r() * 0.4],
          intensity: 0.5,
        }),
      };
    });
  }, [count]);

  return items.map(({ key, position, rotation, spin, data }) => (
    <group key={key} position={position} rotation={rotation}>
      <GalaxyPoints data={data} size={85} spin={spin} />
    </group>
  ));
}
