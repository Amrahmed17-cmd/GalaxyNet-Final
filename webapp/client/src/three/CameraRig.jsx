import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { live, useApp } from '../lib/store';
import { INTRO_CAMERA, WAYPOINTS, camCurve, lookCurve } from './waypoints';

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Turns page scroll into a flight between galaxies. Each section boundary is a smooth jump:
 * s = sum of smoothsteps, so the camera parks at a galaxy while you read and travels in between.
 */
function scrollToS() {
  const els = document.querySelectorAll('[data-scene]');
  if (!els.length) return { s: 0, frac: 0 };
  const vh = window.innerHeight;
  const y = window.scrollY + vh * 0.5;
  let s = 0;
  for (let i = 1; i < els.length; i++) {
    const top = els[i].offsetTop;
    s += smoothstep(top - vh * 0.55, top + vh * 0.3, y);
  }
  const idx = Math.min(els.length - 1, Math.round(s));
  const el = els[idx];
  const frac = Math.min(1, Math.max(0, (y - el.offsetTop) / Math.max(1, el.offsetHeight)));
  return { s, frac };
}

export default function CameraRig() {
  const camera = useThree((st) => st.camera);
  const introPhase = useApp((st) => st.introPhase);
  const setActiveSection = useApp((st) => st.setActiveSection);
  const state = useRef({ s: 0, pointer: new THREE.Vector2(), introT: 0, sway: 0 });
  const tmp = useRef({ pos: new THREE.Vector3(), look: new THREE.Vector3(), off: new THREE.Vector3() });

  useEffect(() => {
    const onMove = (e) => {
      live.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      live.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  useEffect(() => {
    if (introPhase === 'credits') state.current.introT = 0;
  }, [introPhase]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = state.current;
    const { pos, look, off } = tmp.current;
    const n = WAYPOINTS.length;

    st.pointer.x += (live.pointer.x - st.pointer.x) * Math.min(1, dt * 2.5);
    st.pointer.y += (live.pointer.y - st.pointer.y) * Math.min(1, dt * 2.5);

    let warp = 0;
    const phase = useApp.getState().introPhase;

    if (phase !== 'done') {
      // Intro: hover far above the home galaxy, then jump into it when the crew engages warp.
      if (phase === 'warping') st.introT = Math.min(1, st.introT + dt / 2.4);
      const t = easeInOut(st.introT);
      const time = performance.now() / 1000;
      pos.copy(INTRO_CAMERA.cam).lerp(WAYPOINTS[0].cam, t);
      pos.x += Math.sin(time * 0.15) * 6 * (1 - t);
      look.copy(INTRO_CAMERA.look).lerp(WAYPOINTS[0].look, t);
      warp = phase === 'warping' ? Math.sin(Math.PI * Math.min(1, st.introT * 1.05)) * 1.2 : 0.04;
      live.introT = st.introT;
      st.s = 0;
    } else {
      const { s, frac } = scrollToS();
      const prev = st.s;
      st.s += (s - st.s) * (1 - Math.exp(-dt * 3.2));
      const velocity = Math.abs(st.s - prev) / Math.max(dt, 1e-3);
      warp = Math.min(1.2, velocity * 0.9);

      const u = Math.min(1, Math.max(0, st.s / (n - 1)));
      camCurve.getPoint(u, pos);
      lookCurve.getPoint(u, look);

      // gentle orbit around the parked galaxy while reading, fading out during jumps
      const parked = 1 - Math.min(1, Math.abs(st.s - Math.round(st.s)) * 2.5);
      st.sway += ((frac - 0.5) * 0.5 * parked - st.sway) * Math.min(1, dt * 2);
      off.copy(pos).sub(look).applyAxisAngle(THREE.Object3D.DEFAULT_UP, st.sway);
      pos.copy(look).add(off);

      const idx = Math.round(st.s);
      if (idx !== useApp.getState().activeSection) setActiveSection(idx);
      live.s = st.s;
    }

    // pointer parallax: move the camera a little toward the cursor
    off.set(st.pointer.x * 1.2, st.pointer.y * 0.8, 0).applyQuaternion(camera.quaternion);
    pos.add(off);

    camera.position.copy(pos);
    camera.lookAt(look);

    live.warp += (warp - live.warp) * Math.min(1, dt * 4);
    live.camera.x = camera.position.x;
    live.camera.y = camera.position.y;
    live.camera.z = camera.position.z;

    const fov = 52 + live.warp * 22;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });

  return null;
}
