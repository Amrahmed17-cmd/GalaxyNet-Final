import { useFrame, useThree } from '@react-three/fiber';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uMix;
  uniform float uPixelRatio;
  uniform float uBoost;
  attribute vec3 aTarget;
  attribute vec3 aColor;
  attribute vec3 aColorTarget;
  attribute float aScale;
  attribute float aSeed;
  varying vec3 vColor;

  void main() {
    float m = smoothstep(0.0, 1.0, clamp(uMix * 1.6 - aSeed * 0.6, 0.0, 1.0));
    vec3 p = mix(position, aTarget, m);

    // swirl the particles while they travel to their new morphology
    float swirl = sin(m * 3.14159) * (1.4 + aSeed * 1.2);
    float cs = cos(swirl), sn = sin(swirl);
    p.xz = mat2(cs, sn, -sn, cs) * p.xz;

    // every star drifts on a tiny orbit so the galaxy always feels alive
    float t = uTime * 0.55 + aSeed * 60.0;
    p += vec3(sin(t), cos(t * 1.3), cos(t)) * 0.018 * (0.4 + length(p) * 0.06);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;

    float twinkle = 0.78 + 0.22 * sin(uTime * (1.2 + aSeed * 3.0) + aSeed * 90.0);
    gl_PointSize = uSize * aScale * uPixelRatio * twinkle * (1.0 + uBoost * 0.5) / max(-mv.z, 0.5);
    gl_PointSize = clamp(gl_PointSize, 0.0, 48.0);

    vColor = mix(aColor, aColorTarget, m) * (1.0 + uBoost * 0.9);
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = pow(max(0.0, 1.0 - d * 2.0), 2.4);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor, a * uOpacity);
  }
`;

/**
 * Renders a generated galaxy as additive glowing points.
 * Pass `data` (from generateGalaxy). For morphing, call ref.morphTo(newData).
 */
const GalaxyPoints = forwardRef(function GalaxyPoints(
  { data, size = 55, opacity = 1, boost = 0, spin = 0.05, ...props },
  ref,
) {
  const points = useRef();
  const dpr = useThree((s) => s.viewport.dpr);
  const morph = useRef({ active: false, t: 1 });

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.positions.slice(), 3));
    g.setAttribute('aTarget', new THREE.BufferAttribute(data.positions.slice(), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(data.colors.slice(), 3));
    g.setAttribute('aColorTarget', new THREE.BufferAttribute(data.colors.slice(), 3));
    g.setAttribute('aScale', new THREE.BufferAttribute(data.scales, 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(data.seeds, 1));
    g.computeBoundingSphere();
    g.boundingSphere.radius *= 1.6;
    return g;
    // geometry is built once per galaxy; later changes go through morphTo
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: Math.random() * 100 },
          uSize: { value: size },
          uMix: { value: 1 },
          uPixelRatio: { value: dpr },
          uBoost: { value: boost },
          uOpacity: { value: opacity },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => () => material.dispose(), [material]);

  useImperativeHandle(ref, () => ({
    morphTo(next) {
      const pos = geometry.getAttribute('position');
      const tgt = geometry.getAttribute('aTarget');
      const col = geometry.getAttribute('aColor');
      const colT = geometry.getAttribute('aColorTarget');
      // the current shape becomes the start of the morph
      pos.array.set(tgt.array);
      col.array.set(colT.array);
      tgt.array.set(next.positions);
      colT.array.set(next.colors);
      pos.needsUpdate = tgt.needsUpdate = col.needsUpdate = colT.needsUpdate = true;
      material.uniforms.uMix.value = 0;
      morph.current = { active: true, t: 0 };
    },
    get points() {
      return points.current;
    },
  }));

  useFrame((_, dt) => {
    const u = material.uniforms;
    u.uTime.value += dt;
    u.uPixelRatio.value = dpr;
    u.uSize.value = size;
    u.uBoost.value += (boost - u.uBoost.value) * Math.min(1, dt * 5);
    u.uOpacity.value += (opacity - u.uOpacity.value) * Math.min(1, dt * 4);
    if (morph.current.active) {
      morph.current.t = Math.min(1, morph.current.t + dt / 2.2);
      u.uMix.value = morph.current.t;
      if (morph.current.t >= 1) morph.current.active = false;
    }
    if (points.current && spin) points.current.rotation.y += dt * spin;
  });

  return <points ref={points} geometry={geometry} material={material} frustumCulled {...props} />;
});

export default GalaxyPoints;
